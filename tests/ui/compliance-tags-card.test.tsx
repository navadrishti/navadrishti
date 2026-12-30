import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ComplianceTagsCard } from '@/components/ca-verification-review/compliance-tags-card'
import { listCaComplianceTagOptions } from '@/lib/auth'

function checkboxForLabel(label: string) {
  const labelNode = screen.getByText(label).closest('label')
  if (!labelNode) throw new Error(`Missing label wrapper for ${label}`)
  return within(labelNode).getByRole('checkbox')
}

describe('ComplianceTagsCard', () => {
  it('renders all 7 tags and blocks the 2 non-matching entity registration type tags', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const options = listCaComplianceTagOptions({
      registrationType: 'Society',
      numbers: { twelve_a: '12A-1', csr1: 'CSR-1' },
    })

    render(
      <ComplianceTagsCard
        options={options}
        complianceTags={[]}
        onComplianceTagsChange={onChange}
        readOnly={false}
        ocrLoading={false}
      />
    )

    for (const label of ['12A', '80G', 'CSR-1', 'FCRA', 'Trust', 'Society', 'Section 8']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }

    const trustCheckbox = checkboxForLabel('Trust')
    const societyCheckbox = checkboxForLabel('Society')
    const section8Checkbox = checkboxForLabel('Section 8')

    expect(trustCheckbox).toBeDisabled()
    expect(societyCheckbox).toBeEnabled()
    expect(section8Checkbox).toBeDisabled()

    await user.click(trustCheckbox)
    await user.click(section8Checkbox)
    expect(onChange).not.toHaveBeenCalled()

    await user.click(societyCheckbox)
    expect(onChange).toHaveBeenCalledWith(['society'])
  })

  it.each([
    ['Trust', 'Trust', ['Society', 'Section 8']],
    ['Society', 'Society', ['Trust', 'Section 8']],
    ['Section 8', 'Section 8', ['Trust', 'Society']],
  ] as const)(
    'enables only %s when NGO registration type is %s',
    (registrationType, activeLabel, blockedLabels) => {
      const options = listCaComplianceTagOptions({ registrationType })
      render(
        <ComplianceTagsCard
          options={options}
          complianceTags={[]}
          onComplianceTagsChange={vi.fn()}
          readOnly={false}
          ocrLoading={false}
        />
      )

      expect(checkboxForLabel(activeLabel)).toBeEnabled()
      for (const blocked of blockedLabels) {
        expect(checkboxForLabel(blocked)).toBeDisabled()
      }
    }
  )

  it('shows allotted registration type tag as checked and disabled in readOnly mode', () => {
    const options = listCaComplianceTagOptions({
      registrationType: 'Section 8',
      numbers: { csr1: 'CSR-1' },
    })

    render(
      <ComplianceTagsCard
        options={options}
        complianceTags={['csr1', 'section_8']}
        readOnly={true}
        ocrLoading={false}
      />
    )

    const section8Checkbox = checkboxForLabel('Section 8')
    expect(section8Checkbox).toBeChecked()
    expect(section8Checkbox).toBeDisabled()
    expect(checkboxForLabel('Trust')).not.toBeChecked()
    expect(checkboxForLabel('Society')).not.toBeChecked()
  })

  it('hides expiry date and days remaining and disables all tags while OCR is loading', () => {
    const options = listCaComplianceTagOptions({
      registrationType: 'Trust',
      numbers: { twelve_a: '12A-1', csr1: 'CSR-1' },
      expiries: { twelve_a: '2099-03-31', csr1: '2098-11-30' },
      ocrExpiries: { twelve_a: '2099-03-31', csr1: '2099-12-31' },
    })

    render(
      <ComplianceTagsCard
        options={options}
        complianceTags={[]}
        onComplianceTagsChange={vi.fn()}
        readOnly={false}
        ocrLoading={true}
      />
    )

    expect(screen.queryByText(/Expiry date:/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/Days remaining:/i)).not.toBeInTheDocument()
    expect(screen.queryByText(/No number or certificate on file/i)).not.toBeInTheDocument()
    for (const label of ['12A', '80G', 'CSR-1', 'FCRA', 'Trust', 'Society', 'Section 8']) {
      const checkbox = checkboxForLabel(label)
      expect(checkbox).toBeDisabled()
      expect(checkbox.closest('label')).toHaveClass('opacity-60')
    }
  })

  it('shows matched expiry date & days remaining when matched, and alert icon with mismatch text (un-dimmed) when mismatched', () => {
    const options = listCaComplianceTagOptions({
      registrationType: 'Trust',
      numbers: { twelve_a: '12A-1', csr1: 'CSR-1' },
      expiries: { twelve_a: '2099-03-31', csr1: '2098-11-30' },
      ocrExpiries: { twelve_a: '2099-03-31', csr1: '2099-12-31' },
    })

    render(
      <ComplianceTagsCard
        options={options}
        complianceTags={[]}
        onComplianceTagsChange={vi.fn()}
        readOnly={false}
        ocrLoading={false}
      />
    )

    // Matched 12A is enabled and shows Expiry date + Days remaining
    const twelveACheckbox = checkboxForLabel('12A')
    expect(twelveACheckbox).toBeEnabled()
    const twelveARow = twelveACheckbox.closest('label') as HTMLElement
    expect(within(twelveARow).getByText('Expiry date: 31/03/2099')).toBeInTheDocument()
    expect(within(twelveARow).getByText(/Days remaining:/i)).toBeInTheDocument()

    // Mismatched CSR-1 replaces selector with alert icon, shows "Expiry date: mismatch", and is not dimmed
    const csrAlert = screen.getByRole('img', { name: /CSR-1 expiry date mismatch/i })
    const csrRow = csrAlert.parentElement as HTMLElement
    expect(within(csrRow).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(within(csrRow).getByText('Expiry date: mismatch')).toBeInTheDocument()
    expect(within(csrRow).queryByText(/Days remaining:/i)).not.toBeInTheDocument()
    expect(csrRow).not.toHaveClass('opacity-60')

    // Not-applicable FCRA remains disabled and dimmed
    const fcraCheckbox = checkboxForLabel('FCRA')
    expect(fcraCheckbox).toBeDisabled()
    expect(fcraCheckbox.closest('label')).toHaveClass('opacity-60')
  })
})
