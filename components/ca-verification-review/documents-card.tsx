import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { CAReviewDocument } from '@/lib/ca-review-types'
import { DocumentFileViewer } from './document-file-viewer'
import {
  MemberDocumentRows,
  MembersKycDocumentsSection,
  isNgoMemberReviewDoc,
} from './members-kyc-documents-section'

export function DocumentsCard({ documents }: { documents: CAReviewDocument[] }) {
  const [viewing, setViewing] = useState<CAReviewDocument | null>(null)

  const kycDocuments = documents.filter((doc) => doc.track !== 'operational_audit')
  const entityKycDocuments = kycDocuments.filter((doc) => !isNgoMemberReviewDoc(doc))
  const memberKycDocuments = kycDocuments.filter((doc) => isNgoMemberReviewDoc(doc))
  const operationalDocuments = documents.filter((doc) => doc.track === 'operational_audit')
  const showStructuredSections = operationalDocuments.length > 0 || memberKycDocuments.length > 0

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-baseline gap-2 text-lg">
          Documents
          {documents.length > 0 ? (
            <span className="text-sm font-normal text-slate-400">{documents.length}</span>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {documents.length === 0 ? (
          <p className="text-sm text-slate-500">No documents uploaded.</p>
        ) : viewing ? (
          <DocumentFileViewer
            url={viewing.file_url}
            label={viewing.label}
            fileName={viewing.file_name}
            onBack={() => setViewing(null)}
          />
        ) : showStructuredSections ? (
          <div className="space-y-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                KYC &amp; Statutory Documents ({kycDocuments.length})
              </p>
              {entityKycDocuments.length > 0 ? (
                <MemberDocumentRows documents={entityKycDocuments} onSelect={setViewing} />
              ) : memberKycDocuments.length === 0 ? (
                <p className="text-sm text-slate-500">No KYC documents uploaded.</p>
              ) : null}

              <MembersKycDocumentsSection documents={memberKycDocuments} onSelect={setViewing} />
            </div>

            {operationalDocuments.length > 0 ? (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Operational &amp; Audit Documents ({operationalDocuments.length})
                </p>
                <MemberDocumentRows documents={operationalDocuments} onSelect={setViewing} />
              </div>
            ) : null}
          </div>
        ) : (
          <MemberDocumentRows documents={documents} onSelect={setViewing} />
        )}
      </CardContent>
    </Card>
  )
}
