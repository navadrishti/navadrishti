import type { CaComplianceTagKey, CaComplianceTagOption } from '@/lib/auth'
import type {
  CAFieldComparison,
  CAReviewDocument,
  NgoChecklistReviewResult,
} from '@/lib/ca-review-types'
import type {
  NgoApplicabilityFlags,
  NgoOperationalConditionKey,
} from '@/lib/ngo-verification/checklist'
import type { NgoMemberRecord } from '@/lib/ngo-verification/members'

export type CAReviewEntityType = 'individuals' | 'companies' | 'ngos'

export type CAReviewItem = {
  id: number
  user_id?: number
  email?: string
  phone?: string
  verification_status?: string
  ca_badge_number?: string | null
  submitted_at?: string
  documents?: CAReviewDocument[]
  documents_total?: number
  ocr_error?: string
  field_comparisons?: CAFieldComparison[]
  name?: string
  aadhaar?: string
  pan?: string
  company_name?: string
  business_description?: string
  gst?: string
  cin?: string
  ngo_name?: string
  ngo_description?: string
  registration_number?: string
  registration_date?: string
  registered_address?: string
  section8_licence?: string
  tan?: string
  darpan_id?: string
  fcra_number?: string
  fcra_expiry?: string
  twelve_a?: string
  twelve_a_expiry?: string
  eighty_g?: string
  eighty_g_expiry?: string
  csr1?: string
  csr1_expiry?: string
  registration_type?: string
  applicability_flags?: NgoApplicabilityFlags
  operational_audit_applicability_flags?: Partial<Record<NgoOperationalConditionKey, boolean>>
  members?: NgoMemberRecord[]
  checklist_review?: NgoChecklistReviewResult | null
  reverification_pending?: boolean
  allotted_compliance_tags?: CaComplianceTagKey[]
  compliance_tag_options?: CaComplianceTagOption[]
}
