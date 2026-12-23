import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { BasicInformationCard } from '@/components/ca-verification-review/basic-information-card'
import type { CAReviewItem } from '@/components/ca-verification-review/types'

function makeNgoItem(overrides: Partial<CAReviewItem> = {}): CAReviewItem {
  return {
    id: 1,
    ngo_name: 'Asha Foundation',
    registration_type: 'Trust',
    registration_number: 'REG-100',
    pan: 'ABCDE1234F',
    email: 'asha@example.org',
    phone: '9876543210',
    ...overrides,
  }
}

describe('BasicInformationCard', () => {
  it('displays CIN and Section 8 Licence for Section 8 Companies and hides them for Trust/Society', () => {
    const { rerender } = render(
      <BasicInformationCard
        type="ngos"
        item={makeNgoItem({
          registration_type: 'Section 8',
          cin: 'U85100MH2021NPL123456',
          section8_licence: 'S8-LIC-99',
          registration_date: '2021-06-15',
          registered_address: '12 MG Road, Pune',
        })}
      />
    )

    expect(screen.getByText('CIN')).toBeInTheDocument()
    expect(screen.getByText('U85100MH2021NPL123456')).toBeInTheDocument()
    expect(screen.getByText('Section 8 Licence Number')).toBeInTheDocument()
    expect(screen.getByText('S8-LIC-99')).toBeInTheDocument()
    expect(screen.getByText('Registration Date')).toBeInTheDocument()
    expect(screen.getByText('15/06/2021')).toBeInTheDocument()
    expect(screen.getByText('Registered Address')).toBeInTheDocument()
    expect(screen.getByText('12 MG Road, Pune')).toBeInTheDocument()

    rerender(<BasicInformationCard type="ngos" item={makeNgoItem({ registration_type: 'Trust' })} />)
    expect(screen.queryByText('CIN')).not.toBeInTheDocument()
    expect(screen.queryByText('Section 8 Licence Number')).not.toBeInTheDocument()

    rerender(<BasicInformationCard type="ngos" item={makeNgoItem({ registration_type: 'Society' })} />)
    expect(screen.queryByText('CIN')).not.toBeInTheDocument()
    expect(screen.queryByText('Section 8 Licence Number')).not.toBeInTheDocument()
  })

  it('displays TAN, Darpan ID, and GSTIN only when present or applicable', () => {
    const { rerender } = render(<BasicInformationCard type="ngos" item={makeNgoItem()} />)

    expect(screen.queryByText('TAN Number')).not.toBeInTheDocument()
    expect(screen.queryByText('NGO Darpan ID')).not.toBeInTheDocument()
    expect(screen.queryByText('GSTIN')).not.toBeInTheDocument()

    rerender(
      <BasicInformationCard
        type="ngos"
        item={makeNgoItem({
          tan: 'MUMT12345A',
          darpan_id: 'MH/2021/0001234',
          applicability_flags: { hasTan: true, hasDarpan: true, hasGst: true },
        })}
      />
    )

    expect(screen.getByText('TAN Number')).toBeInTheDocument()
    expect(screen.getByText('MUMT12345A')).toBeInTheDocument()
    expect(screen.getByText('NGO Darpan ID')).toBeInTheDocument()
    expect(screen.getByText('MH/2021/0001234')).toBeInTheDocument()
    const gstinLabel = screen.getByText('GSTIN')
    expect(gstinLabel).toBeInTheDocument()
    expect(within(gstinLabel.parentElement!).getByText('Not set')).toBeInTheDocument()
  })

  it('displays a separate members section with name, designation, PAN, and Aadhaar for NGOs', () => {
    render(
      <BasicInformationCard
        type="ngos"
        item={makeNgoItem({
          registration_type: 'Trust',
          members: [
            {
              id: 'member-1',
              name: 'Ramesh Kumar',
              designation: 'Managing Trustee',
              pan: 'MMMMM1111M',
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
        })}
      />
    )

    expect(screen.getByText('Trustees')).toBeInTheDocument()
    expect(screen.getByText('2 members')).toBeInTheDocument()
    expect(screen.getByText('Ramesh Kumar')).toBeInTheDocument()
    expect(screen.getByText('Managing Trustee')).toBeInTheDocument()
    expect(screen.getByText('MMMMM1111M')).toBeInTheDocument()
    expect(screen.getByText('123456789012')).toBeInTheDocument()
    expect(screen.getByText('Sita Devi')).toBeInTheDocument()
    expect(screen.getByText('FGHIJ5678K')).toBeInTheDocument()
    expect(screen.getByText('999988887777')).toBeInTheDocument()
  })
})
