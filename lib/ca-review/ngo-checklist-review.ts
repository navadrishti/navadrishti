import { certificateExpiryCopy } from '@/lib/auth'
import type {
  CAFieldComparison,
  CAReviewDocument,
  NgoChecklistItemStatus,
  NgoChecklistReviewItem,
  NgoChecklistReviewResult,
  NgoChecklistReviewSummary,
  NgoMemberDocumentReviewItem,
  NgoReviewFlag,
  NgoReviewFlagCode,
} from '@/lib/ca-review-types'
import {
  NGO_CORE_OCR_DOC_KEY_SET,
  getNgoChecklistForEntity,
  getNgoChecklistItem,
  normalizeNgoEntityType,
  type NgoApplicabilityFlags,
  type NgoChecklistItemSpec,
  type NgoConditionKey,
  type NgoEntityType,
} from '@/lib/ngo-verification/checklist'
import {
  NGO_MEMBER_AADHAAR_RE,
  NGO_MEMBER_PAN_RE,
  getMinimumNgoMemberCount,
  getNgoMemberDocumentLabel,
  isNgoMemberDocumentKey,
  ngoMemberDocumentKey,
  normalizeNgoMembers,
  parseNgoMemberDocumentKey,
} from '@/lib/ngo-verification/members'
import {
  NGO_NON_SECTION8_CIN_CHECK_KEYS,
  buildCrossDocumentComparisons,
  pickDocField,
} from './cross-field-comparisons'

export type EvaluateNgoChecklistReviewInput = {
  item: Record<string, unknown>
  documents: CAReviewDocument[]
  comparisons?: CAFieldComparison[]
  operationalAuditDocuments?: Record<string, unknown>
  operationalAuditStatus?: string
  documentStatuses?: Record<string, string>
}

const VALID_PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/
const VALID_TAN_RE = /^[A-Z]{4}[0-9]{5}[A-Z]$/
const VALID_GST_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
const VALID_CIN_RE = /^[LU][0-9]{5}[A-Z]{2}[0-9]{4}[A-Z]{3}[0-9]{6}$/

const ID_FORMAT_CHECKS: ReadonlyArray<{
  field: string
  itemKey: string
  itemField: string
  pattern: RegExp
  message: string
  section8Only?: boolean
}> = [
  {
    field: 'PAN Number',
    itemKey: 'ngoPanCard',
    itemField: 'pan',
    pattern: VALID_PAN_RE,
    message: 'Entered PAN number format appears invalid.',
  },
  {
    field: 'TAN Number',
    itemKey: 'ngoTanDocument',
    itemField: 'tan',
    pattern: VALID_TAN_RE,
    message: 'Entered TAN number format appears invalid.',
  },
  {
    field: 'GSTIN',
    itemKey: 'ngoGstRegistrationReturns',
    itemField: 'gst',
    pattern: VALID_GST_RE,
    message: 'Entered GSTIN format appears invalid.',
  },
  {
    field: 'CIN',
    itemKey: 'ngoSection8IncorporationCertificate',
    itemField: 'cin',
    pattern: VALID_CIN_RE,
    message: 'Entered CIN format appears invalid.',
    section8Only: true,
  },
]

const CERTIFICATE_CHECKS: ReadonlyArray<{
  itemKey: string
  label: string
  expiryField: string
  numberField: string
  conditionKey: NgoConditionKey
}> = [
  {
    itemKey: 'ngoTwelveACertificate',
    label: '12A Certificate',
    expiryField: 'twelve_a_expiry',
    numberField: 'twelve_a',
    conditionKey: 'has12AB',
  },
  {
    itemKey: 'ngoEightyGCertificate',
    label: '80G Certificate',
    expiryField: 'eighty_g_expiry',
    numberField: 'eighty_g',
    conditionKey: 'has80G',
  },
  {
    itemKey: 'ngoCsr1Certificate',
    label: 'CSR-1 Certificate',
    expiryField: 'csr1_expiry',
    numberField: 'csr1',
    conditionKey: 'hasCsrFunding',
  },
  {
    itemKey: 'ngoFcraPhoto',
    label: 'FCRA Registration Document',
    expiryField: 'fcra_expiry',
    numberField: 'fcra_number',
    conditionKey: 'hasForeignContribution',
  },
]

