export const NGO_ENTITY_TYPES = ['Trust', 'Society', 'Section 8'] as const;

export type NgoEntityType = (typeof NGO_ENTITY_TYPES)[number];

export const NGO_ENTITY_LABELS: Record<NgoEntityType, string> = {
  Trust: 'Trust',
  Society: 'Society',
  'Section 8': 'Section 8',
};

export type NgoChecklistTrack = 'kyc' | 'operational_audit';

export type NgoRequirementTier = 'mandatory' | 'conditional' | 'optional';

export const NGO_KYC_CONDITION_KEYS = [
  'hasTan',
  'has12AB',
  'has80G',
  'hasTaxApplications',
  'hasItr7',
  'hasTaxAudit',
  'hasDonationReporting10bd',
  'hasAccumulationFilings',
  'hasDarpan',
  'hasCsrFunding',
  'hasGst',
  'hasTds',
  'hasPfEsi',
  'hasCharityFilings',
  'hasForeignContribution',
] as const;

export const NGO_OPERATIONAL_CONDITION_KEYS = [
  'hasGrants',
  'hasFixedAssetsOrInvestments',
  'hasLoansAdvances',
  'hasProjectRecords',
  'hasStaffPayroll',
  'hasVendorAgreements',
] as const;

export const NGO_CONDITION_KEYS = [
  ...NGO_KYC_CONDITION_KEYS,
  ...NGO_OPERATIONAL_CONDITION_KEYS,
] as const;

export type NgoKycConditionKey = (typeof NGO_KYC_CONDITION_KEYS)[number];
export type NgoOperationalConditionKey = (typeof NGO_OPERATIONAL_CONDITION_KEYS)[number];
export type NgoConditionKey = (typeof NGO_CONDITION_KEYS)[number];

export type NgoApplicabilityFlags = Partial<Record<NgoConditionKey, boolean>>;

export type NgoComplianceShortKey = 'twelve_a' | 'eighty_g' | 'csr1' | 'fcra';

export type NgoChecklistItemSpec = {
  key: string;
  label: string;
  description?: string;
  crossVerificationProcedure: string;
  entities: readonly NgoEntityType[];
  entitySpecific: boolean;
  track: NgoChecklistTrack;
  tier: NgoRequirementTier;
  conditionKey?: NgoConditionKey;
  legacyAliases?: readonly string[];
  complianceKey?: NgoComplianceShortKey;
};

export type NgoConditionToggleMeta = {
  key: NgoConditionKey;
  label: string;
  description: string;
  track: 'kyc' | 'operational_audit';
  entities?: readonly NgoEntityType[];
};

/**
 * Authoritative condition toggles aligned with the CA's three-entity checklist.
 * Used by Step 1 applicability toggles and the Operational & Audit document checklist.
 */
export const NGO_CONDITION_TOGGLES: readonly NgoConditionToggleMeta[] = [
  {
    key: 'hasTan',
    label: 'TAN Applicable',
    description: 'Enable if the NGO holds a Tax Deduction and Collection Account Number (TAN).',
    track: 'kyc',
  },
  {
    key: 'has12AB',
    label: '12AB / Tax Exemption Registration',
    description: 'Enable if the NGO holds 12AB (or applicable successor) registration.',
    track: 'kyc',
  },
  {
    key: 'has80G',
    label: '80G Approval',
    description: 'Enable if the NGO holds 80G (or applicable successor) donor deduction approval.',
    track: 'kyc',
  },
  {
    key: 'hasTaxApplications',
    label: 'Tax Registration Applications & Acknowledgements',
    description: 'Enable if tax exemption/approval applications or acknowledgements apply.',
    track: 'kyc',
  },
  {
    key: 'hasItr7',
    label: 'Income Tax Returns (ITR-7)',
    description: 'Enable if the NGO files ITR-7 or applicable income tax returns.',
    track: 'kyc',
  },
  {
    key: 'hasTaxAudit',
    label: 'Tax Audit Reports (Form 10B / 10BB)',
    description: 'Enable if statutory tax audit reports (10B / 10BB) are applicable.',
    track: 'kyc',
  },
  {
    key: 'hasDonationReporting10bd',
    label: 'Donation Reporting (Form 10BD / 10BE)',
    description: 'Enable if Form 10BD / 10BE donation statements and certificates apply.',
    track: 'kyc',
  },
  {
    key: 'hasAccumulationFilings',
    label: 'Accumulation / Deemed Application Filings',
    description: 'Enable if Form 9A / Form 10 accumulation or deemed application filings apply.',
    track: 'kyc',
  },
  {
    key: 'hasDarpan',
    label: 'NGO Darpan Registration',
    description: 'Enable if the NGO is registered on NITI Aayog NGO Darpan.',
    track: 'kyc',
  },
  {
    key: 'hasCsrFunding',
    label: 'CSR Funding / Form CSR-1',
    description: 'Enable if the NGO receives or seeks corporate CSR funding (CSR-1 acknowledgement).',
    track: 'kyc',
  },
  {
    key: 'hasGst',
    label: 'GST Registration & Returns',
    description: 'Enable if the NGO is GST-registered.',
    track: 'kyc',
  },
  {
    key: 'hasTds',
    label: 'TDS Returns & Challans',
    description: 'Enable if TDS deductions, returns, and challans apply.',
    track: 'kyc',
  },
  {
    key: 'hasPfEsi',
    label: 'PF / ESI & Operational Licences',
    description: 'Enable if EPF, ESI, or other operational statutory licences apply.',
    track: 'kyc',
  },
  {
    key: 'hasCharityFilings',
    label: 'Annual Registrar / Charity Commissioner Filings',
    description: 'Enable if annual state registrar or Charity Commissioner filings apply.',
    track: 'kyc',
    entities: ['Trust', 'Society'],
  },
  {
    key: 'hasForeignContribution',
    label: 'Foreign Contribution / FCRA',
    description: 'Enable if the NGO receives foreign contributions or holds FCRA registration / prior permission.',
    track: 'kyc',
  },
  {
    key: 'hasGrants',
    label: 'Grants & Utilisation Certificates',
    description: 'Grant agreements, sanction letters, utilisation certificates, and grant-wise accounts.',
    track: 'operational_audit',
  },
  {
    key: 'hasFixedAssetsOrInvestments',
    label: 'Fixed Assets & Investments',
    description: 'Fixed assets and investment registers.',
    track: 'operational_audit',
  },
  {
    key: 'hasLoansAdvances',
    label: 'Loans, Advances, Debtors & Creditors',
    description: 'Schedules and confirmations for loans, advances, debtors, and creditors.',
    track: 'operational_audit',
  },
  {
    key: 'hasProjectRecords',
    label: 'Project Proposals, Budgets & Completion Records',
    description: 'Supporting project proposals, budgets, and completion records.',
    track: 'operational_audit',
  },
  {
    key: 'hasStaffPayroll',
    label: 'Staff Payroll, Attendance & Volunteers',
    description: 'Staff payroll, attendance registers, and volunteer records.',
    track: 'operational_audit',
  },
  {
    key: 'hasVendorAgreements',
    label: 'Vendor / Implementing Agency Agreements',
    description: 'Contracts with vendors or downstream implementing agencies.',
    track: 'operational_audit',
  },
] as const;

