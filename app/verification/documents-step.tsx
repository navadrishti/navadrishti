import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { ArrowLeft, FileText } from 'lucide-react';
import type { VerificationDocumentSection } from './helpers';
import type { DocumentKey } from './types';

interface DocumentsStepProps {
  sections: VerificationDocumentSection[];
  documentFiles: Record<DocumentKey, File | null>;
  uploadedUrls: Record<DocumentKey, string>;
  loading: boolean;
  reverifyMode: boolean;
  onFileChange: (key: DocumentKey, fileList: FileList | null) => void;
  onBack: () => void;
  onSubmit: () => void;
  onCancelReverify: () => void;
}

const BADGE_CLASSES: Record<VerificationDocumentSection['badgeVariant'], string> = {
  mandatory: 'border-red-200 bg-red-50 text-red-700',
  conditional: 'border-amber-200 bg-amber-50 text-amber-800',
  optional: 'border-slate-200 bg-slate-100 text-slate-700',
};

export function DocumentsStep({
  sections,
  documentFiles,
  uploadedUrls,
  loading,
  reverifyMode,
  onFileChange,
  onBack,
  onSubmit,
  onCancelReverify,
}: DocumentsStepProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload Documents</CardTitle>
        <CardDescription>
          Upload required documents based on your verification type and selections. Items marked
          with * are required before submission.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {sections.map((section) => (
          <section
            key={section.id}
            aria-labelledby={`${section.id}-heading`}
            className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/40 p-4"
          >
            <div className="space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3
                  id={`${section.id}-heading`}
                  className="text-sm font-semibold text-slate-900"
                >
                  {section.title}
                </h3>
                <Badge
                  variant="outline"
                  className={cn('text-xs font-medium', BADGE_CLASSES[section.badgeVariant])}
                >
                  {section.badge}
                </Badge>
              </div>
              {section.description ? (
                <p className="text-xs text-muted-foreground">{section.description}</p>
              ) : null}
            </div>

            <div className="space-y-4">
              {section.items.map((item) => (
                <div key={item.key} className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
                  <Label htmlFor={item.key}>
                    {item.label}
                    {section.required ? ' *' : ''}
                  </Label>
                  {item.description ? (
                    <p className="text-xs text-muted-foreground">{item.description}</p>
                  ) : null}
                  <Input
                    id={item.key}
                    type="file"
                    accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
                    className="h-auto cursor-pointer border border-gray-200 bg-gray-50/80 py-2.5 file:mr-4 file:cursor-pointer file:rounded-md file:border-0 file:bg-udaan-orange file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-udaan-orange/90"
                    onChange={(e) => onFileChange(item.key, e.target.files)}
                  />
                  {documentFiles[item.key] && (
                    <p className="text-sm text-gray-600 flex items-center gap-2">
                      <FileText className="w-4 h-4" />
                      {documentFiles[item.key]?.name}
                    </p>
                  )}
                  {!!uploadedUrls[item.key] && (
                    <p className="text-xs text-green-600">Uploaded successfully</p>
                  )}
                </div>
              ))}
            </div>
          </section>
        ))}

        <div className="flex items-center justify-between pt-2">
          <Button
            variant="outline"
            onClick={onBack}
            disabled={loading}
            className="hover:bg-transparent active:bg-transparent focus-visible:bg-transparent focus-visible:ring-0"
          >
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back
          </Button>
          <Button onClick={onSubmit} disabled={loading}>
            {loading
              ? 'Submitting...'
              : reverifyMode
                ? 'Submit reverification'
                : 'Submit Verification'}
          </Button>
          {reverifyMode && (
            <Button
              type="button"
              variant="ghost"
              disabled={loading}
              onClick={onCancelReverify}
            >
              Cancel
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
