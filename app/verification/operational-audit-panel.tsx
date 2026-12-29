'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText } from 'lucide-react';
import { toast } from 'sonner';
import { uploadVerificationDocument } from '@/app/verification/helpers';
import type { DocumentKey } from '@/app/verification/types';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/lib/auth-context';
import { clientAuthHeaders, getClientSessionToken } from '@/lib/client-session';
import {
  NGO_CONDITION_TOGGLES,
  NGO_OPERATIONAL_CONDITION_KEYS,
  normalizeNgoEntityType,
  resolveNgoOperationalAuditRequirements,
  type NgoChecklistItemSpec,
  type NgoEntityType,
  type NgoOperationalConditionKey,
} from '@/lib/ngo-verification/checklist';
import { readApiError } from '@/lib/user-facing-error';
import { cn, getErrorMessage, parseJsonObject } from '@/lib/utils';

type OperationalAuditPanelProps = {
  initialEntityType?: NgoEntityType;
};

function createDefaultOperationalFlags(): Record<NgoOperationalConditionKey, boolean> {
  return NGO_OPERATIONAL_CONDITION_KEYS.reduce(
    (acc, key) => {
      acc[key] = false;
      return acc;
    },
    {} as Record<NgoOperationalConditionKey, boolean>
  );
}