const ALL_ENTITIES = NGO_ENTITY_TYPES;
const TRUST_ONLY = ['Trust'] as const;
const SOCIETY_ONLY = ['Society'] as const;
const SECTION_8_ONLY = ['Section 8'] as const;
const TRUST_AND_SOCIETY = ['Trust', 'Society'] as const;
const SOCIETY_AND_SECTION_8 = ['Society', 'Section 8'] as const;

/**
 * Authoritative catalog covering all 49 rows from
 * Tasks Briefs/Task_1/NGO_Three_Entity_Verification_Checklist.xlsx.
 */
export const NGO_CHECKLIST_ITEMS = [
  // =========================================================================
  // TRACK A: Onboarding KYC / Statutory / Financial (/verification)
  // =========================================================================

  // Row 1 — Entity-specific registration instruments
  {
    key: 'ngoTrustRegistrationCertificate',
    label: 'Trust Registration Certificate',
    description: 'Official registration certificate issued for the Public Charitable Trust.',
    crossVerificationProcedure: 'Match registration number, name and date with issuing authority',
    entities: TRUST_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
    legacyAliases: ['ngoRegistrationCertificate'],
  },
  {
    key: 'ngoSocietyRegistrationCertificate',
    label: 'Society Registration Certificate',
    description: 'Official registration certificate issued by the Registrar of Societies.',
    crossVerificationProcedure: 'Match registration number, name and date with issuing authority',
    entities: SOCIETY_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
    legacyAliases: ['ngoRegistrationCertificate'],
  },
  {
    key: 'ngoSection8IncorporationCertificate',
    label: 'Certificate of Incorporation',
    description: 'MCA Certificate of Incorporation for the Section 8 Company.',
    crossVerificationProcedure: 'Match registration number, name and date with issuing authority',
    entities: SECTION_8_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
    legacyAliases: ['ngoRegistrationCertificate'],
  },
  {
    key: 'ngoSection8McaMasterData',
    label: 'MCA Master Data',
    description: 'Latest MCA company master data extract showing CIN, status, and registered office.',
    crossVerificationProcedure: 'Match registration number, name and date with issuing authority',
    entities: SECTION_8_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
  },

  // Row 2 — Entity-specific constitutional charters
  {
    key: 'ngoTrustDeed',
    label: 'Registered Trust Deed & Amendments',
    description: 'Executed and registered Trust Deed along with any subsequent supplementary deeds or amendments.',
    crossVerificationProcedure: 'Verify execution, registration and charitable objects',
    entities: TRUST_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
    legacyAliases: ['ngoTrustOrMoaAoa'],
  },
  {
    key: 'ngoMoa',
    label: 'Memorandum of Association (MOA)',
    description: 'Registered Memorandum of Association (MOA) and objects with any amendments.',
    crossVerificationProcedure: 'Match objects, governing body and amendments',
    entities: SOCIETY_AND_SECTION_8,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
    legacyAliases: ['ngoTrustOrMoaAoa'],
  },
  {
    key: 'ngoSocietyRulesByelaws',
    label: 'Rules / Bye-laws',
    description: 'Registered Rules and Bye-laws of the Society with any amendments.',
    crossVerificationProcedure: 'Match objects, governing body and amendments',
    entities: SOCIETY_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
    legacyAliases: ['ngoTrustOrMoaAoa'],
  },
  {
    key: 'ngoSection8Licence',
    label: 'Section 8 Licence',
    description: 'Central Government / ROC Section 8 Licence granted to the company.',
    crossVerificationProcedure: 'Match CIN, licence status and objects',
    entities: SECTION_8_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
  },
  {
    key: 'ngoSection8Aoa',
    label: 'Articles of Association (AOA)',
    description: 'Articles of Association (AOA) of the Section 8 Company.',
    crossVerificationProcedure: 'Match CIN, licence status and objects',
    entities: SECTION_8_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
    legacyAliases: ['ngoTrustOrMoaAoa'],
  },

  // Row 3 — PAN (Mandatory) & TAN (Conditional)
  {
    key: 'ngoPanCard',
    label: 'PAN Card of NGO',
    description: 'Permanent Account Number (PAN) card issued in the legal name of the NGO.',
    crossVerificationProcedure: 'Match legal name and tax identifiers',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'mandatory',
  },
  {
    key: 'ngoTanDocument',
    label: 'TAN Document',
    description: 'Tax Deduction and Collection Account Number (TAN) allotment letter or card.',
    crossVerificationProcedure: 'Match legal name and tax identifiers',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasTan',
  },

  // Row 4 — Registered office proof
  {
    key: 'ngoAddressProof',
    label: 'Registered Office Proof',
    description: 'Utility bill, registered rent agreement, or ownership/NOC proof for the registered office.',
    crossVerificationProcedure: 'Match address; independently visit premises',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'mandatory',
  },

  // Row 5 — Entity-specific governing body / office bearers & KYC
  {
    key: 'ngoTrusteesKyc',
    label: 'Current Trustees & KYC',
    description: 'Current list of trustees along with identity and address KYC documents.',
    crossVerificationProcedure: 'Match identity, appointment and registry records',
    entities: TRUST_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
  },
  {
    key: 'ngoSocietyGoverningBodyKyc',
    label: 'Governing Body / Members List & KYC',
    description: 'Current governing body / managing committee members list along with KYC documents.',
    crossVerificationProcedure: 'Match identity, appointment and registry records',
    entities: SOCIETY_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
  },
  {
    key: 'ngoSection8DirectorsKyc',
    label: 'Current Directors / Members & KYC',
    description: 'Current directors / members list with DIN and KYC documents.',
    crossVerificationProcedure: 'Match identity, appointment and registry records',
    entities: SECTION_8_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
  },

  // Row 6 — Appointment, resignation and amendment records
  {
    key: 'ngoAppointmentAmendmentRecords',
    label: 'Appointment, Resignation & Amendment Records',
    description: 'Records of trustee/director/office-bearer appointments, resignations, and constitutional amendments.',
    crossVerificationProcedure: 'Confirm authority and updated filings',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'mandatory',
  },

  // Rows 7-18 — Conditional statutory & tax registrations/filings
  {
    key: 'ngoTwelveACertificate',
    label: '12A Certificate',
    description: 'Tax exemption registration order under Section 12AB / 12A or applicable successor provision.',
    crossVerificationProcedure: 'Verify approval order, validity and status for relevant period',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'has12AB',
    legacyAliases: ['twelve_a'],
    complianceKey: 'twelve_a',
  },
  {
    key: 'ngoEightyGCertificate',
    label: '80G Certificate',
    description: 'Section 80G / applicable successor approval order for donor tax deduction.',
    crossVerificationProcedure: 'Verify approval and validity for relevant period',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'has80G',
    legacyAliases: ['eighty_g'],
    complianceKey: 'eighty_g',
  },
  {
    key: 'ngoTaxRegistrationApplications',
    label: 'Tax Registration Applications & Acknowledgements',
    description: 'Form 10A / 10AB applications and acknowledgements for tax exemptions.',
    crossVerificationProcedure: 'Match application details to approval orders',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasTaxApplications',
  },
  {
    key: 'ngoItr7Returns',
    label: 'Income Tax Returns (ITR-7 where applicable)',
    description: 'Filed income tax return acknowledgements and computation statements (ITR-7).',
    crossVerificationProcedure: 'Match acknowledgement and financial statements',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasItr7',
  },
  {
    key: 'ngoTaxAuditReports',
    label: 'Tax Audit Reports (10B / 10BB)',
    description: 'Statutory audit reports in Form 10B / 10BB filed under the Income Tax Act.',
    crossVerificationProcedure: 'Verify filing, auditor and qualifications',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasTaxAudit',
  },
  {
    key: 'ngoDonationReporting10bd',
    label: 'Donation Reporting (10BD / 10BE)',
    description: 'Annual statement of donations (Form 10BD) and donor certificates (Form 10BE).',
    crossVerificationProcedure: 'Reconcile donor reporting with donation register',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasDonationReporting10bd',
  },
  {
    key: 'ngoAccumulationFilings',
    label: 'Accumulation / Deemed Application Filings',
    description: 'Form 9A / Form 10 accumulation or deemed application filings and board resolutions.',
    crossVerificationProcedure: 'Check applicable forms, purpose and utilisation',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasAccumulationFilings',
  },
  {
    key: 'ngoDarpanIdProof',
    label: 'NGO Darpan ID Proof',
    description: 'NITI Aayog NGO Darpan registration profile / unique ID certificate.',
    crossVerificationProcedure: 'Match profile and office bearers',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasDarpan',
  },
  {
    key: 'ngoCsr1Certificate',
    label: 'CSR-1 Certificate',
    description: 'MCA Form CSR-1 acknowledgement / approval for undertaking CSR activities.',
    crossVerificationProcedure: 'Verify registration and CSR eligibility / track record',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasCsrFunding',
    legacyAliases: ['csr1'],
    complianceKey: 'csr1',
  },
  {
    key: 'ngoGstRegistrationReturns',
    label: 'GST Registration & Returns',
    description: 'GST registration certificate and recent GST return filings.',
    crossVerificationProcedure: 'Verify GSTIN, filing and reconcile turnover',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasGst',
  },
  {
    key: 'ngoTdsReturnsChallans',
    label: 'TDS Returns & Challans',
    description: 'Quarterly TDS returns (24Q / 26Q) and tax payment challans.',
    crossVerificationProcedure: 'Reconcile deductions and payments',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasTds',
  },
  {
    key: 'ngoPfEsiLicences',
    label: 'PF / ESI & Other Operational Licences',
    description: 'EPF / ESI registrations, returns, and applicable operational statutory licences.',
    crossVerificationProcedure: 'Verify registration, returns and validity',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasPfEsi',
  },

  // Row 19 — Entity-specific annual registrar / ROC filings
  {
    key: 'ngoAnnualCharityFilings',
    label: 'Annual Registrar / Charity Filings',
    description: 'Annual filings submitted to the Charity Commissioner / Registrar of Societies.',
    crossVerificationProcedure: 'Verify annual filings and current governing body',
    entities: TRUST_AND_SOCIETY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasCharityFilings',
  },
  {
    key: 'ngoSection8RocFilings',
    label: 'ROC Annual Filings (AOC-4, MGT-7 etc.)',
    description: 'Annual ROC filings including Form AOC-4, MGT-7/MGT-7A, and related compliance records.',
    crossVerificationProcedure: 'Verify filing history, financials and company status',
    entities: SECTION_8_ONLY,
    entitySpecific: true,
    track: 'kyc',
    tier: 'mandatory',
  },

  // Row 20 & Row 22 — Core financial & banking statements
  {
    key: 'ngoAuditedFinancialStatements',
    label: 'Audited Financial Statements & Audit Report',
    description: 'Audited Balance Sheet, Income & Expenditure Account, Receipts & Payments Account, and Auditor Report.',
    crossVerificationProcedure: 'Match balance sheet, income and expenditure, receipts and payments; review qualifications',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'mandatory',
  },
  {
    key: 'bankStatement',
    label: 'Bank Statement (Last 6 months)',
    description: 'All active bank account statements (last 6 months) and complete list of NGO bank accounts.',
    crossVerificationProcedure: 'Confirm accounts in NGO name; reconcile balances and transactions',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'mandatory',
  },

  // Rows 32-36 — FCRA group (Conditional on foreign contribution)
  {
    key: 'ngoFcraPhoto',
    label: 'FCRA Registration Document',
    description: 'FCRA registration certificate or prior permission approval letter.',
    crossVerificationProcedure: 'Verify validity, donor and approved purpose',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasForeignContribution',
    legacyAliases: ['fcra'],
    complianceKey: 'fcra',
  },
  {
    key: 'ngoFcraBankAccount',
    label: 'Designated FCRA Bank & Utilisation Accounts',
    description: 'Proof and statements of the SBI NDMB designated FCRA account and linked utilisation accounts.',
    crossVerificationProcedure: 'Verify SBI NDMB designated account and separate fund trail',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasForeignContribution',
  },
  {
    key: 'ngoFcraFc4Returns',
    label: 'FC-4 Annual Returns & FCRA Accounts',
    description: 'Filed Form FC-4 annual returns and audited FCRA receipts/expenditure accounts.',
    crossVerificationProcedure: 'Match returns, foreign receipts and expenditure',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasForeignContribution',
  },
  {
    key: 'ngoFcraForeignDonorRecords',
    label: 'Foreign Donor & Project Records',
    description: 'Foreign donor agreements, source details, and project-level utilisation records.',
    crossVerificationProcedure: 'Verify donor identity, source and authorised use',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasForeignContribution',
  },
  {
    key: 'ngoFcraRenewalCompliance',
    label: 'FCRA Renewal & Compliance Records',
    description: 'FCRA renewal filings, quarterly intimations, and administrative expense compliance records.',
    crossVerificationProcedure: 'Check validity, administrative expenses, prohibited transfers and fund segregation',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'conditional',
    conditionKey: 'hasForeignContribution',
  },

  // Rows 44-45 — Governance & banking mandate resolutions
  {
    key: 'ngoMeetingMinutesResolutions',
    label: 'Meeting Minutes & Resolutions',
    description: 'Signed board / trustee / governing body meeting minutes and key resolutions.',
    crossVerificationProcedure: 'Verify decisions, appointments and expenditure approvals',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'mandatory',
  },
  {
    key: 'ngoBankSignatoryResolutions',
    label: 'Bank Signatory Resolutions',
    description: 'Board / trustee resolution authorising bank account signatories matching bank mandate.',
    crossVerificationProcedure: 'Match authorised persons against bank mandate',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'kyc',
    tier: 'mandatory',
  },

  // =========================================================================
  // TRACK B: Operational & Audit Documents (/verification/operational-audit)
  // =========================================================================
  {
    key: 'ngoTrialBalanceLedgers',
    label: 'Trial Balance, Ledgers & Cash Book',
    description: 'Trial balance, general ledgers, and cash book reconciled to audited accounts.',
    crossVerificationProcedure: 'Reconcile to audited accounts; sample transactions',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoBankReconciliation',
    label: 'Bank Reconciliation Statements',
    description: 'Period-end bank reconciliation statements for all NGO bank accounts.',
    crossVerificationProcedure: 'Investigate long outstanding and unexplained items',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoDonationRegister',
    label: 'Donation Register & Receipts',
    description: 'Complete donation register and sample/sequential donation receipt books.',
    crossVerificationProcedure: 'Match donors, receipts, bank credits and reporting',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoGrantAgreements',
    label: 'Grant Agreements & Sanction Letters',
    description: 'Signed donor grant agreements, MoUs, and sanction letters.',
    crossVerificationProcedure: 'Match donor, amount, restrictions and receipts',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'conditional',
    conditionKey: 'hasGrants',
  },
  {
    key: 'ngoUtilisationCertificates',
    label: 'Utilisation Certificates & Grant-wise Accounts',
    description: 'Signed utilisation certificates and project/grant-wise income & expenditure schedules.',
    crossVerificationProcedure: 'Reconcile expenditure to grant conditions and actual work',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'conditional',
    conditionKey: 'hasGrants',
  },
  {
    key: 'ngoExpenseBillsVouchers',
    label: 'Expense Bills, Vouchers & Vendor Invoices',
    description: 'Supporting expense bills, payment vouchers, and vendor invoices.',
    crossVerificationProcedure: 'Sample authenticity, GSTIN and payment trail',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoFixedAssetsRegister',
    label: 'Fixed Assets & Investment Registers',
    description: 'Fixed assets register, title proofs, and permitted investment schedules.',
    crossVerificationProcedure: 'Verify existence, ownership and permitted investments',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'conditional',
    conditionKey: 'hasFixedAssetsOrInvestments',
  },
  {
    key: 'ngoLoansAdvancesRegister',
    label: 'Loans, Advances, Debtors & Creditors',
    description: 'Ageing schedules and balance confirmations for loans, advances, debtors, and creditors.',
    crossVerificationProcedure: 'Review ageing, confirmations and unusual balances',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'conditional',
    conditionKey: 'hasLoansAdvances',
  },
  {
    key: 'ngoRelatedPartyPayments',
    label: 'Related-Party Payments & Remuneration',
    description: 'Disclosure of payments/remuneration to trustees, directors, relatives, and linked vendors.',
    crossVerificationProcedure: 'Identify trustees, relatives and linked vendors; verify justification',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoLargeCashTransactions',
    label: 'Large Cash Receipts & Withdrawals',
    description: 'Register and supporting evidence for significant cash receipts and cash withdrawals.',
    crossVerificationProcedure: 'Trace source, purpose and supporting evidence',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoAnnualActivityReports',
    label: 'Annual Activity & Project Reports',
    description: 'Published annual reports and programmatic activity summaries.',
    crossVerificationProcedure: 'Match claimed activities to charitable objects and actual spending',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoProjectProposalsBudgets',
    label: 'Project Proposals, Budgets & Completion Records',
    description: 'Project proposals, approved budgets, and project completion reports.',
    crossVerificationProcedure: 'Compare promised outputs, actual work and costs',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'conditional',
    conditionKey: 'hasProjectRecords',
  },
  {
    key: 'ngoBeneficiaryLists',
    label: 'Beneficiary Lists & Attendance Records',
    description: 'Program beneficiary lists and attendance records (redacting sensitive personal data where appropriate).',
    crossVerificationProcedure: 'Sample independent confirmations; protect personal data',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoPhotographsPublicity',
    label: 'Photographs, Videos & Publicity Records',
    description: 'Geo-tagged / dated field activity photos, videos, and publicity material.',
    crossVerificationProcedure: 'Check dates, locations, duplicate images and consistency',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoStaffPayrollAttendance',
    label: 'Staff Payroll, Attendance & Volunteers',
    description: 'Staff payroll registers, payment proofs, attendance logs, and volunteer records.',
    crossVerificationProcedure: 'Verify real personnel and payment trail',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'conditional',
    conditionKey: 'hasStaffPayroll',
  },
  {
    key: 'ngoVendorAgreements',
    label: 'Vendor / Implementing Agency Agreements',
    description: 'Executed vendor contracts and downstream implementing partner agreements.',
    crossVerificationProcedure: 'Verify delivery, identity and independent confirmations',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'conditional',
    conditionKey: 'hasVendorAgreements',
  },
  {
    key: 'ngoConflictOfInterestRegister',
    label: 'Conflict-of-Interest Declarations & Related-Party Register',
    description: 'Signed conflict-of-interest declarations from governing body members and related-party register.',
    crossVerificationProcedure: 'Identify overlapping entities and conflicts',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoTaxRegulatoryNotices',
    label: 'Tax / Regulatory Notices & Assessment Orders',
    description: 'Copies of tax or regulatory notices, assessment orders, and submitted responses (or nil declaration).',
    crossVerificationProcedure: 'Review pending demands, proceedings and responses',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoLitigationDeclarations',
    label: 'Litigation, FIR & Blacklisting Declarations',
    description: 'Signed declaration covering pending litigation, FIRs, and blacklisting/debarment status.',
    crossVerificationProcedure: 'Check available public records and management disclosure',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },

  {
    key: 'ngoPhysicalVerification',
    label: 'Office & Project Site Physical Verification',
    description: 'Office and project site premises, staff, assets, and activity verification records.',
    crossVerificationProcedure: 'Confirm premises, staff, assets and activities exist',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
  {
    key: 'ngoDonorComplaintsMedia',
    label: 'Donor Complaints & Adverse Media',
    description: 'Declarations and supporting records regarding donor complaints, grant history, and adverse media.',
    crossVerificationProcedure: 'Corroborate adverse findings and grant history',
    entities: ALL_ENTITIES,
    entitySpecific: false,
    track: 'operational_audit',
    tier: 'mandatory',
  },
] as const satisfies readonly NgoChecklistItemSpec[];

export type NgoChecklistItemKey = (typeof NGO_CHECKLIST_ITEMS)[number]['key'];

export type NgoLegacyUploadKey = 'ngoRegistrationCertificate' | 'ngoTrustOrMoaAoa';

export type NgoUploadDocumentKey = NgoChecklistItemKey | NgoLegacyUploadKey;

export const NGO_LEGACY_DOCUMENT_LABELS: Record<
  NgoLegacyUploadKey | NgoComplianceShortKey,
  string
> = {
  ngoRegistrationCertificate: 'Registration Certificate',
  ngoTrustOrMoaAoa: 'Trust Deed / MOA / AOA',
  twelve_a: '12A Certificate',
  eighty_g: '80G Certificate',
  csr1: 'CSR-1 Certificate',
  fcra: 'FCRA Registration Document',
};

const NGO_ITEM_BY_KEY = new Map<string, NgoChecklistItemSpec>(
  NGO_CHECKLIST_ITEMS.map((item) => [item.key, item])
);

/** All NGO document labels (canonical checklist items + legacy aliases + compliance short keys). */
export const NGO_DOCUMENT_LABELS: Record<string, string> = {
  ...Object.fromEntries(NGO_CHECKLIST_ITEMS.map((item) => [item.key, item.label])),
  ...NGO_LEGACY_DOCUMENT_LABELS,
};

/** Labels strictly for NGO uploadable document keys (including legacy upload aliases). */
export const NGO_UPLOAD_DOCUMENT_LABELS: Record<NgoUploadDocumentKey, string> = {
  ...(Object.fromEntries(
    NGO_CHECKLIST_ITEMS.map((item) => [item.key, item.label])
  ) as Record<NgoChecklistItemKey, string>),
  ngoRegistrationCertificate: NGO_LEGACY_DOCUMENT_LABELS.ngoRegistrationCertificate,
  ngoTrustOrMoaAoa: NGO_LEGACY_DOCUMENT_LABELS.ngoTrustOrMoaAoa,
};

/** Core NGO KYC document keys prioritized for OCR and checked for field extraction clarity. */
export const NGO_CORE_OCR_PRIORITY_GROUPS = {
  primaryIdentityAndRegistration: [
    'ngoTrustRegistrationCertificate',
    'ngoSocietyRegistrationCertificate',
    'ngoSection8IncorporationCertificate',
    'ngoRegistrationCertificate',
    'ngoPanCard',
  ],
  charterAndLicence: [
    'ngoSection8Licence',
    'ngoSection8McaMasterData',
    'ngoTrustDeed',
  ],
  complianceCertificates: [
    'ngoTwelveACertificate',
    'twelve_a',
    'ngoEightyGCertificate',
    'eighty_g',
    'ngoCsr1Certificate',
    'csr1',
    'ngoFcraPhoto',
    'fcra',
  ],
  taxAddressAndBank: [
    'ngoTanDocument',
    'ngoDarpanIdProof',
    'ngoGstRegistrationReturns',
    'ngoAddressProof',
    'bankStatement',
  ],
} as const;

export const NGO_CORE_OCR_DOC_KEY_SET = new Set<string>([
  ...NGO_CORE_OCR_PRIORITY_GROUPS.primaryIdentityAndRegistration,
  ...NGO_CORE_OCR_PRIORITY_GROUPS.charterAndLicence,
  ...NGO_CORE_OCR_PRIORITY_GROUPS.complianceCertificates,
  ...NGO_CORE_OCR_PRIORITY_GROUPS.taxAddressAndBank,
]);

export function normalizeNgoEntityType(value: unknown): NgoEntityType | null {
  const normalized = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  if (!normalized) return null;
  if (normalized === 'trust' || normalized === 'publiccharitabletrust') return 'Trust';
  if (normalized === 'society' || normalized === 'registeredsociety') return 'Society';
  if (normalized === 'section8' || normalized === 'section8company') return 'Section 8';
  return null;
}

export function getNgoChecklistItem(key: string): NgoChecklistItemSpec | undefined {
  return NGO_ITEM_BY_KEY.get(key);
}

export function getNgoDocumentLabel(key: string): string | undefined {
  return NGO_DOCUMENT_LABELS[key];
}

export function getNgoChecklistForEntity(
  entityType: NgoEntityType,
  options?: {
    track?: NgoChecklistTrack;
  }
): NgoChecklistItemSpec[] {
  return (NGO_CHECKLIST_ITEMS as readonly NgoChecklistItemSpec[]).filter((item) => {
    if (!item.entities.includes(entityType)) return false;
    if (options?.track && item.track !== options.track) return false;
    return true;
  });
}

export function getItemAcceptedDocumentKeys(item: NgoChecklistItemSpec): string[] {
  return item.legacyAliases?.length ? [item.key, ...item.legacyAliases] : [item.key];
}

function readDocumentString(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object' && !Array.isArray(value) && 'url' in value) {
    return String((value as { url?: unknown }).url || '').trim();
  }
  return '';
}

