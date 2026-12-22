'use client'

import { useState } from 'react'
import { ChevronDown, ChevronRight, Info } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type {
  CAReviewDocument,
  NgoChecklistItemStatus,
  NgoChecklistReviewItem,
  NgoChecklistReviewSummary,
  NgoMemberDocumentReviewItem,
  NgoReviewFlagCode,
} from '@/lib/ca-review-types'
import { DocumentFileViewer } from './document-file-viewer'
import { MembersKycDocumentsSection } from './members-kyc-documents-section'

const STATUS_META: Record<NgoChecklistItemStatus, { label: string; className: string }> = {
  missing: {
    label: 'Required · Missing',
    className: 'border-red-300 bg-red-50 text-red-800',
  },
  submitted: {
    label: 'Submitted',
    className: 'border-sky-300 bg-sky-50 text-sky-800',
  },
  pending: {
    label: 'Pending',
    className: 'border-amber-300 bg-amber-50 text-amber-800',
  },
  verified: {
    label: 'Verified',
    className: 'border-emerald-300 bg-emerald-50 text-emerald-800',
  },
  rejected: {
    label: 'Rejected',
    className: 'border-rose-300 bg-rose-50 text-rose-800',
  },
  not_applicable: {
    label: 'Not Applicable',
    className: 'border-slate-200 bg-slate-100 text-slate-600',
  },
}

const STATUS_ORDER: Record<NgoChecklistItemStatus, number> = {
  missing: 0,
  rejected: 1,
  submitted: 2,
  pending: 3,
  verified: 4,
  not_applicable: 5,
}

const FLAG_LABELS: Record<NgoReviewFlagCode, string> = {
  missing_required: 'Missing',
  field_mismatch: 'Mismatch',
  entity_mismatch: 'Entity Mismatch',
  expired_or_invalid: 'Expired / Invalid',
  unclear_ocr: 'Unclear OCR',
}

function CrossCheckInfoBadge({ procedure }: { procedure: string }) {
  const hint = `Cross-check: ${procedure}`
  return (
    <span className="group/info relative inline-flex items-center">
      <button
        type="button"
        title={hint}
        aria-label={hint}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-slate-300 bg-slate-50 text-slate-500 transition-colors hover:border-slate-400 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-300"
      >
        <Info className="h-3 w-3" />
      </button>
      <span
        role="tooltip"
        className="pointer-events-none invisible absolute left-0 top-full z-30 mt-1.5 w-64 rounded-md border border-slate-200 bg-slate-900 px-2.5 py-1.5 text-xs font-normal text-white opacity-0 shadow-md transition-opacity group-hover/info:visible group-hover/info:opacity-100 group-focus-within/info:visible group-focus-within/info:opacity-100"
      >
        {hint}
      </span>
    </span>
  )
}

function sortChecklistItems(items: NgoChecklistReviewItem[]) {
  return [...items].sort((a, b) => {
    const aFlagRank = a.flags.length > 0 ? 0 : 1
    const bFlagRank = b.flags.length > 0 ? 0 : 1
    return aFlagRank - bFlagRank || STATUS_ORDER[a.status] - STATUS_ORDER[b.status]
  })
}

function ChecklistItemRow({
  entry,
  onView,
}: {
  entry: Pick<
    NgoChecklistReviewItem,
    'key' | 'label' | 'crossVerificationProcedure' | 'status' | 'flags' | 'note' | 'notes' | 'document'
  > & { entitySpecific?: boolean }
  onView: (doc: CAReviewDocument) => void
}) {
  const statusMeta = STATUS_META[entry.status]
  const isNotApplicable = entry.status === 'not_applicable'
  const warnings =
    entry.notes && entry.notes.length > 0
      ? entry.notes
      : entry.note
        ? [entry.note]
        : []

  return (
    <div
      className={`flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between ${
        isNotApplicable ? 'bg-slate-50/60 opacity-80' : 'bg-white'
      }`}
    >
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium text-slate-900">{entry.label}</p>
          <CrossCheckInfoBadge procedure={entry.crossVerificationProcedure} />
          <Badge variant="outline" className={statusMeta.className}>
            {statusMeta.label}
          </Badge>
          {entry.flags
            .filter((code) => code !== 'missing_required')
            .map((code) => (
              <Badge
                key={code}
                variant="outline"
                className="border-red-300 bg-red-50 text-red-800"
              >
                {FLAG_LABELS[code]}
              </Badge>
            ))}
        </div>

        {!isNotApplicable ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="border-slate-200 bg-white text-slate-600">
              Mandatory
            </Badge>
            {entry.entitySpecific ? (
              <Badge variant="outline" className="border-indigo-200 bg-indigo-50 text-indigo-700">
                Entity-specific
              </Badge>
            ) : null}
          </div>
        ) : null}

        {entry.status !== 'missing' && warnings.length > 0 ? (
          <ul className="space-y-0.5 text-xs text-red-700">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        ) : null}
      </div>

      {entry.document ? (
        <button
          type="button"
          onClick={() => onView(entry.document!)}
          className="inline-flex h-8 shrink-0 items-center self-start rounded-md border border-slate-200 bg-white px-3 text-xs font-medium text-udaan-blue hover:bg-slate-50"
        >
          View
        </button>
      ) : null}
    </div>
  )
}

