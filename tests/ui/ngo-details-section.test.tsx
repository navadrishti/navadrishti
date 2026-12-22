import { useState } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { NgoDetailsSection } from '@/app/verification/ngo-details-section';
import { initialFormData } from '@/app/verification/helpers';
import type { VerificationFormData } from '@/app/verification/types';

function Harness({ initial }: { initial?: Partial<VerificationFormData> }) {
  const [formData, setFormData] = useState<VerificationFormData>({
    ...initialFormData,
    category: 'ngo',
    ...initial,
  });

  return (
    <NgoDetailsSection
      formData={formData}
      update={(patch) => setFormData((prev) => ({ ...prev, ...patch }))}
    />
  );
}

describe('NgoDetailsSection', () => {
  it('renders entity-specific fields and removes Association Number', () => {
    const { rerender } = render(<Harness initial={{ ngoRegistrationType: 'Trust' }} />);
    expect(screen.getByLabelText(/Trust Deed \/ Registration Number/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Association Number/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/CIN Number/i)).not.toBeInTheDocument();
    expect(screen.getByRole('group', { name: /Annual Registrar \/ Charity Commissioner Filings/i })).toBeInTheDocument();

    rerender(<Harness key="s8" initial={{ ngoRegistrationType: 'Section 8' }} />);
    expect(screen.getByLabelText(/Incorporation \/ Registration Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/CIN Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Section 8 Licence Number/i)).toBeInTheDocument();
    expect(
      screen.queryByRole('group', { name: /Annual Registrar \/ Charity Commissioner Filings/i })
    ).not.toBeInTheDocument();
  });

  it('reveals conditional fields when Yes/No applicability toggles are clicked', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    expect(screen.queryByLabelText(/TAN Number/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/FCRA Registration Number/i)).not.toBeInTheDocument();

    const tanGroup = screen.getByRole('group', { name: /TAN Applicable/i });
    await user.click(within(tanGroup).getByRole('button', { name: 'Yes' }));
    expect(screen.getByLabelText(/TAN Number/i)).toBeInTheDocument();

    const fcraGroup = screen.getByRole('group', { name: /Foreign Contribution \/ FCRA/i });
    await user.click(within(fcraGroup).getByRole('button', { name: 'Yes' }));
    expect(screen.getByLabelText(/FCRA Registration Number/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/FCRA Expiry Date/i)).toBeInTheDocument();

    await user.click(within(tanGroup).getByRole('button', { name: 'No' }));
    expect(screen.queryByLabelText(/TAN Number/i)).not.toBeInTheDocument();
  });
});
