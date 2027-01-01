"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import type { BackupScriptPdfMeta } from "@/db/schema/core";

interface BackupScriptPdfCardProps {
  tenant: string;
  productionId: number;
  isStaff: boolean;
}

export default function BackupScriptPdfCard({
  tenant,
  productionId,
  isStaff,
}: BackupScriptPdfCardProps) {
  const [backupPdf, setBackupPdf] = useState<BackupScriptPdfMeta | null>(null);
  const [externalUrl, setExternalUrl] = useState("");
  const [fileName, setFileName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const res = await fetch(
        `/api/productions/${productionId}/script/backup-pdf?tenant=${encodeURIComponent(tenant)}`,
        { cache: "no-store" }
      ).catch(() => null);
      if (!active || !res || !res.ok) return;
      const data = await res.json().catch(() => null);
      if (data?.backupPdf) setBackupPdf(data.backupPdf);
    })();
    return () => {
      active = false;
    };
  }, [tenant, productionId]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!file && !externalUrl.trim()) {
      setFeedback({ kind: "err", text: "Choose a PDF file or paste a Google Drive / PDF link." });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const form = new FormData();
      form.append("tenant", tenant);
      if (file) form.append("file", file);
      else form.append("externalUrl", externalUrl.trim());
      if (fileName.trim()) form.append("fileName", fileName.trim());

      const res = await fetch(`/api/productions/${productionId}/script/backup-pdf`, {
        method: "POST",
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save backup PDF.");
      setBackupPdf(data.backupPdf);
      setFile(null);
      setExternalUrl("");
      setFileName("");
      setFeedback({
        kind: "ok",
        text: "Backup PDF is now live for the entire cast on both web and iOS.",
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Upload failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleRemove() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/productions/${productionId}/script/backup-pdf?tenant=${encodeURIComponent(tenant)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Could not remove backup PDF.");
      }
      setBackupPdf(null);
      setFeedback({ kind: "ok", text: "Removed backup script PDF." });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Remove failed.",
      });
    } finally {
      setBusy(false);
    }
  }

  if (!isStaff && !backupPdf) return null;

  return (
    <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 rounded-3xl p-6 space-y-4 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400">
            Backup Script PDF
          </p>
          <h2 className="text-base font-bold text-slate-900 dark:text-white mt-0.5">
            Instant Cast Access (No Formatting Required)
          </h2>
          <p className="text-xs text-slate-600 dark:text-zinc-400 mt-1">
            Upload a raw PDF or paste a Drive link so the whole cast can read the script on the Script tab while interactive JSON processing runs.
          </p>
        </div>

        {backupPdf && (
          <div className="flex items-center gap-2">
            <a
              href={backupPdf.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <FileText size={14} /> Open PDF <ExternalLink size={12} />
            </a>
            {isStaff && (
              <button
                type="button"
                disabled={busy}
                onClick={handleRemove}
                aria-label="Remove backup PDF"
                className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-red-50 hover:text-red-600 dark:border-white/10 dark:hover:bg-red-500/10"
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        )}
      </div>

      {backupPdf && (
        <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
          Active backup: {backupPdf.fileName}
        </p>
      )}

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
            feedback.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
          }`}
        >
          {feedback.kind === "ok" ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {isStaff && (
        <form onSubmit={handleSave} className="space-y-3 border-t border-slate-100 pt-4 dark:border-white/10">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-xs">
              <span className="font-semibold flex items-center gap-1">
                <Upload size={12} /> Upload PDF File
              </span>
              <input
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2 text-xs dark:border-white/15 dark:bg-zinc-950"
              />
            </label>
            <label className="block text-xs">
              <span className="font-semibold flex items-center gap-1">
                <Link2 size={12} /> Or Paste PDF / Drive URL
              </span>
              <input
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://drive.google.com/file/d/..."
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-zinc-950"
              />
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <input
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              placeholder="Display title (optional)"
              className="flex-1 min-w-[180px] rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs dark:border-white/10 dark:bg-zinc-950"
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-white dark:text-zinc-900"
            >
              {busy && <Loader2 size={13} className="animate-spin" />}
              {backupPdf ? "Replace Backup PDF" : "Save Backup PDF"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
