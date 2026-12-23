import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DocumentsStep } from '@/app/verification/documents-step';
import {
  createDocumentMap,
  getDocumentSections,
  initialFormData,
} from '@/app/verification/helpers';

describe('DocumentsStep', () => {
  it('renders NGO document sections with requirement badges and required markers', () => {
    const sections = getDocumentSections({
      ...initialFormData,
      category: 'ngo',
      ngoRegistrationType: 'Trust',
      ngoApplicability: {
        ...initialFormData.ngoApplicability,
        has12AB: true,
      },
      ngoTwelveANumber: '12A-1',
    });

    const withOptional = [
      ...sections,
      {
        id: 'ngo-optional',
        title: 'Optional / If Applicable Documents',
        required: false,
        items: [{ key: 'ngoTanDocument' as const, label: 'TAN Document' }],
      },
    ];

    render(
      <DocumentsStep
        sections={withOptional}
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

    expect(screen.getByText('Trust Statutory Documents')).toBeInTheDocument();
    expect(screen.getByText('Required for Trust entity verification.')).toBeInTheDocument();
    expect(screen.getByText('NGO Statutory & Financial Documents')).toBeInTheDocument();
    expect(screen.getByText('Required for NGO verification')).toBeInTheDocument();
    expect(screen.getByText('Additional Documents')).toBeInTheDocument();
    expect(screen.queryByText(/Mandatory — Entity-Specific/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Mandatory — Common/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Conditional — Required by Applicability/i)).not.toBeInTheDocument();
    expect(screen.getByText('Optional / If Applicable Documents')).toBeInTheDocument();

    const entityHeading = screen.getByRole('heading', { name: /Trust Statutory Documents/i });
    const entityRegion = entityHeading.closest('section')!;
    expect(within(entityRegion).getByText(/Trust Registration Certificate \*/)).toBeInTheDocument();
    expect(within(entityRegion).getByText(/Registered Trust Deed & Amendments \*/)).toBeInTheDocument();

    expect(screen.getByText('12A Certificate *')).toBeInTheDocument();
    expect(screen.getByText('TAN Document')).toBeInTheDocument();
    expect(screen.queryByText('TAN Document *')).not.toBeInTheDocument();
  });
});
