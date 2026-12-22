import { describe, expect, it } from 'vitest'
import {
  buildInitiatePayload,
  createDocumentMap,
  getAllDisplayedDocKeys,
  getDetailsError,
  getDocumentSections,
  getRequiredDocs,
  getUserFormDefaults,
  initialFormData,
} from '@/app/verification/helpers'
import type { VerificationFormData } from '@/app/verification/types'
import type { User } from '@/lib/auth-context'

function user(partial: Partial<User> & Pick<User, 'user_type'>): User {
  return {
    id: 1,
    email: 'a@b.c',
    name: 'Acme',
    phone: '9999999999',
    ...partial,
  } as User
}

describe('getUserFormDefaults', () => {
  it('prefills company fields from the last verification so reverify uses the same form', () => {
    expect(
      getUserFormDefaults(
        user({
          user_type: 'company',
          profile_data: {
            verification_documents: {
              company: {
                entered_fields: {
                  pan: 'AAAPL1234C',
                  gst: '27AAAPL1234C1Z5',
                  cin: 'U12345MH2020PTC000001',
                  registration_number: 'REG-1',
                },
              },
            },
          },
        })
      )
    ).toMatchObject({
      category: 'company',
      panNumber: 'AAAPL1234C',
      companyGstNumber: '27AAAPL1234C1Z5',
      companyGstApplicable: true,
      companyCinNumber: 'U12345MH2020PTC000001',
      registrationNumber: 'REG-1',
    })
  })

  it('prefills individual fields from the last verification', () => {
    expect(
      getUserFormDefaults(
        user({
          user_type: 'individual',
          profile_data: {
            verification_documents: {
              individual: { entered_fields: { aadhaar: '123456789012', pan: 'ABCDE1234F' } },
            },
          },
        })
      )
    ).toMatchObject({
      category: 'individual',
      aadhaarNumber: '123456789012',
      panNumber: 'ABCDE1234F',
    })
  })

  it('prefills NGO entity fields and applicability flags from profile_data', () => {
    expect(
      getUserFormDefaults(
        user({
          user_type: 'ngo',
          profile_data: {
            twelve_a_number: '12A-99',
            darpan_id: 'MH/2020/0123456',
            verification_documents: {
              ngo: {
                entered_fields: {
                  registration_type: 'Section 8',
                  registration_number: 'REG-S8',
                  pan: 'AAATA1234B',
                  cin: 'U85100MH2020NPL123456',
                  section8_licence: 'LIC-88',
                  tan: 'MUMT12345A',
                  gst: '27AAATA1234B1Z5',
                  applicability_flags: {
                    hasTan: true,
                    hasGst: true,
                    hasItr7: true,
                  },
                },
              },
            },
          },
        })
      )
    ).toMatchObject({
      category: 'ngo',
      ngoRegistrationType: 'Section 8',
      registrationNumber: 'REG-S8',
      panNumber: 'AAATA1234B',
      ngoCinNumber: 'U85100MH2020NPL123456',
      ngoSection8LicenceNumber: 'LIC-88',
      ngoTanNumber: 'MUMT12345A',
      ngoDarpanId: 'MH/2020/0123456',
      ngoGstNumber: '27AAATA1234B1Z5',
      ngoApplicability: expect.objectContaining({
        hasTan: true,
        has12AB: true,
        hasDarpan: true,
        hasGst: true,
        hasItr7: true,
        hasForeignContribution: false,
      }),
    })
  })
})

function makeMembers(count: number, designation = 'Trustee') {
  return Array.from({ length: count }, (_, idx) => ({
    id: `member-${idx + 1}`,
    name: `Member ${idx + 1}`,
    designation,
    pan: `ABCDE123${idx}F`,
    aadhaar: `12345678901${idx}`,
  }))
}

