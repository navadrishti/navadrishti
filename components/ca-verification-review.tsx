'use client'

import type { CAFieldComparison, CAReviewDocument } from '@/lib/ca-review-types'
import { hasLiveVerificationPack, sanitizeCaReviewItem } from '@/lib/ca-review/pack-visibility'
import { BasicInformationCard } from './ca-verification-review/basic-information-card'
import { ChecklistStatusCard } from './ca-verification-review/checklist-status-card'
import { ComparisonCard } from './ca-verification-review/comparison-card'
import { ComplianceTagsCard } from './ca-verification-review/compliance-tags-card'
import { DocumentFieldsCard } from './ca-verification-review/document-fields-card'
import { DocumentsCard } from './ca-verification-review/documents-card'
import { isNgoMemberReviewDoc } from './ca-verification-review/members-kyc-documents-section'
import { ReviewFlagsAlert } from './ca-verification-review/review-flags-alert'
import type { CAReviewEntityType, CAReviewItem } from './ca-verification-review/types'

export { CaReviewActionFooter } from './ca-verification-review/ca-review-action-footer'
export { DocumentFileViewer } from './ca-verification-review/document-file-viewer'
export { caReviewDescription, canCaDecide, isCaReviewLocked } from './ca-verification-review/helpers'
export type { CAReviewItem } from './ca-verification-review/types'

export function CAVerificationReview({
  item,
  type,
  ocrLoading = false,
  complianceTags,
  onComplianceTagsChange,
  readOnly = false,
}: {
  item: CAReviewItem
  type: CAReviewEntityType
  ocrLoading?: boolean
  complianceTags?: string[]
  onComplianceTagsChange?: (tags: string[]) => void
  readOnly?: boolean
}) {
  const reviewItem = sanitizeCaReviewItem(item)
  const documents: CAReviewDocument[] = Array.isArray(reviewItem.documents) ? reviewItem.documents : []
  const comparisons: CAFieldComparison[] = Array.isArray(reviewItem.field_comparisons)
    ? reviewItem.field_comparisons
    : []
  const memberKycDocuments = documents.filter(
    (doc) => doc.track !== 'operational_audit' && isNgoMemberReviewDoc(doc)
  )
  const showOcr = documents.length > 0 || (ocrLoading && hasLiveVerificationPack(reviewItem.verification_status))

  return (
    <>
      <BasicInformationCard item={reviewItem} type={type} />

      {type === 'ngos' && !ocrLoading && reviewItem.checklist_review ? (
        <ReviewFlagsAlert checklistReview={reviewItem.checklist_review} />
      ) : null}

      {type === 'ngos' ? (
        <ComplianceTagsCard
          options={reviewItem.compliance_tag_options}
          reverificationPending={reviewItem.reverification_pending}
          complianceTags={complianceTags}
          onComplianceTagsChange={onComplianceTagsChange}
          readOnly={readOnly}
          ocrLoading={ocrLoading}
        />
      ) : null}

      {type === 'ngos' && reviewItem.checklist_review ? (
        <>
          <ChecklistStatusCard
            key={`${reviewItem.id}-kyc`}
            title="Statutory & Financial (KYC) Documents"
            description="Entity-specific and common verification requirements aligned with the CA checklist."
            items={reviewItem.checklist_review.kycItems}
            summary={reviewItem.checklist_review.summary.kyc}
            mismatchedDocuments={reviewItem.checklist_review.mismatchedEntityDocuments}
            memberItems={reviewItem.checklist_review.memberKycItems}
            memberDocuments={memberKycDocuments}
            emptyMessage="NGO registration type is missing or unrecognized."
          />
          <ChecklistStatusCard
            key={`${reviewItem.id}-operational`}
            title="Operational & Audit Documents"
            description="Operational, grant, and audit documents submitted separately from KYC onboarding."
            items={reviewItem.checklist_review.operationalAuditItems}
            summary={reviewItem.checklist_review.summary.operationalAudit}
            emptyMessage="No operational or audit checklist items available."
          />
        </>
      ) : null}

      <DocumentsCard key={reviewItem.id} documents={documents} />

      {showOcr && (
        <DocumentFieldsCard documents={documents} ocrLoading={ocrLoading} ocrError={reviewItem.ocr_error} />
      )}

      {showOcr && (
        <ComparisonCard comparisons={comparisons} documents={documents} ocrLoading={ocrLoading} />
      )}
    </>
  )
}
