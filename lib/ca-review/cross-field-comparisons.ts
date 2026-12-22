import type { CAFieldComparison, CAFieldComparisonSource, CAQueueType, CAReviewDocument } from '@/lib/ca-review-types'
import {
  getNgoChecklistItem,
  normalizeNgoEntityType,
  type NgoApplicabilityFlags,
  type NgoConditionKey,
  type NgoEntityType,
} from '@/lib/ngo-verification/checklist'
import {
  ngoMemberDocumentKey,
  normalizeNgoMembers,
} from '@/lib/ngo-verification/members'
import { compactId, valuesMatch, type FieldKind } from './field-matching'

type CrossFieldSpec = {
  field: string
  kind: FieldKind
  labels: string[]
  enteredKey?: string
  enteredValue?: string
  docKeys?: string[]
}

const FORM_INPUT_LABEL = 'Form input'

const INDIVIDUAL_CROSS_FIELDS: CrossFieldSpec[] = [
  { field: 'Name', kind: 'name', labels: ['Full Name', 'Name', 'Account Holder Name'], enteredKey: 'name' },
  { field: 'Date of Birth', kind: 'date', labels: ['Date of Birth'] },
  { field: "Father's Name", kind: 'name', labels: ["Father's Name"] },
  { field: 'Address', kind: 'address', labels: ['Permanent Address', 'Registered Address', 'Address'] },
  { field: 'Aadhaar Number', kind: 'id', labels: ['Aadhaar Number', 'Aadhaar'], enteredKey: 'aadhaar', docKeys: ['individualAadhaar'] },
  { field: 'PAN Number', kind: 'id', labels: ['PAN Number'], enteredKey: 'pan', docKeys: ['individualPanCard'] },
]

const COMPANY_CROSS_FIELDS: CrossFieldSpec[] = [
  { field: 'Name', kind: 'name', labels: ['Company Name', 'Legal Name', 'Organization Name', 'Name', 'Account Holder Name'], enteredKey: 'company_name' },
  { field: 'Address', kind: 'address', labels: ['Registered Office', 'Registered Address', 'Permanent Address', 'Address'] },
  { field: 'Date of Incorporation', kind: 'date', labels: ['Date of Incorporation', 'Date of Registration', 'Date of Birth'] },
  { field: 'PAN Number', kind: 'id', labels: ['PAN Number'], enteredKey: 'pan', docKeys: ['companyPanCard'] },
  { field: 'GSTIN', kind: 'id', labels: ['GSTIN', 'GST Number'], enteredKey: 'gst', docKeys: ['companyGstCertificate'] },
  { field: 'CIN', kind: 'id', labels: ['CIN'], enteredKey: 'cin', docKeys: ['companyIncorporationCertificate'] },
]

const NGO_REGISTRATION_DOC_KEYS: Record<NgoEntityType, string[]> = {
  Trust: ['ngoTrustRegistrationCertificate', 'ngoTrustDeed', 'ngoRegistrationCertificate'],
  Society: ['ngoSocietyRegistrationCertificate', 'ngoRegistrationCertificate'],
  'Section 8': [
    'ngoSection8IncorporationCertificate',
    'ngoSection8McaMasterData',
    'ngoSection8Licence',
    'ngoRegistrationCertificate',
  ],
}

const ALL_NGO_REGISTRATION_DOC_KEYS = Array.from(
  new Set(Object.values(NGO_REGISTRATION_DOC_KEYS).flat())
)

