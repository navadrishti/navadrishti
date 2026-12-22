import { Badge } from '@/components/ui/badge'
import type { CAReviewDocument } from '@/lib/ca-review-types'
import { isNgoMemberDocumentKey, parseNgoMemberDocumentKey } from '@/lib/ngo-verification/members'

export type MemberDocumentGroup = {
  id: string
  name: string
  designation?: string
  documents: CAReviewDocument[]
}

export function isNgoMemberReviewDoc(doc: CAReviewDocument): boolean {
  return Boolean(doc.member_id || isNgoMemberDocumentKey(doc.key))
}

export function groupMemberDocuments(documents: CAReviewDocument[]): MemberDocumentGroup[] {
  const groups = new Map<string, MemberDocumentGroup>()

  for (const doc of documents) {
    const parsed = parseNgoMemberDocumentKey(doc.key)
    const memberId = doc.member_id || parsed?.memberId || doc.id
    const inferredName =
      doc.member_name?.trim() ||
      doc.label.replace(/\s+—\s+(PAN Card|Aadhaar Card)(\s*\(updated\))?$/i, '').trim() ||
      'Member'
    const existing = groups.get(memberId)
    const docTypeLabel =
      doc.member_doc_type === 'pan' || parsed?.kind === 'pan'
        ? 'PAN Card'
        : doc.member_doc_type === 'aadhaar' || parsed?.kind === 'aadhaar'
          ? 'Aadhaar Card'
          : doc.label
    const displayDoc: CAReviewDocument = {
      ...doc,
      label:
        doc.label.includes('(updated)') && !docTypeLabel.includes('(updated)')
          ? `${docTypeLabel} (updated)`
          : docTypeLabel,
    }

    if (existing) {
      existing.documents.push(displayDoc)
    } else {
      groups.set(memberId, {
        id: memberId,
        name: inferredName,
        designation: doc.member_designation?.trim() || undefined,
        documents: [displayDoc],
      })
    }
  }

  return Array.from(groups.values())
}

export function MemberDocumentRows({
  documents,
  onSelect,
}: {
  documents: CAReviewDocument[]
  onSelect: (doc: CAReviewDocument) => void
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
      {documents.map((doc) => (
        <button
          key={doc.id}
          type="button"
          onClick={() => onSelect(doc)}
          className="flex w-full items-center justify-between gap-4 border-b border-slate-200 px-4 py-3 text-left last:border-b-0"
        >
          <span className="truncate text-sm font-medium text-slate-900">{doc.label}</span>
          <span className="inline-flex h-9 shrink-0 items-center rounded-md border border-slate-200 bg-white px-4 text-sm font-medium text-udaan-blue">
            View
          </span>
        </button>
      ))}
    </div>
  )
}

export function MembersKycDocumentsSection({
  documents,
  onSelect,
}: {
  documents: CAReviewDocument[]
  onSelect: (doc: CAReviewDocument) => void
}) {
  const memberGroups = groupMemberDocuments(documents)
  if (memberGroups.length === 0) return null

  return (
    <div className="space-y-3 pt-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        Members KYC Documents ({documents.length})
      </p>
      <div className="space-y-3">
        {memberGroups.map((group) => (
          <div
            key={group.id}
            className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3"
          >
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold text-slate-900">{group.name}</p>
              {group.designation ? (
                <Badge variant="outline" className="border-slate-200 bg-white text-slate-700">
                  {group.designation}
                </Badge>
              ) : null}
            </div>
            <MemberDocumentRows documents={group.documents} onSelect={onSelect} />
          </div>
        ))}
      </div>
    </div>
  )
}
