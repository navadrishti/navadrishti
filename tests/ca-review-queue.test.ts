import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { listCAQueue, mapQueueItem } from '@/lib/ca-review/queue'
import type { VerificationQueueRow } from '@/lib/ca-review/queue-config'
import { getCAReview, getOcrDocumentPriority } from '@/lib/ca-review/review'
import { createSupabaseFake, type FakeResult } from './support/supabase-fake'

const mocks = vi.hoisted(() => ({ from: vi.fn(), extract: vi.fn() }))

vi.mock('server-only', () => ({}))
vi.mock('@/lib/db', () => ({ supabase: { from: mocks.from }, db: {} }))
vi.mock('@/lib/gemini-vision', () => ({
  extractVisibleKycFields: mocks.extract,
  canonicalizeOcrLabel: (label: unknown) => typeof label === 'string' ? label : '',
  isGeminiOcrUnavailable: (error: unknown) => /GEMINI_API_KEY is missing|401|403|429|RESOURCE_EXHAUSTED|quota/i.test(String(error)),
  isGeminiQuotaUnavailable: (error: unknown) => /429|RESOURCE_EXHAUSTED|quota/i.test(String(error)),
}))

function useDb(responses: Record<string, FakeResult[]> = {}) {
  const fake = createSupabaseFake(responses)
  mocks.from.mockImplementation(fake.from)
  return fake
}

type Profile = Record<string, unknown>

function row(
  extra: Partial<VerificationQueueRow> = {},
  user: Record<string, unknown> = {},
  profile: Profile = {}
): VerificationQueueRow {
  return {
    id: 4,
    user_id: 9,
    verification_status: 'pending',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-02T00:00:00Z',
    users: [{ id: 9, name: 'Ramesh Kumar', email: 'r@example.in', phone: '9999999999', profile_data: profile, ...user }],
    ...extra,
  }
}

function withDocs(profileKey: string, documents: Record<string, string>, block: Record<string, unknown> = {}): Profile {
  return { verification_documents: { [profileKey]: { documents, ...block } } }
}

const panUrl = 'https://res.cloudinary.com/demo/raw/upload/pan.pdf'
const aadhaarUrl = 'https://res.cloudinary.com/demo/raw/upload/aadhaar.pdf'
const individualProfile = withDocs(
  'individual',
  { individualPanCard: panUrl, individualAadhaar: aadhaarUrl },
  { submitted_at: '2026-01-01T10:00:00Z', entered_fields: { aadhaar: '123456789012', pan: 'ENTERED1234' } }
)

