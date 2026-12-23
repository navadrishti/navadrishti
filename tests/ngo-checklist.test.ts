import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({ supabase: {}, db: {} }));

import { REVERIFICATION_DOCUMENT_LABELS } from '@/app/admin/detail-panels';
import { documentLabels } from '@/app/verification/helpers';
import {
  NGO_CHECKLIST_ITEMS,
  NGO_DOCUMENT_LABELS,
  NGO_ENTITY_LABELS,
  NGO_ENTITY_TYPES,
  NGO_UPLOAD_DOCUMENT_LABELS,
  findUploadedDocumentForItem,
  getMissingRequiredNgoKycItems,
  getMissingRequiredNgoOperationalAuditItems,
  getNgoChecklistForEntity,
  getNgoDocumentLabel,
  inferNgoApplicabilityFlags,
  normalizeNgoEntityType,
  resolveNgoKycRequirements,
  resolveNgoOperationalAuditRequirements,
} from '@/lib/ngo-verification/checklist';
import { VERIFICATION_DOCUMENT_LABELS } from '@/lib/kyc/document-labels';
import { reverificationDocumentLabels } from '@/lib/reverification';

describe('NGO checklist catalog', () => {
  it('uses simple entity labels matching entity names', () => {
    expect(NGO_ENTITY_LABELS).toEqual({
      Trust: 'Trust',
      Society: 'Society',
      'Section 8': 'Section 8',
    });
  });

  it('keeps Section 8 Certificate of Incorporation deduplicated and separates MOA and AOA', () => {
    const section8Kyc = resolveNgoKycRequirements('Section 8');
    const coiMatches = section8Kyc.mandatoryEntity.filter(
      (item) => item.key === 'ngoSection8IncorporationCertificate'
    );
    expect(coiMatches).toHaveLength(1);
    expect(section8Kyc.mandatoryEntity.map((item) => item.key)).toEqual([
      'ngoSection8IncorporationCertificate',
      'ngoSection8McaMasterData',
      'ngoMoa',
      'ngoSection8Licence',
      'ngoSection8Aoa',
      'ngoSection8DirectorsKyc',
      'ngoSection8RocFilings',
    ]);
  });

  it('returns entity-specific mandatory KYC docs with shared MOA for Society and Section 8', () => {
    const trustKeys = resolveNgoKycRequirements('Trust').mandatoryEntity.map((i) => i.key);
    const societyKeys = resolveNgoKycRequirements('Society').mandatoryEntity.map((i) => i.key);
    const section8Keys = resolveNgoKycRequirements('Section 8').mandatoryEntity.map((i) => i.key);

    expect(trustKeys).toEqual([
      'ngoTrustRegistrationCertificate',
      'ngoTrustDeed',
      'ngoTrusteesKyc',
    ]);
    expect(societyKeys).toEqual([
      'ngoSocietyRegistrationCertificate',
      'ngoMoa',
      'ngoSocietyRulesByelaws',
      'ngoSocietyGoverningBodyKyc',
    ]);
    expect(section8Keys).toContain('ngoMoa');
    expect(section8Keys).toContain('ngoSection8Aoa');
    expect(section8Keys).toContain('ngoSection8RocFilings');
    expect(trustKeys).not.toContain('ngoMoa');
    expect(trustKeys).not.toContain('ngoSocietyRegistrationCertificate');
    expect(societyKeys).not.toContain('ngoTrustDeed');
    expect(societyKeys).not.toContain('ngoSection8Aoa');
  });

  it('returns identical common mandatory KYC docs across all three entities', () => {
    const expectedCommon = [
      'ngoPanCard',
      'ngoAddressProof',
      'ngoAppointmentAmendmentRecords',
      'ngoAuditedFinancialStatements',
      'bankStatement',
      'ngoMeetingMinutesResolutions',
      'ngoBankSignatoryResolutions',
    ];

    for (const entity of NGO_ENTITY_TYPES) {
      expect(resolveNgoKycRequirements(entity).mandatoryCommon.map((i) => i.key)).toEqual(
        expectedCommon
      );
    }
  });

  it('activates conditional KYC docs only when their applicability flags are enabled', () => {
    expect(resolveNgoKycRequirements('Trust', {}).conditionalRequired).toEqual([]);

    const fcraAndCsr = resolveNgoKycRequirements('Trust', {
      hasCsrFunding: true,
      hasForeignContribution: true,
      hasCharityFilings: true,
    });
    expect(fcraAndCsr.conditionalRequired.map((i) => i.key)).toEqual([
      'ngoCsr1Certificate',
      'ngoAnnualCharityFilings',
      'ngoFcraPhoto',
      'ngoFcraBankAccount',
      'ngoFcraFc4Returns',
      'ngoFcraForeignDonorRecords',
      'ngoFcraRenewalCompliance',
    ]);

    // Section 8 already has mandatory ROC filings for Row 19; charity filings flag must not add Trust/Society Row 19.
    const section8 = resolveNgoKycRequirements('Section 8', { hasCharityFilings: true });
    expect(section8.conditionalRequired.map((i) => i.key)).not.toContain('ngoAnnualCharityFilings');
  });

  it('includes physical verification and donor complaints/adverse media in Operational & Audit uploads', () => {
    const ops = resolveNgoOperationalAuditRequirements('Trust', { hasGrants: true });
    expect(ops.applicable.map((i) => i.key)).toEqual([
      'ngoTrialBalanceLedgers',
      'ngoBankReconciliation',
      'ngoDonationRegister',
      'ngoExpenseBillsVouchers',
      'ngoRelatedPartyPayments',
      'ngoLargeCashTransactions',
      'ngoAnnualActivityReports',
      'ngoBeneficiaryLists',
      'ngoPhotographsPublicity',
      'ngoConflictOfInterestRegister',
      'ngoTaxRegulatoryNotices',
      'ngoLitigationDeclarations',
      'ngoPhysicalVerification',
      'ngoDonorComplaintsMedia',
    ]);
    expect(ops.conditional.map((i) => i.key)).toEqual([
      'ngoGrantAgreements',
      'ngoUtilisationCertificates',
      'ngoFixedAssetsRegister',
      'ngoLoansAdvancesRegister',
      'ngoProjectProposalsBudgets',
      'ngoStaffPayrollAttendance',
      'ngoVendorAgreements',
    ]);
    expect(ops.conditionalTriggered.map((i) => i.key)).toEqual([
      'ngoGrantAgreements',
      'ngoUtilisationCertificates',
    ]);

    expect(getNgoChecklistForEntity('Trust')).toHaveLength(
      NGO_CHECKLIST_ITEMS.filter((i) => (i.entities as readonly string[]).includes('Trust')).length
    );

    const allApplicableDocs = Object.fromEntries(
      ops.applicable.map((item) => [item.key, `https://cdn.example.com/${item.key}.pdf`])
    );
    expect(
      getMissingRequiredNgoOperationalAuditItems('Trust', { hasGrants: true }, allApplicableDocs).map(
        (item) => item.key
      )
    ).toEqual(['ngoGrantAgreements', 'ngoUtilisationCertificates']);

    expect(
      getMissingRequiredNgoOperationalAuditItems('Trust', { hasGrants: true }, {
        ...allApplicableDocs,
        ngoGrantAgreements: 'https://cdn.example.com/grants.pdf',
        ngoUtilisationCertificates: 'https://cdn.example.com/uc.pdf',
      })
    ).toEqual([]);
  });

  it('resolves legacy document aliases and flags missing KYC docs accurately', () => {
    const trustDeedItem = NGO_CHECKLIST_ITEMS.find((item) => item.key === 'ngoTrustDeed')!;
    expect(
      findUploadedDocumentForItem(trustDeedItem, {
        ngoTrustOrMoaAoa: 'https://res.cloudinary.com/demo/raw/upload/deed.pdf',
      })
    ).toEqual({
      key: 'ngoTrustOrMoaAoa',
      url: 'https://res.cloudinary.com/demo/raw/upload/deed.pdf',
    });

    expect(
      findUploadedDocumentForItem(
        trustDeedItem,
        { ngoTrustOrMoaAoa: 'https://res.cloudinary.com/demo/raw/upload/deed.pdf' },
        { acceptLegacyAliases: false }
      )
    ).toBeNull();

    const missing = getMissingRequiredNgoKycItems(
      'Trust',
      { has12AB: true },
      {
        ngoRegistrationCertificate: 'https://cdn.example.com/cert.pdf',
        ngoTrustOrMoaAoa: 'https://cdn.example.com/deed.pdf',
        ngoPanCard: 'https://cdn.example.com/pan.pdf',
        ngoAddressProof: 'https://cdn.example.com/addr.pdf',
        ngoTrusteesKyc: 'https://cdn.example.com/kyc.pdf',
        ngoAppointmentAmendmentRecords: 'https://cdn.example.com/appt.pdf',
        ngoAuditedFinancialStatements: 'https://cdn.example.com/audit.pdf',
        bankStatement: 'https://cdn.example.com/bank.pdf',
        ngoMeetingMinutesResolutions: 'https://cdn.example.com/minutes.pdf',
        ngoBankSignatoryResolutions: 'https://cdn.example.com/sig.pdf',
        twelve_a: 'https://cdn.example.com/12a.pdf',
      }
    );
    expect(missing).toEqual([]);
  });

  it('normalizes entity type variants and infers applicability flags from profile data', () => {
    expect(normalizeNgoEntityType('Public Charitable Trust')).toBe('Trust');
    expect(normalizeNgoEntityType('Registered Society')).toBe('Society');
    expect(normalizeNgoEntityType('Section 8 Company')).toBe('Section 8');
    expect(normalizeNgoEntityType('section_8')).toBe('Section 8');
    expect(normalizeNgoEntityType('unknown')).toBeNull();

    const inferred = inferNgoApplicabilityFlags({
      twelve_a_number: '12A-001',
      fcra_number: 'FCRA-999',
      verification_documents: {
        ngo: {
          entered_fields: {
            darpan_id: 'MH/2020/0001',
            applicability_flags: { has12AB: false, hasGst: true },
          },
          documents: {
            ngoCsr1Certificate: 'https://cdn.example.com/csr1.pdf',
          },
        },
      },
    });

    expect(inferred).toMatchObject({
      has12AB: false, // explicit stored flag wins over inferred number
      hasForeignContribution: true,
      hasDarpan: true,
      hasCsrFunding: true,
      hasGst: true,
      has80G: false,
    });
  });

  it('keeps shared label maps synchronized across verification, admin, and CA reverification', () => {
    for (const [key, label] of Object.entries(NGO_DOCUMENT_LABELS)) {
      expect(getNgoDocumentLabel(key)).toBe(label);
      expect(VERIFICATION_DOCUMENT_LABELS[key]).toBe(label);
      expect(reverificationDocumentLabels[key]).toBe(label);
      expect(REVERIFICATION_DOCUMENT_LABELS[key]).toBe(label);
    }

    for (const [key, label] of Object.entries(NGO_UPLOAD_DOCUMENT_LABELS)) {
      expect(documentLabels[key as keyof typeof documentLabels]).toBe(label);
    }
  });
});