const NGO_NAME_DOC_KEYS = [
  'ngoTrustRegistrationCertificate',
  'ngoTrustDeed',
  'ngoSocietyRegistrationCertificate',
  'ngoMoa',
  'ngoSocietyRulesByelaws',
  'ngoSection8IncorporationCertificate',
  'ngoSection8McaMasterData',
  'ngoSection8Licence',
  'ngoSection8Aoa',
  'ngoRegistrationCertificate',
  'ngoTrustOrMoaAoa',
  'ngoPanCard',
  'ngoTanDocument',
  'ngoTwelveACertificate',
  'twelve_a',
  'ngoEightyGCertificate',
  'eighty_g',
  'ngoCsr1Certificate',
  'csr1',
  'ngoDarpanIdProof',
  'ngoGstRegistrationReturns',
  'ngoFcraPhoto',
  'fcra',
  'ngoItr7Returns',
  'ngoTaxAuditReports',
  'ngoSection8RocFilings',
  'ngoAuditedFinancialStatements',
  'bankStatement',
  'ngoFcraBankAccount',
]

const NGO_ADDRESS_DOC_KEYS = [
  'ngoAddressProof',
  'ngoSection8McaMasterData',
  'ngoSection8IncorporationCertificate',
  'ngoTrustRegistrationCertificate',
  'ngoTrustDeed',
  'ngoSocietyRegistrationCertificate',
  'ngoRegistrationCertificate',
  'ngoDarpanIdProof',
  'ngoGstRegistrationReturns',
]

const NGO_EXPIRY_LABELS = [
  'Valid Until',
  'Valid Till',
  'Valid Upto',
  'Expiry Date',
  'Date of Expiry',
]

export const NGO_NON_SECTION8_CIN_CHECK_KEYS = new Set([
  'ngoTrustRegistrationCertificate',
  'ngoTrustDeed',
  'ngoSocietyRegistrationCertificate',
  'ngoMoa',
  'ngoRegistrationCertificate',
  'ngoTrustOrMoaAoa',
])

