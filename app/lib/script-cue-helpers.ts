function csvCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export const SCRIPT_CUE_DEPARTMENTS = [
  "LX",
  "SQ",
  "FLY",
  "SPOT",
  "DECK",
  "PROJECTION",
] as const;

export type ScriptCueDepartment = (typeof SCRIPT_CUE_DEPARTMENTS)[number];

export interface ScriptCueFlag {
  id: string;
  sceneId: string;
  lineIndex: number;
  department: ScriptCueDepartment;
  cueNumber: string;
  label: string;
  warnOffsetLines: number;
  autoFollowSec?: number | null;
}

export interface ScriptCueWarnMarker {
  cueId: string;
  sceneId: string;
  warnLineIndex: number;
  goLineIndex: number;
  department: ScriptCueDepartment;
  cueNumber: string;
  label: string;
}

export interface ScriptCueSceneMeta {
  id: string;
  act?: number | string;
  sceneNumber?: number | string;
  title?: string;
}

export type ScriptCueExecutionState = "fired" | "standby" | "upcoming";

export const DEFAULT_WARN_OFFSET_LINES = 3;

const DEPARTMENT_SORT_ORDER: Record<ScriptCueDepartment, number> = {
  LX: 0,
  SQ: 1,
  FLY: 2,
  SPOT: 3,
  DECK: 4,
  PROJECTION: 5,
};

export const SCRIPT_CUE_DEPARTMENT_META: Record<
  ScriptCueDepartment,
  {
    name: string;
    pillClass: string;
    warnClass: string;
    dotClass: string;
  }
> = {
  LX: {
    name: "Lighting",
    pillClass: "bg-amber-500/15 border-amber-400/45 text-amber-200",
    warnClass: "bg-amber-500/5 border-amber-400/30 text-amber-300/75 border-dashed",
    dotClass: "bg-amber-400",
  },
  SQ: {
    name: "Sound",
    pillClass: "bg-emerald-500/15 border-emerald-400/45 text-emerald-200",
    warnClass: "bg-emerald-500/5 border-emerald-400/30 text-emerald-300/75 border-dashed",
    dotClass: "bg-emerald-400",
  },
  FLY: {
    name: "Fly / Rail",
    pillClass: "bg-purple-500/15 border-purple-400/45 text-purple-200",
    warnClass: "bg-purple-500/5 border-purple-400/30 text-purple-300/75 border-dashed",
    dotClass: "bg-purple-400",
  },
  SPOT: {
    name: "Followspot",
    pillClass: "bg-sky-500/15 border-sky-400/45 text-sky-200",
    warnClass: "bg-sky-500/5 border-sky-400/30 text-sky-300/75 border-dashed",
    dotClass: "bg-sky-400",
  },
  DECK: {
    name: "Deck / Rail",
    pillClass: "bg-rose-500/15 border-rose-400/45 text-rose-200",
    warnClass: "bg-rose-500/5 border-rose-400/30 text-rose-300/75 border-dashed",
    dotClass: "bg-rose-400",
  },
  PROJECTION: {
    name: "Projection",
    pillClass: "bg-indigo-500/15 border-indigo-400/45 text-indigo-200",
    warnClass: "bg-indigo-500/5 border-indigo-400/30 text-indigo-300/75 border-dashed",
    dotClass: "bg-indigo-400",
  },
};

export function isScriptCueDepartment(value: unknown): value is ScriptCueDepartment {
  return (
    typeof value === "string" &&
    (SCRIPT_CUE_DEPARTMENTS as readonly string[]).includes(value)
  );
}

