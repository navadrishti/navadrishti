'use client'

import { useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import type { CAReviewEntityType, CAReviewItem } from './types'

export function CaReviewActionFooter({
  item,
  type,
  rejectionReason,
  onRejectionReasonChange,
  onApprove,
  onReject,
  actionLoading,
  reviewLoading,
}: {
  item: CAReviewItem
  type: CAReviewEntityType
  rejectionReason: string
  onRejectionReasonChange: (reason: string) => void
  onApprove: () => void
  onReject: () => void
  actionLoading: boolean
  reviewLoading: boolean
}) {
  const [confirmItemKey, setConfirmItemKey] = useState<string | null>(null)
  const currentItemKey = `${type}-${item.id}`
  const advisoryFlags =
    type === 'ngos' && Array.isArray(item.checklist_review?.flags)
      ? item.checklist_review.flags
      : []
  const isConfirming = confirmItemKey === currentItemKey && advisoryFlags.length > 0

  const handleApproveClick = () => {
    if (advisoryFlags.length > 0 && !isConfirming) {
      setConfirmItemKey(currentItemKey)
      return
    }
    setConfirmItemKey(null)
    onApprove()
  }

  return (
    <>
      <div>
        <label className="text-sm font-medium">Rejection Reason (if rejecting)</label>
        <Textarea
          value={rejectionReason}
          onChange={(e) => onRejectionReasonChange(e.target.value)}
          placeholder="Provide reason for rejection..."
          className="mt-1"
        />
      </div>

      {isConfirming ? (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 space-y-3"
        >
          <div className="flex items-start gap-2.5 text-amber-950">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">
                Advisory warnings detected ({advisoryFlags.length})
              </p>
              <p className="text-xs text-amber-900">
                Confirm that you have reviewed the advisory verification flags above and want to
                proceed with approving this NGO.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={handleApproveClick}
              disabled={actionLoading || reviewLoading}
              className="bg-green-600 hover:bg-green-700"
            >
              {actionLoading ? 'Processing...' : 'Confirm Approval'}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={actionLoading}
              onClick={() => setConfirmItemKey(null)}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      <div className="flex gap-3 pt-4">
        {!isConfirming ? (
          <Button
            onClick={handleApproveClick}
            disabled={actionLoading || reviewLoading}
            className="flex-1 bg-green-600 hover:bg-green-700"
          >
            {actionLoading ? 'Processing...' : 'Approve'}
          </Button>
        ) : null}
        <Button
          onClick={onReject}
          disabled={actionLoading || reviewLoading}
          variant="destructive"
          className="flex-1"
        >
          {actionLoading ? 'Processing...' : 'Reject'}
        </Button>
      </div>
    </>
  )
}
