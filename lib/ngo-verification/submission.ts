import { NextResponse } from 'next/server';
import { db, supabase } from '@/lib/db';
import { buildNgoDocumentExpiries, normalizeExpiryDate } from '@/lib/auth';
import { parseJsonObject, getErrorMessage } from '@/lib/utils';
import type { TablesUpdate } from '@/lib/database.types';
import {
  mergeSubmittedComplianceDocuments,
  resolveComplianceNumbersForSubmission,
  validateOptionalNgoCertificates,
} from './compliance';
import {
  getMissingRequiredNgoKycItems,
  inferNgoApplicabilityFlags,
  normalizeNgoEntityType,
  type NgoApplicabilityFlags,
  type NgoConditionKey,
  type NgoEntityType,
} from './checklist';
import {
  getNgoMemberDocumentLabel,
  ngoMemberDocumentKey,
  normalizeNgoMembers,
  validateNgoMembers,
} from './members';
import { initiateBlockedByStatus } from '@/lib/ca-review/submission-guards';

export type NgoVerificationSubmission = {
  organizationName: string;
  registrationNumber: string;
  registrationType: string;
  cinNumber?: string;
  section8LicenceNumber?: string;
  tanNumber?: string;
  darpanId?: string;
  gstNumber?: string;
  applicabilityFlags?: NgoApplicabilityFlags;
  members?: unknown;
  documents?: Record<string, string>;
  complianceDocuments?: Record<string, string>;
  complianceNumbers?: unknown;
  panNumber?: string;
  fcraNumber?: string;
  fcraExpiryDate?: string;
  twelveAExpiryDate?: string;
  eightyGExpiryDate?: string;
  csr1ExpiryDate?: string;
};

function normalizeSubmittedFlags(
  entityType: NgoEntityType,
  existingProfileData: Record<string, unknown>,
  input: NgoVerificationSubmission,
  mergedNumbers: { twelve_a_number: string; eighty_g_number: string; csr1_registration_number: string },
  fcraNumber: string
): NgoApplicabilityFlags {
  const inferred = inferNgoApplicabilityFlags(existingProfileData, {
    tan: input.tanNumber,
    darpan_id: input.darpanId,
    gst: input.gstNumber,
    fcra_number: fcraNumber,
    twelve_a: mergedNumbers.twelve_a_number,
    eighty_g: mergedNumbers.eighty_g_number,
    csr1: mergedNumbers.csr1_registration_number,
  });

  const explicit = input.applicabilityFlags && typeof input.applicabilityFlags === 'object'
    ? input.applicabilityFlags
    : {};

  const flags: NgoApplicabilityFlags = { ...inferred };
  for (const [key, value] of Object.entries(explicit)) {
    if (typeof value === 'boolean') {
      flags[key as NgoConditionKey] = value;
    }
  }

  if (entityType === 'Section 8') {
    flags.hasCharityFilings = false;
  }

  return flags;
}

/**
 * Enforces Excel-aligned entity, identifier, conditional, and document requirements
 * at the NGO verification API boundary.
 */
