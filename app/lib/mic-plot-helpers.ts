// app/lib/mic-plot-helpers.ts

export const DCA_NUMBERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
export type DcaNumber = (typeof DCA_NUMBERS)[number];

export const DEFAULT_DCA_LABELS: Record<string, string> = {
  "1": "Leads",
  "2": "Supporting",
  "3": "Ensemble A",
  "4": "Ensemble B",
  "5": "Soloists",
  "6": "Choir / Pit",
  "7": "FX / Misc",
  "8": "Spares",
};

export interface SceneDcaAssignment {
  /** Map of DCA slot ("1".."8") -> list of assigned mic channel labels */
  dcaChannels: Record<string, string[]>;
  swapNote?: string;
}

export interface ProductionMicPlotDcaConfig {
  dcaLabels: Record<string, string>;
  bySceneId: Record<string, SceneDcaAssignment>;
}

export interface MicPlotCastMember {
  personId: number;
  name: string;
  roles: string[];
  micNumber: string | null;
}

export interface MicPlotSceneInput {
  id: number;
  order: number;
  act: string;
  name: string;
  castNames: string[];
}

export interface MicPlotCell {
  micChannel: string;
  activeActors: string[];
  isActive: boolean;
  isDoubleBooked: boolean;
}

export interface MicSwapWarning {
  micChannel: string;
  fromActor: string;
  toActor: string;
  fromSceneId: number;
  fromSceneLabel: string;
  toSceneId: number;
  toSceneLabel: string;
  /** 0 = consecutive scenes (immediate back-to-back swap), 1 = one scene between */
  scenesBetween: number;
}

export interface MicPlotSceneRow {
  sceneId: number;
  sceneNumber: number;
  act: string;
  sceneName: string;
  cellsByMic: Record<string, MicPlotCell>;
  activeChannels: string[];
  mutedChannels: string[];
  incomingSwaps: MicSwapWarning[];
}

export interface MicPlotMatrix {
  micChannels: string[];
  actorsByMic: Record<string, string[]>;
  sharedChannels: string[];
  rows: MicPlotSceneRow[];
  swapWarnings: MicSwapWarning[];
}

/**
 * Normalizes a mic label cleanly (e.g. "1" -> "Mic 1", "mic 02" -> "Mic 2", "RF 4" -> "RF 4").
 */
export function normalizeMicChannel(raw: string | null | undefined): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (/^\d+$/.test(trimmed)) {
    return `Mic ${parseInt(trimmed, 10)}`;
  }
  const micNumMatch = /^mic\s*#?\s*0*(\d+)$/i.exec(trimmed);
  if (micNumMatch) {
    return `Mic ${parseInt(micNumMatch[1], 10)}`;
  }
  return trimmed;
}

/**
 * Natural numeric-aware comparator for mic channels ("Mic 2" before "Mic 10").
 */
export function compareMicChannels(a: string, b: string): number {
  const numA = /(\d+)/.exec(a);
  const numB = /(\d+)/.exec(b);
  if (numA && numB) {
    const prefixA = a.slice(0, numA.index).toLowerCase();
    const prefixB = b.slice(0, numB.index).toLowerCase();
    if (prefixA === prefixB) {
      const diff = Number(numA[1]) - Number(numB[1]);
      if (diff !== 0) return diff;
    }
  }
  return a.localeCompare(b);
}

/**
 * Normalizes raw `organizations.settings.micPlotDcaByShow[prodId]` into a safe config object.
 */
export function normalizeMicPlotDcaConfig(
  raw: ProductionMicPlotDcaConfig | null | undefined
): ProductionMicPlotDcaConfig {
  const dcaLabels: Record<string, string> = { ...DEFAULT_DCA_LABELS };
  if (raw?.dcaLabels && typeof raw.dcaLabels === "object") {
    for (const num of DCA_NUMBERS) {
      const key = String(num);
      const val = raw.dcaLabels[key];
      if (typeof val === "string" && val.trim()) {
        dcaLabels[key] = val.trim().slice(0, 40);
      }
    }
  }

  const bySceneId: Record<string, SceneDcaAssignment> = {};
  if (raw?.bySceneId && typeof raw.bySceneId === "object") {
    for (const [sceneKey, entry] of Object.entries(raw.bySceneId)) {
      if (!entry || typeof entry !== "object") continue;
      const dcaChannels: Record<string, string[]> = {};
      if (entry.dcaChannels && typeof entry.dcaChannels === "object") {
        for (const num of DCA_NUMBERS) {
          const k = String(num);
          const list = entry.dcaChannels[k];
          if (Array.isArray(list)) {
            const cleanList = Array.from(
              new Set(list.map((c) => normalizeMicChannel(String(c))).filter(Boolean))
            ).sort(compareMicChannels);
            if (cleanList.length > 0) dcaChannels[k] = cleanList;
          }
        }
      }
      bySceneId[String(sceneKey)] = {
        dcaChannels,
        swapNote: typeof entry.swapNote === "string" ? entry.swapNote.trim().slice(0, 300) : "",
      };
    }
  }

  return { dcaLabels, bySceneId };
}

/**
 * Builds the Scene × Wireless Mic Channel matrix and detects consecutive-scene
 * (or within `turnaroundWindow`) mic swaps plus same-scene double bookings.
 */
