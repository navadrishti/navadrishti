'use client';

import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import ProtectedRoute from '@/components/protected-route';
import { Button } from '@/components/ui/button';
import { OperationalAuditPanel } from '../operational-audit-panel';

export default function OperationalAuditPage() {
  return (
    <ProtectedRoute userTypes={['ngo']}>
      <div className="max-w-4xl mx-auto p-6 space-y-6">
        <div className="flex items-center gap-2">
          <Link href="/verification/overview">
            <Button
              variant="ghost"
              className="text-gray-600 hover:text-gray-900 hover:bg-transparent active:bg-transparent"
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Verification Hub
            </Button>
          </Link>
        </div>

        <div className="space-y-1">
          <h1 className="text-3xl font-bold text-slate-900">Operational &amp; Audit Verification</h1>
          <p className="text-sm text-muted-foreground">
            Upload operational ledgers, grant records, activity evidence, and compliance
            declarations. Saving updates here will not disturb your verified KYC status.
          </p>
        </div>

        <OperationalAuditPanel />
      </div>
    </ProtectedRoute>
  );
}
