export const QUICK_CHANGE_WINGS = ["SL", "SR", "Dressing Room"] as const;
export type QuickChangeWingLocation = (typeof QUICK_CHANGE_WINGS)[number];

export type QuickChangeSeverity = "critical" | "tight" | "comfortable";

export interface QuickChangeOverride {
  transitionKey: string;
  wingLocation?: QuickChangeWingLocation;
  assignedDresser?: string;
  turnaroundOverrideSec?: number | null;
  fromCostume?: string;
  toCostume?: string;
  notes?: string;
}

export interface ManualQuickChangeEntry {
  id: string;
  personId: number;
  actorName: string;
  fromSceneId: number;
  toSceneId: number;
  fromCostume: string;
  toCostume: string;
  wingLocation: QuickChangeWingLocation;
  assignedDresser?: string;
  turnaroundOverrideSec?: number | null;
  notes?: string;
}

export interface ProductionQuickChangeConfig {
  overridesByKey: Record<string, QuickChangeOverride>;
  manualEntries: ManualQuickChangeEntry[];
}

export interface QuickChangeSceneInput {
  id: number;
  sceneName: string;
  act: string;
  sortOrder: number;
  /** Per-actor appearance in this scene, optionally with a specific role/costume label. */
  appearances: Array<{
    personId: number;
    roleName?: string | null;
  }>;
}

export interface QuickChangeCastInput {
  personId: number;
  name: string;
  roles: string[];
  garments: string[];
  quickChangeNotes: string | null;
}

export interface QuickChangeReportEntry {
  key: string;
  source: "auto" | "manual";
  personId: number;
  actorName: string;
  fromSceneId: number;
  fromSceneLabel: string;
  fromSceneIndex: number;
  toSceneId: number;
  toSceneLabel: string;
  toSceneIndex: number;
  fromCostume: string;
  toCostume: string;
  estimatedSec: number;
  isOverrideSec: boolean;
  severity: QuickChangeSeverity;
  wingLocation: QuickChangeWingLocation;
  assignedDresser: string;
  notes: string;
  dresserConflict: boolean;
  dresserConflictWith: string[];
}

export interface QuickChangeReportResult {
  entries: QuickChangeReportEntry[];
  dressers: string[];
  summary: {
    totalCount: number;
    criticalCount: number;
    tightCount: number;
    unassignedCount: number;
    dresserConflictCount: number;
  };
}

export const EMPTY_QUICK_CHANGE_CONFIG: ProductionQuickChangeConfig = {
  overridesByKey: {},
  manualEntries: [],
};

function csvCell(value: unknown): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function isQuickChangeWing(value: unknown): value is QuickChangeWingLocation {
  return (
    typeof value === "string" &&
    (QUICK_CHANGE_WINGS as readonly string[]).includes(value)
  );
}