export function buildMicPlotMatrix(
  scenes: readonly MicPlotSceneInput[],
  castWithMics: readonly MicPlotCastMember[],
  turnaroundWindow: number = 1
): MicPlotMatrix {
  const actorsByMicMap = new Map<string, string[]>();
  const micByActorLower = new Map<string, string>();

  for (const member of castWithMics) {
    const channel = normalizeMicChannel(member.micNumber);
    if (!channel) continue;
    const cleanName = member.name.trim();
    if (!cleanName) continue;

    micByActorLower.set(cleanName.toLowerCase(), channel);
    const list = actorsByMicMap.get(channel) || [];
    if (!list.includes(cleanName)) list.push(cleanName);
    actorsByMicMap.set(channel, list);
  }

  const micChannels = Array.from(actorsByMicMap.keys()).sort(compareMicChannels);
  const actorsByMic: Record<string, string[]> = {};
  const sharedChannels: string[] = [];
  for (const ch of micChannels) {
    const list = actorsByMicMap.get(ch) || [];
    actorsByMic[ch] = list;
    if (list.length > 1) sharedChannels.push(ch);
  }

  const orderedScenes = [...scenes].sort((a, b) => a.order - b.order || a.id - b.id);
  const rows: MicPlotSceneRow[] = [];
  const swapWarnings: MicSwapWarning[] = [];

  // Track the last scene index & actor(s) that used each mic channel
  const lastUsageByMic = new Map<
    string,
    { sceneIdx: number; sceneId: number; sceneLabel: string; actors: string[] }
  >();

  orderedScenes.forEach((scene, idx) => {
    const cellsByMic: Record<string, MicPlotCell> = {};
    const activeChannels: string[] = [];
    const mutedChannels: string[] = [];
    const incomingSwaps: MicSwapWarning[] = [];

    const activeByMic = new Map<string, string[]>();
    for (const actorName of scene.castNames) {
      const clean = actorName.trim();
      if (!clean) continue;
      const ch = micByActorLower.get(clean.toLowerCase());
      if (!ch) continue;
      const list = activeByMic.get(ch) || [];
      if (!list.includes(clean)) list.push(clean);
      activeByMic.set(ch, list);
    }

    for (const ch of micChannels) {
      const activeActors = activeByMic.get(ch) || [];
      const isActive = activeActors.length > 0;
      const isDoubleBooked = activeActors.length > 1;
      cellsByMic[ch] = {
        micChannel: ch,
        activeActors,
        isActive,
        isDoubleBooked,
      };
      if (isActive) {
        activeChannels.push(ch);
        const prev = lastUsageByMic.get(ch);
        if (prev) {
          const gap = idx - prev.sceneIdx;
          const prevActorsKey = prev.actors.join(", ");
          const curActorsKey = activeActors.join(", ");
          const actorChanged =
            prev.actors.some((a) => !activeActors.includes(a)) ||
            activeActors.some((a) => !prev.actors.includes(a));
          if (actorChanged && gap > 0 && gap <= Math.max(1, turnaroundWindow)) {
            const warning: MicSwapWarning = {
              micChannel: ch,
              fromActor: prevActorsKey,
              toActor: curActorsKey,
              fromSceneId: prev.sceneId,
              fromSceneLabel: prev.sceneLabel,
              toSceneId: scene.id,
              toSceneLabel: scene.name,
              scenesBetween: gap - 1,
            };
            swapWarnings.push(warning);
            incomingSwaps.push(warning);
          }
        }
        lastUsageByMic.set(ch, {
          sceneIdx: idx,
          sceneId: scene.id,
          sceneLabel: scene.name,
          actors: activeActors,
        });
      } else {
        mutedChannels.push(ch);
      }
    }

    rows.push({
      sceneId: scene.id,
      sceneNumber: idx + 1,
      act: scene.act || "Act I",
      sceneName: scene.name,
      cellsByMic,
      activeChannels,
      mutedChannels,
      incomingSwaps,
    });
  });

  return {
    micChannels,
    actorsByMic,
    sharedChannels,
    rows,
    swapWarnings,
  };
}

function escapeCsvCell(val: string): string {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports a Behringer X32 / Wing Scene Sheet CSV with Active/Muted channels,
 * DCA 1–8 fader assignments, and automatic Mic Swap notes.
 */
export function exportX32WingSceneSheetCsv(
  matrix: MicPlotMatrix,
  rawConfig?: ProductionMicPlotDcaConfig | null
): string {
  const config = normalizeMicPlotDcaConfig(rawConfig);

  const dcaHeaders = DCA_NUMBERS.map((n) => {
    const label = config.dcaLabels[String(n)] || DEFAULT_DCA_LABELS[String(n)];
    return `DCA ${n} (${label})`;
  });

  const headers = [
    "Scene #",
    "Act",
    "Scene Name",
    "Active Channels",
    "Muted Channels",
    ...dcaHeaders,
    "Swap Notes",
  ].map(escapeCsvCell);

  const lines = matrix.rows.map((row) => {
    const sceneDca = config.bySceneId[String(row.sceneId)];
    const dcaCols = DCA_NUMBERS.map((n) => {
      const assigned = sceneDca?.dcaChannels?.[String(n)] || [];
      return assigned.join("; ");
    });

    const autoSwapNotes = row.incomingSwaps.map(
      (sw) =>
        `SWAP ${sw.micChannel}: ${sw.fromActor} -> ${sw.toActor} (after ${sw.fromSceneLabel})`
    );
    const manualNote = sceneDca?.swapNote?.trim() || "";
    const combinedNotes = [...autoSwapNotes, manualNote].filter(Boolean).join(" | ");

    return [
      String(row.sceneNumber),
      row.act,
      row.sceneName,
      row.activeChannels
        .map((ch) => `${ch} (${row.cellsByMic[ch]?.activeActors.join("/") || ""})`)
        .join("; "),
      row.mutedChannels.join("; "),
      ...dcaCols,
      combinedNotes,
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return [headers.join(","), ...lines].join("\n");
}
