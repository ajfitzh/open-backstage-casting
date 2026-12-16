"use client";

import { Building2, FileCheck2, ShieldAlert, Wallet } from "lucide-react";
import {
  formatCentsUsd,
  type RentalCrmSummary,
} from "@/app/lib/rental-crm-helpers";

interface CustomersSummaryStripProps {
  summary: RentalCrmSummary;
}

export default function CustomersSummaryStrip({
  summary,
}: CustomersSummaryStripProps) {
  return (
    <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
          <span>Total Renters</span>
          <Building2 className="h-4 w-4 text-zinc-500" />
        </div>
        <div className="mt-2 text-2xl font-bold text-white">
          {summary.totalRenters}
        </div>
        <div className="mt-1 text-xs text-zinc-400">
          {formatCentsUsd(summary.totalLifetimeBilledCents)} lifetime billed
        </div>
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
          <span>Tax-Exempt Orgs</span>
          <FileCheck2 className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="mt-2 text-2xl font-bold text-emerald-300">
          {summary.taxExemptCount}
        </div>
        <div className="mt-1 text-xs text-zinc-400">
          Verified certificates on file
        </div>
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
          <span>Active Deposits Held</span>
          <Wallet className="h-4 w-4 text-sky-400" />
        </div>
        <div className="mt-2 text-2xl font-bold text-sky-300">
          {formatCentsUsd(summary.activeDepositsHeldCents)}
        </div>
        <div className="mt-1 text-xs text-zinc-400">
          Across {summary.activeDepositCustomerCount} active account
          {summary.activeDepositCustomerCount === 1 ? "" : "s"}
        </div>
      </div>

      <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-4">
        <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-zinc-400">
          <span>Flagged Accounts</span>
          <ShieldAlert className="h-4 w-4 text-rose-400" />
        </div>
        <div className="mt-2 text-2xl font-bold text-rose-300">
          {summary.flaggedCount}
        </div>
        <div className="mt-1 text-xs text-zinc-400">
          Balance due or Do Not Rent
        </div>
      </div>
    </div>
  );
}