function buildNgoCrossFields(item: Record<string, unknown>, documents: CAReviewDocument[]): CrossFieldSpec[] {
  const entityType = normalizeNgoEntityType(item.registration_type)
  const registrationDocKeys = entityType
    ? NGO_REGISTRATION_DOC_KEYS[entityType]
    : ALL_NGO_REGISTRATION_DOC_KEYS

  const rawFlags =
    item.applicability_flags && typeof item.applicability_flags === 'object' && !Array.isArray(item.applicability_flags)
      ? (item.applicability_flags as NgoApplicabilityFlags)
      : {}
  const hasExplicitFlags = Object.keys(rawFlags).length > 0

  const hasInput = (key: string) => Boolean(String(item[key] || '').trim())
  const hasDoc = (keys: string[]) => documents.some((doc) => keys.includes(doc.key))
  const isApplicable = (
    conditionKey: NgoConditionKey,
    inputKeys: string[],
    docKeys: string[],
    includeWhenNoFlags: boolean
  ) => {
    if (inputKeys.some(hasInput) || hasDoc(docKeys)) return true
    if (hasExplicitFlags && typeof rawFlags[conditionKey] === 'boolean') {
      return rawFlags[conditionKey] === true
    }
    return includeWhenNoFlags
  }

  const specs: CrossFieldSpec[] = [
    {
      field: 'Name',
      kind: 'name',
      labels: ['Organization Name', 'NGO Name', 'Legal Name', 'Company Name', 'Name', 'Account Holder Name'],
      enteredKey: 'ngo_name',
      docKeys: NGO_NAME_DOC_KEYS,
    },
    {
      field: 'Address',
      kind: 'address',
      labels: ['Registered Office', 'Registered Address', 'Permanent Address', 'Address'],
      enteredKey: 'registered_address',
      docKeys: NGO_ADDRESS_DOC_KEYS,
    },
    {
      field: 'Date of Registration',
      kind: 'date',
      labels: ['Date of Registration', 'Date of Incorporation', 'Approval Date'],
      enteredKey: 'registration_date',
      docKeys: registrationDocKeys,
    },
    {
      field: 'PAN Number',
      kind: 'id',
      labels: ['PAN Number'],
      enteredKey: 'pan',
      docKeys: ['ngoPanCard'],
    },
    {
      field: 'Registration Number',
      kind: 'id',
      labels: ['Registration Number'],
      enteredKey: 'registration_number',
      docKeys: registrationDocKeys,
    },
  ]

  const isSection8 =
    entityType === 'Section 8' ||
    (!entityType &&
      (hasInput('cin') ||
        hasDoc(['ngoSection8IncorporationCertificate', 'ngoSection8McaMasterData', 'ngoSection8Licence'])))

  if (isSection8) {
    specs.push({
      field: 'CIN',
      kind: 'id',
      labels: ['CIN'],
      enteredKey: 'cin',
      docKeys: ['ngoSection8IncorporationCertificate', 'ngoSection8McaMasterData', 'ngoSection8Licence', 'ngoSection8Aoa'],
    })
  }

  const includeSection8Licence =
    entityType === 'Section 8' ||
    (!entityType && (hasInput('section8_licence') || hasDoc(['ngoSection8Licence'])))

  if (includeSection8Licence) {
    specs.push({
      field: 'Section 8 Licence Number',
      kind: 'id',
      labels: ['Section 8 Licence Number', 'Section 8 Licence', 'Section 8 License'],
      enteredKey: 'section8_licence',
      docKeys: ['ngoSection8Licence', 'ngoSection8McaMasterData', 'ngoSection8IncorporationCertificate'],
    })
  }

  if (isApplicable('hasTan', ['tan'], ['ngoTanDocument'], false)) {
    specs.push({
      field: 'TAN Number',
      kind: 'id',
      labels: ['TAN Number', 'TAN'],
      enteredKey: 'tan',
      docKeys: ['ngoTanDocument'],
    })
  }

  if (isApplicable('hasDarpan', ['darpan_id'], ['ngoDarpanIdProof'], false)) {
    specs.push({
      field: 'NGO Darpan ID',
      kind: 'id',
      labels: ['NGO Darpan ID', 'Darpan ID'],
      enteredKey: 'darpan_id',
      docKeys: ['ngoDarpanIdProof'],
    })
  }

  if (isApplicable('hasGst', ['gst'], ['ngoGstRegistrationReturns'], false)) {
    specs.push({
      field: 'GSTIN',
      kind: 'id',
      labels: ['GSTIN', 'GST Number'],
      enteredKey: 'gst',
      docKeys: ['ngoGstRegistrationReturns'],
    })
  }

  if (isApplicable('hasForeignContribution', ['fcra_number', 'fcra_expiry'], ['ngoFcraPhoto', 'fcra'], true)) {
    specs.push(
      {
        field: 'FCRA Number',
        kind: 'id',
        labels: ['FCRA Number', 'FCRA'],
        enteredKey: 'fcra_number',
        docKeys: ['ngoFcraPhoto', 'fcra'],
      },
      {
        field: 'FCRA Expiry',
        kind: 'date',
        labels: ['FCRA Expiry', ...NGO_EXPIRY_LABELS],
        enteredKey: 'fcra_expiry',
        docKeys: ['ngoFcraPhoto', 'fcra'],
      }
    )
  }

  if (isApplicable('has12AB', ['twelve_a', 'twelve_a_expiry'], ['ngoTwelveACertificate', 'twelve_a'], true)) {
    specs.push(
      {
        field: '12A Number',
        kind: 'id',
        labels: ['12A Number'],
        enteredKey: 'twelve_a',
        docKeys: ['ngoTwelveACertificate', 'twelve_a'],
      },
      {
        field: '12A Expiry',
        kind: 'date',
        labels: ['12A Expiry', ...NGO_EXPIRY_LABELS],
        enteredKey: 'twelve_a_expiry',
        docKeys: ['ngoTwelveACertificate', 'twelve_a'],
      }
    )
  }

  if (isApplicable('has80G', ['eighty_g', 'eighty_g_expiry'], ['ngoEightyGCertificate', 'eighty_g'], true)) {
    specs.push(
      {
        field: '80G Number',
        kind: 'id',
        labels: ['80G Number'],
        enteredKey: 'eighty_g',
        docKeys: ['ngoEightyGCertificate', 'eighty_g'],
      },
      {
        field: '80G Expiry',
        kind: 'date',
        labels: ['80G Expiry', ...NGO_EXPIRY_LABELS],
        enteredKey: 'eighty_g_expiry',
        docKeys: ['ngoEightyGCertificate', 'eighty_g'],
      }
    )
  }

  if (isApplicable('hasCsrFunding', ['csr1', 'csr1_expiry'], ['ngoCsr1Certificate', 'csr1'], true)) {
    specs.push(
      {
        field: 'CSR-1 Registration Number',
        kind: 'id',
        labels: ['CSR-1 Registration Number', 'CSR-1 Number'],
        enteredKey: 'csr1',
        docKeys: ['ngoCsr1Certificate', 'csr1'],
      },
      {
        field: 'CSR-1 Expiry',
        kind: 'date',
        labels: ['CSR-1 Expiry', ...NGO_EXPIRY_LABELS],
        enteredKey: 'csr1_expiry',
        docKeys: ['ngoCsr1Certificate', 'csr1'],
      }
    )
  }

  return specs
}