export function normalizeScriptCueFlag(raw: Partial<ScriptCueFlag> | null | undefined): ScriptCueFlag | null {
  if (!raw || typeof raw !== "object") return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const sceneId = typeof raw.sceneId === "string" ? raw.sceneId.trim() : "";
  const cueNumber = typeof raw.cueNumber === "string" ? raw.cueNumber.trim() : "";
  const label = typeof raw.label === "string" ? raw.label.trim() : "";
  if (!id || !sceneId || !cueNumber || !isScriptCueDepartment(raw.department)) {
    return null;
  }

  const lineIndex =
    typeof raw.lineIndex === "number" && Number.isFinite(raw.lineIndex)
      ? Math.max(0, Math.floor(raw.lineIndex))
      : 0;

  const warnOffsetLines =
    typeof raw.warnOffsetLines === "number" && Number.isFinite(raw.warnOffsetLines)
      ? Math.max(0, Math.min(50, Math.floor(raw.warnOffsetLines)))
      : DEFAULT_WARN_OFFSET_LINES;

  const autoFollowSec =
    typeof raw.autoFollowSec === "number" &&
    Number.isFinite(raw.autoFollowSec) &&
    raw.autoFollowSec > 0
      ? Math.round(raw.autoFollowSec * 10) / 10
      : null;

  return {
    id,
    sceneId,
    lineIndex,
    department: raw.department,
    cueNumber,
    label,
    warnOffsetLines,
    ...(autoFollowSec !== null ? { autoFollowSec } : {}),
  };
}

export function normalizeScriptCueFlags(raw: unknown): ScriptCueFlag[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const normalized: ScriptCueFlag[] = [];
  for (const item of raw) {
    const clean = normalizeScriptCueFlag(item as Partial<ScriptCueFlag>);
    if (!clean || seen.has(clean.id)) continue;
    seen.add(clean.id);
    normalized.push(clean);
  }
  return normalized;
}

export function getCueAnchorKey(sceneId: string, lineIndex: number): string {
  return `${sceneId}:${Math.max(0, Math.floor(lineIndex))}`;
}

export function computeWarnLineIndex(lineIndex: number, warnOffsetLines: number = DEFAULT_WARN_OFFSET_LINES): number {
  const safeLine = Math.max(0, Math.floor(Number.isFinite(lineIndex) ? lineIndex : 0));
  const safeOffset = Math.max(0, Math.floor(Number.isFinite(warnOffsetLines) ? warnOffsetLines : DEFAULT_WARN_OFFSET_LINES));
  return Math.max(0, safeLine - safeOffset);
}

/**
 * Derives automatic WARN / STANDBY margin markers `warnOffsetLines` above each GO cue line,
 * clamped to line 0 of the scene. When `warnOffsetLines === 0` or the cue is already at line 0
 * (so warnLineIndex === goLineIndex), still emits the marker anchored at line 0 so stage managers
 * see the top-of-scene standby.
 */
export function deriveAutoWarnMarkers(cues: readonly ScriptCueFlag[]): ScriptCueWarnMarker[] {
  return cues.map((cue) => ({
    cueId: cue.id,
    sceneId: cue.sceneId,
    warnLineIndex: computeWarnLineIndex(cue.lineIndex, cue.warnOffsetLines),
    goLineIndex: Math.max(0, Math.floor(cue.lineIndex)),
    department: cue.department,
    cueNumber: cue.cueNumber,
    label: cue.label,
  }));
}

function compareCueNumbers(a: string, b: string): number {
  const numA = parseFloat(a.replace(/[^0-9.]/g, ""));
  const numB = parseFloat(b.replace(/[^0-9.]/g, ""));
  if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
    return numA - numB;
  }
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

export function sortScriptCuesInOrder(
  cues: readonly ScriptCueFlag[],
  sceneOrder: readonly string[] = []
): ScriptCueFlag[] {
  const sceneRank = new Map<string, number>();
  sceneOrder.forEach((id, idx) => {
    if (!sceneRank.has(id)) sceneRank.set(id, idx);
  });

  return [...cues].sort((a, b) => {
    const rankA = sceneRank.has(a.sceneId) ? sceneRank.get(a.sceneId)! : Number.MAX_SAFE_INTEGER;
    const rankB = sceneRank.has(b.sceneId) ? sceneRank.get(b.sceneId)! : Number.MAX_SAFE_INTEGER;
    if (rankA !== rankB) return rankA - rankB;
    if (a.sceneId !== b.sceneId) {
      return a.sceneId.localeCompare(b.sceneId, undefined, { numeric: true });
    }
    if (a.lineIndex !== b.lineIndex) return a.lineIndex - b.lineIndex;
    const deptDiff = DEPARTMENT_SORT_ORDER[a.department] - DEPARTMENT_SORT_ORDER[b.department];
    if (deptDiff !== 0) return deptDiff;
    const numDiff = compareCueNumbers(a.cueNumber, b.cueNumber);
    if (numDiff !== 0) return numDiff;
    return a.id.localeCompare(b.id);
  });
}