const CONDITION_INPUT_FIELD: Partial<Record<NgoConditionKey, string>> = {
  hasTan: 'tan',
  has12AB: 'twelve_a',
  has80G: 'eighty_g',
  hasDarpan: 'darpan_id',
  hasCsrFunding: 'csr1',
  hasGst: 'gst',
  hasForeignContribution: 'fcra_number',
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

function hasText(value: unknown): boolean {
  return typeof value === 'string' && value.trim().length > 0
}

function isPendingReupload(doc: CAReviewDocument): boolean {
  return doc.id.includes('-reverify-') || doc.id.includes('-pending-compliance-')
}

function indexDocumentsByKey(documents: CAReviewDocument[]): Map<string, CAReviewDocument> {
  const map = new Map<string, CAReviewDocument>()
  for (const doc of documents) {
    const existing = map.get(doc.key)
    if (!existing || isPendingReupload(doc)) {
      map.set(doc.key, doc)
    }
  }
  return map
}

function findMatchingDocument(
  spec: NgoChecklistItemSpec,
  docsByKey: Map<string, CAReviewDocument>
): { matchedKey: string; doc: CAReviewDocument } | null {
  const exact = docsByKey.get(spec.key)
  if (exact) return { matchedKey: spec.key, doc: exact }
  for (const alias of spec.legacyAliases || []) {
    const aliased = docsByKey.get(alias)
    if (aliased) return { matchedKey: alias, doc: aliased }
  }
  return null
}

function resolveCombinedFlags(
  entityType: NgoEntityType | null,
  item: Record<string, unknown>
): NgoApplicabilityFlags {
  const merged: NgoApplicabilityFlags = {
    ...(asObject(item.applicability_flags) as NgoApplicabilityFlags),
    ...(asObject(item.operational_audit_applicability_flags) as NgoApplicabilityFlags),
  }
  if (entityType === 'Section 8') {
    merged.hasCharityFilings = false
  }
  return merged
}

function isConditionApplicable(
  spec: NgoChecklistItemSpec,
  flags: NgoApplicabilityFlags,
  item: Record<string, unknown>,
  hasUploadedDoc: boolean
): boolean {
  if (spec.tier !== 'conditional') return true
  if (hasUploadedDoc) return true
  if (!spec.conditionKey) return false
  if (flags[spec.conditionKey] === true) return true
  const inputField = CONDITION_INPUT_FIELD[spec.conditionKey]
  if (inputField && hasText(item[inputField])) return true
  return false
}

function deriveUploadedStatus(options: {
  spec: NgoChecklistItemSpec
  doc?: CAReviewDocument
  verificationStatus: string
  reverificationPending: boolean
  operationalAuditStatus: string
  documentStatuses?: Record<string, string>
}): NgoChecklistItemStatus {
  const { spec, doc, verificationStatus, reverificationPending, operationalAuditStatus, documentStatuses } = options
  const explicit = String(documentStatuses?.[spec.key] || '').trim().toLowerCase()
  if (
    explicit === 'verified' ||
    explicit === 'rejected' ||
    explicit === 'pending' ||
    explicit === 'submitted'
  ) {
    return explicit
  }

  if (verificationStatus === 'rejected') return 'rejected'
  if (verificationStatus === 'verified') {
    if (reverificationPending && doc && isPendingReupload(doc)) return 'pending'
    if (spec.track === 'operational_audit' && operationalAuditStatus === 'submitted') return 'submitted'
    return 'verified'
  }
  if (verificationStatus === 'pending') return 'pending'
  return 'submitted'
}

function summarizeItems(items: NgoChecklistReviewItem[]): NgoChecklistReviewSummary {
  return {
    total: items.length,
    required: items.filter((entry) => entry.required).length,
    submitted: items.filter((entry) => entry.status === 'submitted').length,
    pending: items.filter((entry) => entry.status === 'pending').length,
    verified: items.filter((entry) => entry.status === 'verified').length,
    rejected: items.filter((entry) => entry.status === 'rejected').length,
    missing: items.filter((entry) => entry.status === 'missing').length,
    notApplicable: items.filter((entry) => entry.status === 'not_applicable').length,
  }
}

function addItemFlag(
  reviewItem: Pick<NgoChecklistReviewItem, 'flags' | 'note' | 'notes' | 'status'>,
  code: NgoReviewFlagCode,
  note?: string
) {
  if (!reviewItem.flags.includes(code)) {
    reviewItem.flags.push(code)
  }
  if (note) {
    if (!reviewItem.note) reviewItem.note = note
    if (!reviewItem.notes) reviewItem.notes = []
    if (!reviewItem.notes.includes(note)) reviewItem.notes.push(note)
  }
  if (
    reviewItem.status === 'pending' &&
    (code === 'field_mismatch' || code === 'entity_mismatch')
  ) {
    reviewItem.status = 'submitted'
  }
}

function pushUniqueFlag(flags: NgoReviewFlag[], flag: NgoReviewFlag) {
  const duplicate = flags.some(
    (entry) =>
      entry.code === flag.code &&
      entry.track === flag.track &&
      entry.itemKey === flag.itemKey &&
      entry.field === flag.field &&
      entry.documentKey === flag.documentKey &&
      entry.message === flag.message
  )
  if (!duplicate) flags.push(flag)
}

export function evaluateNgoChecklistReview(
  input: EvaluateNgoChecklistReviewInput
): NgoChecklistReviewResult {
  const { item, documents } = input
  const entityType = normalizeNgoEntityType(item.registration_type)
  const comparisons =
    input.comparisons || buildCrossDocumentComparisons('ngos', documents, item)
  const docsByKey = indexDocumentsByKey(documents)
  const rawOperationalDocs = asObject(input.operationalAuditDocuments)
  const flags = resolveCombinedFlags(entityType, item)

  const verificationStatus = String(item.verification_status || '').trim().toLowerCase()
  const reverificationPending = Boolean(item.reverification_pending)
  const operationalAuditStatus = String(input.operationalAuditStatus || '').trim().toLowerCase()

  const reviewFlags: NgoReviewFlag[] = []
  const checklistSpecs = entityType ? getNgoChecklistForEntity(entityType) : []
  const hasAnyOperationalDoc = checklistSpecs.some(
    (spec) =>
      spec.track === 'operational_audit' &&
      (Boolean(findMatchingDocument(spec, docsByKey)) || hasText(rawOperationalDocs[spec.key]))
  )

  const matchedUploadKeys = new Set<string>()
  const reviewItems: NgoChecklistReviewItem[] = []
  const itemByKey = new Map<string, NgoChecklistReviewItem>()

  for (const spec of checklistSpecs) {
    const matched = findMatchingDocument(spec, docsByKey)
    const rawOpUrl =
      spec.track === 'operational_audit' && typeof rawOperationalDocs[spec.key] === 'string'
        ? String(rawOperationalDocs[spec.key]).trim()
        : ''
    const hasUploadedDoc = Boolean(matched || rawOpUrl)
    if (matched) matchedUploadKeys.add(matched.matchedKey)

    const applicable = isConditionApplicable(spec, flags, item, hasUploadedDoc)
    const required = applicable && (spec.tier === 'mandatory' || spec.tier === 'conditional')

    let status: NgoChecklistItemStatus
    if (!applicable) {
      status = 'not_applicable'
    } else if (!hasUploadedDoc) {
      status = 'missing'
    } else {
      status = deriveUploadedStatus({
        spec,
        doc: matched?.doc,
        verificationStatus,
        reverificationPending,
        operationalAuditStatus,
        documentStatuses: input.documentStatuses,
      })
    }

    const reviewItem: NgoChecklistReviewItem = {
      key: spec.key,
      label: spec.label,
      description: spec.description,
      crossVerificationProcedure: spec.crossVerificationProcedure,
      track: spec.track,
      tier: spec.tier,
      entitySpecific: spec.entitySpecific,
      conditionKey: spec.conditionKey,
      applicable,
      required,
      status,
      ...(matched ? { matchedDocumentKey: matched.matchedKey, document: matched.doc } : {}),
      flags: [],
    }

    if (status === 'missing') {
      const shouldFlagMissing =
        spec.track === 'kyc' ||
        spec.tier === 'conditional' ||
        operationalAuditStatus === 'submitted' ||
        hasAnyOperationalDoc

      if (shouldFlagMissing) {
        const message = `Missing required ${entityType || 'NGO'} document: ${spec.label}.`
        addItemFlag(reviewItem, 'missing_required', message)
        pushUniqueFlag(reviewFlags, {
          code: 'missing_required',
          track: spec.track,
          severity: spec.track === 'kyc' ? 'error' : 'warning',
          message,
          itemKey: spec.key,
          label: spec.label,
        })
      }
    }

    reviewItems.push(reviewItem)
    itemByKey.set(spec.key, reviewItem)
  }

  // Flag missing or unrecognized registration type and mismatched-entity uploads.
  if (!entityType) {
    pushUniqueFlag(reviewFlags, {
      code: 'entity_mismatch',
      track: 'kyc',
      severity: 'error',
      message: 'NGO registration type is missing or unrecognized (expected Trust, Society, or Section 8).',
      field: 'Entity Type',
    })
  }

  const mismatchedEntityDocuments: CAReviewDocument[] = []
  for (const doc of documents) {
    if (matchedUploadKeys.has(doc.key) || isNgoMemberDocumentKey(doc.key)) continue
    const spec = getNgoChecklistItem(doc.key)
    if (spec && entityType && !spec.entities.includes(entityType)) {
      mismatchedEntityDocuments.push(doc)
      pushUniqueFlag(reviewFlags, {
        code: 'entity_mismatch',
        track: spec.track,
        severity: 'error',
        message: `${doc.label} applies to ${spec.entities.join(' / ')} entities, not ${entityType}.`,
        documentKey: doc.key,
        label: doc.label,
      })
    }
  }

  // Build member KYC review items before cross-field and OCR checks so member rows carry badges/notes.
  const memberKycItems: NgoMemberDocumentReviewItem[] = []
  const hasMembersField = Array.isArray(item.members)
  const hasMemberDocs = documents.some((doc) => isNgoMemberDocumentKey(doc.key))
  if (hasMembersField || hasMemberDocs) {
    const members = normalizeNgoMembers(item.members)
    if (entityType) {
      const minMembers = getMinimumNgoMemberCount(entityType)
      if (members.length < minMembers) {
        pushUniqueFlag(reviewFlags, {
          code: 'missing_required',
          track: 'kyc',
          severity: 'error',
          message: `Minimum ${minMembers} member${minMembers === 1 ? '' : 's'} required for ${entityType}; only ${members.length} submitted.`,
          field: 'Members',
        })
      }
    }

    const seenMemberKeys = new Set<string>()
    for (let index = 0; index < members.length; index++) {
      const member = members[index]
      const memberLabel = member.name || `Member ${index + 1}`

      for (const kind of ['pan', 'aadhaar'] as const) {
        const docKey = ngoMemberDocumentKey(member.id, kind)
        seenMemberKeys.add(docKey)
        const doc = docsByKey.get(docKey)
        const status: NgoChecklistItemStatus = doc
          ? deriveUploadedStatus({
              spec: { key: docKey, track: 'kyc' } as NgoChecklistItemSpec,
              doc,
              verificationStatus,
              reverificationPending,
              operationalAuditStatus,
              documentStatuses: input.documentStatuses,
            })
          : 'missing'

        const memberReviewItem: NgoMemberDocumentReviewItem = {
          key: docKey,
          memberId: member.id,
          memberName: memberLabel,
          ...(member.designation ? { memberDesignation: member.designation } : {}),
          kind,
          label: kind === 'pan' ? 'PAN Card' : 'Aadhaar Card',
          crossVerificationProcedure:
            kind === 'pan'
              ? 'Match member name and PAN number with PAN card'
              : 'Match member name and Aadhaar number with Aadhaar card',
          status,
          ...(doc ? { document: doc } : {}),
          flags: [],
        }

        if (!doc) {
          const label = getNgoMemberDocumentLabel(memberLabel, kind)
          const message = `Missing required member document: ${label}.`
          addItemFlag(memberReviewItem, 'missing_required', message)
          pushUniqueFlag(reviewFlags, {
            code: 'missing_required',
            track: 'kyc',
            severity: 'error',
            message,
            documentKey: docKey,
            label,
          })
        }

        if (kind === 'pan' && member.pan && !NGO_MEMBER_PAN_RE.test(member.pan)) {
          const message = `Entered PAN number format appears invalid for ${memberLabel}.`
          addItemFlag(memberReviewItem, 'expired_or_invalid', message)
          pushUniqueFlag(reviewFlags, {
            code: 'expired_or_invalid',
            track: 'kyc',
            severity: 'warning',
            message,
            field: `${memberLabel} — PAN Number`,
          })
        }

        if (kind === 'aadhaar' && member.aadhaar && !NGO_MEMBER_AADHAAR_RE.test(member.aadhaar)) {
          const message = `Entered Aadhaar number format appears invalid for ${memberLabel}.`
          addItemFlag(memberReviewItem, 'expired_or_invalid', message)
          pushUniqueFlag(reviewFlags, {
            code: 'expired_or_invalid',
            track: 'kyc',
            severity: 'warning',
            message,
            field: `${memberLabel} — Aadhaar Number`,
          })
        }

        memberKycItems.push(memberReviewItem)
      }
    }

    for (const doc of documents) {
      if (seenMemberKeys.has(doc.key)) continue
      const parsed = parseNgoMemberDocumentKey(doc.key)
      if (!parsed) continue
      const inferredName =
        doc.member_name?.trim() ||
        doc.label.replace(/\s+—\s+(PAN Card|Aadhaar Card)(\s*\(updated\))?$/i, '').trim() ||
        'Member'
      memberKycItems.push({
        key: doc.key,
        memberId: doc.member_id || parsed.memberId,
        memberName: inferredName,
        ...(doc.member_designation?.trim() ? { memberDesignation: doc.member_designation.trim() } : {}),
        kind: parsed.kind,
        label: parsed.kind === 'pan' ? 'PAN Card' : 'Aadhaar Card',
        crossVerificationProcedure:
          parsed.kind === 'pan'
            ? 'Match member name and PAN number with PAN card'
            : 'Match member name and Aadhaar number with Aadhaar card',
        status: deriveUploadedStatus({
          spec: { key: doc.key, track: 'kyc' } as NgoChecklistItemSpec,
          doc,
          verificationStatus,
          reverificationPending,
          operationalAuditStatus,
          documentStatuses: input.documentStatuses,
        }),
        document: doc,
        flags: [],
      })
    }
  }

  // Evaluate cross-document comparisons (field mismatches and entity type mismatches).
  for (const comparison of comparisons) {
    if (comparison.status !== 'mismatch') continue

    if (comparison.field === 'Entity Type') {
      for (const source of comparison.sources) {
        if (!source.deviation || source.origin !== 'document') continue
        const matchingItem = reviewItems.find((entry) => entry.document?.label === source.document)
        const message = `${source.document} does not match selected entity type ${entityType || 'selection'}.`
        if (matchingItem) addItemFlag(matchingItem, 'entity_mismatch', message)
        pushUniqueFlag(reviewFlags, {
          code: 'entity_mismatch',
          track: 'kyc',
          severity: 'error',
          message,
          field: comparison.field,
          itemKey: matchingItem?.key,
          label: source.document,
        })
      }
      continue
    }

    const deviationText =
      comparison.deviations.length > 0 ? comparison.deviations.join(', ') : 'compared sources'
    const message = `${comparison.field} mismatch across ${deviationText}.`
    pushUniqueFlag(reviewFlags, {
      code: 'field_mismatch',
      track: 'kyc',
      severity: 'warning',
      message,
      field: comparison.field,
    })

    const docSources = comparison.sources.filter(
      (source) => source.origin === 'document' && source.value.trim().length > 0
    )
    const deviatingDocs = docSources.filter((source) => source.deviation)
    const affectedDocs = deviatingDocs.length > 0 ? deviatingDocs : docSources
    for (const source of affectedDocs) {
      const matchingItem = reviewItems.find((entry) => entry.document?.label === source.document)
      if (matchingItem) {
        addItemFlag(matchingItem, 'field_mismatch', `${comparison.field} mismatch on ${source.document}.`)
      }
      const matchingMemberItem = memberKycItems.find(
        (entry) => entry.document?.label === source.document
      )
      if (matchingMemberItem) {
        addItemFlag(
          matchingMemberItem,
          'field_mismatch',
          `${comparison.field} mismatch on ${source.document}.`
        )
      }
    }
  }

  // Required entity/conditional identifiers missing from entered details.
  if (entityType === 'Section 8') {
    if (!hasText(item.cin)) {
      pushUniqueFlag(reviewFlags, {
        code: 'missing_required',
        track: 'kyc',
        severity: 'error',
        message: 'CIN number is missing for Section 8 Company.',
        field: 'CIN',
      })
    }
    if (!hasText(item.section8_licence)) {
      pushUniqueFlag(reviewFlags, {
        code: 'missing_required',
        track: 'kyc',
        severity: 'error',
        message: 'Section 8 Licence number is missing for Section 8 Company.',
        field: 'Section 8 Licence Number',
      })
    }
  }

  if (flags.hasTan && !hasText(item.tan)) {
    pushUniqueFlag(reviewFlags, {
      code: 'missing_required',
      track: 'kyc',
      severity: 'warning',
      message: 'TAN number is missing while TAN is marked applicable.',
      field: 'TAN Number',
    })
  }
  if (flags.hasDarpan && !hasText(item.darpan_id)) {
    pushUniqueFlag(reviewFlags, {
      code: 'missing_required',
      track: 'kyc',
      severity: 'warning',
      message: 'NGO Darpan ID is missing while NGO Darpan is marked applicable.',
      field: 'NGO Darpan ID',
    })
  }
  if (flags.hasGst && !hasText(item.gst)) {
    pushUniqueFlag(reviewFlags, {
      code: 'missing_required',
      track: 'kyc',
      severity: 'warning',
      message: 'GSTIN is missing while GST is marked applicable.',
      field: 'GSTIN',
    })
  }

  // Certificate expiry checks.
  for (const cert of CERTIFICATE_CHECKS) {
    const reviewItem = itemByKey.get(cert.itemKey)
    const isPresent = Boolean(
      flags[cert.conditionKey] === true ||
        hasText(item[cert.numberField]) ||
        hasText(item[cert.expiryField]) ||
        reviewItem?.document
    )
    if (!isPresent) continue

    const copy = certificateExpiryCopy(item[cert.expiryField])
    if (copy.expired) {
      const message = `${cert.label} expired on ${copy.expiry_label}.`
      if (reviewItem) addItemFlag(reviewItem, 'expired_or_invalid', message)
      pushUniqueFlag(reviewFlags, {
        code: 'expired_or_invalid',
        track: 'kyc',
        severity: 'error',
        message,
        itemKey: cert.itemKey,
        label: cert.label,
      })
    }
  }

  // Identifier format checks.
  for (const check of ID_FORMAT_CHECKS) {
    if (check.section8Only && entityType !== 'Section 8') continue
    const value = String(item[check.itemField] || '').trim().toUpperCase()
    if (!value || check.pattern.test(value)) continue
    const targetItem = itemByKey.get(check.itemKey)
    if (targetItem) addItemFlag(targetItem, 'expired_or_invalid', check.message)
    pushUniqueFlag(reviewFlags, {
      code: 'expired_or_invalid',
      track: 'kyc',
      severity: 'warning',
      message: check.message,
      field: check.field,
      itemKey: check.itemKey,
    })
  }

  // OCR clarity / unreadable scan checks & fallback CIN check when comparisons weren't passed.
  for (const doc of documents) {
    const matchingItem = reviewItems.find((entry) => entry.document?.id === doc.id)
    const matchingMemberItem = memberKycItems.find((entry) => entry.document?.id === doc.id)
    const track = matchingItem?.track || getNgoChecklistItem(doc.key)?.track || 'kyc'

    if (doc.ocr_status === 'failed') {
      const message = `Could not read ${doc.label} automatically. Open the file and verify manually.`
      if (matchingItem) addItemFlag(matchingItem, 'unclear_ocr', message)
      if (matchingMemberItem) addItemFlag(matchingMemberItem, 'unclear_ocr', message)
      pushUniqueFlag(reviewFlags, {
        code: 'unclear_ocr',
        track,
        severity: 'warning',
        message,
        itemKey: matchingItem?.key,
        documentKey: doc.key,
        label: doc.label,
      })
    } else if (
      doc.ocr_status === 'completed' &&
      doc.ocr_fields.length === 0 &&
      (NGO_CORE_OCR_DOC_KEY_SET.has(doc.key) || isNgoMemberDocumentKey(doc.key))
    ) {
      const message = `No readable KYC fields were extracted from ${doc.label}. Check scan clarity manually.`
      if (matchingItem) addItemFlag(matchingItem, 'unclear_ocr', message)
      if (matchingMemberItem) addItemFlag(matchingMemberItem, 'unclear_ocr', message)
      pushUniqueFlag(reviewFlags, {
        code: 'unclear_ocr',
        track,
        severity: 'warning',
        message,
        itemKey: matchingItem?.key,
        documentKey: doc.key,
        label: doc.label,
      })
    }

    if (
      (entityType === 'Trust' || entityType === 'Society') &&
      doc.ocr_fields.length > 0 &&
      NGO_NON_SECTION8_CIN_CHECK_KEYS.has(doc.key) &&
      pickDocField(doc, ['CIN'])
    ) {
      const message = `${doc.label} contains an MCA CIN even though ${entityType} was selected.`
      if (matchingItem) addItemFlag(matchingItem, 'entity_mismatch', message)
      pushUniqueFlag(reviewFlags, {
        code: 'entity_mismatch',
        track: 'kyc',
        severity: 'error',
        message,
        itemKey: matchingItem?.key,
        documentKey: doc.key,
        label: doc.label,
      })
    }
  }

  const kycItems = reviewItems.filter((entry) => entry.track === 'kyc')
  const operationalAuditItems = reviewItems.filter((entry) => entry.track === 'operational_audit')

  return {
    entityType,
    kycItems,
    ...(memberKycItems.length > 0 ? { memberKycItems } : {}),
    operationalAuditItems,
    mismatchedEntityDocuments,
    flags: reviewFlags,
    summary: {
      kyc: summarizeItems(kycItems),
      operationalAudit: summarizeItems(operationalAuditItems),
    },
  }
}
