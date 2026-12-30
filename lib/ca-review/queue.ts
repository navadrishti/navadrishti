import 'server-only'

import { supabase } from '@/lib/db'
import {
  buildNgoLocationDisplay,
  getCaComplianceTags,
  getDocumentExpiries,
  visibleCaBadgeNumber,
} from '@/lib/auth'
import type { CAQueueType } from '@/lib/ca-review-types'
import {
  inferNgoApplicabilityFlags,
  normalizeNgoEntityType,
  sanitizeNgoOperationalApplicabilityFlags,
  type NgoApplicabilityFlags,
} from '@/lib/ngo-verification/checklist'
import { normalizeNgoMembers, type NgoMemberRecord } from '@/lib/ngo-verification/members'
import { parseJsonObject } from '@/lib/utils'
import { buildCrossDocumentComparisons } from './cross-field-comparisons'
import { extractDocuments } from './documents'
import { evaluateNgoChecklistReview } from './ngo-checklist-review'
import { applyNgoExpiryOverlay } from './ngo-compliance'
import { effectiveCaQueueStatus, hasLiveVerificationPack, sanitizeCaReviewItem } from './pack-visibility'
import {
  selectColumns,
  TYPE_CONFIG,
  unwrapUser,
  type CAQueueItem,
  type VerificationQueueRow,
} from './queue-config'

function nonEmptyValues(value: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(parseJsonObject(value)).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string' && entry[1].trim().length > 0
    )
  )
}

function resolveNgoRegisteredAddress(
  profileData: Record<string, unknown>,
  user: Record<string, unknown>,
  entered: Record<string, unknown>,
  stagedDetails: Record<string, string>
): string {
  const direct =
    stagedDetails.registered_address ||
    (typeof entered.registered_address === 'string' ? entered.registered_address.trim() : '') ||
    (typeof profileData.registered_address === 'string' ? profileData.registered_address.trim() : '')
  if (direct) return direct

  const headquarters = parseJsonObject(profileData.ngo_headquarters)
  const hasHqFields = [
    headquarters.address_line,
    headquarters.city,
    headquarters.state,
    headquarters.pincode,
    user.city,
    user.state_province,
    user.pincode,
  ].some((part) => typeof part === 'string' && part.trim().length > 0)

  if (hasHqFields) {
    const formatted = buildNgoLocationDisplay({
      address_line: typeof headquarters.address_line === 'string' ? headquarters.address_line : '',
      city: String(headquarters.city || user.city || ''),
      state: String(headquarters.state || user.state_province || ''),
      pincode: String(headquarters.pincode || user.pincode || ''),
      country: String(headquarters.country || user.country || 'India'),
    })
    if (formatted) return formatted
  }

  return typeof user.location === 'string' ? user.location.trim() : ''
}

function resolveNgoApplicabilityFlags(
  profileData: Record<string, unknown>,
  typeBlock: Record<string, unknown>,
  entered: Record<string, unknown>,
  reverifying: boolean,
  registrationType: string
): NgoApplicabilityFlags {
  const baseEntered = parseJsonObject(typeBlock.entered_fields)
  const stagedEntered = reverifying ? parseJsonObject(typeBlock.reverification_entered_fields) : {}
  const mergedFlags = {
    ...parseJsonObject(baseEntered.applicability_flags),
    ...parseJsonObject(stagedEntered.applicability_flags),
  }
  const inferred = inferNgoApplicabilityFlags(profileData, {
    ...entered,
    ...(Object.keys(mergedFlags).length > 0 ? { applicability_flags: mergedFlags } : {}),
  })
  if (normalizeNgoEntityType(registrationType) === 'Section 8') {
    inferred.hasCharityFilings = false
  }
  return inferred
}

function resolveNgoMembers(
  typeBlock: Record<string, unknown>,
  reverifying: boolean
): NgoMemberRecord[] {
  const baseEntered = parseJsonObject(typeBlock.entered_fields)
  const stagedEntered = reverifying ? parseJsonObject(typeBlock.reverification_entered_fields) : {}
  const stagedMembers = normalizeNgoMembers(stagedEntered.members)
  return stagedMembers.length > 0 ? stagedMembers : normalizeNgoMembers(baseEntered.members)
}