type MemberChecklistGroup = {
  id: string
  name: string
  designation?: string
  items: NgoMemberDocumentReviewItem[]
}

function groupMemberChecklistItems(items: NgoMemberDocumentReviewItem[]): MemberChecklistGroup[] {
  const groups = new Map<string, MemberChecklistGroup>()
  for (const item of items) {
    const existing = groups.get(item.memberId)
    if (existing) {
      existing.items.push(item)
    } else {
      groups.set(item.memberId, {
        id: item.memberId,
        name: item.memberName,
        designation: item.memberDesignation,
        items: [item],
      })
    }
  }
  return Array.from(groups.values())
}

export function ChecklistStatusCard({
  title,
  description,
  items,
  summary,
  mismatchedDocuments = [],
  memberItems = [],
  memberDocuments = [],
  emptyMessage = 'No checklist items available.',
}: {
  title: string
  description?: string
  items: NgoChecklistReviewItem[]
  summary: NgoChecklistReviewSummary
  mismatchedDocuments?: CAReviewDocument[]
  memberItems?: NgoMemberDocumentReviewItem[]
  memberDocuments?: CAReviewDocument[]
  emptyMessage?: string
}) {
  const [viewing, setViewing] = useState<CAReviewDocument | null>(null)
  const [showConditional, setShowConditional] = useState(false)

  const applicableItems = sortChecklistItems(items.filter((entry) => entry.applicable))
  const notApplicableItems = sortChecklistItems(items.filter((entry) => !entry.applicable))
  const memberGroups = groupMemberChecklistItems(memberItems)

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-col gap-2.5">
          <div>
            <CardTitle className="text-lg">{title}</CardTitle>
            {description ? <CardDescription className="mt-1">{description}</CardDescription> : null}
          </div>
          {summary.total > 0 ? (
            <div className="flex flex-wrap gap-1.5 text-xs">
              <Badge variant="outline" className="border-slate-200 bg-slate-50 text-slate-700">
                {summary.required} required
              </Badge>
              {summary.missing > 0 ? (
                <Badge variant="outline" className="border-red-300 bg-red-50 text-red-800">
                  {summary.missing} missing
                </Badge>
              ) : null}
              {summary.pending > 0 ? (
                <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800">
                  {summary.pending} pending
                </Badge>
              ) : null}
              {summary.submitted > 0 ? (
                <Badge variant="outline" className="border-sky-300 bg-sky-50 text-sky-800">
                  {summary.submitted} submitted
                </Badge>
              ) : null}
              {summary.verified > 0 ? (
                <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800">
                  {summary.verified} verified
                </Badge>
              ) : null}
              {summary.rejected > 0 ? (
                <Badge variant="outline" className="border-rose-300 bg-rose-50 text-rose-800">
                  {summary.rejected} rejected
                </Badge>
              ) : null}
            </div>
          ) : null}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {viewing ? (
          <DocumentFileViewer
            url={viewing.file_url}
            label={viewing.label}
            fileName={viewing.file_name}
            onBack={() => setViewing(null)}
          />
        ) : (
          <>
            {mismatchedDocuments.length > 0 ? (
              <div className="rounded-lg border border-red-300 bg-red-50/70 p-3 space-y-2">
                <p className="text-xs font-semibold text-red-900">
                  Uploaded Documents Not Matching Selected Entity Type
                </p>
                <div className="space-y-2">
                  {mismatchedDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-3 rounded-md border border-red-200 bg-white px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-red-950">{doc.label}</p>
                        <p className="truncate text-xs text-red-700">{doc.file_name}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setViewing(doc)}
                        className="inline-flex h-8 shrink-0 items-center rounded-md border border-red-200 bg-white px-3 text-xs font-medium text-red-800 hover:bg-red-50"
                      >
                        View
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            {items.length === 0 ? (
              <p className="text-sm text-slate-500">{emptyMessage}</p>
            ) : (
              <>
                {applicableItems.length > 0 ? (
                  <div className="divide-y divide-slate-200 overflow-visible rounded-lg border border-slate-200">
                    {applicableItems.map((entry) => (
                      <ChecklistItemRow key={entry.key} entry={entry} onView={setViewing} />
                    ))}
                  </div>
                ) : null}

                {notApplicableItems.length > 0 ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/40">
                    <button
                      type="button"
                      aria-expanded={showConditional}
                      onClick={() => setShowConditional((prev) => !prev)}
                      className="flex w-full items-center justify-between px-4 py-2.5 text-left text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <span>Conditional documents ({notApplicableItems.length})</span>
                      {showConditional ? (
                        <ChevronDown className="h-4 w-4 text-slate-500" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-slate-500" />
                      )}
                    </button>
                    {showConditional ? (
                      <div className="divide-y divide-slate-200 border-t border-slate-200">
                        {notApplicableItems.map((entry) => (
                          <ChecklistItemRow key={entry.key} entry={entry} onView={setViewing} />
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}

            {memberGroups.length > 0 ? (
              <div className="space-y-3 pt-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Members KYC Documents ({memberItems.length})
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
                      <div className="divide-y divide-slate-200 overflow-visible rounded-lg border border-slate-200">
                        {group.items.map((entry) => (
                          <ChecklistItemRow key={entry.key} entry={entry} onView={setViewing} />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <MembersKycDocumentsSection documents={memberDocuments} onSelect={setViewing} />
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
