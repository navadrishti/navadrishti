import type { ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import NgoVerificationOverviewPage from '@/app/verification/overview/page';
import { OperationalAuditPanel } from '@/app/verification/operational-audit-panel';
import { resolveNgoOperationalAuditRequirements } from '@/lib/ngo-verification/checklist';

const mocks = vi.hoisted(() => ({
  uploadVerificationDocument: vi.fn(),
  getClientSessionToken: vi.fn(() => 'test-token'),
  useAuth: vi.fn(),
}));

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock('@/components/protected-route', () => ({
  default: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

vi.mock('@/lib/auth-context', () => ({
  useAuth: mocks.useAuth,
}));

vi.mock('@/lib/client-session', () => ({
  clientAuthHeaders: () => ({ Authorization: 'Bearer test-token' }),
  getClientSessionToken: mocks.getClientSessionToken,
}));

vi.mock('@/app/verification/helpers', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/verification/helpers')>();
  return {
    ...actual,
    uploadVerificationDocument: mocks.uploadVerificationDocument,
  };
});

describe('NgoVerificationOverviewPage & OperationalAuditPanel', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mocks.uploadVerificationDocument.mockReset();
    mocks.useAuth.mockReturnValue({
      user: {
        id: 7,
        user_type: 'ngo',
        verification_status: 'verified',
        ca_compliance_tags: ['trust'],
        profile_data: {
          verification_documents: {
            ngo: {
              entered_fields: { registration_type: 'Trust' },
            },
          },
        },
      },
      loading: false,
    });
  });

  it('renders both Verification Hub cards with correct links and compact equal buttons', () => {
    render(<NgoVerificationOverviewPage />);

    expect(
      screen.getByRole('heading', { name: 'NGO Verification' })
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /Manage your Statutory & Financial Verification \(KYC\) and ongoing operational & audit verification\./i
      )
    ).toBeInTheDocument();
    const warningNotice = screen.getByText(
      '* Completing both KYC Verification and Operational & Audit Verification is mandatory to be eligible for verification as an NGO'
    );
    expect(warningNotice).toBeInTheDocument();
    expect(warningNotice).toHaveClass('text-red-500');
    expect(screen.getByText('Statutory & Financial Verification (KYC)')).toBeInTheDocument();
    expect(screen.getByText('Operational & Audit Verification')).toBeInTheDocument();

    expect(screen.getByText(/Submit your entity-specific registration documents/i)).toBeInTheDocument();
    expect(screen.getByText(/Submit your ledgers, bank reconciliations/i)).toBeInTheDocument();
    expect(screen.queryByText(/applicable uploaded/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Total uploaded across/i)).not.toBeInTheDocument();

    const kycLink = screen.getByRole('link', { name: /View \/ Reverify KYC Documents/i });
    expect(kycLink).toHaveAttribute('href', '/verification?userType=ngo');

    const opsLink = screen.getByRole('link', { name: /Open Operational & Audit Verification/i });
    expect(opsLink).toHaveAttribute('href', '/verification/operational-audit');
  });

  it('shows Update Operational & Audit Verification after first-time submission', () => {
    mocks.useAuth.mockReturnValue({
      user: {
        id: 7,
        user_type: 'ngo',
        verification_status: 'verified',
        ca_compliance_tags: ['trust'],
        profile_data: {
          verification_documents: {
            ngo: {
              entered_fields: { registration_type: 'Trust' },
              operational_audit_status: 'submitted',
              operational_audit_submitted_at: '2026-12-28T05:00:00.000Z',
            },
          },
        },
      },
      loading: false,
    });

    render(<NgoVerificationOverviewPage />);

    expect(
      screen.queryByRole('link', { name: /Open Operational & Audit Verification/i })
    ).not.toBeInTheDocument();
    const updateOpsLink = screen.getByRole('link', {
      name: /Update Operational & Audit Verification/i,
    });
    expect(updateOpsLink).toHaveAttribute('href', '/verification/operational-audit');
  });

  it('blocks submission unless all mandatory and selected additional documents are uploaded, then submits via Submit Verification', async () => {
    const user = userEvent.setup();
    const ops = resolveNgoOperationalAuditRequirements('Society', { hasGrants: true });
    const allRequiredItems = [...ops.applicable, ...ops.conditionalTriggered];
    const uploadedDocMap = Object.fromEntries(
      allRequiredItems.map((item, index) => [
        item.key,
        `ndkyc:v1:authenticated:raw:${item.key}:${index + 1}`,
      ])
    );

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            registrationType: 'Society',
            documents: {},
            applicabilityFlags: {},
            status: 'not_submitted',
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            documents: uploadedDocMap,
            applicabilityFlags: { hasGrants: true },
            message: 'Operational & audit documents submitted successfully.',
          }),
          { status: 200 }
        )
      );

    mocks.uploadVerificationDocument.mockImplementation(
      async (_file: File, key: string) => uploadedDocMap[key]
    );

    render(<OperationalAuditPanel />);

    await waitFor(() => {
      expect(screen.getByText('Upload Documents')).toBeInTheDocument();
    });
    expect(screen.getByText('Upload Additional Documents')).toBeInTheDocument();
    expect(screen.queryByText(/Applicable \(14\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/If Applicable \(7\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/If Applicable \(Optional\)/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Grant Agreements & Sanction Letters/i)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Save Operational & Audit Documents/i })
    ).not.toBeInTheDocument();

    const submitButton = screen.getByRole('button', { name: 'Submit Verification' });

    const grantsGroup = screen.getByRole('group', {
      name: /Grants & Utilisation Certificates/i,
    });
    await user.click(within(grantsGroup).getByRole('button', { name: 'Yes' }));
    expect(screen.getByText(/Grant Agreements & Sanction Letters \*/i)).toBeInTheDocument();

    // Selecting only 1 document must not upload or submit
    const firstInput = screen.getByLabelText(/Trial Balance, Ledgers & Cash Book/i);
    await user.upload(
      firstInput,
      new File(['trial-balance'], 'trial-balance.pdf', { type: 'application/pdf' })
    );
    await user.click(submitButton);

    expect(
      await screen.findByText(/All required operational & audit documents must be uploaded before submitting/i)
    ).toBeInTheDocument();
    expect(mocks.uploadVerificationDocument).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Upload the remaining mandatory + triggered conditional documents
    for (const item of allRequiredItems.slice(1)) {
      const input = document.getElementById(item.key) as HTMLInputElement;
      await user.upload(
        input,
        new File([item.key], `${item.key}.pdf`, { type: 'application/pdf' })
      );
    }

    await user.click(submitButton);

    await waitFor(() => {
      expect(mocks.uploadVerificationDocument).toHaveBeenCalledTimes(allRequiredItems.length);
    });

    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/verification/ngo/operational-audit',
      expect.objectContaining({
        method: 'POST',
      })
    );
    expect(
      await screen.findByText(/Operational & audit documents submitted successfully\./i)
    ).toBeInTheDocument();
  });

  it('uploads and replaces only updated documents on subsequent submit while preserving non-updated ones', async () => {
    const user = userEvent.setup();
    const refreshUserMock = vi.fn().mockResolvedValue(undefined);
    mocks.useAuth.mockReturnValue({
      user: {
        id: 7,
        user_type: 'ngo',
        verification_status: 'verified',
        profile_data: {
          verification_documents: {
            ngo: {
              entered_fields: { registration_type: 'Trust' },
              operational_audit_status: 'submitted',
            },
          },
        },
      },
      loading: false,
      refreshUser: refreshUserMock,
    });

    const ops = resolveNgoOperationalAuditRequirements('Trust', {});
    const existingDocs = Object.fromEntries(
      ops.applicable.map((item, index) => [
        item.key,
        `ndkyc:v1:authenticated:raw:${item.key}:old-${index + 1}`,
      ])
    );
    const updatedTrialBalanceRef = 'ndkyc:v1:authenticated:raw:ngoTrialBalanceLedgers:new-99';
    const expectedSavedDocs = {
      ...existingDocs,
      ngoTrialBalanceLedgers: updatedTrialBalanceRef,
    };

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            registrationType: 'Trust',
            documents: existingDocs,
            applicabilityFlags: {},
            status: 'submitted',
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            documents: expectedSavedDocs,
            applicabilityFlags: {},
            status: 'submitted',
            message: 'Operational & audit documents submitted successfully.',
          }),
          { status: 200 }
        )
      );

    mocks.uploadVerificationDocument.mockResolvedValueOnce(updatedTrialBalanceRef);

    render(<OperationalAuditPanel />);

    await waitFor(() => {
      expect(screen.getByText('Upload Documents')).toBeInTheDocument();
    });

    const submitButton = screen.getByRole('button', { name: 'Submit Verification' });
    expect(submitButton).toBeDisabled();

    const tbInput = screen.getByLabelText(/Trial Balance, Ledgers & Cash Book/i);
    await user.upload(
      tbInput,
      new File(['new-trial-balance'], 'new-trial-balance.pdf', { type: 'application/pdf' })
    );

    expect(submitButton).toBeEnabled();
    await user.click(submitButton);

    await waitFor(() => {
      expect(mocks.uploadVerificationDocument).toHaveBeenCalledTimes(1);
    });
    expect(mocks.uploadVerificationDocument).toHaveBeenCalledWith(
      expect.any(File),
      'ngoTrialBalanceLedgers',
      'ngo'
    );

    const postCall = fetchMock.mock.calls[1];
    expect(postCall[0]).toBe('/api/verification/ngo/operational-audit');
    const postBody = JSON.parse(String((postCall[1] as RequestInit).body));
    expect(postBody.documents).toEqual(expectedSavedDocs);

    await waitFor(() => {
      expect(refreshUserMock).toHaveBeenCalledTimes(1);
    });
    expect(submitButton).toBeDisabled();
  });
});