export function findUploadedDocumentForItem(
  item: NgoChecklistItemSpec,
  documentsMap: Record<string, unknown>,
  options?: { acceptLegacyAliases?: boolean }
): { key: string; url: string } | null {
  const keys =
    options?.acceptLegacyAliases === false ? [item.key] : getItemAcceptedDocumentKeys(item);
  for (const key of keys) {
    const url = readDocumentString(documentsMap[key]);
    if (url) return { key, url };
  }
  return null;
}

export type ResolvedNgoKycRequirements = {
  mandatoryEntity: NgoChecklistItemSpec[];
  mandatoryCommon: NgoChecklistItemSpec[];
  conditionalRequired: NgoChecklistItemSpec[];
  optional: NgoChecklistItemSpec[];
  allRequired: NgoChecklistItemSpec[];
};

/**
 * Splits Track A (KYC / Statutory / Financial) items for an NGO entity into
 * Mandatory Entity-Specific, Mandatory Common, Conditional Required, and Optional tiers.
 */
export function resolveNgoKycRequirements(
  entityType: NgoEntityType,
  flags: NgoApplicabilityFlags = {}
): ResolvedNgoKycRequirements {
  const items = getNgoChecklistForEntity(entityType, {
    track: 'kyc',
  });

  const mandatoryEntity: NgoChecklistItemSpec[] = [];
  const mandatoryCommon: NgoChecklistItemSpec[] = [];
  const conditionalRequired: NgoChecklistItemSpec[] = [];
  const optional: NgoChecklistItemSpec[] = [];

  for (const item of items) {
    if (item.tier === 'mandatory') {
      if (item.entitySpecific) mandatoryEntity.push(item);
      else mandatoryCommon.push(item);
      continue;
    }

    if (item.tier === 'conditional') {
      if (item.conditionKey && flags[item.conditionKey] === true) {
        conditionalRequired.push(item);
      }
      continue;
    }

    optional.push(item);
  }

  return {
    mandatoryEntity,
    mandatoryCommon,
    conditionalRequired,
    optional,
    allRequired: [...mandatoryEntity, ...mandatoryCommon, ...conditionalRequired],
  };
}

