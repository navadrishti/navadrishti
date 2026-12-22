import { NGO_DOCUMENT_LABELS } from '@/lib/ngo-verification/checklist';
import { getNgoMemberDocumentLabel, parseNgoMemberDocumentKey } from '@/lib/ngo-verification/members';

export const NON_NGO_DOCUMENT_LABELS = {
  individualAadhaar: 'Aadhaar Card',
  individualPanCard: 'PAN Card',
  bankStatement: 'Bank Statement (Last 6 months)',
  companyIncorporationCertificate: 'Certificate of Incorporation',
  companyPanCard: 'PAN Card of Company',
  companyGstCertificate: 'GST Certificate (if applicable)',
  companyAddressProof: 'Company Address Proof',
} as const;

export const VERIFICATION_DOCUMENT_LABELS: Record<string, string> = {
  ...NON_NGO_DOCUMENT_LABELS,
  ...NGO_DOCUMENT_LABELS,
};

export function getVerificationDocumentLabel(key: string): string {
  const parsedMember = parseNgoMemberDocumentKey(key);
  if (parsedMember) {
    return getNgoMemberDocumentLabel('', parsedMember.kind);
  }
  return (
    VERIFICATION_DOCUMENT_LABELS[key] ||
    key.replace(/([A-Z])/g, ' $1').replace(/[_-]/g, ' ').trim()
  );
}
