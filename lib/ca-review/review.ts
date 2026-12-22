import 'server-only'

import { supabase } from '@/lib/db'
import {
  canonicalizeOcrLabel,
  extractVisibleKycFields,
  isGeminiOcrUnavailable,
  isGeminiQuotaUnavailable,
} from '@/lib/gemini-vision'
import type { CAQueueType, CAReviewDocument } from '@/lib/ca-review-types'
import {
  NGO_CORE_OCR_PRIORITY_GROUPS,
  getNgoChecklistItem,
} from '@/lib/ngo-verification/checklist'
import { isNgoMemberDocumentKey } from '@/lib/ngo-verification/members'
import { parseJsonObject } from '@/lib/utils'
import { buildCrossDocumentComparisons } from './cross-field-comparisons'
import { isPendingUpload } from './documents'
import { isTrustedDocumentUrl } from './document-urls'
import { CAReviewError } from './errors'
import { evaluateNgoChecklistReview } from './ngo-checklist-review'
import { applyNgoExpiryOverlay, ngoOcrExpiries } from './ngo-compliance'
import { sanitizeCaReviewItem } from './pack-visibility'
import { mapQueueItem } from './queue'
import {
  selectColumns,
  TYPE_CONFIG,
  unwrapUser,
  type CAQueueItem,
  type VerificationQueueRow,
} from './queue-config'

// A document uses extraction plus a confirmation request. Limit one CA
// review batch so the free-tier per-minute quota is not exhausted immediately.
const MAX_OCR_DOCS = 7

// Prioritize core identity, registration, tax, and compliance documents so
// secondary KYC or operational/audit files do not crowd out key cross-checks.
const OCR_DOCUMENT_PRIORITY_TIERS: readonly (readonly string[])[] = [
  [
    'individualPanCard',
    'individualAadhaar',
    'companyIncorporationCertificate',
    'companyPanCard',
    ...NGO_CORE_OCR_PRIORITY_GROUPS.primaryIdentityAndRegistration,
  ],
  [
    'companyGstCertificate',
    ...NGO_CORE_OCR_PRIORITY_GROUPS.charterAndLicence,
  ],
  [
    ...NGO_CORE_OCR_PRIORITY_GROUPS.complianceCertificates,
  ],
  [
    ...NGO_CORE_OCR_PRIORITY_GROUPS.taxAddressAndBank,
    'companyAddressProof',
  ],
]

const OCR_KEY_PRIORITY = new Map<string, number>(
  OCR_DOCUMENT_PRIORITY_TIERS.flatMap((keys, tier) => keys.map((key) => [key, tier] as const))
)
const DEFAULT_KYC_OCR_PRIORITY = OCR_DOCUMENT_PRIORITY_TIERS.length
const OPERATIONAL_AUDIT_OCR_PRIORITY = DEFAULT_KYC_OCR_PRIORITY + 1

export function getOcrDocumentPriority(doc: Pick<CAReviewDocument, 'key'>): number {
  const mapped = OCR_KEY_PRIORITY.get(doc.key)
  if (mapped !== undefined) return mapped
  const checklistItem = getNgoChecklistItem(doc.key)
  if (checklistItem?.track === 'operational_audit') return OPERATIONAL_AUDIT_OCR_PRIORITY
  return DEFAULT_KYC_OCR_PRIORITY
}

async function ocrDocument(doc: CAReviewDocument): Promise<CAReviewDocument> {
  try {
    const ocr_fields = await extractVisibleKycFields({
      label: doc.label,
      fileName: doc.file_name,
      fileUrl: doc.file_url,
    })
    return { ...doc, ocr_fields, ocr_status: 'completed' }
  } catch (error) {
    if (isGeminiOcrUnavailable(error)) throw error
    console.error(`OCR failed for ${doc.file_url}:`, error)
    return { ...doc, ocr_fields: [], ocr_status: 'failed' }
  }
}

// OCR can take a long time, so merge into the latest profile_data instead of the copy read before it.
async function saveOcrResults(
  userId: number,
  profileKey: string,
  cache: Record<string, unknown>,
  ocrExpiries: Record<string, unknown> | null
) {
  const { data: latest, error: readError } = await supabase
    .from('users')
    .select('profile_data')
    .eq('id', userId)
    .maybeSingle()
  if (readError || !latest) {
    console.error('Failed to reload profile before caching OCR results:', readError)
    return
  }

  const profileData = parseJsonObject(latest.profile_data)
  const verificationDocuments = parseJsonObject(profileData.verification_documents)
  const typeBlock = parseJsonObject(verificationDocuments[profileKey])
  const { error } = await supabase
    .from('users')
    .update({
      profile_data: {
        ...profileData,
        verification_documents: {
          ...verificationDocuments,
          [profileKey]: {
            ...typeBlock,
            ocr_cache: { ...parseJsonObject(typeBlock.ocr_cache), ...cache },
            ...(ocrExpiries ? { ocr_expiries: { ...parseJsonObject(typeBlock.ocr_expiries), ...ocrExpiries } } : {}),
          },
        },
      },
    })
    .eq('id', userId)
  if (error) console.error('Failed to cache OCR results:', error)
}