export function mapQueueItem(type: CAQueueType, row: VerificationQueueRow): CAQueueItem {
  const user = unwrapUser(row.users)
  const profileData = parseJsonObject(user.profile_data)
  const profileKey = TYPE_CONFIG[type].profileKey
  const typeBlock = parseJsonObject(parseJsonObject(profileData.verification_documents)[profileKey])
  const verificationStatus = effectiveCaQueueStatus(row.verification_status, user.verification_status)
  const livePack = hasLiveVerificationPack(verificationStatus)
  const stagedDocs = livePack ? parseJsonObject(typeBlock.reverification_documents) : {}
  const reverifying =
    livePack && (Boolean(profileData.reverification_pending) || Object.keys(stagedDocs).length > 0)
  const staged = reverifying ? nonEmptyValues(typeBlock.reverification_entered_fields) : {}
  const stagedDetails = reverifying ? nonEmptyValues(typeBlock.reverification_details) : {}
  const entered = livePack ? { ...parseJsonObject(typeBlock.entered_fields), ...staged } : {}
  const documents = livePack ? extractDocuments(profileData, profileKey, `${type}-${row.id}`) : []

  const submittedAt = typeBlock.submitted_at || row.updated_at || row.created_at
  const documentExpiries = livePack && type === 'ngos' ? getDocumentExpiries(profileData) : null
  const base = {
    id: row.id,
    user_id: row.user_id,
    email: user.email || '',
    phone: user.phone || '',
    verification_status: verificationStatus,
    ca_badge_number: visibleCaBadgeNumber(verificationStatus, profileData),
    submitted_at: submittedAt,
    documents,
    documents_total: documents.length,
    ocr_error: '',
    reverification_pending: reverifying,
  }

  const mapped =
    type === 'individuals'
      ? {
          ...base,
          name: user.name || '',
          aadhaar: livePack ? row.aadhaar_number || entered.aadhaar || '' : '',
          pan: livePack ? row.pan_number || entered.pan || '' : '',
        }
      : type === 'companies'
        ? {
            ...base,
            company_name: livePack
              ? stagedDetails.company_name || row.company_name || user.name || ''
              : row.company_name || user.name || '',
            business_description: profileData.business_description || user.work_experience || user.industry || '',
            gst: livePack ? staged.gst || row.gst_number || entered.gst || '' : '',
            pan: livePack ? entered.pan || '' : '',
            cin: livePack ? entered.cin || '' : '',
          }
        : {
            ...base,
            ngo_name: livePack
              ? stagedDetails.ngo_name || row.ngo_name || user.name || ''
              : row.ngo_name || user.name || '',
            ngo_description: profileData.ngo_description || user.work_experience || '',
            registration_number: livePack
              ? staged.registration_number || row.registration_number || entered.registration_number || ''
              : '',
            fcra_number: livePack ? staged.fcra_number || row.fcra_number || entered.fcra_number || '' : '',
            fcra_expiry: livePack
              ? staged.fcra_expiry ||
                entered.fcra_expiry ||
                profileData.fcra_expiry_date ||
                documentExpiries?.fcra?.valid_until ||
                ''
              : '',
            pan: livePack ? entered.pan || '' : '',
            twelve_a: livePack ? staged.twelve_a || profileData.twelve_a_number || entered.twelve_a || '' : '',
            twelve_a_expiry: livePack
              ? staged.twelve_a_expiry || entered.twelve_a_expiry || documentExpiries?.twelve_a?.valid_until || ''
              : '',
            eighty_g: livePack ? staged.eighty_g || profileData.eighty_g_number || entered.eighty_g || '' : '',
            eighty_g_expiry: livePack
              ? staged.eighty_g_expiry || entered.eighty_g_expiry || documentExpiries?.eighty_g?.valid_until || ''
              : '',
            csr1: livePack ? staged.csr1 || profileData.csr1_registration_number || entered.csr1 || '' : '',
            csr1_expiry: livePack
              ? staged.csr1_expiry || entered.csr1_expiry || documentExpiries?.csr1?.valid_until || ''
              : '',
            registration_type: livePack
              ? stagedDetails.registration_type ||
                staged.registration_type ||
                row.registration_type ||
                entered.registration_type ||
                ''
              : '',
            cin: livePack ? String(entered.cin || '') : '',
            section8_licence: livePack ? String(entered.section8_licence || '') : '',
            tan: livePack ? String(entered.tan || '') : '',
            darpan_id: livePack ? String(staged.darpan_id || entered.darpan_id || profileData.darpan_id || '') : '',
            gst: livePack ? String(entered.gst || '') : '',
            registration_date: livePack
              ? String(
                  stagedDetails.registration_date ||
                    entered.registration_date ||
                    profileData.registration_date ||
                    ''
                )
              : '',
            registered_address: livePack
              ? resolveNgoRegisteredAddress(profileData, user, entered, stagedDetails)
              : '',
            applicability_flags: livePack
              ? resolveNgoApplicabilityFlags(
                  profileData,
                  typeBlock,
                  entered,
                  reverifying,
                  String(
                    stagedDetails.registration_type ||
                      staged.registration_type ||
                      row.registration_type ||
                      entered.registration_type ||
                      ''
                  )
                )
              : {},
            operational_audit_applicability_flags: livePack
              ? sanitizeNgoOperationalApplicabilityFlags(typeBlock.operational_audit_applicability_flags)
              : {},
            members: livePack ? resolveNgoMembers(typeBlock, reverifying) : [],
            allotted_compliance_tags: livePack
              ? getCaComplianceTags(profileData, user.verification_status || row.verification_status)
              : [],
          }

  if (type === 'ngos') {
    const overlaid = livePack
      ? applyNgoExpiryOverlay(mapped, documents, parseJsonObject(typeBlock.ocr_expiries))
      : { ...mapped, field_comparisons: [] }
    const next = livePack
      ? {
          ...overlaid,
          checklist_review: evaluateNgoChecklistReview({
            item: overlaid,
            documents,
            comparisons: overlaid.field_comparisons,
            operationalAuditDocuments: parseJsonObject(typeBlock.operational_audit_documents),
            operationalAuditStatus:
              typeof typeBlock.operational_audit_status === 'string'
                ? typeBlock.operational_audit_status
                : undefined,
          }),
        }
      : overlaid
    return sanitizeCaReviewItem(next)
  }

  return sanitizeCaReviewItem({
    ...mapped,
    field_comparisons: buildCrossDocumentComparisons(type, documents, mapped),
  })
}

