"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Clock,
  Loader2,
  Upload,
} from "lucide-react";
import type { ScriptScanJobStatus } from "@/app/lib/script-scan-queue-validation";

interface ScanJobItem {
  id: number;
  showTitle: string;
  sourceType: "pdf" | "images";
  sourceObjectKeys: string[];
  status: ScriptScanJobStatus;
  resultScriptSlug: string | null;
  editionLabel: string | null;
  contentHash: string | null;
  duplicateOfSlug: string | null;
  qualityScore: number | null;
  errorMessage: string | null;
  submittedByEmail: string | null;
  createdAt: string;
}

const STATUS_META: Record<
  ScriptScanJobStatus,
  { label: string; className: string }
> = {
  queued: {
    label: "Queued",
    className:
      "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200",
  },
  processing: {
    label: "Processing on Mac",
    className:
      "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-500/30 dark:bg-sky-500/15 dark:text-sky-200",
  },
  ready: {
    label: "Ready",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-200",
  },
  failed: {
    label: "Failed",
    className:
      "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/15 dark:text-red-200",
  },
};

export default function ScanUploadTab({ tenant }: { tenant: string }) {
  const [showTitle, setShowTitle] = useState("");
  const [editionLabel, setEditionLabel] = useState("");
  const [permissionsConfirmed, setPermissionsConfirmed] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const [jobs, setJobs] = useState<ScanJobItem[]>([]);
  const [loadingJobs, setLoadingJobs] = useState(true);

  const loadJobs = useCallback(async () => {
    setLoadingJobs(true);
    try {
      const res = await fetch(
        `/api/scripts/scan-queue?tenant=${encodeURIComponent(tenant)}&status=all`,
        { cache: "no-store" }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.jobs)) {
        setJobs(data.jobs);
      }
    } finally {
      setLoadingJobs(false);
    }
  }, [tenant]);

  useEffect(() => {
    let active = true;
    fetch(`/api/scripts/scan-queue?tenant=${encodeURIComponent(tenant)}&status=all`, {
      cache: "no-store",
    })
      .then((res) => res.json().catch(() => ({})).then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        if (ok && Array.isArray(data.jobs)) {
          setJobs(data.jobs);
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingJobs(false);
      });
    return () => {
      active = false;
    };
  }, [tenant]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (!showTitle.trim()) {
      setFeedback({ kind: "err", text: "Enter a show title." });
      return;
    }
    if (!permissionsConfirmed) {
      setFeedback({
        kind: "err",
        text: "Please confirm you have permission/licensing to scan and process this script.",
      });
      return;
    }
    if (files.length === 0) {
      setFeedback({ kind: "err", text: "Choose a PDF or snap one or more page photos." });
      return;
    }

    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("tenant", tenant);
      form.append("showTitle", showTitle.trim());
      if (editionLabel.trim()) {
        form.append("editionLabel", editionLabel.trim());
      }
      form.append("permissionsConfirmed", "true");
      for (const file of files) {
        form.append("files", file);
      }

      const res = await fetch("/api/scripts/scan-queue", {
        method: "POST",
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Upload failed.");
      }

      setFeedback({
        kind: "ok",
        text: `Queued "${showTitle.trim()}" (#${data.id}) for local Mac processing.`,
      });
      setShowTitle("");
      setEditionLabel("");
      setPermissionsConfirmed(false);
      setFiles([]);
      await loadJobs();
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Upload failed.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-zinc-900/50"
      >
        <div>
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
            <Camera size={14} /> Beta Queue
          </div>
          <h2 className="mt-1 text-lg font-bold tracking-tight">
            Scan / Upload Script (Beta)
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-zinc-400">
            Upload a script PDF or snap page photos on your phone. Your local M4 Pro MacBook worker processes queued jobs with Vision OCR + Ollama.
          </p>
        </div>

        <label className="block space-y-1">
          <span className="text-sm font-medium">Show title</span>
          <input
            type="text"
            required
            value={showTitle}
            onChange={(e) => setShowTitle(e.target.value)}
            placeholder="e.g., Our Town"
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium">
            Edition / Version <span className="font-normal text-slate-400 dark:text-zinc-500">(optional)</span>
          </span>
          <input
            type="text"
            value={editionLabel}
            onChange={(e) => setEditionLabel(e.target.value)}
            placeholder="e.g. MTI JR. 2025"
            maxLength={120}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
          />
        </label>

        <label className="block space-y-1">
          <span className="text-sm font-medium">Script PDF or page photos</span>
          <input
            type="file"
            accept="application/pdf,image/*"
            multiple
            capture="environment"
            onChange={(e) => setFiles(Array.from(e.target.files || []))}
            className="block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-sm dark:border-white/15 dark:bg-zinc-950"
          />
          {files.length > 0 && (
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {files.length} file{files.length === 1 ? "" : "s"} selected
            </p>
          )}
        </label>

        <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-700 dark:border-white/10 dark:bg-zinc-950/60 dark:text-zinc-300">
          <input
            type="checkbox"
            checked={permissionsConfirmed}
            onChange={(e) => setPermissionsConfirmed(e.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300"
          />
          <span>
            I confirm I have permission/licensing to scan and process this script.
          </span>
        </label>

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs ${
              feedback.kind === "ok"
                ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
                : "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
            }`}
          >
            {feedback.kind === "ok" ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            <span>{feedback.text}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {submitting ? <Loader2 size={15} className="animate-spin" /> : <Upload size={15} />}
            Queue for Processing
          </button>
        </div>
      </form>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400">
            Submitted Jobs
          </h3>
          <button
            type="button"
            onClick={() => void loadJobs()}
            className="text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
          >
            Refresh
          </button>
        </div>

        {loadingJobs ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-8 text-xs text-slate-500 dark:border-white/5 dark:bg-zinc-900/40 dark:text-zinc-400">
            <Loader2 size={14} className="animate-spin" /> Loading queue...
          </div>
        ) : jobs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-8 text-center text-xs text-slate-500 dark:border-white/10 dark:bg-zinc-900/30 dark:text-zinc-400">
            <Clock className="mx-auto mb-2 text-slate-400" size={20} />
            No scan jobs queued yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {jobs.map((job) => {
              const meta = STATUS_META[job.status] || STATUS_META.queued;
              return (
                <div
                  key={job.id}
                  className="flex flex-col gap-1.5 rounded-2xl border border-slate-200 bg-white p-4 dark:border-white/10 dark:bg-zinc-900/50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold">{job.showTitle}</span>
                      {job.editionLabel && (
                        <span className="inline-flex items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:border-white/10 dark:bg-white/10 dark:text-zinc-300">
                          {job.editionLabel}
                        </span>
                      )}
                      {job.duplicateOfSlug && (
                        <span
                          title={`Duplicate of existing script: ${job.duplicateOfSlug}`}
                          className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/15 dark:text-amber-200"
                        >
                          Duplicate of {job.duplicateOfSlug}
                        </span>
                      )}
                      <span className="text-[11px] text-slate-500 dark:text-zinc-400">
                        #{job.id} · {job.sourceType} ({job.sourceObjectKeys?.length ?? 0} file
                        {(job.sourceObjectKeys?.length ?? 0) === 1 ? "" : "s"})
                      </span>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.className}`}
                    >
                      {job.status === "processing" && <Loader2 size={11} className="animate-spin" />}
                      {meta.label}
                      {job.qualityScore !== null && job.status === "ready" && (
                        <span>· {job.qualityScore}%</span>
                      )}
                    </span>
                  </div>
                  {job.resultScriptSlug && (
                    <p className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                      slug: {job.resultScriptSlug}
                    </p>
                  )}
                  {job.errorMessage && !/^duplicateOfSlug=/i.test(job.errorMessage) && (
                    <p className="text-xs text-red-600 dark:text-red-400">{job.errorMessage}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
