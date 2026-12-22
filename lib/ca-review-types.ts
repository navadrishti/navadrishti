import type {
  NgoChecklistTrack,
  NgoConditionKey,
  NgoEntityType,
  NgoRequirementTier,
} from '@/lib/ngo-verification/checklist'

export const CA_QUEUE_TYPES = ['individuals', 'companies', 'ngos'] as const

export type CAQueueType = (typeof CA_QUEUE_TYPES)[number]

/** Returns a literal queue key so request strings never reach logs or queries. */
export function parseCAQueueType(value: unknown): CAQueueType | null {
  if (value === 'individuals') return 'individuals'
  if (value === 'companies') return 'companies'
  if (value === 'ngos') return 'ngos'
  return null
}

export type CAReviewDocument = {
  id: string
  key: string
  track?: NgoChecklistTrack
  label: string
  file_name: string
  file_url: string
  is_image: boolean
  ocr_fields: { label: string; value: string }[]
  ocr_status?: 'pending' | 'completed' | 'failed' | 'skipped'
  member_id?: string
  member_name?: string
  member_designation?: string
  member_doc_type?: 'pan' | 'aadhaar'
}

export type CAFieldComparisonSource = {
  document: string
  value: string
  origin: 'input' | 'document'
  deviation: boolean
}

export type CAFieldComparison = {
  field: string
  sources: CAFieldComparisonSource[]
  match: boolean
  status: 'match' | 'mismatch' | 'incomplete'
  deviations: string[]
}

export type NgoChecklistItemStatus =
  | 'missing'
  | 'submitted'
  | 'pending'
  | 'verified'
  | 'rejected'
  | 'not_applicable'

export type NgoReviewFlagCode =
  | 'missing_required'
  | 'field_mismatch'
  | 'entity_mismatch'
  | 'expired_or_invalid'
  | 'unclear_ocr'

export type NgoReviewFlag = {
  code: NgoReviewFlagCode
  track: NgoChecklistTrack
  severity: 'warning' | 'error'
  message: string
  itemKey?: string
  field?: string
  documentKey?: string
  label?: string
}

export type NgoChecklistReviewItem = {
  key: string
  label: string
  description?: string
  crossVerificationProcedure: string
  track: NgoChecklistTrack
  tier: NgoRequirementTier
  entitySpecific: boolean
  conditionKey?: NgoConditionKey
  applicable: boolean
  required: boolean
  status: NgoChecklistItemStatus
  matchedDocumentKey?: string
  document?: CAReviewDocument
  flags: NgoReviewFlagCode[]
  note?: string
  notes?: string[]
}

export type NgoChecklistReviewSummary = {
  total: number
  required: number
  submitted: number
  pending: number
  verified: number
  rejected: number
  missing: number
  notApplicable: number
}

export type NgoMemberDocumentReviewItem = {
  key: string
  memberId: string
  memberName: string
  memberDesignation?: string
  kind: 'pan' | 'aadhaar'
  label: string
  crossVerificationProcedure: string
  status: NgoChecklistItemStatus
  document?: CAReviewDocument
  flags: NgoReviewFlagCode[]
  note?: string
  notes?: string[]
}

export type NgoChecklistReviewResult = {
  entityType: NgoEntityType | null
  kycItems: NgoChecklistReviewItem[]
  memberKycItems?: NgoMemberDocumentReviewItem[]
  operationalAuditItems: NgoChecklistReviewItem[]
  mismatchedEntityDocuments: CAReviewDocument[]
  flags: NgoReviewFlag[]
  summary: {
    kyc: NgoChecklistReviewSummary
    operationalAudit: NgoChecklistReviewSummary
  }
}