export function OperationalAuditPanel({
  initialEntityType = 'Trust',
}: OperationalAuditPanelProps) {
  const auth = useAuth();
  const [entityType, setEntityType] = useState<NgoEntityType>(initialEntityType);
  const [applicabilityFlags, setApplicabilityFlags] = useState<
    Record<NgoOperationalConditionKey, boolean>
  >(createDefaultOperationalFlags);
  const [uploadedUrls, setUploadedUrls] = useState<Record<string, string>>({});
  const [selectedFiles, setSelectedFiles] = useState<Record<string, File | null>>({});
  const [uploadResetKey, setUploadResetKey] = useState(0);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [loadingState, setLoadingState] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    const loadState = async () => {
      try {
        const res = await fetch('/api/verification/ngo/operational-audit', {
          credentials: 'include',
          headers: clientAuthHeaders(),
        });
        if (!res.ok || !active) return;
        const data = await res.json();
        if (!active) return;
        const resolvedType = normalizeNgoEntityType(data.registrationType);
        if (resolvedType) setEntityType(resolvedType);
        const docs = parseJsonObject(data.documents) as Record<string, string>;
        const flagsRaw = parseJsonObject(data.applicabilityFlags);
        const nextFlags = createDefaultOperationalFlags();
        for (const key of NGO_OPERATIONAL_CONDITION_KEYS) {
          if (typeof flagsRaw[key] === 'boolean') {
            nextFlags[key] = flagsRaw[key] as boolean;
          }
        }
        setUploadedUrls(docs);
        setApplicabilityFlags(nextFlags);
        const statusValue = typeof data.status === 'string' ? data.status.trim().toLowerCase() : '';
        setHasSubmitted(
          Boolean(typeof data.submittedAt === 'string' && data.submittedAt.trim()) ||
            (statusValue !== '' && statusValue !== 'not_submitted')
        );
      } catch {
        // Keep defaults on transient fetch failure
      } finally {
        if (active) setLoadingState(false);
      }
    };
    void loadState();
    return () => {
      active = false;
    };
  }, []);

  const resolved = useMemo(
    () => resolveNgoOperationalAuditRequirements(entityType, applicabilityFlags),
    [entityType, applicabilityFlags]
  );

  const operationalToggles = useMemo(
    () => NGO_CONDITION_TOGGLES.filter((toggle) => toggle.track === 'operational_audit'),
    []
  );

  const requiredItems = useMemo(
    () => [...resolved.applicable, ...resolved.conditionalTriggered],
    [resolved]
  );

  const missingRequiredItems = useMemo(
    () =>
      requiredItems.filter(
        (item) => !(selectedFiles[item.key] instanceof File) && !uploadedUrls[item.key]?.trim()
      ),
    [requiredItems, selectedFiles, uploadedUrls]
  );

  const hasPendingNewUploads = useMemo(
    () => requiredItems.some((item) => selectedFiles[item.key] instanceof File),
    [requiredItems, selectedFiles]
  );

  const handleFileChange = (key: string, fileList: FileList | null) => {
    setError(null);
    setSuccess(null);
    if (!fileList || fileList.length === 0) return;
    const file = fileList[0];
    setSelectedFiles((prev) => ({ ...prev, [key]: file }));
  };

  const handleSave = async () => {
    if (missingRequiredItems.length > 0) {
      setSuccess(null);
      setError(
        `All required operational & audit documents must be uploaded before submitting. Missing (${missingRequiredItems.length}): ${missingRequiredItems.map((item) => item.label).join(', ')}.`
      );
      errorRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      return;
    }

    try {
      setSaving(true);
      setError(null);
      setSuccess(null);

      const requiredKeys = new Set(requiredItems.map((item) => item.key));
      const pendingEntries = Object.entries(selectedFiles).filter(
        ([key, file]) => requiredKeys.has(key) && file instanceof File
      ) as Array<[string, File]>;

      const nextUploaded = { ...uploadedUrls };
      for (const [key, file] of pendingEntries) {
        nextUploaded[key] = await uploadVerificationDocument(
          file,
          key as DocumentKey,
          'ngo'
        );
      }

      const token = getClientSessionToken();
      if (!token) {
        throw new Error('Authentication required. Please log in again.');
      }

      const response = await fetch('/api/verification/ngo/operational-audit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          documents: nextUploaded,
          applicabilityFlags,
        }),
      });

      const result = await response.json();
      if (!response.ok) {
        throw new Error(readApiError(result, 'Failed to save operational and audit documents'));
      }

      setUploadedUrls(
        (parseJsonObject(result.documents) as Record<string, string>) || nextUploaded
      );
      setSelectedFiles({});
      setUploadResetKey((prev) => prev + 1);
      setHasSubmitted(true);
      if (typeof auth?.refreshUser === 'function') {
        try {
          await auth.refreshUser();
        } catch {
          // Submission is already saved; ignore transient refresh errors
        }
      }
      const msg = result.message || 'Operational & Audit documents submitted successfully.';
      setSuccess(msg);
      toast.success(msg);
    } catch (saveError) {
      setError(getErrorMessage(saveError) || 'Failed to save operational and audit documents.');
    } finally {
      setSaving(false);
    }
  };

  const renderItemRow = (item: NgoChecklistItemSpec, required = false) => {
    const isUploaded = Boolean(uploadedUrls[item.key]);
    const pendingFile = selectedFiles[item.key];

    return (
      <div key={item.key} className="space-y-2 rounded-md border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Label htmlFor={item.key} className="text-sm font-medium text-slate-900">
            {item.label}
            {required ? ' *' : ''}
          </Label>
          <Badge
            variant="outline"
            className={
              isUploaded
                ? 'border-udaan-orange bg-udaan-orange text-white text-xs'
                : 'border-slate-200 bg-slate-50 text-slate-600 text-xs'
            }
          >
            {isUploaded ? 'Uploaded' : 'Not uploaded'}
          </Badge>
        </div>
        {item.description ? (
          <p className="text-xs text-muted-foreground">{item.description}</p>
        ) : null}
        <Input
          key={`${item.key}-${uploadResetKey}`}
          id={item.key}
          type="file"
          accept=".pdf,.doc,.docx,.jpg,.jpeg,.png"
          className="h-auto cursor-pointer border border-gray-200 bg-gray-50/80 py-2.5 file:mr-4 file:cursor-pointer file:rounded-md file:border-0 file:bg-udaan-orange file:px-4 file:py-2 file:text-sm file:font-semibold file:text-white hover:file:bg-udaan-orange/90"
          onChange={(e) => handleFileChange(item.key, e.target.files)}
        />
        {pendingFile ? (
          <p className="text-sm text-gray-600 flex items-center gap-2">
            <FileText className="w-4 h-4" />
            {pendingFile.name} (ready to upload)
          </p>
        ) : null}
      </div>
    );
  };

  if (loadingState) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">Loading operational &amp; audit checklist...</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {error ? (
        <div ref={errorRef}>
          <Alert variant="destructive">
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        </div>
      ) : null}

      {success ? (
        <Alert className="border-green-200 bg-green-50 text-green-800">
          <CheckCircle2 className="h-4 w-4 text-green-600" />
          <AlertDescription>{success}</AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Upload Documents</CardTitle>
          <CardDescription>
            Standard operational, financial trail, programmatic, and compliance declaration records
            for {entityType} NGOs. All items marked with * are required before submission.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {resolved.applicable.map((item) => renderItemRow(item, true))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Upload Additional Documents</CardTitle>
          <CardDescription>
            Select Yes for any additional operational categories that apply to your organisation.
            All items under selected categories (*) are required before submission.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/60 p-4">
            {operationalToggles.map((toggle) => {
              const key = toggle.key as NgoOperationalConditionKey;
              const enabled = Boolean(applicabilityFlags[key]);
              const toggleItems = resolved.conditional.filter((item) => item.conditionKey === key);

              return (
                <div
                  key={key}
                  className="rounded-md border border-slate-200 bg-white p-3 space-y-3"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium text-slate-900">{toggle.label}</p>
                      <p className="text-xs text-muted-foreground">{toggle.description}</p>
                    </div>
                    <div
                      className="inline-flex shrink-0 rounded-md border border-slate-200 bg-slate-50 p-0.5"
                      role="group"
                      aria-label={toggle.label}
                    >
                      <Button
                        type="button"
                        size="sm"
                        variant={enabled ? 'default' : 'ghost'}
                        aria-pressed={enabled}
                        className={cn(
                          'h-7 px-3 text-xs',
                          enabled && 'bg-udaan-orange text-white hover:bg-udaan-orange/90'
                        )}
                        onClick={() =>
                          setApplicabilityFlags((prev) => ({ ...prev, [key]: true }))
                        }
                      >
                        Yes
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant={!enabled ? 'secondary' : 'ghost'}
                        aria-pressed={!enabled}
                        className="h-7 px-3 text-xs"
                        onClick={() =>
                          setApplicabilityFlags((prev) => ({ ...prev, [key]: false }))
                        }
                      >
                        No
                      </Button>
                    </div>
                  </div>

                  {enabled && toggleItems.length > 0 ? (
                    <div className="space-y-3 border-t border-slate-100 pt-3">
                      {toggleItems.map((item) => renderItemRow(item, true))}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSave} disabled={saving || (hasSubmitted && !hasPendingNewUploads)}>
          {saving ? 'Submitting...' : 'Submit Verification'}
        </Button>
      </div>
    </div>
  );
}
