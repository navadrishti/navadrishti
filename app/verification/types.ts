import type { Dispatch, SetStateAction } from 'react';
import type { NgoKycConditionKey, NgoUploadDocumentKey } from '@/lib/ngo-verification/checklist';

export type VerificationCategory = 'individual' | 'ngo' | 'company';
export type Step = 1 | 2;
export type NgoRegistrationType = 'Trust' | 'Society' | 'Section 8';
export type FormErrors = Record<string, string>;

export type DocumentKey =
  | 'individualAadhaar'
  | 'individualPanCard'
  | 'bankStatement'
  | 'companyIncorporationCertificate'
  | 'companyPanCard'
  | 'companyGstCertificate'
  | 'companyAddressProof'
  | NgoUploadDocumentKey;

export interface VerificationFormData {
  entityName: string;
  contactNumber: string;
  email: string;
  category: VerificationCategory;
  panNumber: string;
  aadhaarNumber: string;
  registrationNumber: string;
  ngoRegistrationType: NgoRegistrationType;
  ngoCinNumber: string;
  ngoSection8LicenceNumber: string;
  ngoTanNumber: string;
  ngoDarpanId: string;
  ngoGstNumber: string;
  ngoFcraRegistrationNumber: string;
  ngoFcraExpiryDate: string;
  ngoTwelveANumber: string;
  ngoTwelveAExpiryDate: string;
  ngoEightyGNumber: string;
  ngoEightyGExpiryDate: string;
  ngoCsr1RegistrationNumber: string;
  ngoCsr1ExpiryDate: string;
  ngoApplicability: Record<NgoKycConditionKey, boolean>;
  companyCinNumber: string;
  companyGstNumber: string;
  companyGstApplicable: boolean;
}

export type SetFormData = Dispatch<SetStateAction<VerificationFormData>>;

export interface AuthSnapshot {
  email_verified?: boolean;
  phone_verified?: boolean;
  verification_status?: 'verified' | 'unverified' | 'pending';
  reverification_pending?: boolean;
}
