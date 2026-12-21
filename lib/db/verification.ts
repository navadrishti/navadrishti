import 'server-only'
import type { Json, TablesInsert, TablesUpdate } from '@/lib/database.types'
import { getErrorMessage } from '@/lib/utils'
import { supabase } from './client'

export type VerificationActorType = 'individual' | 'ngo' | 'company'

export type VerificationDocumentRow = {
  id?: string
  user_id: number
  actor_type: VerificationActorType
  doc_key: string
  file_url?: string | null
  doc_number?: string | null
  valid_until?: string | null
  status?: string | null
  uploaded_at?: string | null
  reviewed_at?: string | null
  reviewed_by_platform_ca_id?: number | null
  metadata?: Json | null
}

export const individualVerifications = {
  async findByUserId(userId: number) {
    const { data, error } = await supabase
      .from('individual_verifications')
      .select('*')
      .eq('user_id', userId)
      .single();

    if (error && error.code !== 'PGRST116') throw error;
    return data;
  },

  async create(verificationData: TablesInsert<'individual_verifications'>) {
    const { data, error } = await supabase
      .from('individual_verifications')
      .insert(verificationData)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async update(
    userId: number,
    updateData: TablesUpdate<'individual_verifications'> & {
      aadhaar_verification_date?: string | null
      pan_verification_date?: string | null
    }
  ) {
    const { aadhaar_verification_date, pan_verification_date, ...payload } = updateData;
    // Canonical columns are aadhaar_verified_at / pan_verified_at
    if ('aadhaar_verification_date' in updateData && payload.aadhaar_verified_at == null) {
      payload.aadhaar_verified_at = aadhaar_verification_date;
    }
    if ('pan_verification_date' in updateData && payload.pan_verified_at == null) {
      payload.pan_verified_at = pan_verification_date;
    }

    const { data, error } = await supabase
      .from('individual_verifications')
      .update(payload)
      .eq('user_id', userId)
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async upsert(verificationData: TablesInsert<'individual_verifications'>) {
    const { data, error } = await supabase
      .from('individual_verifications')
      .upsert(verificationData, { onConflict: 'user_id' })
      .select()
      .single();

    if (error) throw error;
    return data;
  }
}

export const verificationDocuments = {
  async upsert(
    row: VerificationDocumentRow
  ): Promise<{ ok: boolean; error?: string; row?: VerificationDocumentRow }> {
    try {
      const payload = {
        user_id: row.user_id,
        actor_type: row.actor_type,
        doc_key: row.doc_key,
        file_url: row.file_url ?? null,
        doc_number: row.doc_number ?? null,
        valid_until: row.valid_until ?? null,
        status: row.status || 'uploaded',
        uploaded_at: row.uploaded_at || new Date().toISOString(),
        reviewed_at: row.reviewed_at ?? null,
        reviewed_by_platform_ca_id: row.reviewed_by_platform_ca_id ?? null,
        metadata: row.metadata || {},
        updated_at: new Date().toISOString(),
      }

      const { data, error } = await supabase
        .from('verification_documents')
        .upsert(payload, {
          onConflict: 'user_id,actor_type,doc_key',
        })
        .select('id, user_id, actor_type, doc_key, file_url, doc_number, valid_until, status, uploaded_at, reviewed_at, reviewed_by_platform_ca_id, metadata')
        .single()

      if (error) return { ok: false, error: error.message }
      return { ok: true, row: data as VerificationDocumentRow }
    } catch (error) {
      return { ok: false, error: getErrorMessage(error) }
    }
  },

  async listByUserId(userId: number): Promise<VerificationDocumentRow[]> {
    try {
      const { data, error } = await supabase
        .from('verification_documents')
        .select('*')
        .eq('user_id', userId)

      if (error || !Array.isArray(data)) return []
      return data as VerificationDocumentRow[]
    } catch {
      return []
    }
  },

  /** Sync uploaded document URLs / ndkyc refs into verification_documents (profile_data remains a mirror). */
  async syncActorDocuments(options: {
    userId: number
    actorType: VerificationActorType
    documents?: Record<string, string | null | undefined> | null
    numbers?: Record<string, string | null | undefined> | null
    expiries?: Record<string, string | null | undefined> | null
    status?: string
  }): Promise<void> {
    const { parseKycDocumentRef } = await import('@/lib/kyc/document-refs')
    const docs = options.documents || {}
    for (const [docKey, fileUrl] of Object.entries(docs)) {
      const url = String(fileUrl || '').trim()
      if (!docKey || !url) continue
      const ref = parseKycDocumentRef(url)
      await verificationDocuments.upsert({
        user_id: options.userId,
        actor_type: options.actorType,
        doc_key: docKey,
        file_url: url,
        doc_number: options.numbers?.[docKey] ? String(options.numbers[docKey]) : null,
        valid_until: options.expiries?.[docKey] ? String(options.expiries[docKey]) : null,
        status: options.status || 'uploaded',
        metadata: ref
          ? {
              public_id: ref.publicId,
              resource_type: ref.resourceType,
              delivery_type: ref.deliveryType,
              kyc_storage: ref.deliveryType === 'authenticated' ? 'authenticated' : 'legacy_upload',
            }
          : { kyc_storage: 'legacy_url' },
      })
    }
  },

  /** Updates review statuses on verification_documents rows for an actor after CA review decision. */
  async syncReviewDecision(options: {
    userId: number
    actorType: VerificationActorType
    status: 'verified' | 'rejected'
    reviewedAt: string
    reviewedByPlatformCaId: number
    docKeys?: string[]
  }): Promise<{ ok: boolean; error?: string }> {
    try {
      let query = supabase
        .from('verification_documents')
        .update({
          status: options.status,
          reviewed_at: options.reviewedAt,
          reviewed_by_platform_ca_id: options.reviewedByPlatformCaId,
          updated_at: options.reviewedAt,
        })
        .eq('user_id', options.userId)
        .eq('actor_type', options.actorType)

      if (options.docKeys && options.docKeys.length > 0) {
        query = query.in('doc_key', options.docKeys)
      }

      const { error } = await query
      if (error) return { ok: false, error: error.message }
      return { ok: true }
    } catch (error) {
      return { ok: false, error: getErrorMessage(error) }
    }
  },
}