export type ResolvedNgoOperationalAuditRequirements = {
  applicable: NgoChecklistItemSpec[];
  conditional: NgoChecklistItemSpec[];
  conditionalTriggered: NgoChecklistItemSpec[];
  allUploadable: NgoChecklistItemSpec[];
};

/**
 * Resolves Track B (Operational & Audit) items for an NGO entity into
 * Applicable items and Conditional / If Applicable items.
 */
export function resolveNgoOperationalAuditRequirements(
  entityType: NgoEntityType,
  flags: NgoApplicabilityFlags = {}
): ResolvedNgoOperationalAuditRequirements {
  const items = getNgoChecklistForEntity(entityType, {
    track: 'operational_audit',
  });

  const applicable = items.filter((item) => item.tier === 'mandatory');
  const conditional = items.filter((item) => item.tier !== 'mandatory');
  const conditionalTriggered = conditional.filter(
    (item) => Boolean(item.conditionKey && flags[item.conditionKey] === true)
  );

  return {
    applicable,
    conditional,
    conditionalTriggered,
    allUploadable: items,
  };
}

export function getMissingRequiredNgoKycItems(
  entityType: NgoEntityType,
  flags: NgoApplicabilityFlags,
  documentsMap: Record<string, unknown>,
  options?: { acceptLegacyAliases?: boolean }
): NgoChecklistItemSpec[] {
  const { allRequired } = resolveNgoKycRequirements(entityType, flags);
  return allRequired.filter(
    (item) => !findUploadedDocumentForItem(item, documentsMap, options)
  );
}