function isPendingQueueStatus(status: string) {
  return status === 'pending' || status === 'unverified'
}

async function appendPendingReverifications(
  type: CAQueueType,
  mapped: ReturnType<typeof mapQueueItem>[]
) {
  const { table } = TYPE_CONFIG[type]
  const { data: verifiedRows, error: verifiedError } = await supabase
    .from(table)
    .select(selectColumns(type))
    .eq('verification_status', 'verified')
    .order('updated_at', { ascending: false })
    .limit(200)
  if (verifiedError) {
    console.error('CA queue query failed for reverifications:', verifiedError)
    return mapped
  }

  const pending = ((verifiedRows || []) as unknown as VerificationQueueRow[])
    .map((row) => mapQueueItem(type, row))
    .filter((item) => Boolean(item.reverification_pending))
  const seen = new Set(mapped.map((item) => item.id))
  const next = [...mapped]
  for (const item of pending) {
    if (!seen.has(item.id)) next.push(item)
  }
  return next
}

export async function listCAQueue(type: CAQueueType, status: string) {
  const { table } = TYPE_CONFIG[type]
  let query = supabase.from(table).select(selectColumns(type)).order('updated_at', { ascending: false }).limit(100)
  if (status === 'verified') query = query.eq('verification_status', 'verified')
  else if (isPendingQueueStatus(status)) query = query.eq('verification_status', 'pending')

  const { data, error } = await query

  if (error) {
    console.error('CA queue query failed:', error)
    throw error
  }

  const mapped = ((data || []) as unknown as VerificationQueueRow[]).map((row) => mapQueueItem(type, row))
  if (isPendingQueueStatus(status)) {
    return appendPendingReverifications(
      type,
      mapped.filter(
        (item) =>
          String(item.verification_status).toLowerCase() === 'pending' || Boolean(item.reverification_pending)
      )
    )
  }
  return mapped
}
