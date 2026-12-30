import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CAVerificationReview, CaReviewActionFooter } from '@/components/ca-verification-review'
import type { CAReviewItem } from '@/components/ca-verification-review/types'
import { evaluateNgoChecklistReview } from '@/lib/ca-review/ngo-checklist-review'
import { buildCrossDocumentComparisons } from '@/lib/ca-review/cross-field-comparisons'
import type { CAReviewDocument } from '@/lib/ca-review-types'

function makeDoc(
  key: string,
  label: string,
  options: {
    track?: CAReviewDocument['track']
    isImage?: boolean
    ocrStatus?: CAReviewDocument['ocr_status']
    fields?: Record<string, string>
  } = {}
): CAReviewDocument {
  const isImage = options.isImage ?? true
  return {
    id: `ngos-10-${key}`,
    key,
    ...(options.track ? { track: options.track } : {}),
    label,
    file_name: isImage ? `${key}.png` : `${key}.pdf`,
    file_url: `https://res.cloudinary.com/demo/image/upload/v1/${key}.${isImage ? 'png' : 'pdf'}`,
    is_image: isImage,
    ocr_fields: Object.entries(options.fields || {}).map(([fieldLabel, value]) => ({
      label: fieldLabel,
      value,
    })),
    ocr_status: options.ocrStatus ?? 'completed',
  }
}

function buildNgoReviewItem(): CAReviewItem {
  const documents: CAReviewDocument[] = [
    makeDoc('ngoSection8IncorporationCertificate', 'Certificate of Incorporation', {
      track: 'kyc',
      fields: {
        'Legal Name': 'Asha Section 8',
        CIN: 'U85100MH2021NPL123456',
        'Registration Number': 'INC-10',
      },
    }),
    makeDoc('ngoPanCard', 'PAN Card of NGO', {
      track: 'kyc',
      ocrStatus: 'failed',
    }),
    makeDoc('ngoTwelveACertificate', '12A Certificate', {
      track: 'kyc',
      fields: {
        '12A Number': '12A-OTHER',
        'Valid Until': '2001-01-01',
      },
    }),
    makeDoc('ngoTrustDeed', 'Trust Deed & Amendments', {
      track: 'kyc',
    }),
    makeDoc('ngoTrialBalanceLedgers', 'Trial Balance, Ledgers & Cash Book', {
      track: 'operational_audit',
      ocrStatus: 'skipped',
    }),
  ]

  const baseItem: CAReviewItem = {
    id: 10,
    user_id: 42,
    ngo_name: 'Asha Section 8',
    registration_type: 'Section 8',
    registration_number: 'INC-10',
    cin: 'U85100MH2021NPL123456',
    section8_licence: 'LIC-10',
    pan: 'ABCDE1234F',
    twelve_a: '12A-10',
    twelve_a_expiry: '2001-01-01',
    email: 'asha@example.org',
    phone: '9876543210',
    verification_status: 'pending',
    applicability_flags: {
      has12AB: true,
      hasTan: false,
      has80G: false,
      hasCsrFunding: false,
      hasForeignContribution: false,
    },
    operational_audit_applicability_flags: {
      hasGrants: false,
    },
    documents,
    documents_total: documents.length,
  }

  const field_comparisons = buildCrossDocumentComparisons('ngos', documents, baseItem)
  const checklist_review = evaluateNgoChecklistReview({
    item: baseItem,
    documents,
    comparisons: field_comparisons,
    operationalAuditStatus: 'submitted',
  })

  return {
    ...baseItem,
    field_comparisons,
    checklist_review,
  }
}

