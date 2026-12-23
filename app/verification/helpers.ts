import { readApiError } from '@/lib/user-facing-error'
import { getClientSessionToken } from '@/lib/client-session';
import type { User } from '@/lib/auth-context';
import { PHONE_VERIFICATION_ENABLED } from '@/lib/auth';
import { NON_NGO_DOCUMENT_LABELS } from '@/lib/kyc/document-labels';
import {
  NGO_KYC_CONDITION_KEYS,
  NGO_UPLOAD_DOCUMENT_LABELS,
  inferNgoApplicabilityFlags,
  normalizeNgoEntityType,
  resolveNgoKycRequirements,
  type NgoKycConditionKey,
} from '@/lib/ngo-verification/checklist';
import {
  createEmptyNgoMember,
  getNgoMemberDocumentLabel,
  ngoMemberDocumentKey,
  normalizeNgoMembers,
  parseNgoMemberDocumentKey,
  validateNgoMembers,
} from '@/lib/ngo-verification/members';
import { parseJsonObject } from '@/lib/utils';
import type { DocumentKey, VerificationCategory, VerificationFormData } from './types';

export const documentLabels: Record<string, string> = {
  ...NON_NGO_DOCUMENT_LABELS,
  ...NGO_UPLOAD_DOCUMENT_LABELS
};

const allDocumentKeys = Object.keys(documentLabels) as DocumentKey[];

export function getDocumentDisplayLabel(key: string, formData?: VerificationFormData): string {
  const parsed = parseNgoMemberDocumentKey(key);
  if (parsed) {
    const member = formData?.ngoMembers.find((entry) => entry.id === parsed.memberId);
    return getNgoMemberDocumentLabel(member?.name || '', parsed.kind);
  }
  return documentLabels[key] || key;
}

export function createDefaultNgoApplicability(): Record<NgoKycConditionKey, boolean> {
  return NGO_KYC_CONDITION_KEYS.reduce(
    (acc, key) => {
      acc[key] = false;
      return acc;
    },
    {} as Record<NgoKycConditionKey, boolean>
  );
}

export const initialFormData: VerificationFormData = {
  entityName: '',
  contactNumber: '',
  email: '',
  category: 'individual',
  panNumber: '',
  aadhaarNumber: '',
  registrationNumber: '',
  ngoRegistrationType: 'Trust',
  ngoCinNumber: '',
  ngoSection8LicenceNumber: '',
  ngoTanNumber: '',
  ngoDarpanId: '',
  ngoGstNumber: '',
  ngoFcraRegistrationNumber: '',
  ngoFcraExpiryDate: '',
  ngoTwelveANumber: '',
  ngoTwelveAExpiryDate: '',
  ngoEightyGNumber: '',
  ngoEightyGExpiryDate: '',
  ngoCsr1RegistrationNumber: '',
  ngoCsr1ExpiryDate: '',
  ngoApplicability: createDefaultNgoApplicability(),
  ngoMembers: [createEmptyNgoMember('member-1')],
  companyCinNumber: '',
  companyGstNumber: '',
  companyGstApplicable: false
};

export function createDocumentMap<T>(value: T): Record<string, T> {
  return allDocumentKeys.reduce((acc, key) => {
    acc[key] = value;
    return acc;
  }, {} as Record<string, T>);
}

export function resolveCategory(userType?: string): VerificationCategory {
  if (userType === 'ngo') return 'ngo';
  if (userType === 'company') return 'company';
  return 'individual';
}

