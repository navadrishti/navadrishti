import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDisplayDate } from '@/lib/format-date'
import { normalizeNgoEntityType } from '@/lib/ngo-verification/checklist'
import { getNgoMemberEntityConfig, normalizeNgoMembers } from '@/lib/ngo-verification/members'
import { ExpiryReviewField, ReviewField } from './review-fields'
import type { CAReviewEntityType, CAReviewItem } from './types'

export function BasicInformationCard({ item, type }: { item: CAReviewItem; type: CAReviewEntityType }) {
  const ngoEntityType = type === 'ngos' ? normalizeNgoEntityType(item.registration_type) : null
  const isSection8 =
    ngoEntityType === 'Section 8' ||
    (!ngoEntityType && Boolean(item.cin?.trim() || item.section8_licence?.trim()))
  const showTan = Boolean(item.tan?.trim() || item.applicability_flags?.hasTan)
  const showDarpan = Boolean(item.darpan_id?.trim() || item.applicability_flags?.hasDarpan)
  const showGst = Boolean(item.gst?.trim() || item.applicability_flags?.hasGst)
  const ngoMembers = type === 'ngos' ? normalizeNgoMembers(item.members) : []
  const memberSectionTitle = ngoEntityType
    ? getNgoMemberEntityConfig(ngoEntityType).caSectionTitle
    : 'Members'

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Basic Information</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {type === 'individuals' && (
            <>
              <ReviewField label="Full Name" value={item.name} />
              <ReviewField label="Aadhaar Number" value={item.aadhaar} />
              <ReviewField label="PAN Number" value={item.pan} />
              <ReviewField label="Email" value={item.email} />
              <ReviewField label="Phone" value={item.phone} />
            </>
          )}
          {type === 'companies' && (
            <>
              <ReviewField label="Company Name" value={item.company_name} />
              <ReviewField label="GST Number" value={item.gst} />
              <ReviewField label="PAN Number" value={item.pan} />
              <ReviewField label="CIN" value={item.cin} />
              <ReviewField label="Email" value={item.email} />
              <ReviewField label="Phone" value={item.phone} />
            </>
          )}
          {type === 'ngos' && (
            <>
              <ReviewField label="NGO Name" value={item.ngo_name} />
              <ReviewField label="Registration Type" value={item.registration_type} />
              <ReviewField label="Registration Number" value={item.registration_number} />
              {item.registration_date?.trim() ? (
                <ReviewField label="Registration Date" value={formatDisplayDate(item.registration_date)} />
              ) : null}
              {item.registered_address?.trim() ? (
                <ReviewField label="Registered Address" value={item.registered_address} />
              ) : null}
              {isSection8 && (
                <>
                  <ReviewField label="CIN" value={item.cin} />
                  <ReviewField label="Section 8 Licence Number" value={item.section8_licence} />
                </>
              )}
              <ReviewField label="PAN Number" value={item.pan} />
              {showTan && <ReviewField label="TAN Number" value={item.tan} />}
              {showDarpan && <ReviewField label="NGO Darpan ID" value={item.darpan_id} />}
              {showGst && <ReviewField label="GSTIN" value={item.gst} />}
              <ReviewField label="FCRA Number" value={item.fcra_number} />
              <ExpiryReviewField label="FCRA Expiry" value={item.fcra_expiry} />
              <ReviewField label="12A Number" value={item.twelve_a} />
              <ExpiryReviewField label="12A Expiry" value={item.twelve_a_expiry} />
              <ReviewField label="80G Number" value={item.eighty_g} />
              <ExpiryReviewField label="80G Expiry" value={item.eighty_g_expiry} />
              <ReviewField label="CSR-1 Registration Number" value={item.csr1} />
              <ExpiryReviewField label="CSR-1 Expiry" value={item.csr1_expiry} />
              <ReviewField label="Email" value={item.email} />
              <ReviewField label="Phone" value={item.phone} />
            </>
          )}
        </div>

        {type === 'ngos' && ngoMembers.length > 0 ? (
          <div className="mt-6 space-y-3 border-t border-slate-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">{memberSectionTitle}</p>
              <Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-700">
                {ngoMembers.length} {ngoMembers.length === 1 ? 'member' : 'members'}
              </Badge>
            </div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {ngoMembers.map((member, index) => (
                <div
                  key={member.id || `member-${index}`}
                  className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900">
                      {member.name || `Member ${index + 1}`}
                    </p>
                    {member.designation ? (
                      <Badge variant="outline" className="border-slate-200 bg-white text-slate-700">
                        {member.designation}
                      </Badge>
                    ) : null}
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-slate-500">PAN Number</p>
                      <p className="text-sm text-slate-900">{member.pan || 'Not set'}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Aadhaar Number</p>
                      <p className="text-sm text-slate-900">{member.aadhaar || 'Not set'}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  )
}