describe('CAVerificationReview (NGO Step 5 UI)', () => {
  it('renders KYC checklist and operational/audit checklist without Verification Review Flags, red cross-verification notes, or standalone Documents card for NGOs', async () => {
    const user = userEvent.setup()
    const item = buildNgoReviewItem()

    render(
      <CAVerificationReview
        item={item}
        type="ngos"
        ocrLoading={false}
        complianceTags={[]}
        onComplianceTagsChange={vi.fn()}
        readOnly={false}
      />
    )

    // Verification Review Flags banner is removed
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('Verification Review Flags')).not.toBeInTheDocument()

    // Separate KYC & Operational/Audit checklist sections with updated heading
    expect(screen.getByText('Statutory & Financial (KYC) Documents')).toBeInTheDocument()
    expect(screen.queryByText('KYC, Statutory & Financial Checklist')).not.toBeInTheDocument()
    expect(screen.getByText('Operational & Audit Documents')).toBeInTheDocument()
    const opCardHeader = screen
      .getByText('Operational & Audit Documents')
      .closest('.flex-col') as HTMLElement | null
    expect(opCardHeader).not.toBeNull()
    expect(within(opCardHeader!).getByText(/^\d+\s+required$/i)).toBeInTheDocument()
    expect(screen.getByText('Uploaded Documents Not Matching Selected Entity Type')).toBeInTheDocument()

    // Header should not display a "not applicable" summary count pill
    expect(screen.queryByText(/^\d+\s+not applicable$/i)).not.toBeInTheDocument()

    // Checklist status badges: mismatched submitted doc shows Submitted + Mismatch, clean doc shows Pending
    expect(screen.getAllByText('Required · Missing').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Pending').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Submitted').length).toBeGreaterThan(0)
    expect(screen.getAllByText('Mismatch').length).toBeGreaterThan(0)

    // Cross-check hint lives in hover info badge beside the title, not as a paragraph line
    expect(
      screen.getAllByLabelText(/Cross-check: Match registration number, name and date with issuing authority/i).length
    ).toBeGreaterThan(0)

    // Conditional item selected Yes (has12AB: true) stays outside the Conditional documents toggle list with Mandatory badge
    const kycCard = screen.getByText('Statutory & Financial (KYC) Documents').closest('.rounded-xl') as HTMLElement
    const twelveARow = within(kycCard).getByText('12A Certificate').closest('.px-4') as HTMLElement
    expect(within(twelveARow).getByText('Mandatory')).toBeInTheDocument()
    expect(within(twelveARow).getByText('Submitted')).toBeInTheDocument()
    expect(within(twelveARow).getByText('Mismatch')).toBeInTheDocument()
    expect(within(twelveARow).queryByText('Conditional')).not.toBeInTheDocument()
    // Red cross-verification notes are removed from document rows
    expect(within(twelveARow).queryByText(/mismatch on 12A Certificate/i)).not.toBeInTheDocument()
    expect(within(kycCard).queryByText(/mismatch on/i)).not.toBeInTheDocument()

    // Not-applicable conditional items sit inside the collapsed Conditional documents toggle list
    expect(within(kycCard).queryByText('TAN Document')).not.toBeInTheDocument()
    const toggleBtn = within(kycCard).getByRole('button', { name: /Conditional documents/i })
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggleBtn)
    expect(toggleBtn).toHaveAttribute('aria-expanded', 'true')
    const tanRow = within(kycCard).getByText('TAN Document').closest('.px-4') as HTMLElement
    expect(within(tanRow).getByText('Not Applicable')).toBeInTheDocument()
    expect(within(tanRow).queryByText('Conditional')).not.toBeInTheDocument()
    expect(within(tanRow).queryByText('Mandatory')).not.toBeInTheDocument()

    // Operational & Audit Documents card also stacks non-applicable conditional items inside Conditional documents toggle
    const opCard = screen.getByText('Operational & Audit Documents').closest('.rounded-xl') as HTMLElement
    expect(within(opCard).queryByText('Grant Agreements & Sanction Letters')).not.toBeInTheDocument()
    const opToggle = within(opCard).getByRole('button', { name: /Conditional documents/i })
    await user.click(opToggle)
    const grantsRow = within(opCard).getByText('Grant Agreements & Sanction Letters').closest('.px-4') as HTMLElement
    expect(within(grantsRow).getByText('Not Applicable')).toBeInTheDocument()
    expect(within(grantsRow).queryByText('Conditional')).not.toBeInTheDocument()

    // Standalone Documents card is omitted for NGOs
    expect(screen.queryByText(/^Documents$/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/KYC & Statutory Documents \(4\)/i)).not.toBeInTheDocument()

    // ComparisonCard alignment
    expect(screen.getByText('Comparison across documents')).toBeInTheDocument()
    expect(screen.getByText('Entity Type')).toBeInTheDocument()

    // Inline quick preview from checklist item
    const viewButtons = within(kycCard).getAllByRole('button', { name: 'View' })
    await user.click(viewButtons[0])
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByText('Uploaded Documents Not Matching Selected Entity Type')).toBeInTheDocument()
  })

  it('hides NGO checklist and advisory flags when the account is unverified', () => {
    const item = buildNgoReviewItem()
    item.verification_status = 'unverified'

    render(<CAVerificationReview item={item} type="ngos" ocrLoading={false} readOnly={true} />)

    expect(screen.queryByText('Verification Review Flags')).not.toBeInTheDocument()
    expect(screen.queryByText('Statutory & Financial (KYC) Documents')).not.toBeInTheDocument()
    expect(screen.queryByText('Operational & Audit Documents')).not.toBeInTheDocument()
    expect(screen.queryByText('No documents uploaded.')).not.toBeInTheDocument()
  })

  it('keeps the Documents card for companies and individuals', () => {
    const companyDocs: CAReviewDocument[] = [
      makeDoc('coi', 'Certificate of Incorporation'),
    ]
    const { rerender } = render(
      <CAVerificationReview
        item={{
          id: 11,
          company_name: 'Acme Pvt Ltd',
          verification_status: 'pending',
          documents: companyDocs,
        }}
        type="companies"
        ocrLoading={false}
        readOnly={true}
      />
    )
    const companyDocsCard = screen.getByText('Documents').closest('.rounded-xl') as HTMLElement
    expect(within(companyDocsCard).getByText('Certificate of Incorporation')).toBeInTheDocument()

    const individualDocs: CAReviewDocument[] = [
      makeDoc('pan', 'PAN Card'),
    ]
    rerender(
      <CAVerificationReview
        item={{
          id: 12,
          name: 'Ramesh Kumar',
          verification_status: 'pending',
          documents: individualDocs,
        }}
        type="individuals"
        ocrLoading={false}
        readOnly={true}
      />
    )
    const individualDocsCard = screen.getByText('Documents').closest('.rounded-xl') as HTMLElement
    expect(within(individualDocsCard).getByText('PAN Card')).toBeInTheDocument()
  })

  it('shows Statutory & Financial (KYC) Documents and Operational & Audit Documents immediately while ocrLoading is true, showing non-OCR badges directly and revealing OCR/cross-verification badges only after OCR completes', () => {
    const fullItem = buildNgoReviewItem()
    const initialItem: CAReviewItem = {
      ...fullItem,
      checklist_review: undefined,
    }

    const { rerender } = render(
      <CAVerificationReview
        item={initialItem}
        type="ngos"
        ocrLoading={true}
        complianceTags={[]}
        onComplianceTagsChange={vi.fn()}
        readOnly={false}
      />
    )

    // Both sections render immediately while OCR is loading
    const kycCard = screen.getByText('Statutory & Financial (KYC) Documents').closest('.rounded-xl') as HTMLElement
    const opCard = screen.getByText('Operational & Audit Documents').closest('.rounded-xl') as HTMLElement
    expect(kycCard).toBeInTheDocument()
    expect(opCard).toBeInTheDocument()

    // Non-OCR badges (Mandatory, Entity-specific, Required · Missing, Pending) are shown directly
    expect(within(kycCard).getAllByText('Mandatory').length).toBeGreaterThan(0)
    expect(within(kycCard).getAllByText('Entity-specific').length).toBeGreaterThan(0)
    expect(within(kycCard).getAllByText('Required · Missing').length).toBeGreaterThan(0)
    expect(within(kycCard).getAllByText('Pending').length).toBeGreaterThan(0)

    // OCR/cross-verification badges are hidden while ocrLoading is true
    expect(within(kycCard).queryByText('Mismatch')).not.toBeInTheDocument()
    expect(within(kycCard).queryByText('Entity Mismatch')).not.toBeInTheDocument()
    expect(within(kycCard).queryByText('Expired / Invalid')).not.toBeInTheDocument()
    expect(within(kycCard).queryByText('Unclear OCR')).not.toBeInTheDocument()

    // After OCR completes, OCR/cross-verification badges appear
    rerender(
      <CAVerificationReview
        item={fullItem}
        type="ngos"
        ocrLoading={false}
        complianceTags={[]}
        onComplianceTagsChange={vi.fn()}
        readOnly={false}
      />
    )
    const kycCardAfter = screen.getByText('Statutory & Financial (KYC) Documents').closest('.rounded-xl') as HTMLElement
    expect(within(kycCardAfter).getAllByText('Mismatch').length).toBeGreaterThan(0)
    expect(within(kycCardAfter).getAllByText('Expired / Invalid').length).toBeGreaterThan(0)
    expect(within(kycCardAfter).getAllByText('Unclear OCR').length).toBeGreaterThan(0)
  })
})