export function dashboardPathFor(userType?: string): string | null {
  if (userType === 'individual') return '/individuals/dashboard#top';
  if (userType === 'ngo') return '/ngos/dashboard#top';
  if (userType === 'company') return '/companies/dashboard#top';
  return null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

export function getUserFormDefaults(user: User): Partial<VerificationFormData> {
  const profileData: Record<string, unknown> = parseJsonObject(user.profile_data);
  const category = resolveCategory(user.user_type);
  const documentExpiries = asRecord(profileData.document_expiries) as Record<
    string,
    { valid_until?: string; number?: string } | undefined
  >;
  const typeBlock = asRecord(asRecord(profileData.verification_documents)[category]);
  const entered = asRecord(typeBlock.entered_fields);
  const gst = String(entered.gst || '').trim();
  const registrationType = normalizeNgoEntityType(
    entered.registration_type || profileData.registration_type
  );
  const inferredFlags = inferNgoApplicabilityFlags(profileData, entered);
  const ngoApplicability = NGO_KYC_CONDITION_KEYS.reduce(
    (acc, key) => {
      acc[key] = Boolean(inferredFlags[key]);
      return acc;
    },
    createDefaultNgoApplicability()
  );
  const savedMembers = normalizeNgoMembers(entered.members);

  return {
    entityName: user.name || '',
    contactNumber: user.phone || '',
    email: user.email || '',
    category,
    panNumber: String(entered.pan || ''),
    aadhaarNumber: String(entered.aadhaar || ''),
    registrationNumber: String(entered.registration_number || ''),
    ngoRegistrationType: registrationType || 'Trust',
    ngoCinNumber: category === 'ngo' ? String(entered.cin || '') : '',
    ngoSection8LicenceNumber: String(entered.section8_licence || ''),
    ngoTanNumber: String(entered.tan || ''),
    ngoDarpanId: String(entered.darpan_id || profileData.darpan_id || ''),
    ngoGstNumber: category === 'ngo' ? gst : '',
    ngoApplicability,
    ngoMembers:
      category === 'ngo'
        ? savedMembers.length > 0
          ? savedMembers
          : [createEmptyNgoMember('member-1')]
        : [],
    companyCinNumber: String(entered.cin || ''),
    companyGstNumber: gst,
    companyGstApplicable: Boolean(gst),
    ngoTwelveANumber: String(profileData.twelve_a_number || entered.twelve_a || ''),
    ngoEightyGNumber: String(profileData.eighty_g_number || entered.eighty_g || ''),
    ngoCsr1RegistrationNumber: String(profileData.csr1_registration_number || entered.csr1 || ''),
    ngoFcraRegistrationNumber: String(entered.fcra_number || documentExpiries.fcra?.number || ''),
    ngoFcraExpiryDate: String(
      entered.fcra_expiry || profileData.fcra_expiry_date || documentExpiries.fcra?.valid_until || ''
    ),
    ngoTwelveAExpiryDate: String(entered.twelve_a_expiry || documentExpiries.twelve_a?.valid_until || ''),
    ngoEightyGExpiryDate: String(entered.eighty_g_expiry || documentExpiries.eighty_g?.valid_until || ''),
    ngoCsr1ExpiryDate: String(entered.csr1_expiry || documentExpiries.csr1?.valid_until || ''),
  };
}

export type VerificationDocumentSectionItem = {
  key: DocumentKey;
  label: string;
  description?: string;
};

export type VerificationDocumentSectionGroup = {
  id: string;
  title: string;
  subtitle?: string;
  items: VerificationDocumentSectionItem[];
};

export type VerificationDocumentSection = {
  id: string;
  title: string;
  description?: string;
  required: boolean;
  items: VerificationDocumentSectionItem[];
  groups?: VerificationDocumentSectionGroup[];
};

export function getEffectiveNgoApplicability(
  formData: VerificationFormData
): Record<NgoKycConditionKey, boolean> {
  const flags = formData.ngoApplicability;
  return {
    ...flags,
    hasTan: Boolean(flags.hasTan || formData.ngoTanNumber.trim()),
    has12AB: Boolean(flags.has12AB || formData.ngoTwelveANumber.trim()),
    has80G: Boolean(flags.has80G || formData.ngoEightyGNumber.trim()),
    hasDarpan: Boolean(flags.hasDarpan || formData.ngoDarpanId.trim()),
    hasCsrFunding: Boolean(flags.hasCsrFunding || formData.ngoCsr1RegistrationNumber.trim()),
    hasGst: Boolean(flags.hasGst || formData.ngoGstNumber.trim()),
    hasCharityFilings:
      formData.ngoRegistrationType === 'Section 8' ? false : Boolean(flags.hasCharityFilings),
    hasForeignContribution: Boolean(
      flags.hasForeignContribution || formData.ngoFcraRegistrationNumber.trim()
    ),
  };
}

export function getDocumentSections(formData: VerificationFormData): VerificationDocumentSection[] {
  if (formData.category === 'individual') {
    const keys: DocumentKey[] = ['individualAadhaar', 'individualPanCard', 'bankStatement'];
    return [
      {
        id: 'individual-mandatory',
        title: 'Required Identity & Bank Documents',
        required: true,
        items: keys.map((key) => ({ key, label: documentLabels[key] })),
      },
    ];
  }

  if (formData.category === 'company') {
    const keys: DocumentKey[] = [
      'companyIncorporationCertificate',
      'companyPanCard',
      'companyAddressProof',
      'bankStatement',
      ...(formData.companyGstApplicable ? (['companyGstCertificate'] as DocumentKey[]) : []),
    ];
    return [
      {
        id: 'company-mandatory',
        title: 'Required Company Documents',
        required: true,
        items: keys.map((key) => ({ key, label: documentLabels[key] })),
      },
    ];
  }

  const resolved = resolveNgoKycRequirements(
    formData.ngoRegistrationType,
    getEffectiveNgoApplicability(formData)
  );
  const toSectionItems = (items: typeof resolved.mandatoryEntity): VerificationDocumentSectionItem[] =>
    items.map((item) => ({
      key: item.key as DocumentKey,
      label: item.label,
      description: item.description,
    }));

  const sections: VerificationDocumentSection[] = [];

  if (resolved.mandatoryEntity.length > 0) {
    sections.push({
      id: 'ngo-mandatory-entity',
      title: `${formData.ngoRegistrationType} Statutory Documents`,
      description: `Required for ${formData.ngoRegistrationType} entity verification.`,
      required: true,
      items: toSectionItems(resolved.mandatoryEntity),
    });
  }

  if (resolved.mandatoryCommon.length > 0) {
    sections.push({
      id: 'ngo-mandatory-common',
      title: 'NGO Statutory & Financial Documents',
      description: 'Required for NGO verification',
      required: true,
      items: toSectionItems(resolved.mandatoryCommon),
    });
  }

  const namedMembers = formData.ngoMembers.filter((member) => member.name.trim().length > 0);
  if (namedMembers.length > 0) {
    const memberGroups: VerificationDocumentSectionGroup[] = namedMembers.map((member) => {
      const memberName = member.name.trim();
      const panKey = ngoMemberDocumentKey(member.id, 'pan') as DocumentKey;
      const aadhaarKey = ngoMemberDocumentKey(member.id, 'aadhaar') as DocumentKey;
      return {
        id: `ngo-member-group-${member.id}`,
        title: memberName,
        subtitle: member.designation.trim() || undefined,
        items: [
          {
            key: panKey,
            label: 'PAN Card',
            description: `Upload PAN Card for ${memberName} (${member.pan || 'PAN'}).`,
          },
          {
            key: aadhaarKey,
            label: 'Aadhaar Card',
            description: `Upload Aadhaar Card for ${memberName} (${member.aadhaar || 'Aadhaar'}).`,
          },
        ],
      };
    });

    sections.push({
      id: 'ngo-members-kyc',
      title: 'Members KYC Documents',
      description: 'Upload PAN Card and Aadhaar Card for each member added in Step 1.',
      required: true,
      items: memberGroups.flatMap((group) => group.items),
      groups: memberGroups,
    });
  }

  if (resolved.conditionalRequired.length > 0) {
    sections.push({
      id: 'ngo-conditional-required',
      title: 'Additional Documents',
      description: 'Required based on your Yes selections in the previous step.',
      required: true,
      items: toSectionItems(resolved.conditionalRequired),
    });
  }

  if (resolved.optional.length > 0) {
    sections.push({
      id: 'ngo-optional',
      title: 'Optional / If Applicable Documents',
      description: 'Upload if applicable to your organisation; these do not block submission.',
      required: false,
      items: toSectionItems(resolved.optional),
    });
  }

  return sections;
}

export function getRequiredDocs(formData: VerificationFormData): DocumentKey[] {
  return getDocumentSections(formData)
    .filter((section) => section.required)
    .flatMap((section) => section.items.map((item) => item.key));
}

export function getAllDisplayedDocKeys(formData: VerificationFormData): DocumentKey[] {
  return getDocumentSections(formData).flatMap((section) =>
    section.items.map((item) => item.key)
  );
}

export function getDetailsError(formData: VerificationFormData, isEmailVerified: boolean): string | null {
  if (!formData.entityName || !formData.email) {
    return 'Please fill name and email.';
  }

  if (PHONE_VERIFICATION_ENABLED && !formData.contactNumber) {
    return 'Please fill name, contact number, and email.';
  }

  if (!isEmailVerified) {
    return 'Email verification is mandatory for all verification types. Please verify your email first.';
  }

  if (formData.category === 'individual') {
    if (!/^\d{12}$/.test(formData.aadhaarNumber.replace(/\s/g, '')) || !formData.panNumber) {
      return 'Please enter a 12-digit Aadhaar number and PAN number.';
    }
    return null;
  }

  if (formData.category === 'ngo') {
    if (!formData.panNumber.trim() || !formData.registrationNumber.trim()) {
      if (formData.ngoRegistrationType === 'Trust') {
        return 'Please fill Trust Deed registration number and PAN number.';
      }
      if (formData.ngoRegistrationType === 'Society') {
        return 'Please fill Society registration number and PAN number.';
      }
      return 'Please fill Certificate of Incorporation / registration number and PAN number.';
    }

    if (formData.ngoRegistrationType === 'Section 8') {
      if (!formData.ngoCinNumber.trim() || !formData.ngoSection8LicenceNumber.trim()) {
        return 'Please enter CIN number and Section 8 Licence number for a Section 8 Company.';
      }
    }

    const flags = formData.ngoApplicability;

    if (flags.hasTan && !formData.ngoTanNumber.trim()) {
      return 'Please enter TAN number, or set TAN Applicable to No.';
    }
    if (flags.hasDarpan && !formData.ngoDarpanId.trim()) {
      return 'Please enter NGO Darpan ID, or set NGO Darpan Registration to No.';
    }
    if (flags.hasGst && !formData.ngoGstNumber.trim()) {
      return 'Please enter GSTIN, or set GST Registration & Returns to No.';
    }

    if (flags.hasForeignContribution && !formData.ngoFcraRegistrationNumber.trim()) {
      return 'Please enter FCRA registration number, or set Foreign Contribution / FCRA to No.';
    }
    if (formData.ngoFcraRegistrationNumber.trim() && !formData.ngoFcraExpiryDate.trim()) {
      return 'FCRA expiry date is required when the FCRA registration number is provided.';
    }

    if (flags.has12AB && !formData.ngoTwelveANumber.trim()) {
      return 'Please enter 12A / 12AB number, or set 12AB / Tax Exemption Registration to No.';
    }
    if (formData.ngoTwelveANumber.trim() && !formData.ngoTwelveAExpiryDate.trim()) {
      return '12A expiry date is required when the 12A number is provided.';
    }

    if (flags.has80G && !formData.ngoEightyGNumber.trim()) {
      return 'Please enter 80G number, or set 80G Approval to No.';
    }
    if (formData.ngoEightyGNumber.trim() && !formData.ngoEightyGExpiryDate.trim()) {
      return '80G expiry date is required when the 80G number is provided.';
    }

    if (flags.hasCsrFunding && !formData.ngoCsr1RegistrationNumber.trim()) {
      return 'Please enter CSR-1 registration number, or set CSR Funding / Form CSR-1 to No.';
    }
    if (formData.ngoCsr1RegistrationNumber.trim() && !formData.ngoCsr1ExpiryDate.trim()) {
      return 'CSR-1 expiry date is required when the CSR-1 number is provided.';
    }

    const memberError = validateNgoMembers(
      formData.ngoRegistrationType,
      normalizeNgoMembers(formData.ngoMembers)
    );
    if (memberError) {
      return memberError;
    }
    return null;
  }

  if (!formData.panNumber || !formData.registrationNumber || !formData.companyCinNumber) {
    return 'Please fill company registration number, PAN number, and CIN number.';
  }

  if (formData.companyGstApplicable && !formData.companyGstNumber.trim()) {
    return 'Please enter the GST number, or uncheck GST applicable.';
  }

  return null;
}

export async function uploadVerificationDocument(
  file: File,
  key: DocumentKey,
  category: VerificationCategory
): Promise<string> {
  const token = getClientSessionToken();
  if (!token) {
    throw new Error('Authentication required. Please log in again.');
  }

  const body = new FormData();
  body.append('file', file);
  body.append('documentKey', key);
  body.append('category', category);

  const response = await fetch('/api/verification/upload', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body
  });

  const result = await response.json();
  if (!response.ok) {
    throw new Error(readApiError(result, 'Failed to upload one or more documents'));
  }

  // Authenticated KYC uploads return an opaque documentRef (not a durable CDN URL).
  const documentRef = typeof result.data?.documentRef === 'string' ? result.data.documentRef.trim() : '';
  if (documentRef) return documentRef;

  const url = typeof result.data?.url === 'string' ? result.data.url.trim() : '';
  if (!url) {
    throw new Error('Upload succeeded but no document reference was returned');
  }
  return url;
}