async function applyOcr(type: CAQueueType, row: VerificationQueueRow, item: CAQueueItem) {
  const user = unwrapUser(row.users)
  const profileData = parseJsonObject(user.profile_data)
  const profileKey = TYPE_CONFIG[type].profileKey
  const verificationDocuments = parseJsonObject(profileData.verification_documents)
  const typeBlock = parseJsonObject(verificationDocuments[profileKey])
  const cache = parseJsonObject(typeBlock.ocr_cache)

  const results: CAReviewDocument[] = new Array(item.documents.length)
  const uncachedCandidates: Array<{
    doc: CAReviewDocument
    index: number
    cacheKey: string
    priority: number
    pending: boolean
  }> = []
  let cacheChanged = false
  let serviceDown = false
  let quotaDown = false
  let overLimit = false
  const missingKey = !process.env.GEMINI_API_KEY

  for (const [index, doc] of item.documents.entries()) {
    const cacheKey = `${doc.file_url}::gemini-verbatim-v9`
    const cached = parseJsonObject(cache[cacheKey])
    if (Array.isArray(cached.fields) && cached.fields.length > 0) {
      const normalizedFields = cached.fields
        .map((entry) => {
          if (!entry || typeof entry !== 'object') return null
          const field = entry as Record<string, unknown>
          const label = canonicalizeOcrLabel(field.label)
          const value = typeof field.value === 'string' ? field.value.trim() : ''
          return label && value ? { label, value } : null
        })
        .filter((field): field is { label: string; value: string } => field !== null)
      results[index] = {
        ...doc,
        ocr_fields: normalizedFields,
        ocr_status: normalizedFields.length > 0 ? 'completed' : 'skipped',
      }
      continue
    }

    if (missingKey || !isTrustedDocumentUrl(doc.file_url)) {
      results[index] = { ...doc, ocr_status: 'skipped' }
      continue
    }

    uncachedCandidates.push({
      doc,
      index,
      cacheKey,
      priority: getOcrDocumentPriority(doc),
      pending: isPendingUpload(doc),
    })
  }

  uncachedCandidates.sort(
    (a, b) => a.priority - b.priority || Number(b.pending) - Number(a.pending) || a.index - b.index
  )

  let nonMemberOcrCount = 0
  for (const candidate of uncachedCandidates) {
    const { doc, index, cacheKey } = candidate
    const isMemberKycDoc = type === 'ngos' && isNgoMemberDocumentKey(doc.key)
    if (!isMemberKycDoc) {
      if (nonMemberOcrCount >= MAX_OCR_DOCS) {
        overLimit = true
        results[index] = { ...doc, ocr_fields: [], ocr_status: 'skipped' }
        continue
      }
      nonMemberOcrCount += 1
    }

    if (serviceDown) {
      results[index] = { ...doc, ocr_status: 'skipped' }
      continue
    }

    try {
      const ocrDoc = await ocrDocument(doc)
      results[index] = ocrDoc
      if (ocrDoc.ocr_status === 'completed' && ocrDoc.ocr_fields.length > 0) {
        cache[cacheKey] = { fields: ocrDoc.ocr_fields, at: new Date().toISOString() }
        cacheChanged = true
      }
    } catch (error) {
      serviceDown = isGeminiOcrUnavailable(error)
      quotaDown = isGeminiQuotaUnavailable(error)
      console.error(`OCR failed for ${doc.file_url}:`, error)
      results[index] = { ...doc, ocr_fields: [], ocr_status: serviceDown ? 'skipped' : 'failed' }
    }
  }

  const nextDocs = results

  const ocrExpiries = type === 'ngos' ? ngoOcrExpiries(nextDocs) : {}
  const nextOcrExpiries = { ...parseJsonObject(typeBlock.ocr_expiries), ...ocrExpiries }
  const expiriesChanged =
    type === 'ngos' && JSON.stringify(parseJsonObject(typeBlock.ocr_expiries)) !== JSON.stringify(nextOcrExpiries)
  const nextTypeBlock = {
    ...typeBlock,
    ocr_cache: cache,
    ...(type === 'ngos' ? { ocr_expiries: nextOcrExpiries } : {}),
  }

  if ((cacheChanged || expiriesChanged) && user.id) {
    await saveOcrResults(user.id, profileKey, cache, type === 'ngos' ? ocrExpiries : null)
  }

  const ocrError = missingKey
    ? 'Document reading is not configured.'
    : serviceDown
      ? quotaDown
        ? 'Gemini OCR quota is exhausted. Wait a minute or enable billing, then reopen this review.'
        : 'Document reading is unavailable right now. Open the files and compare them manually.'
      : nextDocs.some((doc) => doc.ocr_status === 'failed')
        ? 'Some documents could not be read. Open them and compare manually.'
        : overLimit
          ? `Only the first ${MAX_OCR_DOCS} documents were read automatically. Open the rest and compare manually.`
          : ''

  const withDocs = {
    ...item,
    documents: nextDocs,
    documents_total: nextDocs.length,
    field_comparisons: buildCrossDocumentComparisons(type, nextDocs, item),
    ocr_error: ocrError,
  }

  if (type !== 'ngos') return withDocs
  const overlaid = applyNgoExpiryOverlay(withDocs, nextDocs, parseJsonObject(nextTypeBlock.ocr_expiries))
  return {
    ...overlaid,
    checklist_review: evaluateNgoChecklistReview({
      item: overlaid,
      documents: nextDocs,
      comparisons: overlaid.field_comparisons,
      operationalAuditDocuments: parseJsonObject(typeBlock.operational_audit_documents),
      operationalAuditStatus:
        typeof typeBlock.operational_audit_status === 'string'
          ? typeBlock.operational_audit_status
          : undefined,
    }),
  }
}

export async function getCAReview(type: CAQueueType, id: number) {
  const { table } = TYPE_CONFIG[type]
  const { data, error } = await supabase.from(table).select(selectColumns(type)).eq('id', id).single()

  if (error || !data) {
    throw new CAReviewError('Verification record not found', 404)
  }
  const row = data as unknown as VerificationQueueRow
  return sanitizeCaReviewItem(await applyOcr(type, row, mapQueueItem(type, row)))
}