function ngoForm(overrides: Partial<VerificationFormData> = {}): VerificationFormData {
  const entityType = overrides.ngoRegistrationType || 'Trust'
  const defaultMembers =
    entityType === 'Society'
      ? makeMembers(7, 'Member')
      : entityType === 'Section 8'
        ? [
            ...makeMembers(2, 'Director'),
            ...makeMembers(2, 'Member').map((m, i) => ({ ...m, id: `member-${i + 3}` })),
          ]
        : makeMembers(1, 'Trustee')
  return {
    ...initialFormData,
    category: 'ngo',
    entityName: 'Asha Foundation',
    email: 'asha@example.org',
    contactNumber: '9999999999',
    ngoRegistrationType: entityType,
    registrationNumber: 'REG-1',
    panNumber: 'AAATA1234B',
    ngoMembers: defaultMembers,
    ...overrides,
  }
}

describe('getDetailsError for NGOs', () => {
  it('passes for Trust and Society without ngoAssociationNumber or CIN', () => {
    expect(getDetailsError(ngoForm({ ngoRegistrationType: 'Trust' }), true)).toBeNull()
    expect(getDetailsError(ngoForm({ ngoRegistrationType: 'Society' }), true)).toBeNull()
  })

  it('requires minimum members and valid PAN/Aadhaar/designation before proceeding to Step 2', () => {
    expect(
      getDetailsError(ngoForm({ ngoRegistrationType: 'Trust', ngoMembers: [] }), true)
    ).toMatch(/at least 1 trustee/i)
    expect(
      getDetailsError(ngoForm({ ngoRegistrationType: 'Society', ngoMembers: makeMembers(6, 'Member') }), true)
    ).toMatch(/at least 7 members/i)
    expect(
      getDetailsError(ngoForm({ ngoRegistrationType: 'Section 8', ngoCinNumber: 'U85100MH2020NPL123456', ngoSection8LicenceNumber: 'LIC-1', ngoMembers: makeMembers(3, 'Director') }), true)
    ).toMatch(/at least 4 director \/ members/i)
  })

  it('requires CIN and Section 8 Licence for Section 8 Company', () => {
    expect(getDetailsError(ngoForm({ ngoRegistrationType: 'Section 8' }), true)).toMatch(
      /CIN number and Section 8 Licence number/
    )
    expect(
      getDetailsError(
        ngoForm({
          ngoRegistrationType: 'Section 8',
          ngoCinNumber: 'U85100MH2020NPL123456',
          ngoSection8LicenceNumber: 'LIC-1',
        }),
        true
      )
    ).toBeNull()
  })

  it('enforces identifier and expiry validation when applicability toggles are enabled', () => {
    expect(
      getDetailsError(
        ngoForm({
          ngoApplicability: { ...initialFormData.ngoApplicability, hasTan: true },
        }),
        true
      )
    ).toMatch(/TAN number/)

    expect(
      getDetailsError(
        ngoForm({
          ngoApplicability: { ...initialFormData.ngoApplicability, has12AB: true },
          ngoTwelveANumber: '12A-1',
        }),
        true
      )
    ).toMatch(/12A expiry date is required/)

    expect(
      getDetailsError(
        ngoForm({
          ngoApplicability: { ...initialFormData.ngoApplicability, hasForeignContribution: true },
        }),
        true
      )
    ).toMatch(/FCRA registration number/)
  })
})

describe('buildInitiatePayload for NGOs', () => {
  it('includes entity-specific identifiers and applicability flags and clears Section 8 charity filings', () => {
    const uploaded = createDocumentMap('')
    const payload = buildInitiatePayload(
      'ngo',
      ngoForm({
        ngoRegistrationType: 'Section 8',
        ngoCinNumber: 'u85100mh2020npl123456',
        ngoSection8LicenceNumber: 'LIC-1',
        ngoTanNumber: 'mumt12345a',
        ngoDarpanId: 'MH/2020/1',
        ngoGstNumber: '27aaata1234b1z5',
        ngoApplicability: {
          ...initialFormData.ngoApplicability,
          hasTan: true,
          hasDarpan: true,
          hasGst: true,
          hasCharityFilings: true,
          hasItr7: true,
        },
      }),
      uploaded,
      { bankStatement: 'https://cdn.example.com/bank.pdf' },
      false
    )

    expect(payload).toMatchObject({
      action: 'initiate',
      registrationType: 'Section 8',
      panNumber: 'AAATA1234B',
      cinNumber: 'U85100MH2020NPL123456',
      section8LicenceNumber: 'LIC-1',
      tanNumber: 'MUMT12345A',
      darpanId: 'MH/2020/1',
      gstNumber: '27AAATA1234B1Z5',
      applicabilityFlags: expect.objectContaining({
        hasTan: true,
        hasDarpan: true,
        hasGst: true,
        hasItr7: true,
        hasCharityFilings: false,
      }),
    })
  })
})

