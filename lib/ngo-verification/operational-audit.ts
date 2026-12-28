import { NextResponse } from 'next/server';
import { cloudinary } from '@/lib/cloudinary';
import { db, supabase } from '@/lib/db';
import { untrustedDocumentResponse } from '@/lib/ca-review/document-urls';
import {
  ownerUserIdFromVerificationPublicId,
  parseKycDocumentRef,
} from '@/lib/kyc/document-refs';
import {
  NGO_CHECKLIST_ITEMS,
  getMissingRequiredNgoOperationalAuditItems,
  normalizeNgoEntityType,
  sanitizeNgoOperationalApplicabilityFlags,
} from '@/lib/ngo-verification/checklist';
import { getErrorMessage, parseJsonObject } from '@/lib/utils';
import type { Json } from '@/lib/database.types';

const OPERATIONAL_AUDIT_KEYS = new Set<string>(
  NGO_CHECKLIST_ITEMS.filter((item) => item.track === 'operational_audit').map((item) => item.key)
);

function sanitizeOperationalDocuments(input: unknown): {
  documents: Record<string, string>;
  invalidKeys: string[];
} {
  const raw = parseJsonObject(input);
  const documents: Record<string, string> = {};
  const invalidKeys: string[] = [];

  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string' || !value.trim()) continue;
    if (!OPERATIONAL_AUDIT_KEYS.has(key)) {
      invalidKeys.push(key);
      continue;
    }
    documents[key] = value.trim();
  }

  return { documents, invalidKeys };
}

function extractOwnedCloudinaryAsset(
  value: string,
  userId: number
): {
  publicId: string;
  resourceType: 'image' | 'raw' | 'video';
  deliveryType: 'authenticated' | 'upload';
} | null {
  const ref = parseKycDocumentRef(value);
  if (ref) {
    if (ownerUserIdFromVerificationPublicId(ref.publicId) !== userId) return null;
    return {
      publicId: ref.publicId,
      resourceType: ref.resourceType,
      deliveryType: ref.deliveryType,
    };
  }

  try {
    const url = new URL(value);
    if (url.hostname !== 'res.cloudinary.com') return null;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 5) return null;
    const resourceType = parts[1];
    const deliveryType = parts[2];
    if (
      (resourceType !== 'image' && resourceType !== 'raw' && resourceType !== 'video') ||
      (deliveryType !== 'authenticated' && deliveryType !== 'upload')
    ) {
      return null;
    }
    const rest = parts.slice(3);
    const withoutVersion = /^v\d+$/.test(rest[0]) ? rest.slice(1) : rest;
    const rawPublicId = decodeURIComponent(withoutVersion.join('/'));
    const publicId =
      resourceType === 'image' ? rawPublicId.replace(/\.[^./]+$/, '') : rawPublicId;
    if (!publicId || ownerUserIdFromVerificationPublicId(publicId) !== userId) return null;
    return { publicId, resourceType, deliveryType };
  } catch {
    return null;
  }
}

async function destroyReplacedOperationalAssets(
  userId: number,
  replacedRefs: string[],
  activeRefs: Set<string>
): Promise<void> {
  if (
    replacedRefs.length === 0 ||
    !process.env.CLOUDINARY_CLOUD_NAME ||
    !process.env.CLOUDINARY_API_KEY ||
    !process.env.CLOUDINARY_API_SECRET
  ) {
    return;
  }

  const uniqueToDestroy = new Set<string>();
  for (const ref of replacedRefs) {
    if (ref && !activeRefs.has(ref)) {
      uniqueToDestroy.add(ref);
    }
  }

  for (const ref of uniqueToDestroy) {
    const asset = extractOwnedCloudinaryAsset(ref, userId);
    if (!asset) continue;
    try {
      await cloudinary.uploader.destroy(asset.publicId, {
        resource_type: asset.resourceType,
        type: asset.deliveryType,
        invalidate: true,
      });
    } catch (destroyError) {
      console.warn('Failed to delete replaced operational/audit asset:', destroyError);
    }
  }
}

export async function getOperationalAuditState(userId: number) {
  const { data: userRow, error } = await supabase
    .from('users')
    .select('user_type, verification_status, profile_data')
    .eq('id', userId)
    .single();

  if (error || !userRow) {
    return NextResponse.json({ error: 'User not found' }, { status: 404 });
  }
  if (userRow.user_type !== 'ngo') {
    return NextResponse.json(
      { error: 'Only NGOs can access operational and audit verification' },
      { status: 403 }
    );
  }

  const profileData = parseJsonObject(userRow.profile_data);
  const verificationDocs = parseJsonObject(profileData.verification_documents);
  const ngoBlock = parseJsonObject(verificationDocs.ngo);
  const entered = parseJsonObject(ngoBlock.entered_fields);

  return NextResponse.json({
    registrationType:
      normalizeNgoEntityType(entered.registration_type || profileData.registration_type) || 'Trust',
    verificationStatus: userRow.verification_status || 'unverified',
    documents: sanitizeOperationalDocuments(ngoBlock.operational_audit_documents).documents,
    applicabilityFlags: sanitizeNgoOperationalApplicabilityFlags(ngoBlock.operational_audit_applicability_flags),
    submittedAt:
      typeof ngoBlock.operational_audit_submitted_at === 'string'
        ? ngoBlock.operational_audit_submitted_at
        : null,
    status:
      typeof ngoBlock.operational_audit_status === 'string'
        ? ngoBlock.operational_audit_status
        : 'not_submitted',
  });
}

