import { AlertTriangle } from 'lucide-react'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import type { NgoChecklistReviewResult, NgoReviewFlagCode } from '@/lib/ca-review-types'

const FLAG_META: Record<NgoReviewFlagCode, { label: string; className: string }> = {
  missing_required: {
    label: 'Missing Required',
    className: 'border-amber-300 bg-amber-100 text-amber-900',
  },
  field_mismatch: {
    label: 'Field Mismatch',
    className: 'border-red-300 bg-red-100 text-red-900',
  },
  entity_mismatch: {
    label: 'Entity Mismatch',
    className: 'border-red-300 bg-red-100 text-red-900',
  },
  expired_or_invalid: {
    label: 'Expired / Invalid',
    className: 'border-red-300 bg-red-100 text-red-900',
  },
  unclear_ocr: {
    label: 'Unclear OCR',
    className: 'border-amber-300 bg-amber-100 text-amber-900',
  },
}

export function ReviewFlagsAlert({ checklistReview }: { checklistReview: NgoChecklistReviewResult }) {
  const { flags } = checklistReview
  if (!Array.isArray(flags) || flags.length === 0) return null

  const hasError = flags.some((flag) => flag.severity === 'error')

  return (
    <Alert
      className={
        hasError
          ? 'border-red-300 bg-red-50/70 text-red-950'
          : 'border-amber-300 bg-amber-50/80 text-amber-950'
      }
    >
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <AlertTriangle
            className={`h-4 w-4 shrink-0 ${hasError ? 'text-red-700' : 'text-amber-700'}`}
          />
          <AlertTitle className="mb-0 text-sm font-semibold leading-none">
            Verification Review Flags
          </AlertTitle>
          <Badge
            variant="outline"
            className={
              hasError
                ? 'border-red-300 bg-white text-red-800'
                : 'border-amber-300 bg-white text-amber-800'
            }
          >
            {flags.length} {flags.length === 1 ? 'warning' : 'warnings'}
          </Badge>
        </div>
        <AlertDescription className="space-y-2.5 pl-6">
          <p className="text-xs opacity-90">
            Automated cross-verification raised the warnings below. These flags are advisory.
          </p>
          <ul className="space-y-1.5">
            {flags.map((flag, index) => {
              const meta = FLAG_META[flag.code]
              return (
                <li
                  key={`${flag.code}-${flag.itemKey || flag.field || flag.documentKey || index}`}
                  className="flex flex-wrap items-start gap-2 text-xs"
                >
                  <Badge variant="outline" className={`shrink-0 ${meta.className}`}>
                    {meta.label}
                  </Badge>
                  {flag.track === 'operational_audit' ? (
                    <Badge variant="outline" className="shrink-0 border-slate-300 bg-white text-slate-700">
                      Operational &amp; Audit
                    </Badge>
                  ) : null}
                  <span className="leading-5">{flag.message}</span>
                </li>
              )
            })}
          </ul>
        </AlertDescription>
      </div>
    </Alert>
  )
}
