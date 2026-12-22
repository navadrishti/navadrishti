import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DetailsStep } from '@/app/verification/details-step';
import { DocumentsStep } from '@/app/verification/documents-step';
import { NgoMembersCard } from '@/app/verification/ngo-members-card';
import {
  createDocumentMap,
  getDocumentSections,
  initialFormData,
} from '@/app/verification/helpers';
import type { VerificationFormData } from '@/app/verification/types';

function MembersHarness({ initial }: { initial?: Partial<VerificationFormData> }) {
  const [formData, setFormData] = useState<VerificationFormData>({
    ...initialFormData,
    category: 'ngo',
    ...initial,
  });

  return (
    <NgoMembersCard
      entityType={formData.ngoRegistrationType}
      members={formData.ngoMembers}
      update={(patch) => setFormData((prev) => ({ ...prev, ...patch }))}
    />
  );
}

describe('NgoMembersCard & NGO Step 1/2 member flow', () => {
  it('renders entity-specific member card title, minimum badge, and allows adding/removing members', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<MembersHarness initial={{ ngoRegistrationType: 'Trust' }} />);

    expect(screen.getByText('Trustees Details')).toBeInTheDocument();
    expect(screen.getByText('1 / 1 minimum')).toBeInTheDocument();
    expect(screen.getByText('Trustee 1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Add Trustee/i }));
    expect(screen.getByText('2 / 1 minimum')).toBeInTheDocument();
    expect(screen.getByText('Trustee 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Remove Trustee 2/i }));
    expect(screen.queryByText('Trustee 2')).not.toBeInTheDocument();

    rerender(<MembersHarness key="society" initial={{ ngoRegistrationType: 'Society' }} />);
    expect(screen.getByText('Governing Body / Society Members Details')).toBeInTheDocument();
    expect(screen.getByText('1 / 7 minimum')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Member/i })).toBeInTheDocument();

    rerender(<MembersHarness key="section8" initial={{ ngoRegistrationType: 'Section 8' }} />);
    expect(screen.getByText('Directors & Members Details')).toBeInTheDocument();
    expect(screen.getByText('1 / 4 minimum')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Add Director \/ Member/i })).toBeInTheDocument();
  });

  it('supports custom designation input when Other is selected or prefilled with a custom title', async () => {
    const user = userEvent.setup();
    render(
      <MembersHarness
        initial={{
          ngoRegistrationType: 'Trust',
          ngoMembers: [
            {
              id: 'member-1',
              name: 'Ramesh Kumar',
              designation: 'Chief Patron',
              pan: 'ABCDE1234F',
              aadhaar: '123456789012',
            },
          ],
        }}
      />
    );

    const customInput = screen.getByLabelText(/Custom Designation/i) as HTMLInputElement;
    expect(customInput.value).toBe('Chief Patron');

    await user.clear(customInput);
    await user.type(customInput, 'Honorary Trustee');
    expect(customInput.value).toBe('Honorary Trustee');
  });

  it('renders NgoMembersCard as a separate card below DetailsStep NGO entity selection', () => {
    render(
      <DetailsStep
        formData={{ ...initialFormData, category: 'ngo', ngoRegistrationType: 'Section 8' }}
        setFormData={vi.fn()}
        contactVerification={<div />}
        onContinue={vi.fn()}
      />
    );

    expect(screen.getByText('Add Details')).toBeInTheDocument();
    expect(screen.getByText('Directors & Members Details')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Continue to Uploads/i })).toBeInTheDocument();
  });

  it('renders per-member PAN and Aadhaar upload blocks titled by member name in DocumentsStep', () => {
    const sections = getDocumentSections({
      ...initialFormData,
      category: 'ngo',
      ngoRegistrationType: 'Trust',
      ngoMembers: [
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
          pan: 'FGHIJ5678K',
          aadhaar: '999988887777',
        },
      ],
    });

    render(
      <DocumentsStep
        sections={sections}
        documentFiles={createDocumentMap<File | null>(null)}
        uploadedUrls={createDocumentMap('')}
        loading={false}
        reverifyMode={false}
        onFileChange={vi.fn()}
        onBack={vi.fn()}
        onSubmit={vi.fn()}
        onCancelReverify={vi.fn()}
      />
    );

    const membersHeading = screen.getByRole('heading', { name: /Members KYC Documents/i });
    const membersSection = membersHeading.closest('section')!;
    expect(within(membersSection).getByText('Ramesh Kumar')).toBeInTheDocument();
    expect(within(membersSection).getByText('Managing Trustee')).toBeInTheDocument();
    expect(within(membersSection).getByText('Sita Devi')).toBeInTheDocument();
    expect(within(membersSection).getAllByLabelText(/PAN Card \*/i)).toHaveLength(2);
    expect(within(membersSection).getAllByLabelText(/Aadhaar Card \*/i)).toHaveLength(2);
  });
});