describe('CaReviewActionFooter', () => {
  it('requires inline confirmation when advisory warnings exist without hard-blocking approval', async () => {
    const user = userEvent.setup()
    const onApprove = vi.fn()
    const onReject = vi.fn()
    const item = buildNgoReviewItem()

    render(
      <CaReviewActionFooter
        item={item}
        type="ngos"
        rejectionReason=""
        onRejectionReasonChange={vi.fn()}
        onApprove={onApprove}
        onReject={onReject}
        actionLoading={false}
        reviewLoading={false}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(onApprove).not.toHaveBeenCalled()
    expect(screen.getByText(/Advisory warnings detected/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Confirm Approval' }))
    expect(onApprove).toHaveBeenCalledTimes(1)
  })

  it('approves immediately when there are no advisory warnings', async () => {
    const user = userEvent.setup()
    const onApprove = vi.fn()

    render(
      <CaReviewActionFooter
        item={{ id: 5, name: 'Ramesh', verification_status: 'pending' }}
        type="individuals"
        rejectionReason=""
        onRejectionReasonChange={vi.fn()}
        onApprove={onApprove}
        onReject={vi.fn()}
        actionLoading={false}
        reviewLoading={false}
      />
    )

    await user.click(screen.getByRole('button', { name: 'Approve' }))
    expect(onApprove).toHaveBeenCalledTimes(1)
  })
})

describe('CAVerificationReview NGO members rendering', () => {
  it('shows member PAN/Aadhaar in BasicInformationCard, separate per-member document blocks with status/flag badges inside Statutory & Financial (KYC) Documents only, and OCR cross-verification', () => {
    const members = [
      {
        id: 'member-1',
        name: 'Ramesh Kumar',
        designation: 'Managing Trustee',
        pan: 'ABCDE1234F',
        aadhaar: '123456789012',
      },
      {
        id: 'member-2',
        name: 'Sita Devi',
        designation: 'Trustee',
        pan: 'BADPAN',
        aadhaar: '999988887777',
      },
    ]
    const documents: CAReviewDocument[] = [
      makeDoc('ngoPanCard', 'PAN Card of NGO', {
        track: 'kyc',
        fields: { 'Organization Name': 'Seva Trust', 'PAN Number': 'AAATS1234F' },
      }),
      {
        ...makeDoc('ngoMember_member-1_pan', 'Ramesh Kumar — PAN Card', {
          track: 'kyc',
          fields: { Name: 'Ramesh Kumar', 'PAN Number': 'ABCDE1234F' },
        }),
        member_id: 'member-1',
        member_name: 'Ramesh Kumar',
        member_designation: 'Managing Trustee',
        member_doc_type: 'pan',
      },
      {
        ...makeDoc('ngoMember_member-1_aadhaar', 'Ramesh Kumar — Aadhaar Card', {
          track: 'kyc',
          fields: { 'Full Name': 'Ramesh Kumar', 'Aadhaar Number': '123456789012' },
        }),
        member_id: 'member-1',
        member_name: 'Ramesh Kumar',
        member_designation: 'Managing Trustee',
        member_doc_type: 'aadhaar',
      },
      {
        ...makeDoc('ngoMember_member-2_pan', 'Sita Devi — PAN Card', {
          track: 'kyc',
          fields: { Name: 'Sita Sharma', 'PAN Number': 'FGHIJ5678K' },
        }),
        member_id: 'member-2',
        member_name: 'Sita Devi',
        member_designation: 'Trustee',
        member_doc_type: 'pan',
      },
    ]
    const baseItem: CAReviewItem = {
      id: 20,
      user_id: 50,
      ngo_name: 'Seva Trust',
      registration_type: 'Trust',
      registration_number: 'TR-20',
      pan: 'AAATS1234F',
      verification_status: 'pending',
      members,
      documents,
      documents_total: documents.length,
    }
    const field_comparisons = buildCrossDocumentComparisons('ngos', documents, baseItem)
    const checklist_review = evaluateNgoChecklistReview({
      item: baseItem,
      documents,
      comparisons: field_comparisons,
    })

    render(
      <CAVerificationReview
        item={{ ...baseItem, field_comparisons, checklist_review }}
        type="ngos"
        ocrLoading={false}
        complianceTags={[]}
        onComplianceTagsChange={vi.fn()}
        readOnly={false}
      />
    )

    // BasicInformationCard member section
    const basicCard = screen.getByText('Basic Information').closest('.rounded-xl') as HTMLElement
    expect(within(basicCard).getByText('Trustees')).toBeInTheDocument()
    expect(within(basicCard).getByText('Ramesh Kumar')).toBeInTheDocument()
    expect(within(basicCard).getByText('ABCDE1234F')).toBeInTheDocument()
    expect(within(basicCard).getByText('123456789012')).toBeInTheDocument()

    // Statutory & Financial (KYC) Documents card renders Members KYC Documents with status & flag badges
    const kycCard = screen.getByText('Statutory & Financial (KYC) Documents').closest('.rounded-xl') as HTMLElement
    expect(within(kycCard).getByText(/Members KYC Documents \(4\)/i)).toBeInTheDocument()
    expect(within(kycCard).getByText('Ramesh Kumar')).toBeInTheDocument()
    expect(within(kycCard).getByText('Managing Trustee')).toBeInTheDocument()

    const sitaBlock = within(kycCard).getByText('Sita Devi').closest('.rounded-lg') as HTMLElement
    const sitaPanRow = within(sitaBlock).getByText('PAN Card').closest('.px-4') as HTMLElement
    expect(within(sitaPanRow).getByText('Submitted')).toBeInTheDocument()
    expect(within(sitaPanRow).getByText('Mismatch')).toBeInTheDocument()
    expect(within(sitaPanRow).getByText('Expired / Invalid')).toBeInTheDocument()

    const sitaAadhaarRow = within(sitaBlock).getByText('Aadhaar Card').closest('.px-4') as HTMLElement
    expect(within(sitaAadhaarRow).getByText('Required · Missing')).toBeInTheDocument()

    // Standalone Documents card is not rendered for NGOs
    expect(screen.queryByText('Documents')).not.toBeInTheDocument()

    // OCR fields & cross-verification comparison rows for member
    expect(screen.getByText('Ramesh Kumar — Name')).toBeInTheDocument()
    expect(screen.getByText('Ramesh Kumar — PAN Number')).toBeInTheDocument()
    expect(screen.getByText('Ramesh Kumar — Aadhaar Number')).toBeInTheDocument()
  })
})