export function normalizeQuickChangeConfig(raw: unknown): ProductionQuickChangeConfig {
  if (!raw || typeof raw !== "object") {
    return { overridesByKey: {}, manualEntries: [] };
  }
  const obj = raw as Record<string, unknown>;
  const overridesByKey: Record<string, QuickChangeOverride> = {};

  if (obj.overridesByKey && typeof obj.overridesByKey === "object") {
    for (const [key, val] of Object.entries(obj.overridesByKey as Record<string, unknown>)) {
      if (!key.trim() || !val || typeof val !== "object") continue;
      const v = val as Record<string, unknown>;
      const overrideSec =
        typeof v.turnaroundOverrideSec === "number" &&
        Number.isFinite(v.turnaroundOverrideSec) &&
        v.turnaroundOverrideSec >= 0
          ? Math.round(v.turnaroundOverrideSec)
          : null;
      overridesByKey[key] = {
        transitionKey: key,
        wingLocation: isQuickChangeWing(v.wingLocation) ? v.wingLocation : undefined,
        assignedDresser:
          typeof v.assignedDresser === "string" ? v.assignedDresser.trim() : undefined,
        turnaroundOverrideSec: overrideSec,
        fromCostume:
          typeof v.fromCostume === "string" && v.fromCostume.trim()
            ? v.fromCostume.trim()
            : undefined,
        toCostume:
          typeof v.toCostume === "string" && v.toCostume.trim()
            ? v.toCostume.trim()
            : undefined,
        notes: typeof v.notes === "string" ? v.notes.trim() : undefined,
      };
    }
  }

  const manualEntries: ManualQuickChangeEntry[] = [];
  if (Array.isArray(obj.manualEntries)) {
    const seen = new Set<string>();
    for (const item of obj.manualEntries) {
      if (!item || typeof item !== "object") continue;
      const m = item as Record<string, unknown>;
      const id = typeof m.id === "string" ? m.id.trim() : "";
      const personId = Number(m.personId);
      const fromSceneId = Number(m.fromSceneId);
      const toSceneId = Number(m.toSceneId);
      const actorName = typeof m.actorName === "string" ? m.actorName.trim() : "";
      if (
        !id ||
        seen.has(id) ||
        !Number.isInteger(personId) ||
        personId <= 0 ||
        !Number.isInteger(fromSceneId) ||
        fromSceneId <= 0 ||
        !Number.isInteger(toSceneId) ||
        toSceneId <= 0
      ) {
        continue;
      }
      seen.add(id);
      const overrideSec =
        typeof m.turnaroundOverrideSec === "number" &&
        Number.isFinite(m.turnaroundOverrideSec) &&
        m.turnaroundOverrideSec >= 0
          ? Math.round(m.turnaroundOverrideSec)
          : null;
      manualEntries.push({
        id,
        personId,
        actorName: actorName || `Actor #${personId}`,
        fromSceneId,
        toSceneId,
        fromCostume:
          typeof m.fromCostume === "string" && m.fromCostume.trim()
            ? m.fromCostume.trim()
            : "Current Look",
        toCostume:
          typeof m.toCostume === "string" && m.toCostume.trim()
            ? m.toCostume.trim()
            : "Next Look",
        wingLocation: isQuickChangeWing(m.wingLocation) ? m.wingLocation : "SL",
        assignedDresser:
          typeof m.assignedDresser === "string" ? m.assignedDresser.trim() : "",
        turnaroundOverrideSec: overrideSec,
        notes: typeof m.notes === "string" ? m.notes.trim() : "",
      });
    }
  }

  return { overridesByKey, manualEntries };
}

export function estimateTurnaroundSeconds(input: {
  fromSceneIndex: number;
  toSceneIndex: number;
  scenes: ReadonlyArray<Pick<QuickChangeSceneInput, "id">>;
  avgDurationBySceneId?: Readonly<Record<number, number>>;
  defaultSceneDurationSec?: number;
  defaultBackToBackSec?: number;
  overrideSec?: number | null;
}): { seconds: number; isOverride: boolean } {
  if (
    typeof input.overrideSec === "number" &&
    Number.isFinite(input.overrideSec) &&
    input.overrideSec >= 0
  ) {
    return { seconds: Math.round(input.overrideSec), isOverride: true };
  }

  const backToBackSec = input.defaultBackToBackSec ?? 45;
  const fallbackSceneSec = input.defaultSceneDurationSec ?? 150;
  const gap = input.toSceneIndex - input.fromSceneIndex;

  if (gap <= 1) {
    return { seconds: backToBackSec, isOverride: false };
  }

  let total = 0;
  for (let i = input.fromSceneIndex + 1; i < input.toSceneIndex; i += 1) {
    const scene = input.scenes[i];
    const avg = scene ? input.avgDurationBySceneId?.[scene.id] : undefined;
    total += typeof avg === "number" && Number.isFinite(avg) && avg > 0 ? Math.round(avg) : fallbackSceneSec;
  }

  return { seconds: total, isOverride: false };
}

export function classifyQuickChangeSeverity(
  seconds: number,
  thresholdSec: number = 90
): QuickChangeSeverity {
  const safeThreshold = Math.max(60, Math.round(thresholdSec));
  if (seconds < 60) return "critical";
  if (seconds <= safeThreshold) return "tight";
  return "comfortable";
}