beforeEach(() => {
  vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'demo')
  mocks.from.mockReset()
  mocks.extract.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('mapQueueItem', () => {
  it('maps an individual submission', () => {
    const item = mapQueueItem('individuals', row({ pan_number: 'ABCDE1234F' }, {}, individualProfile))
    expect(item).toMatchObject({
      id: 4,
      user_id: 9,
      email: 'r@example.in',
      phone: '9999999999',
      name: 'Ramesh Kumar',
      aadhaar: '123456789012',
      pan: 'ABCDE1234F',
      verification_status: 'pending',
      submitted_at: '2026-01-01T10:00:00Z',
      documents_total: 2,
      ocr_error: '',
    })
    expect(item.field_comparisons).toHaveLength(6)
    expect(item.ca_badge_number).toBeNull()
    expect(item.reverification_pending).toBe(false)
  })

  it('hides leftover documents and KYC after an account is unverified', () => {
    const item = mapQueueItem(
      'individuals',
      row(
        { verification_status: 'unverified', pan_number: 'PQRSTUB212', aadhaar_number: '123456789012' },
        { verification_status: 'unverified' },
        withDocs('individual', {
          individualPanCard: panUrl,
          individualAadhaar: aadhaarUrl,
          bankStatement: panUrl,
        })
      )
    )
    expect(item).toMatchObject({
      verification_status: 'unverified',
      documents_total: 0,
      pan: '',
      aadhaar: '',
    })
    expect(item.documents).toEqual([])
  })

  it('treats an admin unverified override as unverified even if the type row is still pending', () => {
    const item = mapQueueItem(
      'individuals',
      row({ verification_status: 'pending', pan_number: 'ABCDE1234F' }, { verification_status: 'unverified' }, individualProfile)
    )
    expect(item.verification_status).toBe('unverified')
    expect(item.documents_total).toBe(0)
    expect(item.pan).toBe('')
  })

  it('exposes the CA badge on verified accounts', () => {
    const item = mapQueueItem(
      'individuals',
      row(
        { verification_status: 'verified' },
        { verification_status: 'verified' },
        { ca_badge_number: 'ND-CA-ABCDEF12' }
      )
    )
    expect(item.ca_badge_number).toBe('ND-CA-ABCDEF12')
    expect(item.reverification_pending).toBe(false)
  })

  it.each([
    [{ verification_status: null }, { verification_status: 'pending' }, 'pending'],
    [{ verification_status: null }, {}, 'unverified'],
    [{ verification_status: 'rejected' }, { verification_status: 'pending' }, 'rejected'],
  ] as const)('resolves status from %j and user %j', (rowExtra, user, expected) => {
    expect(mapQueueItem('individuals', row(rowExtra, user)).verification_status).toBe(expected)
  })

  it('falls back to row timestamps for submitted_at', () => {
    expect(mapQueueItem('individuals', row()).submitted_at).toBe('2026-01-02T00:00:00Z')
    expect(mapQueueItem('individuals', row({ updated_at: null })).submitted_at).toBe('2026-01-01T00:00:00Z')
  })

  it('maps a company submission', () => {
    const item = mapQueueItem(
      'companies',
      row(
        { company_name: null, gst_number: null },
        { name: 'Acme', work_experience: 'Builds things' },
        withDocs('company', {}, { entered_fields: { gst: '27AAAPL1234C1Z5', pan: 'AAAPL1234C', cin: 'U1' } })
      )
    )
    expect(item).toMatchObject({
      company_name: 'Acme',
      business_description: 'Builds things',
      gst: '27AAAPL1234C1Z5',
      pan: 'AAAPL1234C',
      cin: 'U1',
    })
  })

  it('maps an NGO submission with expiry fallbacks and allotted tags', () => {
    const item = mapQueueItem(
      'ngos',
      row(
        { ngo_name: 'Seva Trust', registration_number: 'REG-1', registration_type: 'trust', fcra_number: null },
        { verification_status: 'verified' },
        {
          twelve_a_number: 'T12',
          fcra_expiry_date: '2098-01-01',
          reverification_pending: true,
          ca_compliance_tags: ['twelve_a', 'csr1'],
          document_expiries: { csr1: { label: 'CSR-1', valid_until: '2097-05-05' } },
          verification_documents: {
            ngo: { entered_fields: { fcra_number: 'F1', eighty_g: 'E80', twelve_a_expiry: '2096-02-02' } },
          },
        }
      )
    )
    expect(item).toMatchObject({
      ngo_name: 'Seva Trust',
      registration_number: 'REG-1',
      registration_type: 'trust',
      fcra_number: 'F1',
      fcra_expiry: '2098-01-01',
      twelve_a: 'T12',
      twelve_a_expiry: '2096-02-02',
      eighty_g: 'E80',
      csr1_expiry: '2097-05-05',
      reverification_pending: true,
      allotted_compliance_tags: ['twelve_a', 'csr1'],
    })
    expect(item.compliance_tag_options).toHaveLength(7)
    expect(item.checklist_review).toBeTruthy()
    expect(item.checklist_review?.kycItems.length).toBeGreaterThan(0)
    expect(item.checklist_review?.operationalAuditItems.length).toBeGreaterThan(0)
    const options = item.compliance_tag_options as Array<{ key: string; eligible: boolean }>
    expect(
      options
        .filter((option) => ['trust', 'society', 'section_8'].includes(option.key))
        .map((option) => [option.key, option.eligible])
    ).toEqual([
      ['trust', true],
      ['society', false],
      ['section_8', false],
    ])
  })

  it('hides allotted tags until the NGO is verified', () => {
    const item = mapQueueItem(
      'ngos',
      row({ verification_status: 'pending' }, { verification_status: 'pending' }, { ca_compliance_tags: ['csr1'] })
    )
    expect(item.allotted_compliance_tags).toEqual([])
  })

  it('uses staged reverification registration_type for compliance tag options', () => {
    const item = mapQueueItem(
      'ngos',
      row(
        { ngo_name: 'Seva Society', registration_type: 'Trust' },
        { verification_status: 'verified' },
        {
          reverification_pending: true,
          verification_documents: {
            ngo: {
              reverification_documents: { ngoRegistrationCertificate: panUrl },
              reverification_details: { registration_type: 'Society' },
            },
          },
        }
      )
    )
    const options = item.compliance_tag_options as Array<{ key: string; eligible: boolean }>
    expect(item.registration_type).toBe('Society')
    expect(options.find((o) => o.key === 'society')?.eligible).toBe(true)
    expect(options.find((o) => o.key === 'trust')?.eligible).toBe(false)
    expect(options.find((o) => o.key === 'section_8')?.eligible).toBe(false)
  })

  it('maps Task 1.2 NGO entity fields, registered address, and applicability flags', () => {
    const item = mapQueueItem(
      'ngos',
      row(
        { ngo_name: 'Asha Section 8 Foundation', registration_number: 'INC-101', registration_type: 'Section 8' },
        { verification_status: 'pending', city: 'Pune', state_province: 'Maharashtra', pincode: '411001' },
        {
          registration_date: '2021-06-15',
          ngo_headquarters: { address_line: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001', country: 'India' },
          verification_documents: {
            ngo: {
              entered_fields: {
                cin: 'U85100MH2021NPL123456',
                section8_licence: 'S8-LIC-99',
                tan: 'PUNE12345A',
                darpan_id: 'MH/2021/0001234',
                gst: '27AAAPL1234C1Z5',
                applicability_flags: { hasTan: true, hasDarpan: true, hasGst: true, hasCharityFilings: true },
              },
              operational_audit_applicability_flags: { hasGrants: true, hasVendorAgreements: false },
            },
          },
        }
      )
    )

    expect(item).toMatchObject({
      registration_type: 'Section 8',
      cin: 'U85100MH2021NPL123456',
      section8_licence: 'S8-LIC-99',
      tan: 'PUNE12345A',
      darpan_id: 'MH/2021/0001234',
      gst: '27AAAPL1234C1Z5',
      registration_date: '2021-06-15',
      registered_address: '12 MG Road, Pune, Maharashtra, 411001, India',
      operational_audit_applicability_flags: { hasGrants: true, hasVendorAgreements: false },
    })
    expect(item.applicability_flags).toMatchObject({
      hasTan: true,
      hasDarpan: true,
      hasGst: true,
      hasCharityFilings: false,
    })
  })

  it('merges staged reverification entity fields and strips them when unverified', () => {
    const reverifyingItem = mapQueueItem(
      'ngos',
      row(
        { ngo_name: 'Seva Trust', registration_type: 'Trust' },
        { verification_status: 'verified' },
        {
          reverification_pending: true,
          registered_address: '45 Civil Lines, Jaipur',
          registration_date: '2019-03-10',
          verification_documents: {
            ngo: {
              entered_fields: {
                tan: 'JPR11111A',
                applicability_flags: { hasTan: true, hasGst: false },
              },
              reverification_entered_fields: {
                gst: '08AAAPL1234C1Z9',
                applicability_flags: { hasGst: true },
              },
            },
          },
        }
      )
    )

    expect(reverifyingItem).toMatchObject({
      tan: 'JPR11111A',
      gst: '08AAAPL1234C1Z9',
      registered_address: '45 Civil Lines, Jaipur',
      registration_date: '2019-03-10',
    })
    expect(reverifyingItem.applicability_flags).toMatchObject({
      hasTan: true,
      hasGst: true,
    })

    const unverifiedItem = mapQueueItem(
      'ngos',
      row(
        { ngo_name: 'Seva Trust', registration_type: 'Section 8', verification_status: 'unverified' },
        { verification_status: 'unverified' },
        {
          registration_date: '2019-03-10',
          registered_address: '45 Civil Lines, Jaipur',
          verification_documents: {
            ngo: {
              entered_fields: {
                cin: 'U85100MH2021NPL123456',
                section8_licence: 'S8-LIC-99',
                tan: 'JPR11111A',
                darpan_id: 'RJ/2021/1',
                gst: '08AAAPL1234C1Z9',
                applicability_flags: { hasTan: true },
              },
              operational_audit_applicability_flags: { hasGrants: true },
            },
          },
        }
      )
    )

    expect(unverifiedItem).toMatchObject({
      cin: '',
      section8_licence: '',
      tan: '',
      darpan_id: '',
      gst: '',
      registration_date: '',
      registered_address: '',
      applicability_flags: {},
      operational_audit_applicability_flags: {},
    })
  })
})

describe('listCAQueue', () => {
  it('queries the latest 100 rows for the type', async () => {
    const fake = useDb()
    await listCAQueue('companies', 'all')
    expect(fake.queries[0].table).toBe('company_verifications')
    expect(fake.queries[0].filters).toEqual([
      ['select', expect.stringContaining('company_name')],
      ['order', 'updated_at', { ascending: false }],
      ['limit', 100],
    ])
  })

  it.each([
    ['verified', ['eq', 'verification_status', 'verified']],
    ['pending', ['eq', 'verification_status', 'pending']],
    ['unverified', ['eq', 'verification_status', 'pending']],
  ])('filters %s rows', async (status, filter) => {
    const fake = useDb()
    await listCAQueue('individuals', status)
    expect(fake.queries[0].filters).toContainEqual(filter)
  })

  it('keeps pending rows on the pending tab and ignores leftover unverified files', async () => {
    useDb({
      'individual_verifications.select': [
        {
          data: [
            row({ id: 2, verification_status: 'pending' }),
          ],
        },
        { data: [] },
      ],
    })
    const items = await listCAQueue('individuals', 'pending')
    expect(items.map((item) => item.id)).toEqual([2])
  })

  it('keeps every row for other statuses', async () => {
    useDb({ 'individual_verifications.select': [{ data: [row({ id: 1, verification_status: 'verified' })] }] })
    expect(await listCAQueue('individuals', 'verified')).toHaveLength(1)
  })

  it('throws when the query fails', async () => {
    useDb({ 'company_verifications.select': [{ error: { message: 'boom' } }] })
    await expect(listCAQueue('companies', 'pending')).rejects.toEqual({ message: 'boom' })
  })

  it('appends verified NGOs with a pending reverification', async () => {
    const fake = useDb({
      'ngo_verifications.select': [
        { data: [row({ id: 1, verification_status: 'pending' })] },
        {
          data: [
            row({ id: 1, verification_status: 'verified' }, { verification_status: 'verified' }, { reverification_pending: true }),
            row({ id: 5, verification_status: 'verified' }, { verification_status: 'verified' }, { reverification_pending: true }),
            row({ id: 6, verification_status: 'verified' }, { verification_status: 'verified' }),
          ],
        },
      ],
    })
    const items = await listCAQueue('ngos', 'pending')
    expect(items.map((item) => [item.id, item.reverification_pending])).toEqual([
      [1, false],
      [5, true],
    ])
    expect(fake.queries[1].filters).toContainEqual(['eq', 'verification_status', 'verified'])
    expect(fake.queries[1].filters).toContainEqual(['limit', 200])
  })

  it('still returns pending NGOs when the reverification lookup fails', async () => {
    useDb({
      'ngo_verifications.select': [{ data: [row({ id: 1 })] }, { error: { message: 'down' } }],
    })
    expect((await listCAQueue('ngos', 'pending')).map((item) => item.id)).toEqual([1])
  })

  it('skips the reverification lookup for other statuses and types', async () => {
    const ngo = useDb()
    await listCAQueue('ngos', 'verified')
    expect(ngo.queries).toHaveLength(1)
    const company = useDb()
    await listCAQueue('companies', 'verified')
    expect(company.queries).toHaveLength(1)
  })
})

describe('getCAReview', () => {
  const cacheKey = (url: string) => `${url}::gemini-verbatim-v9`

  it('throws a 404 when the record is missing', async () => {
    useDb({ 'individual_verifications.select': [{ error: { message: 'no rows' } }] })
    await expect(getCAReview('individuals', 4)).rejects.toMatchObject({
      name: 'CAReviewError',
      message: 'Verification record not found',
      status: 404,
    })
  })

  it('skips OCR when no Gemini key is configured', async () => {
    vi.stubEnv('GEMINI_API_KEY', '')
    const fake = useDb({ 'individual_verifications.select': [{ data: row({}, {}, individualProfile) }] })
    const review = await getCAReview('individuals', 4)
    expect(mocks.extract).not.toHaveBeenCalled()
    expect(review.documents.map((doc) => doc.ocr_status)).toEqual(['skipped', 'skipped'])
    expect(review.ocr_error).toBe('Document reading is not configured.')
    expect(fake.writes('users')).toHaveLength(0)
  })

  it('uses cached OCR fields without calling Gemini', async () => {
    vi.stubEnv('GEMINI_API_KEY', '')
    const profile = withDocs(
      'individual',
      { individualPanCard: panUrl },
      { ocr_cache: { [cacheKey(panUrl)]: { fields: [{ label: 'PAN Number', value: 'ABCDE1234F' }] } } }
    )
    const fake = useDb({ 'individual_verifications.select': [{ data: row({ pan_number: 'ABCDE1234F' }, {}, profile) }] })
    const review = await getCAReview('individuals', 4)
    expect(mocks.extract).not.toHaveBeenCalled()
    expect(review.documents[0]).toMatchObject({ ocr_status: 'completed', ocr_fields: [{ label: 'PAN Number', value: 'ABCDE1234F' }] })
    expect(review.field_comparisons?.find((entry) => entry.field === 'PAN Number')?.status).toBe('match')
    expect(fake.writes('users')).toHaveLength(0)
  })

  it('reads documents and caches the result', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    mocks.extract.mockImplementation(async ({ fileUrl }: { fileUrl: string }) =>
      fileUrl === panUrl
        ? [{ label: 'PAN Number', value: 'ABCDE9999F' }]
        : [{ label: 'Aadhaar Number', value: '1234 5678 9012' }]
    )
    const fake = useDb({
      'individual_verifications.select': [{ data: row({ pan_number: 'ABCDE1234F' }, {}, individualProfile) }],
      'users.select': [{ data: { profile_data: individualProfile } }],
    })
    const review = await getCAReview('individuals', 4)

    expect(mocks.extract).toHaveBeenCalledWith({ label: 'PAN Card', fileName: 'pan.pdf', fileUrl: panUrl })
    expect(review.ocr_error).toBe('')
    expect(review.field_comparisons?.find((entry) => entry.field === 'PAN Number')).toMatchObject({
      status: 'mismatch',
      deviations: ['Form input'],
    })

    const [update] = fake.writes('users')
    expect(update.filters).toContainEqual(['eq', 'id', 9])
    const cache = (update.payload as { profile_data: Profile }).profile_data.verification_documents as Record<string, Profile>
    expect(Object.keys(cache.individual.ocr_cache as Profile)).toEqual([cacheKey(panUrl), cacheKey(aadhaarUrl)])
    expect(cache.individual.entered_fields).toEqual({ aadhaar: '123456789012', pan: 'ENTERED1234' })
  })

  it('marks unreadable documents as failed', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    mocks.extract.mockRejectedValueOnce(new Error('bad scan')).mockResolvedValueOnce([])
    useDb({ 'individual_verifications.select': [{ data: row({}, {}, individualProfile) }] })
    const review = await getCAReview('individuals', 4)
    expect(review.documents.map((doc) => doc.ocr_status)).toEqual(['failed', 'completed'])
    expect(review.ocr_error).toBe('Some documents could not be read. Open them and compare manually.')
  })

  it('stops calling Gemini once the service is unavailable', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    mocks.extract.mockRejectedValue(new Error('403 API key not valid'))
    useDb({ 'individual_verifications.select': [{ data: row({}, {}, individualProfile) }] })
    const review = await getCAReview('individuals', 4)
    expect(mocks.extract).toHaveBeenCalledTimes(1)
    expect(review.documents.map((doc) => doc.ocr_status)).toEqual(['skipped', 'skipped'])
    expect(review.ocr_error).toBe('Document reading is unavailable right now. Open the files and compare them manually.')
  })

  describe('with more documents than the OCR limit', () => {
    const urls = Array.from({ length: 14 }, (_, index) => `https://res.cloudinary.com/demo/raw/upload/doc-${index + 1}.pdf`)
    const documents = Object.fromEntries(urls.map((url, index) => [`companyDoc${index + 1}`, url]))

    it('keeps every document but only reads the first seven', async () => {
      vi.stubEnv('GEMINI_API_KEY', 'key')
      mocks.extract.mockResolvedValue([{ label: 'GSTIN', value: '27AAAPL1234C1Z5' }])
      const fake = useDb({
        'company_verifications.select': [{ data: row({ company_name: 'Acme' }, {}, withDocs('company', documents)) }],
        'users.select': [{ data: { profile_data: withDocs('company', documents) } }],
      })
      const review = await getCAReview('companies', 4)

      expect(review.documents.map((doc) => doc.file_url)).toEqual(urls)
      expect(review.documents_total).toBe(14)
      expect(mocks.extract).toHaveBeenCalledTimes(7)
      expect(mocks.extract).not.toHaveBeenCalledWith(expect.objectContaining({ fileUrl: urls[7] }))
      expect(review.documents.map((doc) => doc.ocr_status)).toEqual([...Array(7).fill('completed'), ...Array(7).fill('skipped')])
      expect(review.documents[13].ocr_fields).toEqual([])
      expect(review.ocr_error).toBe('Only the first 7 documents were read automatically. Open the rest and compare manually.')

      const cache = ((fake.writes('users')[0].payload as { profile_data: Profile }).profile_data
        .verification_documents as Record<string, Profile>).company.ocr_cache as Profile
      expect(Object.keys(cache)).toHaveLength(7)
    })

    it('still uses cached OCR for documents past the limit', async () => {
      vi.stubEnv('GEMINI_API_KEY', 'key')
      mocks.extract.mockResolvedValue([{ label: 'GSTIN', value: '27AAAPL1234C1Z5' }])
      const ocr_cache = { [cacheKey(urls[13])]: { fields: [{ label: 'CIN', value: 'U12345MH2020PTC123456' }] } }
      useDb({ 'company_verifications.select': [{ data: row({}, {}, withDocs('company', documents, { ocr_cache })) }] })
      const review = await getCAReview('companies', 4)

      expect(mocks.extract).toHaveBeenCalledTimes(7)
      expect(review.documents[12].ocr_status).toBe('skipped')
      expect(review.documents[13]).toMatchObject({
        ocr_status: 'completed',
        ocr_fields: [{ label: 'CIN', value: 'U12345MH2020PTC123456' }],
      })
    })

    it('reports a missing key ahead of the limit note', async () => {
      vi.stubEnv('GEMINI_API_KEY', '')
      useDb({ 'company_verifications.select': [{ data: row({}, {}, withDocs('company', documents)) }] })
      const review = await getCAReview('companies', 4)
      expect(review.documents).toHaveLength(14)
      expect(review.ocr_error).toBe('Document reading is not configured.')
    })
  })

  it('persists NGO certificate expiries read by OCR', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    const certUrl = 'https://res.cloudinary.com/demo/raw/upload/12a.pdf'
    mocks.extract.mockResolvedValue([{ label: 'Valid Until', value: '31/12/2099' }])
    const profile = withDocs('ngo', { ngoTwelveACertificate: certUrl }, { entered_fields: { twelve_a: 'T12', twelve_a_expiry: '2090-01-01' } })
    const fake = useDb({
      'ngo_verifications.select': [{ data: row({ ngo_name: 'Seva' }, {}, profile) }],
      'users.select': [{ data: { profile_data: profile } }],
    })
    const review = await getCAReview('ngos', 4)
    expect(review).toMatchObject({ twelve_a_expiry: '2090-01-01', ocr_expiries: { twelve_a: '2099-12-31' } })
    const twelveAOption = (review.compliance_tag_options as Array<Record<string, unknown>>).find(
      (option) => option.key === 'twelve_a'
    )
    expect(twelveAOption).toMatchObject({ expiry_mismatch: true, eligible: false })
    const [update] = fake.writes('users')
    const block = ((update.payload as { profile_data: Profile }).profile_data.verification_documents as Record<string, Profile>).ngo
    expect(block.ocr_expiries).toEqual({ twelve_a: '2099-12-31' })
  })

  it('prioritizes core registration, tax, and compliance docs over secondary or operational docs within MAX_OCR_DOCS', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    mocks.extract.mockResolvedValue([{ label: 'Registration Number', value: 'REG-1' }])

    const docUrl = (name: string) => `https://res.cloudinary.com/demo/raw/upload/${name}.pdf`
    const ngoDocuments = {
      ngoTrialBalanceLedgers: docUrl('trial-balance'),
      ngoMeetingMinutesResolutions: docUrl('minutes'),
      ngoAuditedFinancialStatements: docUrl('audited'),
      ngoTrusteesKyc: docUrl('trustees-kyc'),
      ngoBankSignatoryResolutions: docUrl('signatories'),
      ngoAddressProof: docUrl('address-proof'),
      ngoTanDocument: docUrl('tan'),
      ngoCsr1Certificate: docUrl('csr1'),
      ngoTwelveACertificate: docUrl('12a'),
      ngoTrustDeed: docUrl('trust-deed'),
      ngoPanCard: docUrl('pan'),
      ngoTrustRegistrationCertificate: docUrl('trust-reg'),
    }

    expect(getOcrDocumentPriority({ key: 'ngoTrustRegistrationCertificate' })).toBeLessThan(
      getOcrDocumentPriority({ key: 'ngoTrustDeed' })
    )
    expect(getOcrDocumentPriority({ key: 'ngoTwelveACertificate' })).toBeLessThan(
      getOcrDocumentPriority({ key: 'ngoAddressProof' })
    )
    expect(getOcrDocumentPriority({ key: 'ngoAddressProof' })).toBeLessThan(
      getOcrDocumentPriority({ key: 'ngoMeetingMinutesResolutions' })
    )
    expect(getOcrDocumentPriority({ key: 'ngoMeetingMinutesResolutions' })).toBeLessThan(
      getOcrDocumentPriority({ key: 'ngoTrialBalanceLedgers' })
    )

    const profile = withDocs('ngo', ngoDocuments)
    useDb({
      'ngo_verifications.select': [{ data: row({ ngo_name: 'Seva Trust', registration_type: 'Trust' }, {}, profile) }],
      'users.select': [{ data: { profile_data: profile } }],
    })

    const review = await getCAReview('ngos', 4)

    expect(mocks.extract).toHaveBeenCalledTimes(7)
    const extractedUrls = mocks.extract.mock.calls.map((call) => call[0].fileUrl)
    expect(extractedUrls).toEqual([
      docUrl('pan'),
      docUrl('trust-reg'),
      docUrl('trust-deed'),
      docUrl('csr1'),
      docUrl('12a'),
      docUrl('address-proof'),
      docUrl('tan'),
    ])
    expect(extractedUrls).not.toContain(docUrl('trial-balance'))
    expect(extractedUrls).not.toContain(docUrl('minutes'))
    expect(extractedUrls).not.toContain(docUrl('trustees-kyc'))
    expect(review.documents.map((doc) => doc.key)).toEqual(Object.keys(ngoDocuments))
    expect(review.documents.find((doc) => doc.key === 'ngoTrustRegistrationCertificate')?.ocr_status).toBe('completed')
    expect(review.documents.find((doc) => doc.key === 'ngoTrialBalanceLedgers')?.ocr_status).toBe('skipped')
    expect(review.ocr_error).toBe('Only the first 7 documents were read automatically. Open the rest and compare manually.')
  })

  it('does not count cached documents against the 7-document OCR call budget', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    mocks.extract.mockResolvedValue([{ label: 'PAN Number', value: 'ABCDE1234F' }])

    const docUrl = (name: string) => `https://res.cloudinary.com/demo/raw/upload/${name}.pdf`
    const ngoDocuments = {
      ngoTrustRegistrationCertificate: docUrl('trust-reg'),
      ngoPanCard: docUrl('pan'),
      ngoTrustDeed: docUrl('trust-deed'),
      ngoTwelveACertificate: docUrl('12a'),
      ngoEightyGCertificate: docUrl('80g'),
      ngoCsr1Certificate: docUrl('csr1'),
      ngoFcraPhoto: docUrl('fcra'),
      ngoTanDocument: docUrl('tan'),
      ngoDarpanIdProof: docUrl('darpan'),
    }
    const ocr_cache = {
      [cacheKey(docUrl('trust-reg'))]: { fields: [{ label: 'Registration Number', value: 'REG-1' }] },
      [cacheKey(docUrl('pan'))]: { fields: [{ label: 'PAN Number', value: 'ABCDE1234F' }] },
    }
    const profile = withDocs('ngo', ngoDocuments, { ocr_cache })
    useDb({
      'ngo_verifications.select': [{ data: row({ ngo_name: 'Seva Trust' }, {}, profile) }],
      'users.select': [{ data: { profile_data: profile } }],
    })

    const review = await getCAReview('ngos', 4)
    expect(mocks.extract).toHaveBeenCalledTimes(7)
    expect(review.documents.every((doc) => doc.ocr_status === 'completed')).toBe(true)
    expect(review.ocr_error).toBe('')
    expect(review.checklist_review).toBeDefined()
  })

  it('attaches checklist_review evaluation for NGO reviews with advisory flags and operational audit track', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    const docUrl = (name: string) => `https://res.cloudinary.com/demo/raw/upload/${name}.pdf`
    mocks.extract.mockResolvedValue([{ label: 'PAN Number', value: 'ABCDE1234F' }])

    const profile = withDocs(
      'ngo',
      {
        ngoSocietyRegistrationCertificate: docUrl('society-reg'),
        ngoPanCard: docUrl('pan'),
      },
      {
        entered_fields: {
          pan: 'ABCDE1234F',
          registration_number: 'SOC-1',
          registration_type: 'Society',
          applicability_flags: { hasTan: false, has12AB: false },
        },
        operational_audit_documents: {
          ngoTrialBalanceLedgers: docUrl('trial-balance'),
        },
        operational_audit_status: 'submitted',
        operational_audit_applicability_flags: { hasGrants: true },
      }
    )

    useDb({
      'ngo_verifications.select': [
        { data: row({ ngo_name: 'Nav Society', registration_type: 'Society' }, {}, profile) },
      ],
      'users.select': [{ data: { profile_data: profile } }],
    })

    const review = await getCAReview('ngos', 4)
    const checklistReview = review.checklist_review as {
      entityType: string
      kycItems: Array<{ key: string; status: string }>
      operationalAuditItems: Array<{ key: string; status: string }>
      flags: Array<{ code: string; itemKey?: string }>
    }

    expect(checklistReview.entityType).toBe('Society')
    expect(checklistReview.kycItems.find((entry) => entry.key === 'ngoPanCard')?.status).toBe('pending')
    expect(checklistReview.kycItems.find((entry) => entry.key === 'ngoTanDocument')?.status).toBe('not_applicable')
    expect(checklistReview.operationalAuditItems.find((entry) => entry.key === 'ngoTrialBalanceLedgers')?.status).toBe('pending')
    expect(checklistReview.operationalAuditItems.find((entry) => entry.key === 'ngoGrantAgreements')?.status).toBe('missing')
    expect(checklistReview.flags.some((flag) => flag.code === 'missing_required' && flag.itemKey === 'ngoMoa')).toBe(true)
    expect(checklistReview.flags.some((flag) => flag.code === 'missing_required' && flag.itemKey === 'ngoTanDocument')).toBe(false)
  })

  it('does not attach NGO checklist_review for individual or company CA reviews', async () => {
    vi.stubEnv('GEMINI_API_KEY', '')
    useDb({
      'individual_verifications.select': [{ data: row({}, {}, individualProfile) }],
    })
    const individualReview = await getCAReview('individuals', 4)
    expect(individualReview).not.toHaveProperty('checklist_review')

    useDb({
      'company_verifications.select': [
        { data: row({ company_name: 'Acme Pvt Ltd' }, {}, withDocs('company', { companyPanCard: panUrl })) },
      ],
    })
    const companyReview = await getCAReview('companies', 4)
    expect(companyReview).not.toHaveProperty('checklist_review')
  })

  it('maps NGO members and runs OCR on all member PAN/Aadhaar documents beyond MAX_OCR_DOCS = 7', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'key')
    const docUrl = (name: string) => `https://res.cloudinary.com/demo/raw/upload/${name}.pdf`
    const societyMembers = Array.from({ length: 7 }, (_, idx) => ({
      id: `member-${idx + 1}`,
      name: `Society Member ${idx + 1}`,
      designation: 'Member',
      pan: `ABCDE123${idx}F`,
      aadhaar: `12345678901${idx}`,
    }))
    const memberDocs = Object.fromEntries(
      societyMembers.flatMap((member) => [
        [`ngoMember_${member.id}_pan`, docUrl(`${member.id}-pan`)],
        [`ngoMember_${member.id}_aadhaar`, docUrl(`${member.id}-aadhaar`)],
      ])
    )
    const allDocs = {
      ngoSocietyRegistrationCertificate: docUrl('soc-reg'),
      ngoMoa: docUrl('moa'),
      ngoSocietyRulesByelaws: docUrl('rules'),
      ngoSocietyGoverningBodyKyc: docUrl('gov-kyc'),
      ngoPanCard: docUrl('ngo-pan'),
      ngoAddressProof: docUrl('ngo-addr'),
      ngoAuditedFinancialStatements: docUrl('audit'),
      bankStatement: docUrl('bank'),
      ...memberDocs,
    }

    mocks.extract.mockImplementation(async ({ fileUrl }: { fileUrl: string }) => {
      const m = fileUrl.match(/member-(\d+)-(pan|aadhaar)/)
      if (m) {
        const idx = Number(m[1]) - 1
        return m[2] === 'pan'
          ? [{ label: 'Name', value: `Society Member ${idx + 1}` }, { label: 'PAN Number', value: `ABCDE123${idx}F` }]
          : [{ label: 'Full Name', value: `Society Member ${idx + 1}` }, { label: 'Aadhaar Number', value: `12345678901${idx}` }]
      }
      return [{ label: 'Organization Name', value: 'Nav Society' }]
    })

    const profile = withDocs('ngo', allDocs, {
      entered_fields: {
        registration_type: 'Society',
        registration_number: 'SOC-10',
        pan: 'AAATS1234F',
        members: societyMembers,
      },
    })

    useDb({
      'ngo_verifications.select': [
        { data: row({ ngo_name: 'Nav Society', registration_type: 'Society' }, {}, profile) },
      ],
      'users.select': [{ data: { profile_data: profile } }],
    })

    const review = await getCAReview('ngos', 4)

    expect((review as { members?: unknown[] }).members).toHaveLength(7)
    // 7 non-member docs capped at MAX_OCR_DOCS + all 14 member PAN/Aadhaar docs = 21 calls
    expect(mocks.extract).toHaveBeenCalledTimes(21)
    for (const member of societyMembers) {
      expect(
        review.documents.find((doc) => doc.key === `ngoMember_${member.id}_pan`)?.ocr_status
      ).toBe('completed')
      expect(
        review.documents.find((doc) => doc.key === `ngoMember_${member.id}_aadhaar`)?.ocr_status
      ).toBe('completed')
      expect(
        review.field_comparisons?.find((entry) => entry.field === `${member.name} — PAN Number`)?.status
      ).toBe('match')
      expect(
        review.field_comparisons?.find((entry) => entry.field === `${member.name} — Aadhaar Number`)?.status
      ).toBe('match')
    }
  })
})