describe('getDocumentSections & getRequiredDocs', () => {
  it('returns entity-specific, common, members KYC, and conditional sections for Trust, Society, and Section 8', () => {
    const trustSections = getDocumentSections(ngoForm({ ngoRegistrationType: 'Trust', ngoMembers: [] }))
    expect(trustSections.map((s) => s.title)).toEqual([
      'Trust Statutory Documents',
      'NGO Statutory & Financial Documents',
    ])
    expect(trustSections[0].items.map((i) => i.key)).toEqual([
      'ngoTrustRegistrationCertificate',
      'ngoTrustDeed',
      'ngoTrusteesKyc',
    ])

    const trustWithMembers = getDocumentSections(
      ngoForm({
        ngoRegistrationType: 'Trust',
        ngoMembers: [
          {
            id: 'member-1',
            name: 'Ramesh Kumar',
            designation: 'Managing Trustee',
            pan: 'ABCDE1234F',
            aadhaar: '123456789012',
          },
        ],
      })
    )
    expect(trustWithMembers.map((s) => s.title)).toEqual([
      'Trust Statutory Documents',
      'NGO Statutory & Financial Documents',
      'Members KYC Documents',
    ])
    expect(trustWithMembers[2].groups?.[0]).toMatchObject({
      title: 'Ramesh Kumar',
      subtitle: 'Managing Trustee',
    })
    expect(trustWithMembers[2].items.map((i) => i.key)).toEqual([
      'ngoMember_member-1_pan',
      'ngoMember_member-1_aadhaar',
    ])

    const societySections = getDocumentSections(
      ngoForm({
        ngoRegistrationType: 'Society',
        ngoMembers: [],
        ngoApplicability: { ...initialFormData.ngoApplicability, hasCsrFunding: true },
        ngoCsr1RegistrationNumber: 'CSR0001',
      })
    )
    expect(societySections.map((s) => s.title)).toEqual([
      'Society Statutory Documents',
      'NGO Statutory & Financial Documents',
      'Additional Documents',
    ])
    expect(societySections[0].items.map((i) => i.key)).toEqual([
      'ngoSocietyRegistrationCertificate',
      'ngoMoa',
      'ngoSocietyRulesByelaws',
      'ngoSocietyGoverningBodyKyc',
    ])
    expect(societySections[2].items.map((i) => i.key)).toEqual(['ngoCsr1Certificate'])

    const section8Required = getRequiredDocs(
      ngoForm({
        ngoRegistrationType: 'Section 8',
        ngoApplicability: { ...initialFormData.ngoApplicability, hasCharityFilings: true },
      })
    )
    expect(section8Required).toContain('ngoSection8IncorporationCertificate')
    expect(section8Required).toContain('ngoMoa')
    expect(section8Required).toContain('ngoSection8Aoa')
    expect(section8Required).toContain('ngoSection8RocFilings')
    expect(section8Required).not.toContain('ngoAnnualCharityFilings')
    expect(getAllDisplayedDocKeys(ngoForm({ ngoRegistrationType: 'Section 8' }))).toEqual(
      section8Required
    )
  })

  it('preserves individual and company required docs', () => {
    expect(
      getRequiredDocs({ ...initialFormData, category: 'individual' })
    ).toEqual(['individualAadhaar', 'individualPanCard', 'bankStatement'])

    expect(
      getRequiredDocs({ ...initialFormData, category: 'company', companyGstApplicable: true })
    ).toEqual([
      'companyIncorporationCertificate',
      'companyPanCard',
      'companyAddressProof',
      'bankStatement',
      'companyGstCertificate',
    ])
  })
})