export function getNextCueAfter(
  sortedCues: readonly ScriptCueFlag[],
  activeCueId: string | null | undefined
): ScriptCueFlag | null {
  if (sortedCues.length === 0) return null;
  if (!activeCueId) return sortedCues[0] ?? null;
  const idx = sortedCues.findIndex((c) => c.id === activeCueId);
  if (idx < 0) return sortedCues[0] ?? null;
  return sortedCues[idx + 1] ?? null;
}

export function computeCueExecutionStates(
  sortedCues: readonly ScriptCueFlag[],
  firedCueIds: ReadonlySet<string> | readonly string[],
  standbyCueId?: string | null
): Record<string, ScriptCueExecutionState> {
  const firedSet = firedCueIds instanceof Set ? firedCueIds : new Set(firedCueIds);
  const resolvedStandbyId =
    standbyCueId && !firedSet.has(standbyCueId)
      ? standbyCueId
      : sortedCues.find((c) => !firedSet.has(c.id))?.id ?? null;

  const states: Record<string, ScriptCueExecutionState> = {};
  for (const cue of sortedCues) {
    if (firedSet.has(cue.id)) {
      states[cue.id] = "fired";
    } else if (cue.id === resolvedStandbyId) {
      states[cue.id] = "standby";
    } else {
      states[cue.id] = "upcoming";
    }
  }
  return states;
}

export function groupCuesAndWarnsByAnchor(
  sortedCues: readonly ScriptCueFlag[]
): {
  goByAnchor: Map<string, ScriptCueFlag[]>;
  warnByAnchor: Map<string, ScriptCueWarnMarker[]>;
} {
  const goByAnchor = new Map<string, ScriptCueFlag[]>();
  const warnByAnchor = new Map<string, ScriptCueWarnMarker[]>();

  for (const cue of sortedCues) {
    const goKey = getCueAnchorKey(cue.sceneId, cue.lineIndex);
    const goList = goByAnchor.get(goKey);
    if (goList) goList.push(cue);
    else goByAnchor.set(goKey, [cue]);
  }

  for (const warn of deriveAutoWarnMarkers(sortedCues)) {
    const warnKey = getCueAnchorKey(warn.sceneId, warn.warnLineIndex);
    const warnList = warnByAnchor.get(warnKey);
    if (warnList) warnList.push(warn);
    else warnByAnchor.set(warnKey, [warn]);
  }

  return { goByAnchor, warnByAnchor };
}

export function formatCueBadgeCode(cue: Pick<ScriptCueFlag, "department" | "cueNumber">): string {
  return `${cue.department} ${cue.cueNumber}`.trim();
}

export function exportCallingScriptCueListCsv(
  cues: readonly ScriptCueFlag[],
  scenes: readonly ScriptCueSceneMeta[] = []
): string {
  const sceneOrder = scenes.map((s) => s.id);
  const sceneMap = new Map<string, ScriptCueSceneMeta>();
  for (const s of scenes) {
    sceneMap.set(s.id, s);
  }

  const ordered = sortScriptCuesInOrder(cues, sceneOrder);
  const headers = [
    "Act / Scene",
    "Line #",
    "Department",
    "Cue #",
    "Label",
    "Warn Line",
    "Auto-Follow (s)",
  ];

  const rows: string[] = [headers.map(csvCell).join(",")];

  for (const cue of ordered) {
    const scene = sceneMap.get(cue.sceneId);
    const actSceneLabel = scene
      ? [
          scene.act !== undefined ? `Act ${scene.act}` : "",
          scene.sceneNumber !== undefined ? `Scene ${scene.sceneNumber}` : "",
          scene.title ? `— ${scene.title}` : "",
        ]
          .filter(Boolean)
          .join(" ")
          .trim() || cue.sceneId
      : cue.sceneId;

    const warnLine = computeWarnLineIndex(cue.lineIndex, cue.warnOffsetLines);
    rows.push(
      [
        actSceneLabel,
        String(cue.lineIndex + 1),
        cue.department,
        cue.cueNumber,
        cue.label,
        String(warnLine + 1),
        cue.autoFollowSec != null ? String(cue.autoFollowSec) : "",
      ]
        .map(csvCell)
        .join(",")
    );
  }

  return rows.join("\n");
}
