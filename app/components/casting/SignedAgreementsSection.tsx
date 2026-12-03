"use client";

import React, { useState } from "react";
import { CheckCircle2, FileText, ShieldCheck } from "lucide-react";
import {
  formatSignedTimestamp,
  type SignedAgreementRecord,
} from "@/app/lib/parent-hub-helpers";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";
import AgreementViewerModal from "./AgreementViewerModal";

interface SignedAgreementsSectionProps {
  agreements: SignedAgreementRecord[];
  organizationWaiverText?: string | null;
  compact?: boolean;
}

export default function SignedAgreementsSection({
  agreements,
  organizationWaiverText = null,
  compact = false,
}: SignedAgreementsSectionProps) {
  const [activeRecord, setActiveRecord] = useState<SignedAgreementRecord | null>(null);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-zinc-800 pb-2.5">
        <div className="flex items-center gap-2">
          <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
          <h2 className="text-[11px] font-bold uppercase text-slate-600 dark:text-zinc-400 tracking-wider">
            Signed Agreements
          </h2>
          {agreements.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 text-[10px] font-black text-emerald-800 dark:text-emerald-300">
              {agreements.length} On File
            </span>
          )}
        </div>
      </div>

      {agreements.length === 0 ? (
        <div className="bg-white dark:bg-zinc-900/60 border border-dashed border-slate-300 dark:border-zinc-800 rounded-2xl p-6 text-center">
          <p className="text-sm font-bold text-slate-700 dark:text-zinc-300">
            No signed agreements on file yet.
          </p>
          <p className="text-xs text-slate-500 dark:text-zinc-400 mt-1">
            When you sign audition commitments or role acceptance waivers, full readable copies and timestamps appear here.
          </p>
        </div>
      ) : (
        <div
          className={`grid gap-3 ${
            compact ? "grid-cols-1" : "grid-cols-1 md:grid-cols-2"
          }`}
        >
          {agreements.map((rec) => (
            <div
              key={rec.recordKey}
              className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/5 rounded-2xl p-4 shadow-xs dark:shadow-lg flex items-start justify-between gap-3"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2
                    size={14}
                    className="text-emerald-600 dark:text-emerald-400 shrink-0"
                  />
                  <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                    {rec.title}
                  </h3>
                </div>
                <p className="text-xs font-bold text-slate-600 dark:text-zinc-300 truncate">
                  {rec.studentName} • {rec.showTitle}
                  {rec.roleName ? ` (${rec.roleName})` : ""}
                </p>
                <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                  {rec.signedByLabel} · {formatSignedTimestamp(rec.signedAtIso)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setActiveRecord(rec)}
                className={getSemanticButtonClass(
                  "secondary",
                  "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-[11px] font-bold shrink-0 transition-colors"
                )}
              >
                <FileText size={13} /> Read
              </button>
            </div>
          ))}
        </div>
      )}

      <AgreementViewerModal
        isOpen={Boolean(activeRecord)}
        onClose={() => setActiveRecord(null)}
        agreementIds={activeRecord ? [activeRecord.agreementId] : ["medical-release"]}
        initialAgreementId={activeRecord?.agreementId ?? null}
        organizationWaiverText={organizationWaiverText}
        signedReceipt={
          activeRecord
            ? {
                studentName: activeRecord.studentName,
                showTitle: activeRecord.showTitle,
                roleName: activeRecord.roleName,
                signedAtIso: activeRecord.signedAtIso,
                signedByLabel: activeRecord.signedByLabel,
              }
            : null
        }
      />
    </section>
  );
}