export function formatTurnaroundDuration(seconds: number): string {
  const clamped = Math.max(0, Math.round(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  if (mins === 0) return `${secs}s`;
  return secs === 0 ? `${mins}m` : `${mins}m ${secs}s`;
}

export function buildQuickChangeReport(input: {
  scenes: readonly QuickChangeSceneInput[];
  cast: readonly QuickChangeCastInput[];
  avgDurationBySceneId?: Readonly<Record<number, number>>;
  config?: ProductionQuickChangeConfig | null;
  thresholdSec?: number;
}): QuickChangeReportResult {
  const thresholdSec = input.thresholdSec ?? 90;
  const config = input.config ?? EMPTY_QUICK_CHANGE_CONFIG;

  const sortedScenes = [...input.scenes].sort((a, b) => {
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return a.id - b.id;
  });

  const sceneIndexById = new Map<number, number>();
  const sceneLabelById = new Map<number, string>();
  sortedScenes.forEach((s, idx) => {
    sceneIndexById.set(s.id, idx);
    sceneLabelById.set(s.id, s.act ? `${s.act} — ${s.sceneName}` : s.sceneName);
  });

  const castById = new Map<number, QuickChangeCastInput>();
  for (const member of input.cast) {
    castById.set(member.personId, member);
  }

  // Group chronological appearances per actor
  const appearancesByPerson = new Map<
    number,
    Array<{ sceneId: number; sceneIndex: number; costumeLabel: string }>
  >();

  sortedScenes.forEach((scene, sceneIndex) => {
    const seenInScene = new Map<number, string[]>();
    for (const app of scene.appearances) {
      const list = seenInScene.get(app.personId) ?? [];
      if (app.roleName?.trim()) list.push(app.roleName.trim());
      seenInScene.set(app.personId, list);
    }

    for (const [personId, roleNames] of seenInScene.entries()) {
      const member = castById.get(personId);
      const costumeLabel =
        roleNames.length > 0
          ? roleNames.join(" / ")
          : member?.roles[0] || member?.garments[0] || "Standard Look";
      const arr = appearancesByPerson.get(personId) ?? [];
      arr.push({ sceneId: scene.id, sceneIndex, costumeLabel });
      appearancesByPerson.set(personId, arr);
    }
  });

  const entries: QuickChangeReportEntry[] = [];

  for (const [personId, apps] of appearancesByPerson.entries()) {
    const member = castById.get(personId);
    const actorName = member?.name || `Actor #${personId}`;
    const hasMultipleCostumes =
      (member?.roles.length ?? 0) > 1 ||
      (member?.garments.length ?? 0) > 1 ||
      Boolean(member?.quickChangeNotes?.trim());

    for (let i = 0; i < apps.length - 1; i += 1) {
      const from = apps[i];
      const to = apps[i + 1];
      const key = `auto:${personId}:${from.sceneId}:${to.sceneId}`;
      const override = config.overridesByKey[key];

      const lookChanged =
        from.costumeLabel.toLowerCase() !== to.costumeLabel.toLowerCase();
      const isCloseTransition = to.sceneIndex - from.sceneIndex <= 2;

      if (!lookChanged && !override && !(hasMultipleCostumes && isCloseTransition)) {
        continue;
      }

      const est = estimateTurnaroundSeconds({
        fromSceneIndex: from.sceneIndex,
        toSceneIndex: to.sceneIndex,
        scenes: sortedScenes,
        avgDurationBySceneId: input.avgDurationBySceneId,
        overrideSec: override?.turnaroundOverrideSec,
      });

      const fromCostume =
        override?.fromCostume || from.costumeLabel || "Look A";
      const toCostume =
        override?.toCostume ||
        (lookChanged
          ? to.costumeLabel
          : member?.garments[1] || `${to.costumeLabel} (Change)`);

      entries.push({
        key,
        source: "auto",
        personId,
        actorName,
        fromSceneId: from.sceneId,
        fromSceneLabel: sceneLabelById.get(from.sceneId) || `Scene #${from.sceneId}`,
        fromSceneIndex: from.sceneIndex,
        toSceneId: to.sceneId,
        toSceneLabel: sceneLabelById.get(to.sceneId) || `Scene #${to.sceneId}`,
        toSceneIndex: to.sceneIndex,
        fromCostume,
        toCostume,
        estimatedSec: est.seconds,
        isOverrideSec: est.isOverride,
        severity: classifyQuickChangeSeverity(est.seconds, thresholdSec),
        wingLocation: override?.wingLocation || "SL",
        assignedDresser: override?.assignedDresser || "",
        notes: override?.notes || member?.quickChangeNotes || "",
        dresserConflict: false,
        dresserConflictWith: [],
      });
    }
  }

  // Merge manual quick-change entries
  for (const manual of config.manualEntries) {
    const fromIdx = sceneIndexById.get(manual.fromSceneId) ?? 0;
    const toIdx = sceneIndexById.get(manual.toSceneId) ?? Math.max(fromIdx + 1, 1);
    const override = config.overridesByKey[manual.id];

    const est = estimateTurnaroundSeconds({
      fromSceneIndex: fromIdx,
      toSceneIndex: toIdx,
      scenes: sortedScenes,
      avgDurationBySceneId: input.avgDurationBySceneId,
      overrideSec: override?.turnaroundOverrideSec ?? manual.turnaroundOverrideSec,
    });

    entries.push({
      key: manual.id,
      source: "manual",
      personId: manual.personId,
      actorName: castById.get(manual.personId)?.name || manual.actorName,
      fromSceneId: manual.fromSceneId,
      fromSceneLabel:
        sceneLabelById.get(manual.fromSceneId) || `Scene #${manual.fromSceneId}`,
      fromSceneIndex: fromIdx,
      toSceneId: manual.toSceneId,
      toSceneLabel:
        sceneLabelById.get(manual.toSceneId) || `Scene #${manual.toSceneId}`,
      toSceneIndex: toIdx,
      fromCostume: override?.fromCostume || manual.fromCostume,
      toCostume: override?.toCostume || manual.toCostume,
      estimatedSec: est.seconds,
      isOverrideSec: est.isOverride,
      severity: classifyQuickChangeSeverity(est.seconds, thresholdSec),
      wingLocation: override?.wingLocation || manual.wingLocation,
      assignedDresser: override?.assignedDresser ?? manual.assignedDresser ?? "",
      notes: override?.notes ?? manual.notes ?? "",
      dresserConflict: false,
      dresserConflictWith: [],
    });
  }

  // Sort chronologically by fromSceneIndex -> toSceneIndex -> estimatedSec
  entries.sort((a, b) => {
    if (a.fromSceneIndex !== b.fromSceneIndex) return a.fromSceneIndex - b.fromSceneIndex;
    if (a.toSceneIndex !== b.toSceneIndex) return a.toSceneIndex - b.toSceneIndex;
    if (a.estimatedSec !== b.estimatedSec) return a.estimatedSec - b.estimatedSec;
    return a.actorName.localeCompare(b.actorName);
  });

  // Detect Dresser Double-Booking Conflicts across overlapping transition windows
  const dresserSet = new Set<string>();
  for (const entry of entries) {
    if (entry.assignedDresser.trim()) {
      dresserSet.add(entry.assignedDresser.trim());
    }
  }

  for (let i = 0; i < entries.length; i += 1) {
    const a = entries[i];
    const dresserA = a.assignedDresser.trim().toLowerCase();
    if (!dresserA) continue;

    for (let j = i + 1; j < entries.length; j += 1) {
      const b = entries[j];
      if (a.personId === b.personId) continue;
      const dresserB = b.assignedDresser.trim().toLowerCase();
      if (dresserA !== dresserB) continue;

      const windowsOverlap =
        (a.fromSceneIndex === b.fromSceneIndex && a.toSceneIndex === b.toSceneIndex) ||
        (a.fromSceneIndex < b.toSceneIndex && b.fromSceneIndex < a.toSceneIndex);

      if (windowsOverlap) {
        a.dresserConflict = true;
        b.dresserConflict = true;
        if (!a.dresserConflictWith.includes(b.actorName)) {
          a.dresserConflictWith.push(b.actorName);
        }
        if (!b.dresserConflictWith.includes(a.actorName)) {
          b.dresserConflictWith.push(a.actorName);
        }
      }
    }
  }

  return {
    entries,
    dressers: Array.from(dresserSet).sort((a, b) => a.localeCompare(b)),
    summary: {
      totalCount: entries.length,
      criticalCount: entries.filter((e) => e.severity === "critical").length,
      tightCount: entries.filter((e) => e.severity === "tight").length,
      unassignedCount: entries.filter((e) => !e.assignedDresser.trim()).length,
      dresserConflictCount: entries.filter((e) => e.dresserConflict).length,
    },
  };
}

export function exportQuickChangeTrackCsv(report: QuickChangeReportResult): string {
  const headers = [
    "Actor",
    "From Scene",
    "To Scene",
    "From Costume",
    "To Costume",
    "Est. Turnaround",
    "Severity",
    "Wing Location",
    "Assigned Dresser",
    "Dresser Conflict",
    "Notes",
  ];
  const rows: string[] = [headers.map(csvCell).join(",")];

  for (const e of report.entries) {
    rows.push(
      [
        e.actorName,
        e.fromSceneLabel,
        e.toSceneLabel,
        e.fromCostume,
        e.toCostume,
        formatTurnaroundDuration(e.estimatedSec),
        e.severity.toUpperCase(),
        e.wingLocation,
        e.assignedDresser || "UNASSIGNED",
        e.dresserConflict ? `CONFLICT (${e.dresserConflictWith.join(", ")})` : "OK",
        e.notes,
      ]
        .map(csvCell)
        .join(",")
    );
  }

  return rows.join("\n");
}