function buildNgoEntityTypeComparison(
  item: Record<string, unknown>,
  documents: CAReviewDocument[]
): CAFieldComparison | null {
  const entityType = normalizeNgoEntityType(item.registration_type)
  const sources: CAFieldComparisonSource[] = []

  if (entityType) {
    sources.push({
      document: FORM_INPUT_LABEL,
      value: entityType,
      origin: 'input',
      deviation: false,
    })
  }

  for (const doc of documents) {
    if (
      (entityType === 'Trust' || entityType === 'Society') &&
      NGO_NON_SECTION8_CIN_CHECK_KEYS.has(doc.key) &&
      pickDocField(doc, ['CIN'])
    ) {
      sources.push({
        document: doc.label,
        value: 'Section 8 (CIN detected)',
        origin: 'document',
        deviation: true,
      })
      continue
    }

    const spec = getNgoChecklistItem(doc.key)
    if (spec?.entitySpecific) {
      const matchesEntity = entityType ? spec.entities.includes(entityType) : false
      const value = matchesEntity && entityType ? entityType : spec.entities.join(' / ')
      sources.push({
        document: doc.label,
        value,
        origin: 'document',
        deviation: Boolean(entityType && !matchesEntity),
      })
    }
  }

  const docSources = sources.filter((source) => source.origin === 'document')
  if (!entityType && docSources.length === 0) return null

  const deviations = sources.filter((source) => source.deviation).map((source) => source.document)
  const filledCount = sources.filter((source) => source.value.trim()).length
  const match = deviations.length === 0 && filledCount >= 2

  return {
    field: 'Entity Type',
    sources,
    match,
    status: deviations.length > 0 ? 'mismatch' : match ? 'match' : 'incomplete',
    deviations,
  }
}

export function pickDocField(doc: CAReviewDocument, labels: string[]) {
  const wanted = labels.map((label) => compactId(label))
  for (const label of wanted) {
    const field = doc.ocr_fields.find((entry) => compactId(entry.label) === label && entry.value?.trim())
    if (field) return field.value.trim()
  }
  return ''
}

function pickCanonicalValue(kind: FieldKind, values: string[]) {
  if (values.length === 0) return ''
  if (values.length === 1) return values[0]

  let best = values[0]
  let bestCount = 0
  for (const candidate of values) {
    const count = values.filter((value) => valuesMatch(kind, candidate, value)).length
    if (count > bestCount) {
      best = candidate
      bestCount = count
    }
  }
  return best
}