export async function saveOperationalAuditDocuments(
  userId: number,
  input: {
    documents?: unknown;
    applicabilityFlags?: unknown;
  }
) {
  try {
    const { data: userRow, error: userError } = await supabase
      .from('users')
      .select('user_type, verification_status, profile_data')
      .eq('id', userId)
      .single();

    if (userError || !userRow) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    if (userRow.user_type !== 'ngo') {
      return NextResponse.json(
        { error: 'Only NGOs can submit operational and audit documents' },
        { status: 403 }
      );
    }

    const { documents, invalidKeys } = sanitizeOperationalDocuments(input.documents);
    if (invalidKeys.length > 0) {
      return NextResponse.json(
        { error: `Unsupported operational/audit document key: ${invalidKeys[0]}` },
        { status: 400 }
      );
    }

    const untrustedError = untrustedDocumentResponse(userId, documents);
    if (untrustedError) return untrustedError;

    const existingProfileData = parseJsonObject(userRow.profile_data);
    const existingVerificationDocs = parseJsonObject(existingProfileData.verification_documents);
    const existingNgoBlock = parseJsonObject(existingVerificationDocs.ngo);
    const existingEntered = parseJsonObject(existingNgoBlock.entered_fields);
    const entityType =
      normalizeNgoEntityType(
        existingEntered.registration_type || existingProfileData.registration_type
      ) || 'Trust';
    const existingOperationalDocs = sanitizeOperationalDocuments(
      existingNgoBlock.operational_audit_documents
    ).documents;
    const mergedDocuments = {
      ...existingOperationalDocs,
      ...documents,
    };

    const changedDocuments: Record<string, string> = {};
    const replacedRefs: string[] = [];
    for (const [key, value] of Object.entries(documents)) {
      const previousValue = existingOperationalDocs[key];
      if (previousValue !== value) {
        changedDocuments[key] = value;
        if (previousValue) {
          replacedRefs.push(previousValue);
        }
      }
    }

    const existingFlags = sanitizeNgoOperationalApplicabilityFlags(
      existingNgoBlock.operational_audit_applicability_flags
    );
    const nextFlags = {
      ...existingFlags,
      ...sanitizeNgoOperationalApplicabilityFlags(input.applicabilityFlags),
    };

    const missing = getMissingRequiredNgoOperationalAuditItems(
      entityType,
      nextFlags,
      mergedDocuments
    );
    if (missing.length > 0) {
      return NextResponse.json(
        {
          error: `All required operational & audit documents must be uploaded before submitting. Missing (${missing.length}): ${missing.map((item) => item.label).join(', ')}.`,
        },
        { status: 400 }
      );
    }
    const submittedAt = new Date().toISOString();

    await supabase
      .from('users')
      .update({
        profile_data: {
          ...existingProfileData,
          verification_documents: {
            ...existingVerificationDocs,
            ngo: {
              ...existingNgoBlock,
              operational_audit_documents: mergedDocuments,
              operational_audit_applicability_flags: nextFlags,
              operational_audit_submitted_at: submittedAt,
              operational_audit_status: 'submitted',
            },
          },
        } as Json,
      })
      .eq('id', userId)
      .throwOnError();

    if (Object.keys(changedDocuments).length > 0) {
      await db.verificationDocuments.syncActorDocuments({
        userId,
        actorType: 'ngo',
        documents: changedDocuments,
        status: 'uploaded',
      });
    }

    if (replacedRefs.length > 0) {
      const activeRefs = new Set<string>(
        [
          ...Object.values(mergedDocuments),
          ...Object.values(parseJsonObject(existingNgoBlock.documents)),
          ...Object.values(parseJsonObject(existingNgoBlock.reverification_documents)),
        ].filter((val): val is string => typeof val === 'string' && val.trim().length > 0)
      );
      await destroyReplacedOperationalAssets(userId, replacedRefs, activeRefs);
    }

    return NextResponse.json({
      success: true,
      documents: mergedDocuments,
      applicabilityFlags: nextFlags,
      submittedAt,
      status: 'submitted',
      message: 'Operational & Audit documents submitted successfully.',
    });
  } catch (error) {
    console.error('NGO operational/audit upload error:', error);
    return NextResponse.json(
      { error: getErrorMessage(error) || 'Failed to save operational and audit documents' },
      { status: 500 }
    );
  }
}
