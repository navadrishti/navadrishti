import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { encodeKycDocumentRef } from '@/lib/kyc/document-refs';
import { resolveNgoOperationalAuditRequirements } from '@/lib/ngo-verification/checklist';
import {
  getOperationalAuditState,
  saveOperationalAuditDocuments,
} from '@/lib/ngo-verification/operational-audit';
import { createSupabaseFake, type FakeResult } from './support/supabase-fake';

const mocks = vi.hoisted(() => ({
  from: vi.fn(),
  syncActorDocuments: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  supabase: { from: mocks.from },
  db: { verificationDocuments: { syncActorDocuments: mocks.syncActorDocuments } },
}));

vi.mock('@/lib/cloudinary', () => ({
  cloudinary: { uploader: { destroy: mocks.destroy } },
}));

function useDb(responses: Record<string, FakeResult[]> = {}) {
  const fake = createSupabaseFake(responses);
  mocks.from.mockImplementation(fake.from);
  return fake;
}

beforeEach(() => {
  mocks.from.mockReset();
  mocks.syncActorDocuments.mockReset().mockResolvedValue(undefined);
  mocks.destroy.mockReset().mockResolvedValue({ result: 'ok' });
  vi.stubEnv('CLOUDINARY_CLOUD_NAME', 'demo');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('NGO operational & audit documents', () => {
  it('rejects non-NGO users on GET and POST', async () => {
    useDb({ 'users.select': [{ data: { user_type: 'company', profile_data: {} } }] });
    expect((await getOperationalAuditState(4)).status).toBe(403);

    useDb({ 'users.select': [{ data: { user_type: 'individual', profile_data: {} } }] });
    expect(
      (
        await saveOperationalAuditDocuments(4, {
          documents: { ngoTrialBalanceLedgers: 'https://res.cloudinary.com/demo/raw/upload/tb.pdf' },
        })
      ).status
    ).toBe(403);
  });

  it('rejects non-operational keys and untrusted URLs', async () => {
    useDb({ 'users.select': [{ data: { user_type: 'ngo', profile_data: {} } }] });
    const badKey = await saveOperationalAuditDocuments(4, {
      documents: { ngoPanCard: 'https://res.cloudinary.com/demo/raw/upload/pan.pdf' },
    });
    expect(badKey.status).toBe(400);

    useDb({ 'users.select': [{ data: { user_type: 'ngo', profile_data: {} } }] });
    const badUrl = await saveOperationalAuditDocuments(4, {
      documents: { ngoTrialBalanceLedgers: 'https://evil.example/tb.pdf' },
    });
    expect(badUrl.status).toBe(400);
  });

  it('rejects partial submissions when any mandatory or triggered conditional document is missing', async () => {
    useDb({ 'users.select': [{ data: { user_type: 'ngo', profile_data: {} } }] });
    const partialRes = await saveOperationalAuditDocuments(4, {
      documents: {
        ngoTrialBalanceLedgers:
          'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/tb.pdf',
      },
    });
    expect(partialRes.status).toBe(400);
    const partialBody = await partialRes.json();
    expect(partialBody.error).toMatch(/All required operational & audit documents must be uploaded/i);

    const allMandatoryDocs = Object.fromEntries(
      resolveNgoOperationalAuditRequirements('Trust', {}).applicable.map((item) => [
        item.key,
        `https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/${item.key}.pdf`,
      ])
    );

    useDb({ 'users.select': [{ data: { user_type: 'ngo', profile_data: {} } }] });
    const missingConditionalRes = await saveOperationalAuditDocuments(4, {
      documents: allMandatoryDocs,
      applicabilityFlags: { hasGrants: true },
    });
    expect(missingConditionalRes.status).toBe(400);
    const missingConditionalBody = await missingConditionalRes.json();
    expect(missingConditionalBody.error).toMatch(/Grant Agreements & Sanction Letters/i);
    expect(missingConditionalBody.error).toMatch(/Utilisation Certificates/i);
  });

  it('merges operational documents and preserves verified status without triggering reverification', async () => {
    const remainingMandatoryDocs = Object.fromEntries(
      resolveNgoOperationalAuditRequirements('Trust', {})
        .applicable.filter(
          (item) => item.key !== 'ngoBankReconciliation' && item.key !== 'ngoTrialBalanceLedgers'
        )
        .map((item) => [
          item.key,
          `https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/${item.key}.pdf`,
        ])
    );

    const fake = useDb({
      'users.select': [
        {
          data: {
            user_type: 'ngo',
            verification_status: 'verified',
            profile_data: {
              verification_documents: {
                ngo: {
                  documents: {
                    ngoPanCard: 'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/pan.pdf',
                  },
                  operational_audit_documents: {
                    ngoBankReconciliation:
                      'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/brs.pdf',
                  },
                },
              },
            },
          },
        },
      ],
    });

    const response = await saveOperationalAuditDocuments(4, {
      documents: {
        ...remainingMandatoryDocs,
        ngoTrialBalanceLedgers:
          'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/tb.pdf',
        ngoGrantAgreements:
          'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/grants.pdf',
        ngoUtilisationCertificates:
          'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/uc.pdf',
      },
      applicabilityFlags: {
        hasGrants: true,
        hasStaffPayroll: false,
      },
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toMatchObject({
      success: true,
      status: 'submitted',
      documents: {
        ...remainingMandatoryDocs,
        ngoBankReconciliation:
          'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/brs.pdf',
        ngoTrialBalanceLedgers:
          'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/tb.pdf',
        ngoGrantAgreements:
          'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/grants.pdf',
        ngoUtilisationCertificates:
          'https://res.cloudinary.com/demo/raw/upload/verification/ngo/4/uc.pdf',
      },
      applicabilityFlags: {
        hasGrants: true,
        hasStaffPayroll: false,
      },
    });

    const writePayload = fake.writes('users')[0].payload as Record<string, unknown>;
    expect(writePayload).not.toHaveProperty('verification_status');
    expect(writePayload.profile_data).not.toHaveProperty('reverification_pending');
    expect(mocks.syncActorDocuments).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 4,
        actorType: 'ngo',
        status: 'uploaded',
      })
    );
  });

  it('replaces updated documents (deleting old assets) while leaving non-updated documents untouched', async () => {
    vi.stubEnv('CLOUDINARY_API_KEY', 'test-key');
    vi.stubEnv('CLOUDINARY_API_SECRET', 'test-secret');

    const mandatoryItems = resolveNgoOperationalAuditRequirements('Trust', {}).applicable;
    const oldTbRef = encodeKycDocumentRef({
      deliveryType: 'authenticated',
      resourceType: 'raw',
      publicId: 'verification/ngo/4/ngoTrialBalanceLedgers_100_old',
      documentId: '11111111-1111-4111-8111-111111111111',
    });
    const newTbRef = encodeKycDocumentRef({
      deliveryType: 'authenticated',
      resourceType: 'raw',
      publicId: 'verification/ngo/4/ngoTrialBalanceLedgers_200_new',
      documentId: '11111111-1111-4111-8111-111111111111',
    });

    const initialDocs = Object.fromEntries(
      mandatoryItems.map((item, idx) => [
        item.key,
        item.key === 'ngoTrialBalanceLedgers'
          ? oldTbRef
          : encodeKycDocumentRef({
              deliveryType: 'authenticated',
              resourceType: 'raw',
              publicId: `verification/ngo/4/${item.key}_100_unchanged`,
              documentId: `22222222-2222-4222-8222-2222222222${String(idx).padStart(2, '0')}`,
            }),
      ])
    );

    const fake = useDb({
      'users.select': [
        {
          data: {
            user_type: 'ngo',
            verification_status: 'verified',
            profile_data: {
              verification_documents: {
                ngo: {
                  operational_audit_status: 'submitted',
                  operational_audit_documents: initialDocs,
                },
              },
            },
          },
        },
      ],
    });

    const response = await saveOperationalAuditDocuments(4, {
      documents: {
        ...initialDocs,
        ngoTrialBalanceLedgers: newTbRef,
      },
      applicabilityFlags: {},
    });

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.documents.ngoTrialBalanceLedgers).toBe(newTbRef);
    for (const item of mandatoryItems) {
      if (item.key !== 'ngoTrialBalanceLedgers') {
        expect(body.documents[item.key]).toBe(initialDocs[item.key]);
      }
    }

    const writePayload = fake.writes('users')[0].payload as Record<string, unknown>;
    const savedProfile = writePayload.profile_data as {
      verification_documents: { ngo: { operational_audit_documents: Record<string, string> } };
    };
    expect(
      savedProfile.verification_documents.ngo.operational_audit_documents.ngoTrialBalanceLedgers
    ).toBe(newTbRef);

    expect(mocks.syncActorDocuments).toHaveBeenCalledTimes(1);
    expect(mocks.syncActorDocuments).toHaveBeenCalledWith({
      userId: 4,
      actorType: 'ngo',
      documents: { ngoTrialBalanceLedgers: newTbRef },
      status: 'uploaded',
    });

    expect(mocks.destroy).toHaveBeenCalledTimes(1);
    expect(mocks.destroy).toHaveBeenCalledWith('verification/ngo/4/ngoTrialBalanceLedgers_100_old', {
      resource_type: 'raw',
      type: 'authenticated',
      invalidate: true,
    });
  });
});