function buildNgoMemberCrossFields(item: Record<string, unknown>): CrossFieldSpec[] {
  const members = normalizeNgoMembers(item.members)
  if (members.length === 0) return []

  const nameCounts = new Map<string, number>()
  for (const member of members) {
    const key = member.name.trim().toLowerCase()
    if (key) nameCounts.set(key, (nameCounts.get(key) || 0) + 1)
  }

  const specs: CrossFieldSpec[] = []
  for (let index = 0; index < members.length; index++) {
    const member = members[index]
    const rawName = member.name.trim()
    const isDuplicateName = rawName ? (nameCounts.get(rawName.toLowerCase()) || 0) > 1 : false
    const title = rawName
      ? isDuplicateName
        ? `${rawName} (#${index + 1})`
        : rawName
      : `Member ${index + 1}`
    const panDocKey = ngoMemberDocumentKey(member.id, 'pan')
    const aadhaarDocKey = ngoMemberDocumentKey(member.id, 'aadhaar')

    specs.push(
      {
        field: `${title} — Name`,
        kind: 'name',
        labels: ['Full Name', 'Name', 'Account Holder Name'],
        enteredValue: member.name,
        docKeys: [panDocKey, aadhaarDocKey],
      },
      {
        field: `${title} — PAN Number`,
        kind: 'id',
        labels: ['PAN Number'],
        enteredValue: member.pan,
        docKeys: [panDocKey],
      },
      {
        field: `${title} — Aadhaar Number`,
        kind: 'id',
        labels: ['Aadhaar Number', 'Aadhaar'],
        enteredValue: member.aadhaar,
        docKeys: [aadhaarDocKey],
      }
    )
  }

  return specs
}

function compareSpec(
  spec: CrossFieldSpec,
  documents: CAReviewDocument[],
  item: Record<string, unknown>
): CAFieldComparison {
  const hasEnteredInput = spec.enteredValue !== undefined || Boolean(spec.enteredKey)
  const enteredValue =
    spec.enteredValue !== undefined
      ? spec.enteredValue.trim()
      : spec.enteredKey
        ? String(item[spec.enteredKey] || '').trim()
        : ''
  const sources: CAFieldComparisonSource[] = []

  if (hasEnteredInput) {
    sources.push({
      document: FORM_INPUT_LABEL,
      value: enteredValue,
      origin: 'input',
      deviation: false,
    })
  }

  for (const doc of documents) {
    if (spec.docKeys && spec.docKeys.length > 0 && !spec.docKeys.includes(doc.key)) continue
    sources.push({
      document: doc.label,
      value: pickDocField(doc, spec.labels),
      origin: 'document',
      deviation: false,
    })
  }

  const filled = sources.filter((source) => source.value.trim())
  const documentValues = filled.filter((source) => source.origin === 'document').map((source) => source.value)
  const canonical = pickCanonicalValue(
    spec.kind,
    documentValues.length > 0 ? documentValues : filled.map((source) => source.value)
  )

  const marked = sources.map((source) => ({
    ...source,
    deviation: Boolean(source.value.trim() && canonical && !valuesMatch(spec.kind, source.value, canonical)),
  }))
  const deviations = marked.filter((source) => source.deviation).map((source) => source.document)
  const match = filled.length >= 2 && deviations.length === 0

  return {
    field: spec.field,
    sources: marked,
    match,
    status: filled.length < 2 ? 'incomplete' : match ? 'match' : 'mismatch',
    deviations,
  } satisfies CAFieldComparison
}

export function buildCrossDocumentComparisons(
  type: CAQueueType,
  documents: CAReviewDocument[],
  item: Record<string, unknown> = {}
): CAFieldComparison[] {
  if (type === 'ngos') {
    const rows = buildNgoCrossFields(item, documents).map((spec) => compareSpec(spec, documents, item))
    const memberRows = buildNgoMemberCrossFields(item).map((spec) => compareSpec(spec, documents, item))
    const entityRow = buildNgoEntityTypeComparison(item, documents)
    return entityRow ? [...rows, ...memberRows, entityRow] : [...rows, ...memberRows]
  }

  const specs = type === 'individuals' ? INDIVIDUAL_CROSS_FIELDS : COMPANY_CROSS_FIELDS
  return specs.map((spec) => compareSpec(spec, documents, item))
}