export function buildInitiatePayload(
  userType: User['user_type'],
  formData: VerificationFormData,
  uploaded: Record<string, string>,
  documents: Record<string, string>,
  reverify: boolean
): Record<string, unknown> {
  const base = {
    action: reverify ? 'reverify' : 'initiate',
    documents,
  };

  if (userType === 'ngo') {
    const applicabilityFlags = getEffectiveNgoApplicability(formData);

    const twelveANumber = applicabilityFlags.has12AB ? formData.ngoTwelveANumber.trim() : '';
    const eightyGNumber = applicabilityFlags.has80G ? formData.ngoEightyGNumber.trim() : '';
    const csr1Number = applicabilityFlags.hasCsrFunding ? formData.ngoCsr1RegistrationNumber.trim() : '';
    const fcraNumber = applicabilityFlags.hasForeignContribution
      ? formData.ngoFcraRegistrationNumber.trim()
      : '';

    return {
      ...base,
      organizationName: formData.entityName,
      registrationNumber: formData.registrationNumber.trim(),
      registrationType: formData.ngoRegistrationType,
      panNumber: formData.panNumber.trim().toUpperCase(),
      cinNumber:
        formData.ngoRegistrationType === 'Section 8'
          ? formData.ngoCinNumber.trim().toUpperCase()
          : undefined,
      section8LicenceNumber:
        formData.ngoRegistrationType === 'Section 8'
          ? formData.ngoSection8LicenceNumber.trim()
          : undefined,
      tanNumber: applicabilityFlags.hasTan ? formData.ngoTanNumber.trim().toUpperCase() : '',
      darpanId: applicabilityFlags.hasDarpan ? formData.ngoDarpanId.trim() : '',
      gstNumber: applicabilityFlags.hasGst ? formData.ngoGstNumber.trim().toUpperCase() : '',
      applicabilityFlags,
      members: normalizeNgoMembers(formData.ngoMembers),
      fcraNumber,
      fcraExpiryDate: fcraNumber ? formData.ngoFcraExpiryDate : '',
      twelveAExpiryDate: twelveANumber ? formData.ngoTwelveAExpiryDate || undefined : undefined,
      eightyGExpiryDate: eightyGNumber ? formData.ngoEightyGExpiryDate || undefined : undefined,
      csr1ExpiryDate: csr1Number ? formData.ngoCsr1ExpiryDate || undefined : undefined,
      complianceDocuments: {
        twelve_a: uploaded.ngoTwelveACertificate,
        eighty_g: uploaded.ngoEightyGCertificate,
        csr1: uploaded.ngoCsr1Certificate,
      },
      complianceNumbers: {
        twelve_a_number: twelveANumber,
        eighty_g_number: eightyGNumber,
        csr1_registration_number: csr1Number,
      },
    };
  }

  if (userType === 'company') {
    return {
      ...base,
      companyName: formData.entityName,
      cinNumber: formData.companyCinNumber || formData.registrationNumber,
      registrationNumber: formData.registrationNumber,
      panNumber: formData.panNumber,
      gstNumber: formData.companyGstApplicable ? formData.companyGstNumber.trim().toUpperCase() : '',
      companyType: 'Registered Company',
    };
  }

  return {
    ...base,
    documentType: 'aadhaar',
    aadhaarNumber: formData.aadhaarNumber.replace(/\s/g, ''),
    panNumber: formData.panNumber.trim().toUpperCase(),
  };
}
