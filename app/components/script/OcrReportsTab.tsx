"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardCopy,
  Flag,
  Loader2,
  RotateCcw,
  XCircle,
} from "lucide-react";
import {
  SCRIPT_LINE_ISSUE_LABELS,
  formatOpenReportsAsMarkdown,
  type ScriptLineIssueType,
  type ScriptLineReportStatus,
} from "@/app/lib/script-line-report-validation";

export interface ScriptLineReportItem {
  id: number;
  scriptSlug: string;
  showTitle: string;
  sceneId: string | null;
  sceneName: string | null;
  lineId: string;
  lineSnippet: string;
  reporterEmail: string | null;
  reporterRole: string | null;
  issueType: ScriptLineIssueType;
  note: string | null;
  status: ScriptLineReportStatus;
  createdAt: string;
}

const ISSUE_BADGE_CLASSES: Record<ScriptLineIssueType, string> = {
  typo: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200",
  wrong_speaker:
    "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-500/30 dark:bg-rose-500/15 dark:text-rose-200",
  missing_line:
    "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-200",
  formatting:
    "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200",
  other:
    "border-slate-200 bg-slate-50 text-slate-700 dark:border-white/15 dark:bg-white/5 dark:text-zinc-300",
};

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function OcrReportsTab({ tenant }: { tenant: string }) {
  const [filter, setFilter] = useState<"open" | "resolved" | "dismissed" | "all">("open");
  const [reports, setReports] = useState<ScriptLineReportItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3000);
  }, []);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/scripts/report-line?tenant=${encodeURIComponent(tenant)}&status=${filter}&limit=200`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Unable to load OCR reports.");
      }
      setReports(Array.isArray(data.reports) ? data.reports : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load OCR reports.");
    } finally {
      setLoading(false);
    }
  }, [tenant, filter]);

  useEffect(() => {
    let active = true;
    fetch(
      `/api/scripts/report-line?tenant=${encodeURIComponent(tenant)}&status=${filter}&limit=200`,
      { cache: "no-store" }
    )
      .then((res) => res.json().catch(() => ({})).then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (!ok || !data.ok) {
          throw new Error(data.error || "Unable to load OCR reports.");
        }
        setReports(Array.isArray(data.reports) ? data.reports : []);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Unable to load OCR reports.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [tenant, filter]);

  async function handleStatusUpdate(id: number, nextStatus: ScriptLineReportStatus) {
    setBusyId(id);
    setError(null);
    try {
      const res = await fetch("/api/scripts/report-line", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenant, id, status: nextStatus }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Could not update report status.");
      }
      showToast(`Report #${id} marked ${nextStatus}.`);
      await loadReports();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update report status.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCopyMarkdown() {
    const { markdown, count } = formatOpenReportsAsMarkdown(tenant, reports);
    if (count === 0) {
      showToast("No open reports to copy.");
      return;
    }
    try {
      await navigator.clipboard.writeText(markdown);
      showToast(`Copied ${count} open report${count === 1 ? "" : "s"} as Markdown`);
    } catch {
      setError("Clipboard permission denied — unable to copy Markdown.");
    }
  }

  const openCount = reports.filter((r) => r.status === "open").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-white p-1 dark:border-white/10 dark:bg-zinc-900/50">
          {(["open", "resolved", "dismissed", "all"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                if (filter !== tab) {
                  setLoading(true);
                  setError(null);
                  setFilter(tab);
                }
              }}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                filter === tab
                  ? "bg-slate-900 text-white dark:bg-white dark:text-zinc-900"
                  : "text-slate-600 hover:bg-slate-100 dark:text-zinc-300 dark:hover:bg-white/5"
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={handleCopyMarkdown}
          disabled={openCount === 0}
          className="inline-flex items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-500/30 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
        >
          <ClipboardCopy size={14} />
          Copy open reports as Markdown ({openCount})
        </button>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
        >
          <CheckCircle2 size={14} />
          <span>{toast}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200">
          <AlertCircle size={14} />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-3xl border border-slate-200 bg-white p-10 text-sm text-slate-500 dark:border-white/5 dark:bg-zinc-900/40 dark:text-zinc-400">
          <Loader2 size={16} className="animate-spin" /> Loading reports...
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-300 bg-white/70 p-10 text-center dark:border-white/10 dark:bg-zinc-900/30">
          <Flag className="mx-auto text-slate-400" size={24} />
          <p className="mt-2 text-sm font-semibold">No {filter === "all" ? "" : `${filter} `}OCR reports</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Flagged lines from the Script Reader will show up here automatically.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {reports.map((report) => {
            const isBusy = busyId === report.id;
            const badgeClass =
              ISSUE_BADGE_CLASSES[report.issueType] || ISSUE_BADGE_CLASSES.other;
            const issueLabel =
              SCRIPT_LINE_ISSUE_LABELS[report.issueType] || report.issueType;

            return (
              <div
                key={report.id}
                className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-zinc-900/50"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold">{report.showTitle}</span>
                      <span className="font-mono text-[11px] text-slate-400 dark:text-zinc-500">
                        {report.scriptSlug}
                      </span>
                      <span
                        className={`rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${badgeClass}`}
                      >
                        {issueLabel}
                      </span>
                      {filter === "all" && (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold capitalize text-slate-600 dark:bg-white/10 dark:text-zinc-300">
                          {report.status}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                      {report.sceneName || "Unknown Scene"} ·{" "}
                      <span className="font-mono">{report.lineId}</span> · #{report.id} ·{" "}
                      {formatShortDate(report.createdAt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {report.status === "open" ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusUpdate(report.id, "resolved")}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                        >
                          <CheckCircle2 size={13} /> Resolve
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStatusUpdate(report.id, "dismissed")}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:text-zinc-300 dark:hover:bg-white/5"
                        >
                          <XCircle size={13} /> Dismiss
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleStatusUpdate(report.id, "open")}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:text-zinc-200 dark:hover:bg-white/5"
                      >
                        <RotateCcw size={13} /> Reopen
                      </button>
                    )}
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-xs italic text-slate-700 dark:border-white/5 dark:bg-zinc-950/70 dark:text-zinc-300">
                  &ldquo;{report.lineSnippet}&rdquo;
                </div>

                {report.note && (
                  <p className="text-xs text-slate-600 dark:text-zinc-400">
                    <span className="font-semibold text-slate-700 dark:text-zinc-300">Note:</span>{" "}
                    {report.note}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