export function getMissingRequiredNgoOperationalAuditItems(
  entityType: NgoEntityType,
  flags: NgoApplicabilityFlags,
  documentsMap: Record<string, unknown>
): NgoChecklistItemSpec[] {
  const { applicable, conditionalTriggered } = resolveNgoOperationalAuditRequirements(
    entityType,
    flags
  );
  return [...applicable, ...conditionalTriggered].filter(
    (item) => !findUploadedDocumentForItem(item, documentsMap, { acceptLegacyAliases: false })
  );
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function hasAnyText(...values: unknown[]): boolean {
  return values.some((value) => typeof value === 'string' && value.trim().length > 0);
}

/** Filters an unknown object down to boolean NGO operational/audit condition flags. */
export function sanitizeNgoOperationalApplicabilityFlags(
  input: unknown
): Partial<Record<NgoOperationalConditionKey, boolean>> {
  const raw = asObject(input);
  const result: Partial<Record<NgoOperationalConditionKey, boolean>> = {};
  for (const key of NGO_OPERATIONAL_CONDITION_KEYS) {
    if (typeof raw[key] === 'boolean') {
      result[key] = raw[key] as boolean;
    }
  }
  return result;
}

/**
 * Infers conditional applicability flags from existing NGO profile_data and entered_fields
 * so prefilled/reverification flows retain already-declared conditional registrations.
 */
export function inferNgoApplicabilityFlags(
  profileData: unknown,
  enteredOverride?: Record<string, unknown>
): NgoApplicabilityFlags {
  const data = asObject(profileData);
  const verificationDocs = asObject(data.verification_documents);
  const ngoBlock = asObject(verificationDocs.ngo);
  const storedEntered = asObject(ngoBlock.entered_fields);
  const entered = { ...storedEntered, ...(enteredOverride || {}) };
  const storedFlags = asObject(entered.applicability_flags);
  const docs = {
    ...asObject(ngoBlock.documents),
    ...asObject(data.compliance_documents),
  };

  const flag = (key: NgoConditionKey, inferred: boolean): boolean => {
    if (typeof storedFlags[key] === 'boolean') {
      return storedFlags[key] as boolean;
    }
    return inferred;
  };

  const hasFcra = flag(
    'hasForeignContribution',
    hasAnyText(
      data.fcra_number,
      entered.fcra_number,
      docs.ngoFcraPhoto,
      docs.fcra,
      docs.ngoFcraBankAccount,
      docs.ngoFcraFc4Returns,
      docs.ngoFcraForeignDonorRecords,
      docs.ngoFcraRenewalCompliance
    )
  );

  return {
    hasTan: flag('hasTan', hasAnyText(entered.tan, docs.ngoTanDocument)),
    has12AB: flag(
      'has12AB',
      hasAnyText(data.twelve_a_number, entered.twelve_a, docs.ngoTwelveACertificate, docs.twelve_a)
    ),
    has80G: flag(
      'has80G',
      hasAnyText(data.eighty_g_number, entered.eighty_g, docs.ngoEightyGCertificate, docs.eighty_g)
    ),
    hasTaxApplications: flag('hasTaxApplications', hasAnyText(docs.ngoTaxRegistrationApplications)),
    hasItr7: flag('hasItr7', hasAnyText(docs.ngoItr7Returns)),
    hasTaxAudit: flag('hasTaxAudit', hasAnyText(docs.ngoTaxAuditReports)),
    hasDonationReporting10bd: flag('hasDonationReporting10bd', hasAnyText(docs.ngoDonationReporting10bd)),
    hasAccumulationFilings: flag('hasAccumulationFilings', hasAnyText(docs.ngoAccumulationFilings)),
    hasDarpan: flag('hasDarpan', hasAnyText(entered.darpan_id, data.darpan_id, docs.ngoDarpanIdProof)),
    hasCsrFunding: flag(
      'hasCsrFunding',
      hasAnyText(data.csr1_registration_number, entered.csr1, docs.ngoCsr1Certificate, docs.csr1)
    ),
    hasGst: flag('hasGst', hasAnyText(entered.gst, docs.ngoGstRegistrationReturns)),
    hasTds: flag('hasTds', hasAnyText(docs.ngoTdsReturnsChallans)),
    hasPfEsi: flag('hasPfEsi', hasAnyText(docs.ngoPfEsiLicences)),
    hasCharityFilings: flag('hasCharityFilings', hasAnyText(docs.ngoAnnualCharityFilings)),
    hasForeignContribution: hasFcra,
    hasGrants: flag('hasGrants', hasAnyText(docs.ngoGrantAgreements, docs.ngoUtilisationCertificates)),
    hasFixedAssetsOrInvestments: flag('hasFixedAssetsOrInvestments', hasAnyText(docs.ngoFixedAssetsRegister)),
    hasLoansAdvances: flag('hasLoansAdvances', hasAnyText(docs.ngoLoansAdvancesRegister)),
    hasProjectRecords: flag('hasProjectRecords', hasAnyText(docs.ngoProjectProposalsBudgets)),
    hasStaffPayroll: flag('hasStaffPayroll', hasAnyText(docs.ngoStaffPayrollAttendance)),
    hasVendorAgreements: flag('hasVendorAgreements', hasAnyText(docs.ngoVendorAgreements)),
  };
}
