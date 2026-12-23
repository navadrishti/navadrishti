import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  NGO_CONDITION_TOGGLES,
  NGO_ENTITY_LABELS,
  NGO_ENTITY_TYPES,
  type NgoKycConditionKey,
} from '@/lib/ngo-verification/checklist';
import { getNgoMemberEntityConfig } from '@/lib/ngo-verification/members';
import { cn } from '@/lib/utils';
import type { NgoRegistrationType, VerificationFormData } from './types';

interface NgoDetailsSectionProps {
  formData: VerificationFormData;
  update: (patch: Partial<VerificationFormData>) => void;
}

const REGISTRATION_NUMBER_COPY: Record<NgoRegistrationType, { label: string; placeholder: string }> = {
  Trust: {
    label: 'Trust Deed / Registration Number *',
    placeholder: 'Enter registered trust deed or certificate number',
  },
  Society: {
    label: 'Society Registration Number *',
    placeholder: 'Enter society registration certificate number',
  },
  'Section 8': {
    label: 'Incorporation / Registration Number *',
    placeholder: 'Enter incorporation registration number',
  },
};

export function NgoDetailsSection({ formData, update }: NgoDetailsSectionProps) {
  const regCopy = REGISTRATION_NUMBER_COPY[formData.ngoRegistrationType];
  const visibleToggles = NGO_CONDITION_TOGGLES.filter(
    (toggle) =>
      toggle.track === 'kyc' &&
      (!toggle.entities || toggle.entities.includes(formData.ngoRegistrationType))
  );

  const setToggle = (key: NgoKycConditionKey, value: boolean) => {
    update({
      ngoApplicability: {
        ...formData.ngoApplicability,
        [key]: value,
      },
    });
  };

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Registration Type *</Label>
          <Select
            value={formData.ngoRegistrationType}
            onValueChange={(value) => {
              const nextEntity = value as NgoRegistrationType;
              const prevPredefined = new Set(
                getNgoMemberEntityConfig(formData.ngoRegistrationType).designations
              );
              const nextPredefined = new Set(
                getNgoMemberEntityConfig(nextEntity).designations
              );
              update({
                ngoRegistrationType: nextEntity,
                ngoMembers: formData.ngoMembers.map((member) =>
                  prevPredefined.has(member.designation) && !nextPredefined.has(member.designation)
                    ? { ...member, designation: '' }
                    : member
                ),
              });
            }}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select registration type" />
            </SelectTrigger>
            <SelectContent>
              {NGO_ENTITY_TYPES.map((entity) => (
                <SelectItem key={entity} value={entity}>
                  {NGO_ENTITY_LABELS[entity]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="ngoRegistrationNumber">{regCopy.label}</Label>
          <Input
            id="ngoRegistrationNumber"
            value={formData.registrationNumber}
            onChange={(e) => update({ registrationNumber: e.target.value })}
            placeholder={regCopy.placeholder}
          />
        </div>
      </div>

      {formData.ngoRegistrationType === 'Section 8' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="ngoCinNumber">CIN Number *</Label>
            <Input
              id="ngoCinNumber"
              value={formData.ngoCinNumber}
              maxLength={21}
              onChange={(e) => update({ ngoCinNumber: e.target.value.toUpperCase() })}
              placeholder="U85100MH2020NPL123456"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="ngoSection8LicenceNumber">Section 8 Licence Number *</Label>
            <Input
              id="ngoSection8LicenceNumber"
              value={formData.ngoSection8LicenceNumber}
              onChange={(e) => update({ ngoSection8LicenceNumber: e.target.value })}
              placeholder="Enter Section 8 licence number"
            />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="ngoPanNumber">PAN Number *</Label>
          <Input
            id="ngoPanNumber"
            value={formData.panNumber}
            maxLength={10}
            onChange={(e) => update({ panNumber: e.target.value.toUpperCase() })}
            placeholder="ABCDE1234F"
          />
        </div>
      </div>

      <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
        <div>
          <p className="text-sm font-medium text-slate-900">
            Conditional Registrations &amp; Applicability
          </p>
          <p className="text-xs text-muted-foreground">
            Select Yes for each registration, filing, or funding type that applies to your NGO. Items
            marked Yes will require supporting documents in the next step. CSR recommendations and
            company CSR payments require a live CSR-1 tag.
          </p>
        </div>

        <div className="space-y-3">
          {visibleToggles.map((toggle) => {
            const key = toggle.key as NgoKycConditionKey;
            const enabled = Boolean(formData.ngoApplicability[key]);

            return (
              <div
                key={key}
                className="rounded-md border border-slate-200 bg-white p-3 space-y-3"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium text-slate-900">{toggle.label}</p>
                    <p className="text-xs text-muted-foreground">{toggle.description}</p>
                  </div>
                  <div
                    className="inline-flex shrink-0 rounded-md border border-slate-200 p-0.5 bg-slate-50"
                    role="group"
                    aria-label={toggle.label}
                  >
                    <Button
                      type="button"
                      size="sm"
                      variant={enabled ? 'default' : 'ghost'}
                      aria-pressed={enabled}
                      className={cn('h-7 px-3 text-xs', enabled && 'bg-udaan-orange hover:bg-udaan-orange/90 text-white')}
                      onClick={() => setToggle(key, true)}
                    >
                      Yes
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={!enabled ? 'secondary' : 'ghost'}
                      aria-pressed={!enabled}
                      className="h-7 px-3 text-xs"
                      onClick={() => setToggle(key, false)}
                    >
                      No
                    </Button>
                  </div>
                </div>

                {enabled && key === 'hasTan' && (
                  <div className="space-y-2 pt-1">
                    <Label htmlFor="ngoTanNumber">TAN Number *</Label>
                    <Input
                      id="ngoTanNumber"
                      value={formData.ngoTanNumber}
                      maxLength={10}
                      onChange={(e) => update({ ngoTanNumber: e.target.value.toUpperCase() })}
                      placeholder="MUMT12345A"
                    />
                  </div>
                )}

                {enabled && key === 'has12AB' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-2">
                      <Label htmlFor="ngoTwelveANumber">12A / 12AB Number *</Label>
                      <Input
                        id="ngoTwelveANumber"
                        value={formData.ngoTwelveANumber}
                        onChange={(e) => update({ ngoTwelveANumber: e.target.value })}
                        placeholder="Enter 12A / 12AB approval number"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="ngoTwelveAExpiryDate">12A Expiry Date *</Label>
                      <Input
                        id="ngoTwelveAExpiryDate"
                        type="date"
                        value={formData.ngoTwelveAExpiryDate}
                        onChange={(e) => update({ ngoTwelveAExpiryDate: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                {enabled && key === 'has80G' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-2">
                      <Label htmlFor="ngoEightyGNumber">80G Number *</Label>
                      <Input
                        id="ngoEightyGNumber"
                        value={formData.ngoEightyGNumber}
                        onChange={(e) => update({ ngoEightyGNumber: e.target.value })}
                        placeholder="Enter 80G certificate reference"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="ngoEightyGExpiryDate">80G Expiry Date *</Label>
                      <Input
                        id="ngoEightyGExpiryDate"
                        type="date"
                        value={formData.ngoEightyGExpiryDate}
                        onChange={(e) => update({ ngoEightyGExpiryDate: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                {enabled && key === 'hasDarpan' && (
                  <div className="space-y-2 pt-1">
                    <Label htmlFor="ngoDarpanId">NGO Darpan ID *</Label>
                    <Input
                      id="ngoDarpanId"
                      value={formData.ngoDarpanId}
                      onChange={(e) => update({ ngoDarpanId: e.target.value })}
                      placeholder="MH/2020/0123456"
                    />
                  </div>
                )}

                {enabled && key === 'hasCsrFunding' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-2">
                      <Label htmlFor="ngoCsr1RegistrationNumber">CSR-1 Registration Number *</Label>
                      <Input
                        id="ngoCsr1RegistrationNumber"
                        value={formData.ngoCsr1RegistrationNumber}
                        onChange={(e) => update({ ngoCsr1RegistrationNumber: e.target.value })}
                        placeholder="Enter CSR-1 acknowledgement or registration number"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="ngoCsr1ExpiryDate">CSR-1 Expiry Date *</Label>
                      <Input
                        id="ngoCsr1ExpiryDate"
                        type="date"
                        value={formData.ngoCsr1ExpiryDate}
                        onChange={(e) => update({ ngoCsr1ExpiryDate: e.target.value })}
                      />
                    </div>
                  </div>
                )}

                {enabled && key === 'hasGst' && (
                  <div className="space-y-2 pt-1">
                    <Label htmlFor="ngoGstNumber">GSTIN *</Label>
                    <Input
                      id="ngoGstNumber"
                      value={formData.ngoGstNumber}
                      maxLength={15}
                      onChange={(e) => update({ ngoGstNumber: e.target.value.toUpperCase() })}
                      placeholder="22AAAAA0000A1Z5"
                    />
                  </div>
                )}

                {enabled && key === 'hasForeignContribution' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                    <div className="space-y-2">
                      <Label htmlFor="ngoFcraRegistrationNumber">FCRA Registration Number *</Label>
                      <Input
                        id="ngoFcraRegistrationNumber"
                        value={formData.ngoFcraRegistrationNumber}
                        onChange={(e) => update({ ngoFcraRegistrationNumber: e.target.value })}
                        placeholder="Enter FCRA registration number"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="ngoFcraExpiryDate">FCRA Expiry Date *</Label>
                      <Input
                        id="ngoFcraExpiryDate"
                        type="date"
                        value={formData.ngoFcraExpiryDate}
                        onChange={(e) => update({ ngoFcraExpiryDate: e.target.value })}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
