"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, FileText, Printer, ShieldCheck, X } from "lucide-react";
import {
  AGREEMENT_DOCUMENTS,
  formatAgreementFullText,
  formatSignedTimestamp,
  type AgreementId,
} from "@/app/lib/parent-hub-helpers";
import { getSemanticButtonClass } from "@/app/lib/parent-theme";

interface AgreementViewerModalProps {
  isOpen: boolean;
  onClose: () => void;
  agreementIds: AgreementId[];
  initialAgreementId?: AgreementId | null;
  organizationWaiverText?: string | null;
  signedReceipt?: {
    studentName: string;
    showTitle: string;
    roleName?: string | null;
    signedAtIso?: string | null;
    signedByLabel?: string;
  } | null;
}

export default function AgreementViewerModal({
  isOpen,
  onClose,
  agreementIds,
  initialAgreementId = null,
  organizationWaiverText = null,
  signedReceipt = null,
}: AgreementViewerModalProps) {
  const effectiveIds: AgreementId[] =
    agreementIds.length > 0 ? agreementIds : ["medical-release"];
  const [selectedId, setSelectedId] = useState<AgreementId>(
    initialAgreementId && effectiveIds.includes(initialAgreementId)
      ? initialAgreementId
      : effectiveIds[0]
  );

  const activeId: AgreementId = effectiveIds.includes(selectedId)
    ? selectedId
    : effectiveIds[0];

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === "undefined") return null;

  const doc = AGREEMENT_DOCUMENTS[activeId];
  const paragraphs = formatAgreementFullText(activeId, organizationWaiverText);

  return createPortal(
    <div
      className="fixed inset-0 z-[260] bg-slate-950/80 dark:bg-black/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={doc.title}
    >
      <div
        className="w-full max-w-2xl max-h-[88dvh] bg-white dark:bg-zinc-950 border border-slate-200 dark:border-white/15 rounded-3xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-zinc-900/90 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 border border-blue-200 dark:border-blue-500/30 flex items-center justify-center text-blue-700 dark:text-blue-400 shrink-0">
              <ShieldCheck size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-widest text-blue-700 dark:text-blue-400">
                {doc.category}
              </p>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white truncate">
                {doc.title}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close agreement viewer"
            className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        {/* Multi-Agreement Switcher Tabs (when reading a bundle) */}
        {effectiveIds.length > 1 && (
          <div className="px-6 py-3 border-b border-slate-200 dark:border-white/10 bg-white dark:bg-zinc-950 flex gap-2 overflow-x-auto custom-scrollbar shrink-0">
            {effectiveIds.map((id) => {
              const item = AGREEMENT_DOCUMENTS[id];
              const active = id === activeId;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSelectedId(id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors border ${
                    active
                      ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                      : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-900 dark:hover:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-800"
                  }`}
                >
                  {item.shortLabel}
                </button>
              );
            })}
          </div>
        )}

        {/* Signed Receipt Banner (when reviewing an already-signed agreement) */}
        {signedReceipt && (
          <div className="mx-6 mt-5 rounded-2xl bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-300 dark:border-emerald-500/30 p-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <CheckCircle2
                size={18}
                className="text-emerald-700 dark:text-emerald-400 shrink-0"
              />
              <div className="min-w-0">
                <p className="text-xs font-black text-emerald-950 dark:text-emerald-200 truncate">
                  Signed for {signedReceipt.studentName} — {signedReceipt.showTitle}
                  {signedReceipt.roleName ? ` (${signedReceipt.roleName})` : ""}
                </p>
                <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300/90">
                  {signedReceipt.signedByLabel ? `${signedReceipt.signedByLabel} • ` : ""}
                  {formatSignedTimestamp(signedReceipt.signedAtIso)}
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Full Scrollable Legal Text */}
        <div className="p-6 overflow-y-auto custom-scrollbar space-y-4 flex-1">
          <div className="rounded-2xl bg-slate-50 dark:bg-zinc-900/70 border border-slate-200 dark:border-white/10 p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-slate-700 dark:text-zinc-300 border-b border-slate-200 dark:border-white/10 pb-2.5">
              <FileText size={14} className="text-blue-600 dark:text-blue-400" />
              Full Agreement Terms
            </div>
            {paragraphs.map((paragraph, idx) => (
              <p
                key={idx}
                className="text-sm text-slate-800 dark:text-zinc-200 leading-relaxed font-medium"
              >
                {paragraph}
              </p>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-zinc-900/80 flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className={getSemanticButtonClass(
              "secondary",
              "inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-colors"
            )}
          >
            <Printer size={14} /> Print Copy
          </button>
          <button
            type="button"
            onClick={onClose}
            className={getSemanticButtonClass(
              "primary",
              "px-5 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors"
            )}
          >
            Close
          </button>
        </div>
      </div>
    </div>,
    document.querySelector("[data-theme-surface]") ?? document.body
  );
}
