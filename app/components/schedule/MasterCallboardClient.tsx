"use client";

import React, { useState } from "react";
import {
  Calendar,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Upload,
} from "lucide-react";
import type {
  MasterCallboardConfig,
  ParsedRehearsalRow,
} from "@/app/lib/rehearsal-sheet-importer";

interface ProductionOption {
  id: number;
  title: string;
}

interface PreviewSummary {
  totalParsedRows: number;
  importableCount: number;
  skippedWeekDividers: number;
  skippedEmptyRows: number;
  holidayCount: number;
  detectedShows: string[];
}

interface MasterCallboardClientProps {
  tenant: string;
  initialCallboard: MasterCallboardConfig | null;
  productions: ProductionOption[];
}

export default function MasterCallboardClient({
  tenant,
  initialCallboard,
  productions,
}: MasterCallboardClientProps) {
  const [label, setLabel] = useState(initialCallboard?.label || "Master Rehearsal Schedule");
  const [url, setUrl] = useState(initialCallboard?.url || "");
  const [notes, setNotes] = useState(initialCallboard?.notes || "");
  const [savedUrl, setSavedUrl] = useState(initialCallboard?.url || "");
  const [savingLink, setSavingLink] = useState(false);

  const [sheetUrl, setSheetUrl] = useState(initialCallboard?.url || "");
  const [csvText, setCsvText] = useState("");
  const [defaultStartTime, setDefaultStartTime] = useState("15:30");
  const [defaultEndTime, setDefaultEndTime] = useState("18:00");
  const [defaultProductionId, setDefaultProductionId] = useState<number>(productions[0]?.id ?? 0);
  const [showMap, setShowMap] = useState<Record<string, number | null>>({});
  const [preview, setPreview] = useState<{ summary: PreviewSummary; rows: ParsedRehearsalRow[] } | null>(null);
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function handleSaveLink(e: React.FormEvent) {
    e.preventDefault();
    setSavingLink(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/schedule/callboard-link", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenant, label, url, notes }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not save callboard link.");
      setSavedUrl(data.callboard?.url || "");
      if (data.callboard?.url && !sheetUrl) setSheetUrl(data.callboard.url);
      setFeedback({
        kind: "ok",
        text: data.callboard ? "Saved Master Callboard link." : "Cleared Master Callboard link.",
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Could not save link.",
      });
    } finally {
      setSavingLink(false);
    }
  }

  async function handleFileChange(file: File | null) {
    if (!file) return;
    const text = await file.text();
    setCsvText(text);
    setPreview(null);
  }

  async function handlePreview() {
    setImporting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/schedule/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenant,
          csvText: csvText || undefined,
          googleSheetUrl: !csvText ? sheetUrl : undefined,
          dryRun: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Could not parse schedule.");
      const nextMap: Record<string, number | null> = {};
      for (const showName of data.summary?.detectedShows ?? []) {
        const matched = productions.find(
          (p) => p.title.toLowerCase().includes(showName.toLowerCase()) ||
            showName.toLowerCase().includes(p.title.toLowerCase())
        );
        nextMap[showName] = matched?.id ?? (defaultProductionId || null);
      }
      setShowMap(nextMap);
      setPreview({ summary: data.summary, rows: data.previewRows ?? [] });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Preview failed.",
      });
    } finally {
      setImporting(false);
    }
  }

  async function handleImport() {
    setImporting(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/schedule/import-csv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenant,
          csvText: csvText || undefined,
          googleSheetUrl: !csvText ? sheetUrl : undefined,
          dryRun: false,
          defaultStartTime,
          defaultEndTime,
          defaultProductionId: defaultProductionId || null,
          showToProductionId: showMap,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Import failed.");
      setFeedback({
        kind: "ok",
        text: `Imported ${data.insertedCount ?? 0} rehearsals (${data.skippedDuplicateCount ?? 0} duplicates skipped, ${data.skippedUnmappedCount ?? 0} unmapped skipped).`,
      });
    } catch (err) {
      setFeedback({
        kind: "err",
        text: err instanceof Error ? err.message : "Import failed.",
      });
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/5 dark:bg-zinc-900/50">
        <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
          <Calendar size={14} /> Director Callboard
        </div>
        <h1 className="mt-1 text-2xl font-bold tracking-tight">
          Master Schedule &amp; Google Sheet Importer
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
          Link your living Google Sheet or Doc callboard for cast/staff, and optionally import rehearsal dates straight into your productions.
        </p>
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm ${
            feedback.kind === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200"
              : "border-red-200 bg-red-50 text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200"
          }`}
        >
          {feedback.kind === "ok" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Link Google Drive / Sheet */}
      <form
        onSubmit={handleSaveLink}
        className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-zinc-900/50"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold">
            <Link2 size={16} /> Linked Master Schedule (Google Drive / Doc / Sheet)
          </h2>
          {savedUrl && (
            <a
              href={savedUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:underline dark:text-indigo-400"
            >
              Open <ExternalLink size={12} />
            </a>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-medium">Display Label</span>
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Google Sheet / Doc URL</span>
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
            />
          </label>
        </div>

        <label className="block text-sm">
          <span className="font-medium">Callboard Note (optional)</span>
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Check here first for X/Y day updates and building conflicts"
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
          />
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingLink}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500 disabled:opacity-60"
          >
            {savingLink && <Loader2 size={14} className="animate-spin" />}
            Save Callboard Link
          </button>
        </div>
      </form>

      {/* CSV / Google Sheet Importer */}
      <div className="space-y-4 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-zinc-900/50">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold">
            <FileSpreadsheet size={16} /> Import Rehearsals from Spreadsheet
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
            Supports columns: <strong>Day, Date, Show, Called, Material Covered, # (X/Y &amp; W1/W2 dividers), School Conflicts &amp; Notes</strong>.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm">
            <span className="font-medium">Public Google Sheet URL</span>
            <input
              value={sheetUrl}
              onChange={(e) => {
                setSheetUrl(e.target.value);
                setPreview(null);
              }}
              placeholder="https://docs.google.com/spreadsheets/d/..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Or Upload CSV Export</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
              className="mt-1 block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-1.5 text-sm dark:border-white/15 dark:bg-zinc-950"
            />
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block text-sm">
            <span className="font-medium">Default Start</span>
            <input
              type="time"
              value={defaultStartTime}
              onChange={(e) => setDefaultStartTime(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Default End</span>
            <input
              type="time"
              value={defaultEndTime}
              onChange={(e) => setDefaultEndTime(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Fallback Production</span>
            <select
              value={defaultProductionId}
              onChange={(e) => setDefaultProductionId(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-white/10 dark:bg-zinc-950"
            >
              <option value={0}>None (skip unmapped)</option>
              {productions.map((prod) => (
                <option key={prod.id} value={prod.id}>
                  {prod.title}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={importing || (!csvText && !sheetUrl.trim())}
            onClick={handlePreview}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-zinc-950"
          >
            {importing && <Loader2 size={14} className="animate-spin" />}
            Preview Parsed Rows
          </button>
          {preview && (
            <button
              type="button"
              disabled={importing || preview.summary.importableCount === 0}
              onClick={handleImport}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              <Upload size={14} /> Import {preview.summary.importableCount} Rehearsals
            </button>
          )}
        </div>

        {preview && (
          <div className="space-y-4 border-t border-slate-100 pt-4 dark:border-white/10">
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                {preview.summary.importableCount} importable
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 font-medium text-slate-600 dark:bg-white/10 dark:text-zinc-300">
                {preview.summary.skippedWeekDividers} week dividers skipped
              </span>
              <span className="rounded-full bg-amber-50 px-3 py-1 font-medium text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                {preview.summary.holidayCount} holidays skipped
              </span>
            </div>

            {preview.summary.detectedShows.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Map Detected Shows to Productions
                </p>
                <div className="grid gap-2 sm:grid-cols-2">
                  {preview.summary.detectedShows.map((showName) => (
                    <label
                      key={showName}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs dark:border-white/10"
                    >
                      <span className="font-semibold">{showName}</span>
                      <select
                        value={showMap[showName] ?? 0}
                        onChange={(e) => {
                          const nextVal = Number(e.target.value);
                          setShowMap((prev) => ({
                            ...prev,
                            [showName]: nextVal > 0 ? nextVal : null,
                          }));
                        }}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs dark:border-white/10 dark:bg-zinc-950"
                      >
                        <option value={0}>Skip</option>
                        {productions.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.title}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="max-h-72 overflow-auto rounded-xl border border-slate-200 dark:border-white/10">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 dark:bg-zinc-950">
                  <tr>
                    <th className="px-3 py-2">Date</th>
                    <th className="px-3 py-2">Show</th>
                    <th className="px-3 py-2">Called</th>
                    <th className="px-3 py-2">Material</th>
                    <th className="px-3 py-2">Cycle</th>
                    <th className="px-3 py-2">Conflicts / Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                  {preview.rows.map((row) => (
                    <tr key={row.rowNumber}>
                      <td className="whitespace-nowrap px-3 py-2 font-mono">{row.isoDate}</td>
                      <td className="px-3 py-2 font-medium">{row.show || "—"}</td>
                      <td className="px-3 py-2">{row.called || "—"}</td>
                      <td className="max-w-xs truncate px-3 py-2">{row.materialCovered || "—"}</td>
                      <td className="px-3 py-2">{row.cycleTag || "—"}</td>
                      <td className="px-3 py-2 text-amber-700 dark:text-amber-300">
                        {row.schoolConflicts || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