export async function validateNgoChecklistSubmission(
  userId: number,
  mode: 'initiate' | 'reverify',
  input: NgoVerificationSubmission
): Promise<NextResponse | null> {
  const entityType = normalizeNgoEntityType(input.registrationType);
  if (!entityType) {
    return NextResponse.json(
      { error: 'Registration type must be Trust, Society, or Section 8.' },
      { status: 400 }
    );
  }

  const { data: userRow } = await supabase
    .from('users')
    .select('profile_data')
    .eq('id', userId)
    .single();
  const existingProfileData = parseJsonObject(userRow?.profile_data);
  const existingNgoBlock = parseJsonObject(parseJsonObject(existingProfileData.verification_documents).ngo);
  const existingEntered = parseJsonObject(existingNgoBlock.entered_fields);
  const existingDocs = parseJsonObject(existingNgoBlock.documents);
  const existingComplianceDocs = parseJsonObject(existingProfileData.compliance_documents);

  const cin = (typeof input.cinNumber === 'string' ? input.cinNumber.trim() : '') ||
    (mode === 'reverify' ? String(existingEntered.cin || '').trim() : '');
  const section8Licence =
    (typeof input.section8LicenceNumber === 'string' ? input.section8LicenceNumber.trim() : '') ||
    (mode === 'reverify' ? String(existingEntered.section8_licence || '').trim() : '');

  if (entityType === 'Section 8' && (!cin || !section8Licence)) {
    return NextResponse.json(
      { error: 'CIN number and Section 8 Licence number are required for Section 8 Company.' },
      { status: 400 }
    );
  }

  const { merged } = resolveComplianceNumbersForSubmission(
    existingProfileData,
    input.complianceNumbers
  );
  const fcraNumber = typeof input.fcraNumber === 'string' ? input.fcraNumber.trim() : '';
  const tanNumber = typeof input.tanNumber === 'string' ? input.tanNumber.trim() : '';
  const darpanId = typeof input.darpanId === 'string' ? input.darpanId.trim() : '';
  const gstNumber = typeof input.gstNumber === 'string' ? input.gstNumber.trim() : '';

  const flags = normalizeSubmittedFlags(entityType, existingProfileData, input, merged, fcraNumber);

  if (flags.hasTan && !tanNumber && !(mode === 'reverify' && existingEntered.tan)) {
    return NextResponse.json(
      { error: 'TAN number is required when TAN is marked applicable.' },
      { status: 400 }
    );
  }
  if (flags.hasDarpan && !darpanId && !(mode === 'reverify' && existingEntered.darpan_id)) {
    return NextResponse.json(
      { error: 'NGO Darpan ID is required when NGO Darpan is marked applicable.' },
      { status: 400 }
    );
  }
  if (flags.hasGst && !gstNumber && !(mode === 'reverify' && existingEntered.gst)) {
    return NextResponse.json(
      { error: 'GSTIN is required when GST is marked applicable.' },
      { status: 400 }
    );
  }

  const complianceAliases: Record<string, string> = {};
  if (input.complianceDocuments?.twelve_a) {
    complianceAliases.ngoTwelveACertificate = input.complianceDocuments.twelve_a;
  }
  if (input.complianceDocuments?.eighty_g) {
    complianceAliases.ngoEightyGCertificate = input.complianceDocuments.eighty_g;
  }
  if (input.complianceDocuments?.csr1) {
    complianceAliases.ngoCsr1Certificate = input.complianceDocuments.csr1;
  }

  const effectiveDocuments: Record<string, unknown> =
    mode === 'reverify'
      ? {
          ...existingComplianceDocs,
          ...existingDocs,
          ...complianceAliases,
          ...(input.documents || {}),
        }
      : {
          ...complianceAliases,
          ...(input.documents || {}),
        };

  const missing = getMissingRequiredNgoKycItems(entityType, flags, effectiveDocuments, {
    acceptLegacyAliases: mode === 'reverify',
  });

  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Missing required ${entityType} document: ${missing[0].label}.` },
      { status: 400 }
    );
  }

  const hasExplicitMembers = input.members !== undefined;
  const hasStoredMembers = Array.isArray(existingEntered.members);
  if (mode === 'initiate' || hasExplicitMembers || hasStoredMembers) {
    const members = normalizeNgoMembers(hasExplicitMembers ? input.members : existingEntered.members);
    const memberError = validateNgoMembers(entityType, members);
    if (memberError) {
      return NextResponse.json({ error: memberError }, { status: 400 });
    }

    for (const member of members) {
      const panKey = ngoMemberDocumentKey(member.id, 'pan');
      const aadhaarKey = ngoMemberDocumentKey(member.id, 'aadhaar');
      if (!effectiveDocuments[panKey] || typeof effectiveDocuments[panKey] !== 'string' || !String(effectiveDocuments[panKey]).trim()) {
        return NextResponse.json(
          { error: `Missing required member document: ${getNgoMemberDocumentLabel(member.name, 'pan')}.` },
          { status: 400 }
        );
      }
      if (!effectiveDocuments[aadhaarKey] || typeof effectiveDocuments[aadhaarKey] !== 'string' || !String(effectiveDocuments[aadhaarKey]).trim()) {
        return NextResponse.json(
          { error: `Missing required member document: ${getNgoMemberDocumentLabel(member.name, 'aadhaar')}.` },
          { status: 400 }
        );
      }
    }
  }

  return null;
}

function prepareSubmission(existingProfileData: Record<string, unknown>, input: NgoVerificationSubmission) {
  const { merged, submitted } = resolveComplianceNumbersForSubmission(
    existingProfileData,
    input.complianceNumbers
  );

  const fcraNumber = typeof input.fcraNumber === 'string' ? input.fcraNumber.trim() : '';
  const fcraExpiry = normalizeExpiryDate(input.fcraExpiryDate) || '';
  const twelveAExpiry = normalizeExpiryDate(input.twelveAExpiryDate) || '';
  const eightyGExpiry = normalizeExpiryDate(input.eightyGExpiryDate) || '';
  const csr1Expiry = normalizeExpiryDate(input.csr1ExpiryDate) || '';

  const error = validateOptionalNgoCertificates({
    existingProfileData,
    documents: input.documents,
    complianceDocuments: input.complianceDocuments,
    numbers: merged,
    fcraNumber,
    fcraExpiry,
    twelveAExpiry,
    eightyGExpiry,
    csr1Expiry,
  });
  if (error) return { error };

  const normalizedEntityType = normalizeNgoEntityType(input.registrationType);
  if (!normalizedEntityType) {
    return {
      error: NextResponse.json(
        { error: 'Registration type must be Trust, Society, or Section 8.' },
        { status: 400 }
      ),
    };
  }

  const cin = typeof input.cinNumber === 'string' ? input.cinNumber.trim().toUpperCase() : '';
  const section8Licence =
    typeof input.section8LicenceNumber === 'string' ? input.section8LicenceNumber.trim() : '';
  const tan = typeof input.tanNumber === 'string' ? input.tanNumber.trim().toUpperCase() : '';
  const darpanId = typeof input.darpanId === 'string' ? input.darpanId.trim() : '';
  const gst = typeof input.gstNumber === 'string' ? input.gstNumber.trim().toUpperCase() : '';
  const applicabilityFlags = normalizeSubmittedFlags(
    normalizedEntityType,
    existingProfileData,
    input,
    merged,
    fcraNumber
  );

  const normalizedMembers =
    input.members !== undefined ? normalizeNgoMembers(input.members) : [];

  const submittedAt = new Date().toISOString();
  const entered = {
    pan: typeof input.panNumber === 'string' ? input.panNumber.trim().toUpperCase() : '',
    fcra_number: fcraNumber,
    fcra_expiry: fcraExpiry,
    registration_number: input.registrationNumber,
    registration_type: normalizedEntityType,
    ...(cin ? { cin } : {}),
    ...(section8Licence ? { section8_licence: section8Licence } : {}),
    ...(tan ? { tan } : {}),
    ...(darpanId ? { darpan_id: darpanId } : {}),
    ...(gst ? { gst } : {}),
    ...(input.applicabilityFlags ? { applicability_flags: applicabilityFlags } : {}),
    ...(normalizedMembers.length > 0 ? { members: normalizedMembers } : {}),
    twelve_a: merged.twelve_a_number,
    eighty_g: merged.eighty_g_number,
    csr1: merged.csr1_registration_number,
    twelve_a_expiry: twelveAExpiry,
    eighty_g_expiry: eightyGExpiry,
    csr1_expiry: csr1Expiry,
  };

  const documentExpiries = buildNgoDocumentExpiries({
    profileData: existingProfileData,
    enteredFields: entered,
    documents: {
      ...(input.documents || {}),
      bankStatement: input.documents?.bankStatement,
    },
    submittedAt,
  });

  return { error: null, merged, submitted, entered, submittedAt, documentExpiries };
}

export async function initiateNgoVerification(userId: number, input: NgoVerificationSubmission) {
  try {
    const { data: userRow } = await supabase
      .from('users')
      .select('verification_status, profile_data')
      .eq('id', userId)
      .single();

    const statusError = initiateBlockedByStatus(userRow?.verification_status);
    if (statusError) return statusError;

    const existingProfileData = parseJsonObject(userRow?.profile_data);

    const prepared = prepareSubmission(existingProfileData, input);
    if (prepared.error) return prepared.error;
    const { merged, submitted, entered, submittedAt, documentExpiries } = prepared;
    const { documents, complianceDocuments } = input;

    const ngoPayload: TablesUpdate<'ngo_verifications'> = {
      ngo_name: input.organizationName,
      registration_number: input.registrationNumber,
      registration_type: input.registrationType,
      verification_status: 'pending',
      rejection_reason: null,
    };
    if (entered.fcra_number) ngoPayload.fcra_number = entered.fcra_number;

    const { data: existingVerification } = await supabase
      .from('ngo_verifications')
      .select('id')
      .eq('user_id', userId)
      .single();

    if (!existingVerification) {
      await supabase
        .from('ngo_verifications')
        .insert({
          user_id: userId,
          ...ngoPayload
        })
        .throwOnError();
    } else {
      await supabase
        .from('ngo_verifications')
        .update(ngoPayload)
        .eq('user_id', userId)
        .throwOnError();
    }

    const existingVerificationDocs = parseJsonObject(existingProfileData.verification_documents);
    const existingComplianceDocuments =
      parseJsonObject(existingProfileData.compliance_documents);
    const nextComplianceDocuments = mergeSubmittedComplianceDocuments(
      existingComplianceDocuments,
      complianceDocuments,
      documents
    );

    await supabase
      .from('users')
      .update({
        profile_data: {
          ...existingProfileData,
          twelve_a_number: merged.twelve_a_number,
          eighty_g_number: merged.eighty_g_number,
          csr1_registration_number: merged.csr1_registration_number,
          fcra_expiry_date: entered.fcra_expiry || existingProfileData.fcra_expiry_date || null,
          document_expiries: documentExpiries,
          document_expiry_unverified_at: null,
          document_expiry_unverified_docs: null,
          compliance_documents: nextComplianceDocuments,
          verification_documents: {
            ...existingVerificationDocs,
            ngo: {
              ...(existingVerificationDocs.ngo || {}),
              documents: documents || {},
              entered_fields: entered,
              compliance_numbers: submitted,
              submitted_at: submittedAt,
              status: 'pending',
              rejection_reason: '',
            }
          }
        },
        verification_status: 'pending'
      })
      .eq('id', userId)
      .throwOnError();

    await db.verificationDocuments.syncActorDocuments({
      userId,
      actorType: 'ngo',
      documents: documents || {},
      numbers: {
        twelve_a: merged.twelve_a_number,
        eighty_g: merged.eighty_g_number,
        csr1: merged.csr1_registration_number,
        fcra: entered.fcra_number || existingProfileData.fcra_number || null,
      },
      expiries: {
        twelve_a: entered.twelve_a_expiry || null,
        eighty_g: entered.eighty_g_expiry || null,
        csr1: entered.csr1_expiry || null,
        fcra: entered.fcra_expiry || existingProfileData.fcra_expiry_date || null,
      },
      status: 'under_review',
    });

    return NextResponse.json({
      success: true,
      authUrl: null,
      mode: 'manual',
      message: 'Verification initiated in manual mode. Your uploaded documents will be reviewed by a CA.'
    });
  } catch (error) {
    console.error('NGO verification initiation error:', error);
    return NextResponse.json({
      error: getErrorMessage(error) || 'Failed to initiate verification',
      code: 'INITIATION_FAILED'
    }, { status: 500 });
  }
}

export async function reverifyNgoVerification(userId: number, input: NgoVerificationSubmission) {
  try {
    const { data: userRow, error: userError } = await supabase
      .from('users')
      .select('verification_status, profile_data')
      .eq('id', userId)
      .single();

    if (userError || !userRow || userRow.verification_status !== 'verified') {
      return NextResponse.json({ error: 'Only verified users can request reverification' }, { status: 400 });
    }

    const existingProfileData = parseJsonObject(userRow.profile_data);

    const prepared = prepareSubmission(existingProfileData, input);
    if (prepared.error) return prepared.error;
    const { submitted, entered, submittedAt } = prepared;
    const { documents, complianceDocuments } = input;

    const { data: existingVerification } = await supabase
      .from('ngo_verifications')
      .select('verification_status')
      .eq('user_id', userId)
      .single();

    if (!existingVerification || existingVerification.verification_status !== 'verified') {
      return NextResponse.json({ error: 'Only verified users can request reverification' }, { status: 400 });
    }

    const existingVerificationDocs = parseJsonObject(existingProfileData.verification_documents);
    const existingComplianceDocuments =
      parseJsonObject(existingProfileData.compliance_documents);
    const pendingComplianceDocuments =
      complianceDocuments && typeof complianceDocuments === 'object'
        ? Object.fromEntries(
            Object.entries(complianceDocuments).filter(([, value]) => typeof value === 'string' && value.trim())
          )
        : {};

    // Numbers, expiries and registration details stay staged until a reviewer approves them in
    // approveReverification; writing them live here would let an NGO self-renew CSR-1.
    const reverificationDetails = Object.fromEntries(
      Object.entries({
        ngo_name: input.organizationName,
        registration_number: input.registrationNumber,
        registration_type: input.registrationType,
        fcra_number: entered.fcra_number,
      }).filter(([, value]) => typeof value === 'string' && value.trim())
    );

    await supabase
      .from('users')
      .update({
        profile_data: {
          ...existingProfileData,
          reverification_pending: true,
          compliance_documents: {
            ...existingComplianceDocuments,
            ...(Object.keys(pendingComplianceDocuments).length > 0
              ? { pending_reverification: pendingComplianceDocuments }
              : {}),
          },
          verification_documents: {
            ...existingVerificationDocs,
            ngo: {
              ...(existingVerificationDocs.ngo || {}),
              reverification_status: 'pending',
              reverification_rejection_reason: '',
              reverification_documents: documents || {},
              reverification_compliance_numbers: submitted,
              reverification_submitted_at: submittedAt,
              reverification_entered_fields: entered,
              reverification_details: reverificationDetails,
            },
          },
        },
      })
      .eq('id', userId)
      .throwOnError();

    return NextResponse.json({
      success: true,
      mode: 'reverification',
      message: 'Reverification submitted. You remain verified while your updated documents are reviewed.',
    });
  } catch (error) {
    console.error('NGO reverification error:', error);
    return NextResponse.json({
      error: getErrorMessage(error) || 'Failed to submit reverification',
      code: 'REVERIFICATION_FAILED',
    }, { status: 500 });
  }
}
