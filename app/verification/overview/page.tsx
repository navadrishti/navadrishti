'use client';

import { useEffect, useMemo } from 'react';
import Link from 'next/link';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import ProtectedRoute from '@/components/protected-route';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { NgoComplianceBadges, VerificationBadge } from '@/components/verification-badge';
import { useAuth } from '@/lib/auth-context';
import { normalizeNgoEntityType } from '@/lib/ngo-verification/checklist';
import { parseJsonObject } from '@/lib/utils';

export default function NgoVerificationOverviewPage() {
  const { user, refreshUser } = useAuth();

  useEffect(() => {
    if (typeof refreshUser === 'function') {
      void refreshUser();
    }
  }, [refreshUser]);

  const profileData = useMemo(
    () => parseJsonObject(user?.profile_data || user?.profile),
    [user?.profile_data, user?.profile]
  );
  const ngoBlock = useMemo(
    () => parseJsonObject(parseJsonObject(profileData.verification_documents).ngo),
    [profileData]
  );
  const entered = useMemo(() => parseJsonObject(ngoBlock.entered_fields), [ngoBlock]);
  const entityType =
    normalizeNgoEntityType(
      entered.registration_type ||
        profileData.registration_type ||
        (user?.verification_details as { registration_type?: string } | undefined)?.registration_type
    ) || 'Trust';

  const verificationStatus = user?.verification_status || 'unverified';
  const reverificationPending = Boolean(profileData.reverification_pending);
  const operationalAuditStatus =
    typeof ngoBlock.operational_audit_status === 'string'
      ? ngoBlock.operational_audit_status.trim().toLowerCase()
      : '';
  const hasSubmittedOperationalAudit =
    Boolean(
      typeof ngoBlock.operational_audit_submitted_at === 'string' &&
        ngoBlock.operational_audit_submitted_at.trim()
    ) ||
    (operationalAuditStatus !== '' && operationalAuditStatus !== 'not_submitted');

  return (
    <ProtectedRoute userTypes={['ngo']}>
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        <div className="flex items-center gap-2">
          <Link href="/ngos/dashboard#top">
            <Button
              variant="ghost"
              className="text-gray-600 hover:text-gray-900 hover:bg-transparent active:bg-transparent"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Dashboard
            </Button>
          </Link>
        </div>

        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-slate-900">NGO Verification</h1>
          <p className="text-sm text-muted-foreground">
            Manage your Statutory &amp; Financial Verification (KYC) and ongoing operational &amp;
            audit verification.
          </p>
          <p className="text-sm font-semibold text-red-500">
            * Completing both KYC Verification and Operational &amp; Audit Verification is mandatory to
            be eligible for verification as an NGO
          </p>
        </div>

        <div className="space-y-6">
          <Card className="w-full">
            <CardHeader className="space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-2">
                  <CardTitle>Statutory &amp; Financial Verification (KYC)</CardTitle>
                  <CardDescription>
                    Submit your entity-specific registration documents ({entityType}), PAN, office
                    proof, governing body KYC, audited financials, bank statements, resolutions, and
                    applicable tax/CSR/FCRA certificates for CA review.
                  </CardDescription>
                </div>
                <VerificationBadge
                  status={verificationStatus}
                  size="readable"
                  showText={true}
                  badgeNumber={user?.ca_badge_number || null}
                />
              </div>
              <NgoComplianceBadges
                tags={user?.ca_compliance_tags}
                registrationType={entityType}
                size="sm"
              />
              {reverificationPending ? (
                <p className="text-xs text-amber-700">
                  Reverification is currently under CA review. Your verified status remains active.
                </p>
              ) : null}
            </CardHeader>
            <CardContent>
              <Link href="/verification?userType=ngo" className="inline-block w-full sm:w-auto">
                <Button size="sm" className="w-full sm:w-80 justify-between">
                  <span>
                    {verificationStatus === 'verified'
                      ? 'View / Reverify KYC Documents'
                      : 'Open Statutory & Financial Verification'}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Button>
              </Link>
            </CardContent>
          </Card>

          <Card className="w-full">
            <CardHeader className="space-y-3">
              <div className="space-y-2">
                <CardTitle>Operational &amp; Audit Verification</CardTitle>
                <CardDescription>
                  Submit your ledgers, bank reconciliations, donation registers, expense vouchers,
                  grant records, activity reports, beneficiary records, physical verification, and
                  declarations. Saving here does not alter your verified status.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <Link href="/verification/operational-audit" className="inline-block w-full sm:w-auto">
                <Button size="sm" className="w-full sm:w-80 justify-between">
                  <span>
                    {hasSubmittedOperationalAudit
                      ? 'Update Operational & Audit Verification'
                      : 'Open Operational & Audit Verification'}
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0" />
                </Button>
              </Link>
            </CardContent>
          </Card>
        </div>
      </div>
    </ProtectedRoute>
  );
}
