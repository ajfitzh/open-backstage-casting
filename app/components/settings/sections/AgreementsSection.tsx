"use client";

import React from 'react';
import SignedAgreementsSection from '@/app/components/casting/SignedAgreementsSection';
import type { SignedAgreementRecord } from '@/app/lib/parent-hub-helpers';

interface AgreementsSectionProps {
  signedAgreements: SignedAgreementRecord[];
  organizationWaiverText: string | null;
}

export function AgreementsSection({
  signedAgreements,
  organizationWaiverText,
}: AgreementsSectionProps) {
  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
      <div>
        <h2 className="text-2xl font-black uppercase italic tracking-tighter text-slate-900 dark:text-white">
          Signed Agreements
        </h2>
        <p className="text-slate-600 dark:text-zinc-400 text-sm">
          Review the full text and signed timestamp of every release, policy, and commitment on file for your household.
        </p>
      </div>
      <SignedAgreementsSection
        agreements={signedAgreements}
        organizationWaiverText={organizationWaiverText}
      />
    </div>
  );
}
