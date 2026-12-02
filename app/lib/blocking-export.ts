import type {
  BlockingBeat,
  BlockingSetPiece,
  SceneBlockingData,
  StageZoneKey,
} from "@/db/schema/operations";

export const STAGE_ZONE_KEYS: readonly StageZoneKey[] = [
  "USL",
  "USC",
  "USR",
  "CSL",
  "CS",
  "CSR",
  "DSL",
  "DSC",
  "DSR",
] as const;

export interface LightingWashPreset {
  id: string;
  label: string;
  color: string; // hex or "off"
  swatch: string;
}

export const LIGHTING_WASH_PRESETS: LightingWashPreset[] = [
  { id: "warm", label: "Warm", color: "#fbbf24", swatch: "#fbbf24" },
  { id: "cool", label: "Cool", color: "#38bdf8", swatch: "#38bdf8" },
  { id: "amber", label: "Amber", color: "#f97316", swatch: "#f97316" },
  { id: "blue", label: "Blue", color: "#3b82f6", swatch: "#3b82f6" },
  { id: "off", label: "Blackout", color: "off", swatch: "#18181b" },
];

export interface ActiveMicEntry {
  channel: number;
  personId: string;
  name: string;
  roleName: string;
  shortLabel: string;
}

export interface ExportableScene {
  id: number;
  name: string;
  act?: string;
  blockingData: SceneBlockingData;
}

export function getLightingPresetLabel(colorValue?: string): string {
  if (!colorValue || colorValue === "off") return "Off";
  const match = LIGHTING_WASH_PRESETS.find(
    (p) => p.color.toLowerCase() === colorValue.toLowerCase()
  );
  return match ? match.label : colorValue;
}

export function formatLitZonesSummary(
  lightingZones?: Partial<Record<StageZoneKey, string>>
): string {
  if (!lightingZones) return "";
  const active: string[] = [];
  for (const zone of STAGE_ZONE_KEYS) {
    const val = lightingZones[zone];
    if (val && val !== "off") {
      active.push(`${zone} (${getLightingPresetLabel(val)})`);
    }
  }
  return active.join(", ");
}

export function extractAudioFilename(audioUrl?: string): string {
  if (!audioUrl) return "";
  const trimmed = audioUrl.trim();
  if (!trimmed) return "";
  try {
    const withoutQuery = trimmed.split("?")[0].split("#")[0];
    const segments = withoutQuery.split("/").filter(Boolean);
    const last = segments[segments.length - 1] || "";
    return decodeURIComponent(last);
  } catch {
    return trimmed;
  }
}

export function getActiveMicsForPositions(
  positions:
    | Record<
        string,
        { x: number; y: number }
      >
    | undefined,
  micAssignments:
    | Record<string, number>
    | undefined,
  castById: Map<
    string,
    {
      name: string;
      roleName: string;
    }
  >
): ActiveMicEntry[] {
  if (!micAssignments) return [];

  const entries: ActiveMicEntry[] = [];

  for (const personId of Object.keys(
    positions || {}
  )) {
    const channel =
      micAssignments[personId];

    if (
      !channel ||
      !Number.isFinite(channel) ||
      channel < 1 ||
      channel > 16
    ) {
      continue;
    }

    const actor =
      castById.get(personId);

    const name =
      actor?.name ||
      `Actor #${personId}`;

    const roleName =
      actor?.roleName || "";

    const primaryRole = roleName
      ? roleName.split("/")[0].trim()
      : "";

    const shortLabel =
      primaryRole ||
      name.split(/\s+/)[0] ||
      name;

    entries.push({
      channel,
      personId,
      name,
      roleName,
      shortLabel,
    });
  }

  return entries.sort(
    (left, right) =>
      left.channel - right.channel ||
      left.shortLabel.localeCompare(
        right.shortLabel
      )
  );
}

export function getActiveMicsForBeat(
  beat: BlockingBeat | null,
  micAssignments:
    | Record<string, number>
    | undefined,
  castById: Map<
    string,
    {
      name: string;
      roleName: string;
    }
  >
): ActiveMicEntry[] {
  return getActiveMicsForPositions(
    beat?.positions,
    micAssignments,
    castById
  );
}

