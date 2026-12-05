// app/lib/run-of-show-helpers.ts

export type RunTimingType = "rehearsal" | "dress" | "performance";

export interface RunTimingEntry {
  id: string;
  sceneId: number | null;
  sceneLabel: string;
  actLabel: string;
  startedAt: string;
  endedAt: string | null;
  durationSec: number | null;
}

export interface ProductionRunTimingDto {
  id: number;
  productionId: number;
  runLabel: string;
  runType: RunTimingType;
  startedAt: string;
  endedAt: string | null;
  entries: RunTimingEntry[];
  createdBy: string | null;
  updatedAt: string | null;
}

export interface SceneBaselineAverage {
  key: string;
  sceneId: number | null;
  sceneLabel: string;
  avgDurationSec: number;
  sampleCount: number;
}

export interface ScenePaceComparison {
  entry: RunTimingEntry;
  actualSec: number;
  baselineAvgSec: number | null;
  deltaSec: number | null;
  cumulativeActualSec: number;
  cumulativeBaselineSec: number | null;
  cumulativeDeltaSec: number | null;
}

export interface ActTimingTotal {
  actLabel: string;
  actualSec: number;
  baselineSec: number | null;
  deltaSec: number | null;
}

export interface RunPaceSummary {
  rows: ScenePaceComparison[];
  actTotals: ActTimingTotal[];
  totalActualSec: number;
  totalBaselineSec: number | null;
  cumulativeDeltaSec: number | null;
}

export function normalizeSceneTimingKey(
  sceneId: number | null | undefined,
  sceneLabel: string
): string {
  if (typeof sceneId === "number" && Number.isInteger(sceneId) && sceneId > 0) {
    return `id:${sceneId}`;
  }
  return `label:${(sceneLabel || "").trim().toLowerCase()}`;
}

