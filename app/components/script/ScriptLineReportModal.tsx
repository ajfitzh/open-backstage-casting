"use client";

import React, { useState } from "react";
import { Flag, Loader2, X } from "lucide-react";
import {
  SCRIPT_LINE_ISSUE_LABELS,
  SCRIPT_LINE_ISSUE_TYPES,
  type ScriptLineIssueType,
} from "@/app/lib/script-line-report-validation";

export interface ScriptLineReportTarget {
  sceneId: string;
  sceneName: string;
  lineId: string;
  lineSnippet: string;
}

interface ScriptLineReportModalProps {
  tenant: string;
  productionId?: number;
  scriptSlug: string;
  showTitle: string;
  target: ScriptLineReportTarget;
  onSubmitted: () => void;
  onClose: () => void;
}

export default function ScriptLineReportModal({
  tenant,
  productionId,
  scriptSlug,
  showTitle,
  target,
  onSubmitted,
  onClose,
}: ScriptLineReportModalProps) {
  const [issueType, setIssueType] = useState<ScriptLineIssueType>("typo");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/scripts/report-line", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenant,
          productionId: productionId && productionId > 0 ? productionId : null,
          scriptSlug,
          showTitle,
          sceneId: target.sceneId,
          sceneName: target.sceneName,
          lineId: target.lineId,
          lineSnippet: target.lineSnippet.slice(0, 1000),
          issueType,
          note: note.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not submit report.");
      }
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not submit report.");
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="report-line-title"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-2xl dark:border-white/10 dark:bg-zinc-900 dark:text-white"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              <Flag size={13} /> Flag Script Line
            </div>
            <h2 id="report-line-title" className="mt-0.5 text-base font-bold">
              {showTitle}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-zinc-400">
              {target.sceneName} · <span className="font-mono">{target.lineId}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close report dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-white/10 dark:hover:text-white"
          >
            <X size={16} />
          </button>
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs italic text-slate-700 line-clamp-3 dark:border-white/10 dark:bg-zinc-950 dark:text-zinc-300">
          {target.lineSnippet}
        </div>

        <div className="space-y-1.5">
          <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
            Issue type
          </span>
          <div className="flex flex-wrap gap-1.5">
            {SCRIPT_LINE_ISSUE_TYPES.map((type) => {
              const selected = issueType === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setIssueType(type)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    selected
                      ? "border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                      : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                  }`}
                >
                  {SCRIPT_LINE_ISSUE_LABELS[type]}
                </button>
              );
            })}
          </div>
        </div>

        <label className="block space-y-1">
          <span className="text-xs font-semibold text-slate-700 dark:text-zinc-300">
            Optional note
          </span>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={1000}
            placeholder="What's wrong with this line?"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-white/10 dark:bg-zinc-950 dark:text-white dark:placeholder:text-zinc-500"
          />
        </label>

        {error && (
          <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-60"
          >
            {submitting && <Loader2 size={13} className="animate-spin" />}
            Submit Report
          </button>
        </div>
      </form>
    </div>
  );
}
