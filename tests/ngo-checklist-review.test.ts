import { describe, expect, it } from 'vitest'
import { evaluateNgoChecklistReview } from '@/lib/ca-review/ngo-checklist-review'
import type { CAReviewDocument } from '@/lib/ca-review-types'

function makeDoc(
  key: string,
  label: string,
  options: {
    ocrStatus?: CAReviewDocument['ocr_status']
    fields?: Record<string, string>
    id?: string
  } = {}
): CAReviewDocument {
  return {
    id: options.id || `ngos-1-${key}`,
    key,
    label,
    file_name: `${key}.pdf`,
    file_url: `https://res.cloudinary.com/demo/raw/upload/${key}.pdf`,
    is_image: false,
    ocr_fields: Object.entries(options.fields || {}).map(([fieldLabel, value]) => ({
      label: fieldLabel,
      value,
    })),
    ocr_status: options.ocrStatus ?? 'completed',
  }
}

describe('evaluateNgoChecklistReview', () => {
  it('marks non-applicable conditional items as not_applicable and only flags missing required items', () => {
    const result = evaluateNgoChecklistReview({
      item: {
        ngo_name: 'Seva Trust',
        registration_type: 'Trust',
        registration_number: 'TR-100',
        pan: 'ABCDE1234F',
        verification_status: 'pending',
        applicability_flags: {
          hasTan: false,
          has12AB: false,
          has80G: false,
          hasCsrFunding: false,
          hasForeignContribution: false,
          hasGst: false,
          hasDarpan: false,
        },
        operational_audit_applicability_flags: {
          hasGrants: false,
          hasStaffPayroll: false,
        },
      },
      documents: [
        makeDoc('ngoTrustRegistrationCertificate', 'Trust Registration Certificate', {
          fields: { 'Registration Number': 'TR-100', 'Organization Name': 'Seva Trust' },
        }),
        makeDoc('ngoPanCard', 'PAN Card of NGO', {
          fields: { 'PAN Number': 'ABCDE1234F', 'Organization Name': 'Seva Trust' },
        }),
      ],
    })

    expect(result.entityType).toBe('Trust')
    expect(result.kycItems.find((entry) => entry.key === 'ngoTanDocument')).toMatchObject({
      status: 'not_applicable',
      required: false,
      applicable: false,
    })
    expect(result.kycItems.find((entry) => entry.key === 'ngoTwelveACertificate')?.status).toBe('not_applicable')
    expect(result.operationalAuditItems.find((entry) => entry.key === 'ngoGrantAgreements')?.status).toBe(
      'not_applicable'
    )
    expect(result.kycItems.find((entry) => entry.key === 'ngoTrustDeed')).toMatchObject({
      status: 'missing',
      required: true,
    })
    expect(result.flags.some((flag) => flag.code === 'missing_required' && flag.itemKey === 'ngoTrustDeed')).toBe(
      true
    )
    expect(result.flags.some((flag) => flag.itemKey === 'ngoTanDocument')).toBe(false)
    expect(result.flags.some((flag) => flag.itemKey === 'ngoTwelveACertificate')).toBe(false)
  })

  it('derives per-document statuses across pending, verified, rejected, submitted, and reverification', () => {
    const docs = [makeDoc('ngoSocietyRegistrationCertificate', 'Society Registration Certificate')]
    const baseItem = {
      ngo_name: 'Nav Society',
      registration_type: 'Society',
      registration_number: 'SOC-1',
      pan: 'ABCDE1234F',
    }

    const pending = evaluateNgoChecklistReview({
      item: { ...baseItem, verification_status: 'pending' },
      documents: docs,
    })
    expect(pending.kycItems.find((entry) => entry.key === 'ngoSocietyRegistrationCertificate')?.status).toBe(
      'pending'
    )

    const verified = evaluateNgoChecklistReview({
      item: { ...baseItem, verification_status: 'verified' },
      documents: docs,
    })
    expect(verified.kycItems.find((entry) => entry.key === 'ngoSocietyRegistrationCertificate')?.status).toBe(
      'verified'
    )

    const reverifying = evaluateNgoChecklistReview({
      item: { ...baseItem, verification_status: 'verified', reverification_pending: true },
      documents: [
        makeDoc('ngoSocietyRegistrationCertificate', 'Society Registration Certificate', {
          id: 'ngos-1-reverify-ngoSocietyRegistrationCertificate',
        }),
      ],
    })
    expect(reverifying.kycItems.find((entry) => entry.key === 'ngoSocietyRegistrationCertificate')?.status).toBe(
      'pending'
    )

    const rejected = evaluateNgoChecklistReview({
      item: { ...baseItem, verification_status: 'rejected' },
      documents: docs,
    })
    expect(rejected.kycItems.find((entry) => entry.key === 'ngoSocietyRegistrationCertificate')?.status).toBe(
      'rejected'
    )

    const operationalSubmitted = evaluateNgoChecklistReview({
      item: { ...baseItem, verification_status: 'verified' },
      documents: [
        ...docs,
        makeDoc('ngoTrialBalanceLedgers', 'Trial Balance, Ledgers & Cash Book'),
      ],
      operationalAuditStatus: 'submitted',
    })
    expect(
      operationalSubmitted.operationalAuditItems.find((entry) => entry.key === 'ngoTrialBalanceLedgers')?.status
    ).toBe('submitted')
  })

  it('produces field_mismatch, entity_mismatch, expired_or_invalid, and unclear_ocr advisory flags', () => {
    const result = evaluateNgoChecklistReview({
      item: {
        ngo_name: 'Asha Section 8',
        registration_type: 'Section 8',
        registration_number: 'INC-9',
        pan: 'BADPAN',
        cin: 'U85100MH2021NPL123456',
        section8_licence: 'LIC-9',
        twelve_a: '12A-99',
        twelve_a_expiry: '2001-01-01',
        verification_status: 'pending',
        applicability_flags: { has12AB: true },
      },
      documents: [
        makeDoc('ngoSection8IncorporationCertificate', 'Certificate of Incorporation', {
          fields: { 'Legal Name': 'Asha Section 8', CIN: 'U85100MH2021NPL123456' },
        }),
        makeDoc('ngoPanCard', 'PAN Card of NGO', {
          ocrStatus: 'failed',
        }),
        makeDoc('ngoAddressProof', 'Registered Office Proof', {
          ocrStatus: 'completed',
          fields: {},
        }),
        makeDoc('ngoTwelveACertificate', '12A Certificate', {
          fields: { '12A Number': '12A-OTHER', 'Valid Until': '2001-01-01' },
        }),
        makeDoc('ngoTrustDeed', 'Trust Deed & Amendments'),
      ],
    })

    const codes = new Set(result.flags.map((flag) => flag.code))
    expect(codes.has('missing_required')).toBe(true)
    expect(codes.has('field_mismatch')).toBe(true)
    expect(codes.has('entity_mismatch')).toBe(true)
    expect(codes.has('expired_or_invalid')).toBe(true)
    expect(codes.has('unclear_ocr')).toBe(true)
    expect(result.mismatchedEntityDocuments.map((doc) => doc.key)).toEqual(['ngoTrustDeed'])
    expect(result.kycItems.find((entry) => entry.key === 'ngoPanCard')?.flags).toEqual(
      expect.arrayContaining(['expired_or_invalid', 'unclear_ocr'])
    )
    expect(result.kycItems.find((entry) => entry.key === 'ngoTwelveACertificate')).toMatchObject({
      status: 'submitted',
      flags: expect.arrayContaining(['field_mismatch', 'expired_or_invalid']),
    })
    expect(
      result.kycItems.find((entry) => entry.key === 'ngoTwelveACertificate')?.notes
    ).toEqual(
      expect.arrayContaining([
        expect.stringContaining('12A Number mismatch'),
        expect.stringContaining('12A Certificate expired'),
      ])
    )
  })

  it('evaluates Registered Society rules, toggled conditional items, and Section 8 exclusion of charity filings', () => {
    const societyResult = evaluateNgoChecklistReview({
      item: {
        ngo_name: 'Nav Society',
        registration_type: 'Society',
        registration_number: 'SOC-1',
        pan: 'ABCDE1234F',
        verification_status: 'pending',
        applicability_flags: { hasTan: true, hasCharityFilings: true },
        operational_audit_applicability_flags: { hasGrants: true },
      },
      documents: [
        makeDoc('ngoSocietyRegistrationCertificate', 'Society Registration Certificate'),
        makeDoc('ngoMoa', 'Memorandum of Association (MOA)'),
        makeDoc('ngoSocietyRulesByelaws', 'Rules & Regulations / Bye-laws'),
      ],
    })

    expect(societyResult.entityType).toBe('Society')
    expect(societyResult.kycItems.find((entry) => entry.key === 'ngoSocietyRulesByelaws')?.status).toBe('pending')
    expect(societyResult.kycItems.find((entry) => entry.key === 'ngoTanDocument')).toMatchObject({
      status: 'missing',
      required: true,
      applicable: true,
    })
    expect(societyResult.kycItems.find((entry) => entry.key === 'ngoAnnualCharityFilings')?.status).toBe('missing')
    expect(societyResult.operationalAuditItems.find((entry) => entry.key === 'ngoGrantAgreements')).toMatchObject({
      status: 'missing',
      required: true,
      applicable: true,
    })
    expect(societyResult.flags.some((flag) => flag.code === 'missing_required' && flag.itemKey === 'ngoTanDocument')).toBe(
      true
    )

    const section8Result = evaluateNgoChecklistReview({
      item: {
        ngo_name: 'Asha Section 8',
        registration_type: 'Section 8',
        verification_status: 'pending',
        applicability_flags: { hasCharityFilings: true },
      },
      documents: [],
    })
    expect(section8Result.kycItems.find((entry) => entry.key === 'ngoAnnualCharityFilings')).toBeUndefined()
  })

  it('recognizes legacy NGO document aliases without raising missing_required flags', () => {
    const result = evaluateNgoChecklistReview({
      item: {
        ngo_name: 'Legacy Trust',
        registration_type: 'Trust',
        verification_status: 'pending',
        applicability_flags: { has12AB: true, has80G: true, hasCsrFunding: true, hasForeignContribution: true },
      },
      documents: [
        makeDoc('ngoRegistrationCertificate', 'Registration Certificate'),
        makeDoc('ngoTrustOrMoaAoa', 'Trust Deed / MOA / AOA'),
        makeDoc('twelve_a', '12A Certificate'),
        makeDoc('eighty_g', '80G Certificate'),
        makeDoc('csr1', 'CSR-1 Certificate'),
        makeDoc('fcra', 'FCRA Registration Document'),
      ],
    })

    expect(result.kycItems.find((entry) => entry.key === 'ngoTrustRegistrationCertificate')?.status).toBe('pending')
    expect(result.kycItems.find((entry) => entry.key === 'ngoTrustDeed')?.status).toBe('pending')
    expect(result.kycItems.find((entry) => entry.key === 'ngoTwelveACertificate')?.status).toBe('pending')
    expect(result.kycItems.find((entry) => entry.key === 'ngoEightyGCertificate')?.status).toBe('pending')
    expect(result.kycItems.find((entry) => entry.key === 'ngoCsr1Certificate')?.status).toBe('pending')
    expect(result.kycItems.find((entry) => entry.key === 'ngoFcraPhoto')?.status).toBe('pending')
    expect(
      result.flags.some(
        (flag) =>
          flag.code === 'missing_required' &&
          [
            'ngoTrustRegistrationCertificate',
            'ngoTrustDeed',
            'ngoTwelveACertificate',
            'ngoEightyGCertificate',
            'ngoCsr1Certificate',
            'ngoFcraPhoto',
          ].includes(flag.itemKey || '')
      )
    ).toBe(false)
  })

  it('validates NGO member counts, documents, OCR clarity, and format without flagging member docs as wrong entity', () => {
    const result = evaluateNgoChecklistReview({
      item: {
        ngo_name: 'Nav Society',
        registration_type: 'Society',
        registration_number: 'SOC-1',
        pan: 'ABCDE1234F',
        verification_status: 'pending',
        members: [
          {
            id: 'member-1',
            name: 'Ramesh Kumar',
            designation: 'President',
            pan: 'BADPAN',
            aadhaar: '123456789012',
          },
        ],
      },
      documents: [
        makeDoc('ngoMember_member-1_pan', 'Ramesh Kumar — PAN Card', { ocrStatus: 'failed' }),
      ],
    })

    expect(result.mismatchedEntityDocuments).toEqual([])
    expect(result.memberKycItems).toEqual([
      expect.objectContaining({
        key: 'ngoMember_member-1_pan',
        memberId: 'member-1',
        memberName: 'Ramesh Kumar',
        kind: 'pan',
        status: 'pending',
        flags: expect.arrayContaining(['expired_or_invalid', 'unclear_ocr']),
      }),
      expect.objectContaining({
        key: 'ngoMember_member-1_aadhaar',
        memberId: 'member-1',
        memberName: 'Ramesh Kumar',
        kind: 'aadhaar',
        status: 'missing',
        flags: expect.arrayContaining(['missing_required']),
      }),
    ])
    expect(result.flags).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'missing_required',
          message: expect.stringContaining('Minimum 7 members required for Society'),
        }),
        expect.objectContaining({
          code: 'expired_or_invalid',
          message: expect.stringContaining('PAN number format appears invalid for Ramesh Kumar'),
        }),
        expect.objectContaining({
          code: 'missing_required',
          message: expect.stringContaining('Ramesh Kumar — Aadhaar Card'),
        }),
        expect.objectContaining({
          code: 'unclear_ocr',
          documentKey: 'ngoMember_member-1_pan',
        }),
      ])
    )
  })
})