export function formatDurationMmSs(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const mm = String(mins).padStart(2, "0");
  const ss = String(secs).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatSignedDeltaSec(deltaSec: number | null): string {
  if (deltaSec === null || !Number.isFinite(deltaSec)) return "—";
  const rounded = Math.round(deltaSec);
  if (rounded === 0) return "Even";
  const sign = rounded > 0 ? "+" : "-";
  const abs = Math.abs(rounded);
  const mins = Math.floor(abs / 60);
  const secs = abs % 60;
  if (mins === 0) return `${sign}${secs}s`;
  return `${sign}${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Computes elapsed seconds for an entry (using `durationSec`, `endedAt - startedAt`, or `nowMs - startedAt`).
 */
export function resolveEntryDurationSec(
  entry: Pick<RunTimingEntry, "startedAt" | "endedAt" | "durationSec">,
  nowMs: number = Date.now()
): number {
  if (typeof entry.durationSec === "number" && Number.isFinite(entry.durationSec) && entry.durationSec >= 0) {
    return Math.round(entry.durationSec);
  }
  const startMs = Date.parse(entry.startedAt);
  if (Number.isNaN(startMs)) return 0;
  const endMs = entry.endedAt ? Date.parse(entry.endedAt) : nowMs;
  if (Number.isNaN(endMs)) return 0;
  return Math.max(0, Math.round((endMs - startMs) / 1000));
}

/**
 * Closes any currently open entry in `entries` at `nowIso` and returns the updated array.
 */
export function closeOpenTimingEntries(
  entries: readonly RunTimingEntry[],
  nowIso: string
): RunTimingEntry[] {
  const endMs = Date.parse(nowIso);
  return entries.map((entry) => {
    if (entry.endedAt) return entry;
    const startMs = Date.parse(entry.startedAt);
    const durationSec =
      !Number.isNaN(startMs) && !Number.isNaN(endMs)
        ? Math.max(0, Math.round((endMs - startMs) / 1000))
        : entry.durationSec ?? 0;
    return {
      ...entry,
      endedAt: nowIso,
      durationSec,
    };
  });
}

/**
 * Computes historical per-scene baseline averages from completed rehearsal/dress runs
 * (falling back to all completed runs if no rehearsal/dress samples exist for a scene).
 */
export function computeSceneBaselineAverages(
  historicalRuns: readonly ProductionRunTimingDto[],
  excludeRunId?: number
): Map<string, SceneBaselineAverage> {
  const rehearsalSamples = new Map<string, { sceneId: number | null; sceneLabel: string; total: number; count: number }>();
  const allSamples = new Map<string, { sceneId: number | null; sceneLabel: string; total: number; count: number }>();

  for (const run of historicalRuns) {
    if (excludeRunId && run.id === excludeRunId) continue;
    const isBaselineType = run.runType === "rehearsal" || run.runType === "dress";

    for (const entry of run.entries) {
      if (!entry.endedAt && entry.durationSec === null) continue;
      const dur = resolveEntryDurationSec(entry);
      if (dur <= 0) continue;

      const key = normalizeSceneTimingKey(entry.sceneId, entry.sceneLabel);
      const allCur = allSamples.get(key) || {
        sceneId: entry.sceneId,
        sceneLabel: entry.sceneLabel,
        total: 0,
        count: 0,
      };
      allCur.total += dur;
      allCur.count += 1;
      allSamples.set(key, allCur);

      if (isBaselineType) {
        const rehCur = rehearsalSamples.get(key) || {
          sceneId: entry.sceneId,
          sceneLabel: entry.sceneLabel,
          total: 0,
          count: 0,
        };
        rehCur.total += dur;
        rehCur.count += 1;
        rehearsalSamples.set(key, rehCur);
      }
    }
  }

  const out = new Map<string, SceneBaselineAverage>();
  for (const [key, allStat] of allSamples.entries()) {
    const preferred = rehearsalSamples.get(key) || allStat;
    out.set(key, {
      key,
      sceneId: preferred.sceneId,
      sceneLabel: preferred.sceneLabel,
      avgDurationSec: Math.round(preferred.total / preferred.count),
      sampleCount: preferred.count,
    });
  }
  return out;
}

/**
 * Evaluates a run's per-scene actual duration vs. baseline average, cumulative over/under pace,
 * and Act I / Intermission / Act II totals.
 */
export function evaluateRunPace(
  entries: readonly RunTimingEntry[],
  baselines: ReadonlyMap<string, SceneBaselineAverage>,
  nowMs: number = Date.now()
): RunPaceSummary {
  const rows: ScenePaceComparison[] = [];
  const actMap = new Map<string, { actualSec: number; baselineSec: number; hasBaseline: boolean }>();

  let cumulativeActualSec = 0;
  let cumulativeBaselineSec = 0;
  let hasAnyBaseline = false;

  for (const entry of entries) {
    const actualSec = resolveEntryDurationSec(entry, nowMs);
    cumulativeActualSec += actualSec;

    const key = normalizeSceneTimingKey(entry.sceneId, entry.sceneLabel);
    const base = baselines.get(key) ?? null;
    const baselineAvgSec = base ? base.avgDurationSec : null;
    const deltaSec = baselineAvgSec !== null ? actualSec - baselineAvgSec : null;

    if (baselineAvgSec !== null) {
      cumulativeBaselineSec += baselineAvgSec;
      hasAnyBaseline = true;
    }

    const actLabel = (entry.actLabel || "").trim() || "Act I";
    const actCur = actMap.get(actLabel) || { actualSec: 0, baselineSec: 0, hasBaseline: false };
    actCur.actualSec += actualSec;
    if (baselineAvgSec !== null) {
      actCur.baselineSec += baselineAvgSec;
      actCur.hasBaseline = true;
    }
    actMap.set(actLabel, actCur);

    rows.push({
      entry,
      actualSec,
      baselineAvgSec,
      deltaSec,
      cumulativeActualSec,
      cumulativeBaselineSec: hasAnyBaseline ? cumulativeBaselineSec : null,
      cumulativeDeltaSec: hasAnyBaseline ? cumulativeActualSec - cumulativeBaselineSec : null,
    });
  }

  const actTotals: ActTimingTotal[] = Array.from(actMap.entries()).map(([actLabel, stat]) => ({
    actLabel,
    actualSec: stat.actualSec,
    baselineSec: stat.hasBaseline ? stat.baselineSec : null,
    deltaSec: stat.hasBaseline ? stat.actualSec - stat.baselineSec : null,
  }));

  return {
    rows,
    actTotals,
    totalActualSec: cumulativeActualSec,
    totalBaselineSec: hasAnyBaseline ? cumulativeBaselineSec : null,
    cumulativeDeltaSec: hasAnyBaseline ? cumulativeActualSec - cumulativeBaselineSec : null,
  };
}

/**
 * Formats a clean plain-text Post-Show Timing Summary ready to paste into a stage manager's report.
 */
export function formatPostShowTimingReportText(
  run: Pick<ProductionRunTimingDto, "runLabel" | "runType" | "startedAt" | "endedAt">,
  summary: RunPaceSummary
): string {
  const lines: string[] = [
    `SHOW TIMING REPORT — ${run.runLabel} (${run.runType.toUpperCase()})`,
    `Total Running Time: ${formatDurationMmSs(summary.totalActualSec)}${
      summary.cumulativeDeltaSec !== null
        ? ` (${formatSignedDeltaSec(summary.cumulativeDeltaSec)} vs. avg)`
        : ""
    }`,
    "",
    "ACT / SEGMENT TOTALS:",
  ];

  for (const act of summary.actTotals) {
    const deltaPart = act.deltaSec !== null ? ` (${formatSignedDeltaSec(act.deltaSec)})` : "";
    lines.push(`- ${act.actLabel}: ${formatDurationMmSs(act.actualSec)}${deltaPart}`);
  }

  lines.push("", "SCENE BREAKDOWN:");
  for (const row of summary.rows) {
    const avgPart =
      row.baselineAvgSec !== null
        ? ` | Avg ${formatDurationMmSs(row.baselineAvgSec)} | Δ ${formatSignedDeltaSec(row.deltaSec)}`
        : "";
    lines.push(
      `- [${row.entry.actLabel}] ${row.entry.sceneLabel}: ${formatDurationMmSs(row.actualSec)}${avgPart}`
    );
  }

  return lines.join("\n");
}

function escapeCsvCell(val: string): string {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatPostShowTimingReportCsv(
  run: Pick<ProductionRunTimingDto, "runLabel" | "runType">,
  summary: RunPaceSummary
): string {
  const header = [
    "Run",
    "Type",
    "Act",
    "Scene",
    "Actual",
    "Avg Baseline",
    "Scene Delta",
    "Cumulative",
    "Cumulative Delta",
  ].join(",");

  const body = summary.rows.map((row) =>
    [
      escapeCsvCell(run.runLabel),
      escapeCsvCell(run.runType),
      escapeCsvCell(row.entry.actLabel),
      escapeCsvCell(row.entry.sceneLabel),
      formatDurationMmSs(row.actualSec),
      row.baselineAvgSec !== null ? formatDurationMmSs(row.baselineAvgSec) : "",
      row.deltaSec !== null ? formatSignedDeltaSec(row.deltaSec) : "",
      formatDurationMmSs(row.cumulativeActualSec),
      row.cumulativeDeltaSec !== null ? formatSignedDeltaSec(row.cumulativeDeltaSec) : "",
    ].join(",")
  );

  return [header, ...body].join("\n");
}
