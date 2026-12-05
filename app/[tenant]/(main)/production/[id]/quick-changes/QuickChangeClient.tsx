"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Clock,
  Download,
  Plus,
  Printer,
  Save,
  Trash2,
  UserCheck,
  Users,
} from "lucide-react";
import {
  QUICK_CHANGE_WINGS,
  buildQuickChangeReport,
  exportQuickChangeTrackCsv,
  formatTurnaroundDuration,
  type ProductionQuickChangeConfig,
  type QuickChangeCastInput,
  type QuickChangeReportEntry,
  type QuickChangeSceneInput,
  type QuickChangeWingLocation,
} from "@/app/lib/quick-change-helpers";
import {
  addManualQuickChangeAction,
  deleteManualQuickChangeAction,
  saveQuickChangeOverrideAction,
} from "@/app/actions/show-week";

interface QuickChangeClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  scenes: QuickChangeSceneInput[];
  cast: QuickChangeCastInput[];
  avgDurationBySceneId: Record<number, number>;
  initialConfig: ProductionQuickChangeConfig;
}

type FilterMode = "all" | "under_threshold" | "unassigned" | "conflicts";

export default function QuickChangeClient({
  tenant,
  productionId,
  productionTitle,
  scenes,
  cast,
  avgDurationBySceneId,
  initialConfig,
}: QuickChangeClientProps) {
  const [config, setConfig] = useState<ProductionQuickChangeConfig>(initialConfig);
  const [thresholdSec, setThresholdSec] = useState<60 | 90 | 120>(90);
  const [filterMode, setFilterMode] = useState<FilterMode>("all");
  const [dresserFilter, setDresserFilter] = useState<string>("all");
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Local draft edits per transitionKey
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        wingLocation: QuickChangeWingLocation;
        assignedDresser: string;
        turnaroundOverrideSec: string;
      }
    >
  >({});

  // Manual quick-change form
  const [showAddForm, setShowAddForm] = useState(false);
  const [newPersonId, setNewPersonId] = useState<string>(
    cast[0] ? String(cast[0].personId) : ""
  );
  const [newFromSceneId, setNewFromSceneId] = useState<string>(
    scenes[0] ? String(scenes[0].id) : ""
  );
  const [newToSceneId, setNewToSceneId] = useState<string>(
    scenes[1] ? String(scenes[1].id) : scenes[0] ? String(scenes[0].id) : ""
  );
  const [newFromCostume, setNewFromCostume] = useState("");
  const [newToCostume, setNewToCostume] = useState("");
  const [newWing, setNewWing] = useState<QuickChangeWingLocation>("SL");
  const [newDresser, setNewDresser] = useState("");
  const [newOverrideSec, setNewOverrideSec] = useState("");
  const [newNotes, setNewNotes] = useState("");

  const report = useMemo(
    () =>
      buildQuickChangeReport({
        scenes,
        cast,
        avgDurationBySceneId,
        config,
        thresholdSec,
      }),
    [scenes, cast, avgDurationBySceneId, config, thresholdSec]
  );

  const visibleEntries = useMemo(() => {
    return report.entries.filter((entry) => {
      if (filterMode === "under_threshold" && entry.estimatedSec > thresholdSec) {
        return false;
      }
      if (filterMode === "unassigned" && entry.assignedDresser.trim()) {
        return false;
      }
      if (filterMode === "conflicts" && !entry.dresserConflict) {
        return false;
      }
      if (
        dresserFilter !== "all" &&
        entry.assignedDresser.trim().toLowerCase() !== dresserFilter.toLowerCase()
      ) {
        return false;
      }
      return true;
    });
  }, [report.entries, filterMode, dresserFilter, thresholdSec]);

  const getDraft = (entry: QuickChangeReportEntry) => {
    return (
      drafts[entry.key] ?? {
        wingLocation: entry.wingLocation,
        assignedDresser: entry.assignedDresser,
        turnaroundOverrideSec: entry.isOverrideSec ? String(entry.estimatedSec) : "",
      }
    );
  };

  const updateDraft = (
    entry: QuickChangeReportEntry,
    patch: Partial<{
      wingLocation: QuickChangeWingLocation;
      assignedDresser: string;
      turnaroundOverrideSec: string;
    }>
  ) => {
    const cur = getDraft(entry);
    setDrafts((prev) => ({
      ...prev,
      [entry.key]: { ...cur, ...patch },
    }));
  };

  const handleSaveRow = async (entry: QuickChangeReportEntry) => {
    const draft = getDraft(entry);
    const parsedSec = draft.turnaroundOverrideSec.trim()
      ? Number(draft.turnaroundOverrideSec.trim())
      : null;
    setSavingKey(entry.key);
    setErrorMsg(null);
    try {
      const res = await saveQuickChangeOverrideAction({
        tenant,
        productionId,
        transitionKey: entry.key,
        wingLocation: draft.wingLocation,
        assignedDresser: draft.assignedDresser.trim(),
        turnaroundOverrideSec:
          parsedSec !== null && Number.isFinite(parsedSec) && parsedSec >= 0
            ? Math.round(parsedSec)
            : null,
      });
      if (!res.success || !res.config) {
        setErrorMsg(res.error || "Failed to save dresser assignment.");
        return;
      }
      setConfig(res.config);
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[entry.key];
        return next;
      });
    } finally {
      setSavingKey(null);
    }
  };

  const handleAddManual = async (event: React.FormEvent) => {
    event.preventDefault();
    const pid = Number(newPersonId);
    const fromId = Number(newFromSceneId);
    const toId = Number(newToSceneId);
    const actor = cast.find((c) => c.personId === pid);
    if (!actor || !Number.isInteger(fromId) || !Number.isInteger(toId)) return;

    const parsedSec = newOverrideSec.trim() ? Number(newOverrideSec.trim()) : null;
    setSavingKey("manual_add");
    setErrorMsg(null);
    try {
      const res = await addManualQuickChangeAction({
        tenant,
        productionId,
        personId: pid,
        actorName: actor.name,
        fromSceneId: fromId,
        toSceneId: toId,
        fromCostume: newFromCostume.trim() || "Current Look",
        toCostume: newToCostume.trim() || "Next Look",
        wingLocation: newWing,
        assignedDresser: newDresser.trim(),
        turnaroundOverrideSec:
          parsedSec !== null && Number.isFinite(parsedSec) && parsedSec >= 0
            ? Math.round(parsedSec)
            : null,
        notes: newNotes.trim(),
      });
      if (!res.success || !res.config) {
        setErrorMsg(res.error || "Failed to log quick-change.");
        return;
      }
      setConfig(res.config);
      setNewFromCostume("");
      setNewToCostume("");
      setNewDresser("");
      setNewOverrideSec("");
      setNewNotes("");
      setShowAddForm(false);
    } finally {
      setSavingKey(null);
    }
  };

  const handleDeleteManual = async (entryId: string) => {
    setSavingKey(entryId);
    setErrorMsg(null);
    try {
      const res = await deleteManualQuickChangeAction({
        tenant,
        productionId,
        entryId,
      });
      if (!res.success || !res.config) {
        setErrorMsg(res.error || "Failed to delete quick-change.");
        return;
      }
      setConfig(res.config);
    } finally {
      setSavingKey(null);
    }
  };

  const handleExportCsv = () => {
    const csv = exportQuickChangeTrackCsv(report);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `quick-change-dresser-track-${productionId}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-20 print:bg-white print:text-black">
      <div className="max-w-6xl mx-auto space-y-5">
        {/* Header */}
        <header className="bg-zinc-900/90 border border-white/10 rounded-3xl p-5 sm:p-6 shadow-xl space-y-4 print:border-zinc-300 print:bg-white print:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-400">
              <Link
                href={`/${tenant}/production/${productionId}/costumes`}
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <ArrowLeft size={14} />
                Wardrobe
              </Link>
              <span className="text-zinc-700">•</span>
              <span className="text-zinc-300">{productionTitle}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm((prev) => !prev)}
                disabled={cast.length === 0 || scenes.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black uppercase tracking-wider text-zinc-950 transition-colors disabled:opacity-40"
              >
                <Plus size={13} />
                Log Quick-Change
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                disabled={report.entries.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 transition-colors disabled:opacity-40"
              >
                <Download size={13} />
                Export CSV
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 transition-colors"
              >
                <Printer size={13} />
                Print Dresser Track
              </button>
            </div>
          </div>

          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Timed Quick-Change &amp; Dresser Track Calculator
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 print:text-zinc-600 mt-1">
              Scans consecutive scenes, historical run timings, and costume plots to flag tight turnarounds and prevent dresser double-booking.
            </p>
          </div>

          {/* Threshold Toggle & Filter Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 print:hidden">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                Tight Threshold:
              </span>
              <div className="inline-flex p-0.5 rounded-xl bg-zinc-950 border border-white/10">
                {([60, 90, 120] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setThresholdSec(sec)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black transition-colors ${
                      thresholdSec === sec
                        ? "bg-amber-500 text-zinc-950"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex p-0.5 rounded-xl bg-zinc-950 border border-white/10">
                {(
                  [
                    { key: "all", label: "All" },
                    { key: "under_threshold", label: `≤ ${thresholdSec}s` },
                    { key: "unassigned", label: "Unassigned" },
                    { key: "conflicts", label: "Conflicts" },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    onClick={() => setFilterMode(f.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase tracking-wider transition-colors ${
                      filterMode === f.key
                        ? "bg-white text-zinc-950"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <select
                value={dresserFilter}
                onChange={(e) => setDresserFilter(e.target.value)}
                aria-label="Filter by dresser"
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-1.5 text-xs font-semibold text-white"
              >
                <option value="all">All Dressers ({report.dressers.length})</option>
                {report.dressers.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </header>

        {/* Alert Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 print:hidden">
          <div className="rounded-2xl bg-rose-950/35 border border-rose-500/30 p-4">
            <div className="flex items-center justify-between text-xs text-rose-300">
              <span className="font-bold uppercase tracking-wider">Critical (&lt; 60s)</span>
              <Clock size={14} />
            </div>
            <p className="text-2xl font-black text-rose-200 mt-1">
              {report.summary.criticalCount}
            </p>
          </div>

          <div className="rounded-2xl bg-amber-950/35 border border-amber-500/30 p-4">
            <div className="flex items-center justify-between text-xs text-amber-300">
              <span className="font-bold uppercase tracking-wider">
                Tight (≤ {thresholdSec}s)
              </span>
              <Clock size={14} />
            </div>
            <p className="text-2xl font-black text-amber-200 mt-1">
              {report.summary.tightCount}
            </p>
          </div>

          <div className="rounded-2xl bg-zinc-900/80 border border-white/10 p-4">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="font-bold uppercase tracking-wider">Unassigned Dressers</span>
              <UserCheck size={14} />
            </div>
            <p className="text-2xl font-black text-white mt-1">
              {report.summary.unassignedCount}
            </p>
          </div>

          <div className="rounded-2xl bg-red-950/35 border border-red-500/35 p-4">
            <div className="flex items-center justify-between text-xs text-red-300">
              <span className="font-bold uppercase tracking-wider">Dresser Conflicts</span>
              <AlertTriangle size={14} />
            </div>
            <p className="text-2xl font-black text-red-200 mt-1">
              {report.summary.dresserConflictCount}
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="rounded-2xl bg-red-500/15 border border-red-500/35 px-4 py-3 text-xs text-red-200 print:hidden">
            {errorMsg}
          </div>
        )}

        {/* Log Manual Quick-Change Form */}
        {showAddForm && (
          <form
            onSubmit={handleAddManual}
            className="bg-zinc-900 border border-amber-500/30 rounded-3xl p-5 space-y-4 print:hidden"
          >
            <h2 className="text-xs font-black uppercase tracking-widest text-amber-300">
              Log Manual Quick-Change
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <select
                value={newPersonId}
                onChange={(e) => setNewPersonId(e.target.value)}
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              >
                {cast.map((c) => (
                  <option key={c.personId} value={String(c.personId)}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={newFromSceneId}
                onChange={(e) => setNewFromSceneId(e.target.value)}
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              >
                {scenes.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    From: {s.act ? `${s.act} — ${s.sceneName}` : s.sceneName}
                  </option>
                ))}
              </select>

              <select
                value={newToSceneId}
                onChange={(e) => setNewToSceneId(e.target.value)}
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              >
                {scenes.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    To: {s.act ? `${s.act} — ${s.sceneName}` : s.sceneName}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={newFromCostume}
                onChange={(e) => setNewFromCostume(e.target.value)}
                placeholder="From Costume (e.g. Peasant Dress)"
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                value={newToCostume}
                onChange={(e) => setNewToCostume(e.target.value)}
                placeholder="To Costume (e.g. Ballgown)"
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              />
              <select
                value={newWing}
                onChange={(e) => setNewWing(e.target.value as QuickChangeWingLocation)}
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              >
                {QUICK_CHANGE_WINGS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newDresser}
                onChange={(e) => setNewDresser(e.target.value)}
                placeholder="Assigned Dresser"
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="number"
                min={0}
                max={3600}
                value={newOverrideSec}
                onChange={(e) => setNewOverrideSec(e.target.value)}
                placeholder="Override turnaround sec (optional)"
                className="rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                placeholder="Notes (e.g. Velcro tearaway + wig swap)"
                className="sm:col-span-2 rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingKey === "manual_add"}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black uppercase tracking-wider text-zinc-950 disabled:opacity-40"
              >
                Save Quick-Change
              </button>
            </div>
          </form>
        )}

        {/* Chronological Quick-Change Track */}
        <section className="bg-zinc-900/80 border border-white/10 rounded-3xl overflow-hidden print:border-zinc-300 print:bg-white">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between print:border-zinc-300">
            <h2 className="text-xs font-black uppercase tracking-widest text-zinc-300 print:text-black flex items-center gap-2">
              <Users size={14} />
              Chronological Quick-Change Track ({visibleEntries.length})
            </h2>
          </div>

          {visibleEntries.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-400">
              No quick-changes match this filter. Click <strong>Log Quick-Change</strong> to add one manually.
            </div>
          ) : (
            <div className="divide-y divide-white/5 print:divide-zinc-200">
              {visibleEntries.map((entry) => {
                const draft = getDraft(entry);
                const isDirty = Boolean(drafts[entry.key]);
                const sevBadge =
                  entry.severity === "critical"
                    ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                    : entry.severity === "tight"
                    ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                    : "bg-emerald-500/15 border-emerald-400/40 text-emerald-200";

                return (
                  <div
                    key={entry.key}
                    className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-white/[0.02]"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm sm:text-base font-black text-white print:text-black">
                          {entry.actorName}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-lg border text-[10px] font-black uppercase tracking-wider ${sevBadge} print:border-zinc-400 print:text-black`}
                        >
                          {formatTurnaroundDuration(entry.estimatedSec)} • {entry.severity}
                        </span>
                        {entry.dresserConflict && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-red-500/20 border border-red-400/50 text-[10px] font-black text-red-200 print:text-black">
                            <AlertTriangle size={10} />
                            Dresser Conflict ({entry.dresserConflictWith.join(", ")})
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-zinc-300 print:text-zinc-800 flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold">{entry.fromSceneLabel}</span>
                        <ArrowRight size={12} className="text-zinc-500" />
                        <span className="font-semibold">{entry.toSceneLabel}</span>
                      </p>

                      <p className="text-xs text-zinc-400 print:text-zinc-700">
                        {entry.fromCostume} → <strong className="text-zinc-200 print:text-black">{entry.toCostume}</strong>
                        {entry.notes ? ` • ${entry.notes}` : ""}
                      </p>
                    </div>

                    {/* Inline Wing / Dresser / Sec Override controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
                      <select
                        value={draft.wingLocation}
                        onChange={(e) =>
                          updateDraft(entry, {
                            wingLocation: e.target.value as QuickChangeWingLocation,
                          })
                        }
                        aria-label={`Wing location for ${entry.actorName}`}
                        className="rounded-xl bg-zinc-950 border border-white/15 px-2.5 py-1.5 text-xs text-white"
                      >
                        {QUICK_CHANGE_WINGS.map((w) => (
                          <option key={w} value={w}>
                            {w}
                          </option>
                        ))}
                      </select>

                      <input
                        type="text"
                        value={draft.assignedDresser}
                        onChange={(e) =>
                          updateDraft(entry, { assignedDresser: e.target.value })
                        }
                        placeholder="Assign dresser..."
                        aria-label={`Assigned dresser for ${entry.actorName}`}
                        className="w-36 rounded-xl bg-zinc-950 border border-white/15 px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
                      />

                      <input
                        type="number"
                        min={0}
                        max={3600}
                        value={draft.turnaroundOverrideSec}
                        onChange={(e) =>
                          updateDraft(entry, { turnaroundOverrideSec: e.target.value })
                        }
                        placeholder={`${entry.estimatedSec}s`}
                        title="Override turnaround seconds"
                        className="w-20 rounded-xl bg-zinc-950 border border-white/15 px-2.5 py-1.5 text-xs font-mono text-white placeholder:text-zinc-500"
                      />

                      <button
                        type="button"
                        disabled={!isDirty || savingKey === entry.key}
                        onClick={() => handleSaveRow(entry)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black uppercase tracking-wider disabled:opacity-30"
                      >
                        <Save size={12} />
                        Save
                      </button>

                      {entry.source === "manual" && (
                        <button
                          type="button"
                          disabled={savingKey === entry.key}
                          onClick={() => handleDeleteManual(entry.key)}
                          aria-label={`Delete quick-change for ${entry.actorName}`}
                          className="p-1.5 rounded-xl text-zinc-500 hover:text-red-300 hover:bg-red-500/10"
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>

                    {/* Print-only summary */}
                    <div className="hidden print:block text-xs text-right">
                      <p>
                        <strong>Wing:</strong> {entry.wingLocation}
                      </p>
                      <p>
                        <strong>Dresser:</strong> {entry.assignedDresser || "Unassigned"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