function escapeCsvCell(
  value: unknown
): string {
  const text =
    value === null ||
    value === undefined
      ? ""
      : String(value);

  if (
    /[",\r\n]/.test(text)
  ) {
    return (
      `"` +
      text.replace(/"/g, `""`) +
      `"`
    );
  }

  return text;
}

export function buildTechCueSheetCsv(
  scenes: ExportableScene[],
  castById: Map<string, { name: string; roleName: string }>,
  sharedMicAssignments?: Record<string, number>
): string {
  const headers = [
    "Scene",
    "Beat #",
    "Beat Label",
    "Page",
    "Cue Line",
    "Sound Cue #",
    "Audio File",
    "Lighting Cue",
    "Lit Zones",
    "Active Mics",
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(",")];

  for (const scene of scenes) {
    const sceneLabel = scene.act ? `${scene.act} - ${scene.name}` : scene.name;
    const mergedMics = {
      ...(sharedMicAssignments || {}),
      ...(scene.blockingData.micAssignments || {}),
    };
    const beats = scene.blockingData.beats || [];

    for (let i = 0; i < beats.length; i++) {
      const beat = beats[i];
      const audioFile =
        extractAudioFilename(beat.audioUrl) || beat.soundCueTitle || "";
      const litZones = formatLitZonesSummary(beat.lightingZones);
      const activeMics = getActiveMicsForBeat(beat, mergedMics, castById)
        .map((m) => `Ch ${m.channel} ${m.shortLabel}`)
        .join(" • ");

      rows.push(
        [
          sceneLabel,
          beat.order || i + 1,
          beat.label || `Beat ${i + 1}`,
          beat.pageRef || "",
          beat.cueLine || "",
          beat.soundCueNumber || "",
          audioFile,
          beat.lightingCue || "",
          litZones,
          activeMics,
        ]
          .map(escapeCsvCell)
          .join(",")
      );
    }
  }

  return rows.join("\r\n");
}

function escapeAppleScriptString(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\r?\n/g, " ");
}

export function buildQLabAppleScript(
  productionTitle: string,
  scenes: ExportableScene[]
): string {
  const safeTitle = escapeAppleScriptString(productionTitle || "Production");
  const lines: string[] = [
    `-- ============================================================================`,
    `-- Open Backstage — Offline QLab Audio Cue Builder`,
    `-- Production: ${productionTitle || "Production"}`,
    `--`,
    `-- HOW TO USE (100% Offline Booth Setup):`,
    `-- 1. Place all audio files in: ~/Desktop/ShowAudio/`,
    `-- 2. Open your QLab 5 workspace (change .5 to .4 below if using QLab 4).`,
    `-- 3. Double-click this script to open in Script Editor, then press Run (Cmd+R).`,
    `-- ============================================================================`,
    ``,
    `set audioFolder to (POSIX path of (path to desktop)) & "ShowAudio/"`,
    ``,
    `tell application id "com.figure53.QLab.5"`,
    `  tell front workspace`,
    `    -- Create a Group cue for the show`,
    `    make type "Group"`,
    `    set showGroup to last item of (selected as list)`,
    `    set q name of showGroup to "${safeTitle} — Blocking Audio Cues"`,
    ``,
  ];

  let cueCount = 0;

  for (const scene of scenes) {
    const beats = scene.blockingData.beats || [];
    for (let i = 0; i < beats.length; i++) {
      const beat = beats[i];
      const filename = extractAudioFilename(beat.audioUrl);
      const hasAudioCue = Boolean(
        filename || beat.soundCueNumber?.trim() || beat.soundCueTitle?.trim()
      );
      if (!hasAudioCue) continue;

      cueCount += 1;
      const cueNum = beat.soundCueNumber?.trim() || `SQ-${cueCount}`;
      const beatTitle = beat.label?.trim() || `Beat ${beat.order || i + 1}`;
      const cueDisplayName = `[${cueNum}] ${beatTitle}`;
      const cueNotesParts = [
        scene.act ? `${scene.act} - ${scene.name}` : scene.name,
        beat.pageRef ? `p. ${beat.pageRef}` : "",
        beat.cueLine ? `Cue: ${beat.cueLine}` : "",
        beat.lightingCue ? `LX: ${beat.lightingCue}` : "",
      ].filter(Boolean);

      lines.push(`    -- ${escapeAppleScriptString(scene.name)} / Beat ${beat.order || i + 1}`);
      lines.push(`    make type "Audio"`);
      lines.push(`    set newCue to last item of (selected as list)`);
      lines.push(`    set q number of newCue to "${escapeAppleScriptString(cueNum)}"`);
      lines.push(`    set q name of newCue to "${escapeAppleScriptString(cueDisplayName)}"`);
      if (filename) {
        lines.push(
          `    set file target of newCue to (audioFolder & "${escapeAppleScriptString(filename)}")`
        );
      }
      if (cueNotesParts.length > 0) {
        lines.push(
          `    set notes of newCue to "${escapeAppleScriptString(cueNotesParts.join(" | "))}"`
        );
      }
      lines.push(``);
    }
  }

  if (cueCount === 0) {
    lines.push(`    -- No sound cues were attached to beats yet.`);
    lines.push(`    make type "Memo"`);
    lines.push(`    set emptyCue to last item of (selected as list)`);
    lines.push(`    set q name of emptyCue to "Add Sound Cues in Open Backstage Blocking Board"`);
    lines.push(``);
  }

  lines.push(`  end tell`);
  lines.push(`end tell`);
  lines.push(
    `display notification "Imported ${cueCount} audio cue(s) for ${safeTitle}." with title "Open Backstage -> QLab"`
  );

  return lines.join("\n");
}

// ============================================================================
// ZERO-COST AI BLOCKING PROMPT GENERATOR & JSON IMPORT/EXPORT
// ============================================================================

export interface AiPromptCastMember {
  personId: number;
  name: string;
  roleName: string;
}

export interface BuildAiBlockingPromptParams {
  productionTitle: string;
  sceneName: string;
  act?: string;
  cast: AiPromptCastMember[];
  existingSetPieces?: BlockingSetPiece[];
}

export function buildAiBlockingPrompt({
  productionTitle,
  sceneName,
  act,
  cast,
  existingSetPieces = [],
}: BuildAiBlockingPromptParams): string {
  const fullSceneTitle = act ? `${act} — ${sceneName}` : sceneName;

  const castLines =
    cast.length > 0
      ? cast.map((member) => {
          const role = member.roleName?.trim() || "Ensemble";
          return `- ${member.personId}: ${member.name} (${role})`;
        })
      : ["- (No cast assigned yet — use placeholder numeric IDs as strings, e.g. \"101\")"];

  const setPiecesSection =
    existingSetPieces.length > 0
      ? [
          `EXISTING SET PIECES (keep, reposition, or expand on these):`,
          JSON.stringify(existingSetPieces, null, 2),
        ].join("\n")
      : `EXISTING SET PIECES: None yet — feel free to add appropriate furniture/set pieces to "setPieces".`;

  return [
    `You are an experienced theatrical stage director creating 2D stage blocking for Open Backstage.`,
    ``,
    `PRODUCTION: ${productionTitle}`,
    `SCENE: ${fullSceneTitle}`,
    ``,
    `STAGE COORDINATE SYSTEM (Top-Down Proscenium View):`,
    `- x: 0..100 (Stage Right = 0, Center = 50, Stage Left = 100)`,
    `- y: 0..100 (Upstage / Back Wall = 0, Downstage / Audience Apron = 100)`,
    `- Stage Zones reference:`,
    `  * Upstage (USL / USC / USR): y around 18 (x: USR ~18, USC ~50, USL ~82)`,
    `  * Center Stage (CSL / CS / CSR): y around 50 (x: CSR ~18, CS ~50, CSL ~82)`,
    `  * Downstage (DSL / DSC / DSR): y around 82 (x: DSR ~18, DSC ~50, DSL ~82)`,
    `- Keep actors spaced at least 6–8 units apart so their stage tokens do not overlap.`,
    ``,
    `CAST LIST (use these exact personId strings as keys in each beat's "positions" map):`,
    ...castLines,
    ``,
    setPiecesSection,
    ``,
    `REQUIRED OUTPUT TYPE (TypeScript shape for SceneBlockingData):`,
    `interface SceneBlockingData {`,
    `  setPieces: Array<{`,
    `    id: string;`,
    `    label: string;`,
    `    shape: "rect" | "circle" | "block";`,
    `    x: number; // 0..100`,
    `    y: number; // 0..100`,
    `    w: number; // 3..40`,
    `    h: number; // 3..30`,
    `    rotation?: number; // degrees`,
    `    color?: string; // hex color, e.g. "#78350f"`,
    `  }>;`,
    `  beats: Array<{`,
    `    id: string;`,
    `    order: number; // 1, 2, 3...`,
    `    label: string; // short beat title`,
    `    pageRef?: string;`,
    `    cueLine?: string;`,
    `    notes?: string; // concise staging & movement notes`,
    `    lightingCue?: string; // e.g. "LQ 12"`,
    `    soundCueNumber?: string; // e.g. "SQ-4"`,
    `    soundCueTitle?: string;`,
    `    lightingZones?: Partial<Record<"USL"|"USC"|"USR"|"CSL"|"CS"|"CSR"|"DSL"|"DSC"|"DSR", string>>; // hex wash color or "off"`,
    `    positions: Record<string, { x: number; y: number }>; // key is personId string from CAST LIST`,
    `  }>;`,
    `}`,
    ``,
    `INSTRUCTIONS:`,
    `1. Create a clear sequence of blocking beats for "${fullSceneTitle}" showing entrances, crosses, strong stage pictures, and exits.`,
    `2. Only use real personId keys from the CAST LIST above inside "positions".`,
    `3. Output ONLY raw valid JSON matching SceneBlockingData. Do NOT include any explanation, commentary, or markdown prose outside the JSON.`,
  ].join("\n");
}

export function stripJsonCodeFences(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  const fenced = trimmed.match(/^```(?:json|JSON)?\s*\r?\n?([\s\S]*?)\r?\n?```$/);
  if (fenced) {
    return fenced[1].trim();
  }
  return trimmed;
}

export interface BlockingJsonImportSummary {
  beatCount: number;
  setPieceCount: number;
  uniqueActorsPlaced: number;
  totalPlacements: number;
}

export type BlockingJsonValidationResult =
  | {
      ok: true;
      data: SceneBlockingData;
      summary: BlockingJsonImportSummary;
    }
  | {
      ok: false;
      error: string;
    };

function clampCoord(val: number, min: number, max: number): number {
  return Math.round(Math.max(min, Math.min(max, val)) * 10) / 10;
}

const VALID_ZONE_SET = new Set<string>(STAGE_ZONE_KEYS);

export function parseAndValidateBlockingJson(
  raw: string,
  baseData?: SceneBlockingData
): BlockingJsonValidationResult {
  const cleaned = stripJsonCodeFences(raw);
  if (!cleaned) {
    return {
      ok: false,
      error: "Paste JSON returned by an LLM to preview and import.",
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid JSON syntax";
    return {
      ok: false,
      error: `Malformed JSON: ${msg}`,
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Root JSON value must be an object containing "beats" and "setPieces".',
    };
  }

  const obj = parsed as Record<string, unknown>;

  if (!Array.isArray(obj.setPieces)) {
    return {
      ok: false,
      error: '"setPieces" must be an array (use [] if there are no set pieces).',
    };
  }

  if (!Array.isArray(obj.beats) || obj.beats.length === 0) {
    return {
      ok: false,
      error: '"beats" must be a non-empty array with at least one blocking beat.',
    };
  }

  const normalizedSetPieces: BlockingSetPiece[] = [];
  for (let i = 0; i < obj.setPieces.length; i++) {
    const item = obj.setPieces[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return {
        ok: false,
        error: `setPieces[${i}] must be an object.`,
      };
    }
    const p = item as Record<string, unknown>;
    const shape =
      p.shape === "circle" || p.shape === "block" || p.shape === "rect"
        ? p.shape
        : "rect";
    const xNum = Number(p.x ?? 50);
    const yNum = Number(p.y ?? 32);
    const wNum = Number(p.w ?? 14);
    const hNum = Number(p.h ?? 8);
    if (!Number.isFinite(xNum) || !Number.isFinite(yNum)) {
      return {
        ok: false,
        error: `setPieces[${i}] has non-numeric x/y coordinates.`,
      };
    }

    normalizedSetPieces.push({
      id:
        typeof p.id === "string" && p.id.trim()
          ? p.id.trim()
          : `piece-${i + 1}`,
      label:
        typeof p.label === "string" && p.label.trim()
          ? p.label.trim().slice(0, 60)
          : `Set Piece ${i + 1}`,
      shape,
      x: clampCoord(xNum, 0, 100),
      y: clampCoord(yNum, 0, 100),
      w: clampCoord(Number.isFinite(wNum) ? wNum : 14, 2, 60),
      h: clampCoord(Number.isFinite(hNum) ? hNum : 8, 2, 60),
      rotation:
        typeof p.rotation === "number" && Number.isFinite(p.rotation)
          ? p.rotation % 360
          : 0,
      color:
        typeof p.color === "string" && p.color.trim()
          ? p.color.trim()
          : undefined,
    });
  }

  const uniqueActorIds = new Set<string>();
  let totalPlacements = 0;
  const normalizedBeats: BlockingBeat[] = [];

  for (let i = 0; i < obj.beats.length; i++) {
    const item = obj.beats[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return {
        ok: false,
        error: `beats[${i}] must be an object.`,
      };
    }
    const b = item as Record<string, unknown>;
    if (!b.positions || typeof b.positions !== "object" || Array.isArray(b.positions)) {
      return {
        ok: false,
        error: `beats[${i}] must include a "positions" object keyed by personId.`,
      };
    }

    const rawPositions = b.positions as Record<string, unknown>;
    const positions: Record<string, { x: number; y: number }> = {};

    for (const [personId, coords] of Object.entries(rawPositions)) {
      if (!coords || typeof coords !== "object" || Array.isArray(coords)) {
        return {
          ok: false,
          error: `beats[${i}].positions["${personId}"] must be an object with numeric x and y.`,
        };
      }
      const c = coords as Record<string, unknown>;
      if (
        typeof c.x !== "number" ||
        !Number.isFinite(c.x) ||
        typeof c.y !== "number" ||
        !Number.isFinite(c.y)
      ) {
        return {
          ok: false,
          error: `beats[${i}].positions["${personId}"] must have finite numeric x and y coordinates.`,
        };
      }
      const key = String(personId).trim();
      if (!key) continue;
      positions[key] = {
        x: clampCoord(c.x, 0, 100),
        y: clampCoord(c.y, 0, 100),
      };
      uniqueActorIds.add(key);
      totalPlacements += 1;
    }

    const lightingZones: Partial<Record<StageZoneKey, string>> = {};
    if (
      b.lightingZones &&
      typeof b.lightingZones === "object" &&
      !Array.isArray(b.lightingZones)
    ) {
      for (const [zone, color] of Object.entries(
        b.lightingZones as Record<string, unknown>
      )) {
        if (VALID_ZONE_SET.has(zone) && typeof color === "string" && color.trim()) {
          lightingZones[zone as StageZoneKey] = color.trim().slice(0, 32);
        }
      }
    }

    normalizedBeats.push({
      id:
        typeof b.id === "string" && b.id.trim()
          ? b.id.trim()
          : `beat-${i + 1}`,
      order: i + 1,
      label:
        typeof b.label === "string" && b.label.trim()
          ? b.label.trim().slice(0, 100)
          : `Beat ${i + 1}`,
      pageRef: typeof b.pageRef === "string" ? b.pageRef.slice(0, 30) : "",
      cueLine: typeof b.cueLine === "string" ? b.cueLine.slice(0, 240) : "",
      notes: typeof b.notes === "string" ? b.notes.slice(0, 2000) : "",
      lightingCue:
        typeof b.lightingCue === "string" ? b.lightingCue.slice(0, 60) : "",
      soundCueNumber:
        typeof b.soundCueNumber === "string" ? b.soundCueNumber.slice(0, 40) : "",
      soundCueTitle:
        typeof b.soundCueTitle === "string" ? b.soundCueTitle.slice(0, 140) : "",
      audioUrl: typeof b.audioUrl === "string" ? b.audioUrl.slice(0, 1000) : "",
      lightingZones,
      positions,
    });
  }

  const micAssignments: Record<string, number> = {
    ...(baseData?.micAssignments || {}),
  };
  if (
    obj.micAssignments &&
    typeof obj.micAssignments === "object" &&
    !Array.isArray(obj.micAssignments)
  ) {
    for (const [pid, ch] of Object.entries(
      obj.micAssignments as Record<string, unknown>
    )) {
      const num = Number(ch);
      if (Number.isInteger(num) && num >= 1 && num <= 16) {
        micAssignments[pid] = num;
      }
    }
  }

  const data: SceneBlockingData = {
    shareWithCast:
      typeof obj.shareWithCast === "boolean"
        ? obj.shareWithCast
        : baseData?.shareWithCast ?? false,
    stageConfig: baseData?.stageConfig ?? {
      widthFt: 36,
      depthFt: 24,
      showGrid: true,
      showApron: true,
    },
    setPieces: normalizedSetPieces,
    beats: normalizedBeats,
    micAssignments,
  };

  return {
    ok: true,
    data,
    summary: {
      beatCount: normalizedBeats.length,
      setPieceCount: normalizedSetPieces.length,
      uniqueActorsPlaced: uniqueActorIds.size,
      totalPlacements,
    },
  };
}

export function serializeSceneBlockingJson(data: SceneBlockingData): string {
  return JSON.stringify(data, null, 2);
}
