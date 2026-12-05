"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Clock,
  Coffee,
  Copy,
  Download,
  Flag,
  Loader2,
  Play,
  SkipForward,
  Square,
  Timer,
  Trash2,
} from "lucide-react";
import {
  deleteRunTimingAction,
  finishRunTimingAction,
  logRunTimingSplitAction,
  startRunTimingAction,
} from "@/app/actions/show-week";
import type { ShowCallerSceneOption } from "@/app/lib/show-week-types";
import {
  computeSceneBaselineAverages,
  evaluateRunPace,
  formatDurationMmSs,
  formatPostShowTimingReportCsv,
  formatPostShowTimingReportText,
  formatSignedDeltaSec,
  resolveEntryDurationSec,
  type ProductionRunTimingDto,
  type RunTimingType,
} from "@/app/lib/run-of-show-helpers";

interface RunOfShowStopwatchPanelProps {
  tenant: string;
  productionId: number;
  scenes: ShowCallerSceneOption[];
  initialRuns: ProductionRunTimingDto[];
  nowMs: number;
}

export default function RunOfShowStopwatchPanel({
  tenant,
  productionId,
  scenes,
  initialRuns,
  nowMs,
}: RunOfShowStopwatchPanelProps) {
  const [runs, setRuns] = useState<ProductionRunTimingDto[]>(initialRuns);
  const [selectedRunId, setSelectedRunId] = useState<number | null>(() => {
    const active = initialRuns.find((r) => !r.endedAt);
    return active?.id ?? initialRuns[0]?.id ?? null;
  });

  // Start Run form
  const [runLabel, setRunLabel] = useState(() => {
    const today = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
    return `Show Run (${today})`;
  });
  const [runType, setRunType] = useState<RunTimingType>("performance");

  // Custom split input
  const [customSceneLabel, setCustomSceneLabel] = useState("");
  const [customActLabel, setCustomActLabel] = useState("Act I");

  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const activeRun = useMemo(() => runs.find((r) => !r.endedAt) ?? null, [runs]);
  const selectedRun = useMemo(
    () => runs.find((r) => r.id === selectedRunId) ?? activeRun ?? runs[0] ?? null,
    [runs, selectedRunId, activeRun]
  );

  const baselines = useMemo(
    () => computeSceneBaselineAverages(runs, selectedRun?.id),
    [runs, selectedRun?.id]
  );

  const selectedPace = useMemo(() => {
    if (!selectedRun) return null;
    return evaluateRunPace(selectedRun.entries, baselines, nowMs);
  }, [selectedRun, baselines, nowMs]);

  // Suggest next unlogged scene from production's ordered scene list
  const nextSuggestedScene = useMemo(() => {
    if (!activeRun || scenes.length === 0) return scenes[0] ?? null;
    const lastSceneEntry = [...activeRun.entries].reverse().find((e) => e.sceneId !== null);
    if (!lastSceneEntry) return scenes[0] ?? null;
    const idx = scenes.findIndex((s) => s.id === lastSceneEntry.sceneId);
    if (idx >= 0 && idx + 1 < scenes.length) return scenes[idx + 1];
    return null;
  }, [activeRun, scenes]);

  const currentOpenEntry = useMemo(() => {
    if (!activeRun) return null;
    return [...activeRun.entries].reverse().find((e) => !e.endedAt) ?? null;
  }, [activeRun]);

  const handleStartRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!runLabel.trim()) return;
    setBusy(true);
    setErrorMsg(null);
    const firstScene = scenes[0] ?? null;
    const res = await startRunTimingAction({
      tenant,
      productionId,
      runLabel: runLabel.trim(),
      runType,
      initialSceneId: firstScene?.id ?? null,
      initialSceneLabel: firstScene?.name ?? "Act I — Opening",
      initialActLabel: firstScene?.act || "Act I",
    });
    setBusy(false);
    if (res.success && res.run) {
      setRuns((prev) => [res.run!, ...prev]);
      setSelectedRunId(res.run.id);
    } else {
      setErrorMsg(res.error || "Could not start run.");
    }
  };

  const handleSplit = async (input: {
    sceneId?: number | null;
    sceneLabel: string;
    actLabel: string;
  }) => {
    if (!activeRun) return;
    setBusy(true);
    setErrorMsg(null);
    const res = await logRunTimingSplitAction({
      tenant,
      productionId,
      runId: activeRun.id,
      sceneId: input.sceneId ?? null,
      sceneLabel: input.sceneLabel,
      actLabel: input.actLabel,
    });
    setBusy(false);
    if (res.success && res.run) {
      setRuns((prev) => prev.map((r) => (r.id === res.run!.id ? res.run! : r)));
      setSelectedRunId(res.run.id);
    } else {
      setErrorMsg(res.error || "Could not log scene split.");
    }
  };

  const handleEndRun = async () => {
    if (!activeRun) return;
    setBusy(true);
    setErrorMsg(null);
    const res = await finishRunTimingAction({
      tenant,
      productionId,
      runId: activeRun.id,
    });
    setBusy(false);
    if (res.success && res.run) {
      setRuns((prev) => prev.map((r) => (r.id === res.run!.id ? res.run! : r)));
      setSelectedRunId(res.run.id);
    } else {
      setErrorMsg(res.error || "Could not finish run.");
    }
  };

  const handleDeleteRun = async (runId: number) => {
    if (!confirm("Delete this timing log?")) return;
    setBusy(true);
    setErrorMsg(null);
    const res = await deleteRunTimingAction({ tenant, productionId, runId });
    setBusy(false);
    if (res.success) {
      const remaining = runs.filter((r) => r.id !== runId);
      setRuns(remaining);
      if (selectedRunId === runId) {
        setSelectedRunId(remaining[0]?.id ?? null);
      }
    } else {
      setErrorMsg(res.error || "Could not delete run.");
    }
  };

  const handleCopyReport = async () => {
    if (!selectedRun || !selectedPace) return;
    const text = formatPostShowTimingReportText(selectedRun, selectedPace);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setErrorMsg("Clipboard access unavailable.");
    }
  };

  const handleExportCsv = () => {
    if (!selectedRun || !selectedPace) return;
    const csv = formatPostShowTimingReportCsv(selectedRun, selectedPace);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${selectedRun.runLabel.replace(/[^a-z0-9]+/gi, "_")}_Timings.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const deltaBadgeClass = (delta: number | null) => {
    if (delta === null) return "bg-zinc-800 text-zinc-400 border-white/10";
    if (delta > 60) return "bg-red-500/15 text-red-300 border-red-500/35";
    if (delta < -60) return "bg-emerald-500/15 text-emerald-300 border-emerald-500/35";
    return "bg-blue-500/15 text-blue-300 border-blue-500/35";
  };

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-xl bg-red-500/15 border border-red-500/35 text-xs font-bold text-red-300">
          {errorMsg}
        </div>
      )}

      {/* LIVE RUN STOPWATCH CONTROLS */}
      {!activeRun ? (
        <form
          onSubmit={handleStartRun}
          className="p-4 rounded-2xl bg-zinc-950 border border-white/10 flex flex-col sm:flex-row items-stretch sm:items-end gap-3"
        >
          <div className="flex-1">
            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">
              Run Label
            </label>
            <input
              required
              value={runLabel}
              onChange={(e) => setRunLabel(e.target.value)}
              placeholder="e.g., Opening Night, Dress Rehearsal #2"
              className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white outline-none focus:border-emerald-500"
            />
          </div>
          <div>
            <label className="block text-[10px] font-black uppercase tracking-widest text-zinc-400 mb-1">
              Run Type
            </label>
            <select
              value={runType}
              onChange={(e) => setRunType(e.target.value as RunTimingType)}
              className="px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs font-bold text-white outline-none focus:border-emerald-500"
            >
              <option value="rehearsal">Rehearsal (Baseline)</option>
              <option value="dress">Dress Rehearsal (Baseline)</option>
              <option value="performance">Live Performance</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Play size={14} />}
            Start Run
          </button>
        </form>
      ) : (
        <div className="p-4 rounded-2xl bg-zinc-950 border border-emerald-500/35 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-black uppercase tracking-widest">
                <Timer size={12} className="animate-pulse" /> Live Run
              </span>
              <div>
                <div className="text-sm font-black text-white">{activeRun.runLabel}</div>
                <div className="text-[11px] text-zinc-400">
                  Current:{" "}
                  <span className="text-zinc-200 font-bold">
                    {currentOpenEntry
                      ? `[${currentOpenEntry.actLabel}] ${currentOpenEntry.sceneLabel}`
                      : "Waiting for split"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {currentOpenEntry && (
                <div className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/10 text-right">
                  <div className="text-[9px] font-black uppercase tracking-widest text-zinc-500">
                    Scene Elapsed
                  </div>
                  <div className="font-mono text-base font-black text-emerald-400 tabular-nums">
                    {formatDurationMmSs(resolveEntryDurationSec(currentOpenEntry, nowMs))}
                  </div>
                </div>
              )}
              {selectedRun?.id === activeRun.id && selectedPace && (
                <>
                  <div className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/10 text-right">
                    <div className="text-[9px] font-black uppercase tracking-widest text-zinc-500">
                      Total Show
                    </div>
                    <div className="font-mono text-base font-black text-white tabular-nums">
                      {formatDurationMmSs(selectedPace.totalActualSec)}
                    </div>
                  </div>
                  {selectedPace.cumulativeDeltaSec !== null && (
                    <span
                      className={`px-3 py-1.5 rounded-xl border text-xs font-black uppercase tracking-wider ${deltaBadgeClass(
                        selectedPace.cumulativeDeltaSec
                      )}`}
                    >
                      Pace {formatSignedDeltaSec(selectedPace.cumulativeDeltaSec)}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>

          {/* 1-TAP SPLIT & CONTROL BUTTONS */}
          <div className="flex flex-wrap items-center gap-2">
            {nextSuggestedScene && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  handleSplit({
                    sceneId: nextSuggestedScene.id,
                    sceneLabel: nextSuggestedScene.name,
                    actLabel: nextSuggestedScene.act || "Act I",
                  })
                }
                className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <SkipForward size={14} /> Next: {nextSuggestedScene.name}
              </button>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                handleSplit({
                  sceneId: null,
                  sceneLabel: "Intermission",
                  actLabel: "Intermission",
                })
              }
              className="px-3.5 py-2.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Coffee size={14} /> Intermission
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleEndRun}
              className="px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50 ml-auto"
            >
              <Square size={13} /> End Run
            </button>
          </div>

          {/* CUSTOM SCENE SPLIT INPUT */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!customSceneLabel.trim()) return;
              void handleSplit({
                sceneId: null,
                sceneLabel: customSceneLabel.trim(),
                actLabel: customActLabel,
              });
              setCustomSceneLabel("");
            }}
            className="flex flex-wrap items-center gap-2 pt-2 border-t border-white/10"
          >
            <select
              value={customActLabel}
              onChange={(e) => setCustomActLabel(e.target.value)}
              className="px-2.5 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs font-bold text-zinc-200"
            >
              <option value="Act I">Act I</option>
              <option value="Intermission">Intermission</option>
              <option value="Act II">Act II</option>
              <option value="Curtain Call">Curtain Call</option>
            </select>
            <input
              value={customSceneLabel}
              onChange={(e) => setCustomSceneLabel(e.target.value)}
              placeholder="Custom scene / cue split label..."
              className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={busy || !customSceneLabel.trim()}
              className="px-3.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 text-xs font-black uppercase text-white inline-flex items-center gap-1"
            >
              <Flag size={12} /> Log Split
            </button>
          </form>
        </div>
      )}

      {/* POST-SHOW TIMING REPORT & HISTORICAL RUNS */}
      {selectedRun && selectedPace && (
        <div className="p-4 rounded-2xl bg-zinc-950 border border-white/10 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Clock size={14} className="text-blue-400" />
              <select
                value={String(selectedRun.id)}
                onChange={(e) => setSelectedRunId(Number(e.target.value))}
                className="px-3 py-1.5 rounded-xl bg-zinc-900 border border-white/10 text-xs font-black text-white outline-none"
              >
                {runs.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.runLabel} ({r.runType}){!r.endedAt ? " — LIVE" : ""}
                  </option>
                ))}
              </select>
              <span className="text-xs font-mono font-black text-zinc-300">
                Total: {formatDurationMmSs(selectedPace.totalActualSec)}
              </span>
              {selectedPace.cumulativeDeltaSec !== null && (
                <span
                  className={`px-2 py-0.5 rounded-full border text-[10px] font-black uppercase ${deltaBadgeClass(
                    selectedPace.cumulativeDeltaSec
                  )}`}
                >
                  {formatSignedDeltaSec(selectedPace.cumulativeDeltaSec)} vs. avg
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyReport}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-[11px] font-bold text-zinc-200 inline-flex items-center gap-1.5"
              >
                {copied ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                {copied ? "Copied" : "Copy Report"}
              </button>
              <button
                type="button"
                onClick={handleExportCsv}
                className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-[11px] font-bold text-zinc-200 inline-flex items-center gap-1.5"
              >
                <Download size={12} /> CSV
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDeleteRun(selectedRun.id)}
                className="p-1.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-red-400"
                title="Delete run log"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>

          {/* ACT TOTALS STRIP */}
          {selectedPace.actTotals.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {selectedPace.actTotals.map((act) => (
                <div
                  key={act.actLabel}
                  className="px-3 py-2 rounded-xl bg-zinc-900/80 border border-white/5"
                >
                  <div className="text-[9px] font-black uppercase tracking-widest text-zinc-500">
                    {act.actLabel}
                  </div>
                  <div className="flex items-baseline justify-between gap-2 mt-0.5">
                    <span className="font-mono text-sm font-black text-white">
                      {formatDurationMmSs(act.actualSec)}
                    </span>
                    {act.deltaSec !== null && (
                      <span
                        className={`text-[10px] font-black ${
                          act.deltaSec > 60
                            ? "text-red-400"
                            : act.deltaSec < -60
                              ? "text-emerald-400"
                              : "text-blue-300"
                        }`}
                      >
                        {formatSignedDeltaSec(act.deltaSec)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* SCENE BREAKDOWN TABLE */}
          <div className="overflow-x-auto rounded-xl border border-white/5">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-zinc-900/90 text-[10px] font-black uppercase tracking-wider text-zinc-500 border-b border-white/5">
                <tr>
                  <th className="px-3 py-2">Act</th>
                  <th className="px-3 py-2">Scene / Segment</th>
                  <th className="px-3 py-2 text-right">Actual</th>
                  <th className="px-3 py-2 text-right">Reh. Avg</th>
                  <th className="px-3 py-2 text-right">Delta</th>
                  <th className="px-3 py-2 text-right">Cumulative</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {selectedPace.rows.map((row) => (
                  <tr key={row.entry.id} className="hover:bg-white/5">
                    <td className="px-3 py-2 text-zinc-400 font-bold">{row.entry.actLabel}</td>
                    <td className="px-3 py-2 text-white font-bold">
                      {row.entry.sceneLabel}
                      {!row.entry.endedAt && (
                        <span className="ml-2 px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-black uppercase">
                          Live
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-bold text-zinc-100">
                      {formatDurationMmSs(row.actualSec)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-zinc-400">
                      {row.baselineAvgSec !== null ? formatDurationMmSs(row.baselineAvgSec) : "—"}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono font-bold ${
                        row.deltaSec === null
                          ? "text-zinc-500"
                          : row.deltaSec > 30
                            ? "text-red-400"
                            : row.deltaSec < -30
                              ? "text-emerald-400"
                              : "text-blue-300"
                      }`}
                    >
                      {formatSignedDeltaSec(row.deltaSec)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-zinc-300">
                      {formatDurationMmSs(row.cumulativeActualSec)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
