// scripts/she-stoops-qa-seed.ts
// Self-contained builder for the QA tenant's primary production:
// "She Stoops to Conquer" by Oliver Goldsmith (Acts I-V & Epilogue).
//
// Parses the 5 OpenBackstage Production Script Markdown files in
// `scripts/fixtures/she-stoops/` through `parseScriptText()` from
// `app/lib/blocking-script.ts` and attaches rich 2D/3D blocking beats,
// spatial staging, set pieces, facing angles, lighting zones, and fixture
// overrides adapted from `demo-she-stoops.ts`.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseScriptText,
  positionsToBlockingState,
  type ParsedScriptLineInput,
} from "../app/lib/blocking-script.ts";
import {
  getActorColor,
  getStagePresetById,
  stagePresetToVenueProfile,
} from "../app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts";
import type {
  BlockingBeat,
  BlockingSetPiece,
  FixtureCueOverride,
  SceneBlockingData,
  StageZoneKey,
} from "../db/schema/operations.ts";
import type { VenueStageProfile } from "../db/schema/productions.ts";
import type {
  ScriptCharacter,
  ScriptElement,
  ShowScriptDocument,
} from "../src/types/script.ts";
import { validateAndNormalizeScriptDocument } from "../app/lib/script-document-validation.ts";
import {
  parseMusicXml,
  type MusicXmlCueMapping,
  type MusicXmlSyncState,
} from "../app/lib/musicxml-sync.ts";
import type {
  ChoreoDirection,
  ChoreoMoveId,
  ChoreoRippleOffset,
} from "../app/lib/choreo-motion-helpers.ts";
import {
  THREE_JOLLY_PIGEONS_BEAT_IDS,
  THREE_JOLLY_PIGEONS_SONG_BEATS,
} from "../app/lib/three-jolly-pigeons-song.ts";

export { THREE_JOLLY_PIGEONS_BEAT_IDS };

export const QA_ACTIVE_SHOW_TITLE = "She Stoops to Conquer";
export const QA_OLD_PRETEND_SHOW_TITLE = "QA Test Show: Active";
export const THREE_JOLLY_PIGEONS_ASSET_ID = "three-jolly-pigeons";
export const THREE_JOLLY_PIGEONS_TITLE =
  "The Three Jolly Pigeons (Toroddle, Toroddle, Toroll!)";

export function buildThreeJollyPigeonsSyncState(
  beatIds: readonly string[] = THREE_JOLLY_PIGEONS_BEAT_IDS
): MusicXmlSyncState {
  const localMusicDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../src/data/scripts/music"
  );
  const cwdMusicDir = path.join(process.cwd(), "src/data/scripts/music");
  const musicDir = existsSync(localMusicDir) ? localMusicDir : cwdMusicDir;
  const templatePath = path.join(musicDir, `${THREE_JOLLY_PIGEONS_ASSET_ID}.template.musicxml`);
  const localPath = path.join(musicDir, `${THREE_JOLLY_PIGEONS_ASSET_ID}.musicxml`);
  let xmlText = "";
  try {
    xmlText = readFileSync(templatePath, "utf8");
  } catch {
    xmlText = readFileSync(localPath, "utf8");
  }
  const parsed = parseMusicXml(xmlText);
  if (!parsed.ok) {
    throw new Error(`Failed to parse Three Jolly Pigeons MusicXML: ${parsed.error}`);
  }
  const cueById = new Map(THREE_JOLLY_PIGEONS_SONG_BEATS.map((beat) => [beat.id, beat]));
  const mappings: MusicXmlCueMapping[] = beatIds.map((beatId, idx) => {
    const cue = cueById.get(beatId);
    return {
      beatId,
      measureNumber: cue?.measureNumber ?? parsed.score.measures[idx]?.number ?? idx + 1,
      beat: cue?.beat ?? 1,
    };
  });
  return {
    title: parsed.score.title,
    fileName: `${THREE_JOLLY_PIGEONS_ASSET_ID}.musicxml`,
    defaultTempoBpm: parsed.score.defaultTempoBpm,
    measures: parsed.score.measures,
    rehearsalMarks: parsed.score.rehearsalMarks,
    totalDurationSec: parsed.score.totalDurationSec,
    mappings,
  };
}

const LEGACY_PIGEONS_BEAT_IDS = new Set<string>([
  "a1s2-b2",
  "s2-b1",
  ...THREE_JOLLY_PIGEONS_BEAT_IDS,
]);

/**
 * Idempotently replaces any prior "Three Jolly Pigeons" song beat(s) (`a1s2-b2`,
 * `s2-b1`, or `a1s2-m*`) with the full-song choreography sequence, preserving
 * any surrounding non-song beats and renumbering `order`.
 */
export function mergeThreeJollyPigeonsBeats(
  existingBeats: readonly BlockingBeat[],
  songBeats: readonly BlockingBeat[]
): BlockingBeat[] {
  const firstSongIdx = existingBeats.findIndex((b) => LEGACY_PIGEONS_BEAT_IDS.has(b.id));
  const preserved = existingBeats.filter((b) => !LEGACY_PIGEONS_BEAT_IDS.has(b.id));

  let insertAt: number;
  if (firstSongIdx >= 0) {
    // Count how many non-song beats appeared before the first existing song beat
    insertAt = existingBeats
      .slice(0, firstSongIdx)
      .filter((b) => !LEGACY_PIGEONS_BEAT_IDS.has(b.id)).length;
  } else {
    const openingIdx = preserved.findIndex((b) => b.id === "a1s2-b1");
    insertAt = openingIdx >= 0 ? openingIdx + 1 : 0;
  }

  const merged = [
    ...preserved.slice(0, insertAt),
    ...songBeats,
    ...preserved.slice(insertAt),
  ];

  return merged.map((beat, index) => ({
    ...beat,
    order: index + 1,
  }));
}


export const QA_OLD_DUMMY_CAST_NAMES: readonly string[] = [
  "Alex Rivera",
  "Jordan Kim",
  "Taylor Brooks",
  "Morgan Patel",
  "Riley Chen",
  "Avery Morales",
  "Quinn Foster",
  "Parker Hayes",
];

export const QA_OLD_DUMMY_ROLE_NAMES: readonly string[] = [
  "Lead Role",
  "Co-Lead",
  "Supporting Lead",
  "Comic Relief",
  "Mentor",
  "Antagonist",
  "Featured Dancer",
  "Featured Vocalist",
  "Ensemble",
  "Kiosk Swing",
];

export type SheStoopsCharacterKey =
  | "HARDCASTLE"
  | "MRS_HARDCASTLE"
  | "KATE"
  | "MARLOW"
  | "TONY"
  | "CONSTANCE"
  | "HASTINGS"
  | "SIR_CHARLES"
  | "DIGGORY"
  | "LANDLORD"
  | "MAID"
  | "ROGER"
  | "FIRST_SERVANT"
  | "SECOND_SERVANT"
  | "THIRD_SERVANT"
  | "FIRST_FELLOW"
  | "SECOND_FELLOW"
  | "THIRD_FELLOW"
  | "FOURTH_FELLOW";

export interface SheStoopsCastSpec {
  key: SheStoopsCharacterKey;
  roleName: string;
  roleType: "Lead" | "Supporting" | "Featured" | "Ensemble";
  vocalRange: string;
  firstName: string;
  lastName: string;
  dob: string;
  heightInches: number;
  tShirtSize: string;
  paidFees: boolean;
  /** Audition number when the actor has a seeded audition row (null for kiosk-only cast). */
  auditionNumber: string | null;
  micChannel?: number;
  /** True for Sam Tester (Pat Parent's child, used by parent/RBAC/audition Playwright specs). */
  isSamTester?: boolean;
  /** True for Kiosk Probe (used by offline rehearsal check-in kiosk Playwright spec). */
  isKioskProbe?: boolean;
}

export const SHE_STOOPS_CAST_SPECS: readonly SheStoopsCastSpec[] = [
  {
    key: "TONY",
    roleName: "Tony Lumpkin",
    roleType: "Lead",
    vocalRange: "Tenor / Baritone",
    firstName: "Sam",
    lastName: "Tester",
    dob: "2012-05-10",
    heightInches: 67, // 5'7" — broad comic build
    tShirtSize: "Adult XL",
    paidFees: false,
    auditionNumber: "101",
    micChannel: 5,
    isSamTester: true,
  },
  {
    key: "HARDCASTLE",
    roleName: "Mr. Hardcastle",
    roleType: "Lead",
    vocalRange: "Baritone",
    firstName: "Arthur",
    lastName: "Pendelton",
    dob: "2008-04-12",
    heightInches: 72, // 6'0" — broad patriarch build
    tShirtSize: "Adult XL",
    paidFees: true,
    auditionNumber: "102",
    micChannel: 1,
  },
  {
    key: "MRS_HARDCASTLE",
    roleName: "Mrs. Hardcastle",
    roleType: "Lead",
    vocalRange: "Alto / Mezzo",
    firstName: "Beatrice",
    lastName: "Thornton",
    dob: "2009-02-18",
    heightInches: 65, // 5'5" — broad period silhouette
    tShirtSize: "Adult XL",
    paidFees: true,
    auditionNumber: "103",
    micChannel: 2,
  },
  {
    key: "KATE",
    roleName: "Kate Hardcastle",
    roleType: "Lead",
    vocalRange: "Soprano",
    firstName: "Clara",
    lastName: "Vance",
    dob: "2009-07-24",
    heightInches: 66, // 5'6" — slim build
    tShirtSize: "Adult S",
    paidFees: true,
    auditionNumber: "104",
    micChannel: 3,
  },
  {
    key: "MARLOW",
    roleName: "Charles Marlow",
    roleType: "Lead",
    vocalRange: "Tenor",
    firstName: "Julian",
    lastName: "Sterling",
    dob: "2008-11-05",
    heightInches: 73, // 6'1" — tall slim build
    tShirtSize: "Adult M",
    paidFees: true,
    auditionNumber: "105",
    micChannel: 6,
  },
  {
    key: "CONSTANCE",
    roleName: "Constance Neville",
    roleType: "Supporting",
    vocalRange: "Soprano",
    firstName: "Eleanor",
    lastName: "Shaw",
    dob: "2010-03-19",
    heightInches: 62, // 5'2" — petite slim build
    tShirtSize: "Youth L",
    paidFees: true,
    auditionNumber: "106",
    micChannel: 4,
  },
  {
    key: "HASTINGS",
    roleName: "George Hastings",
    roleType: "Supporting",
    vocalRange: "Baritone / Tenor",
    firstName: "Henry",
    lastName: "Caldwell",
    dob: "2008-09-14",
    heightInches: 71, // 5'11" — average build
    tShirtSize: "Adult L",
    paidFees: true,
    auditionNumber: "107",
    micChannel: 7,
  },
  {
    key: "SIR_CHARLES",
    roleName: "Sir Charles Marlow",
    roleType: "Supporting",
    vocalRange: "Bass / Baritone",
    firstName: "Reginald",
    lastName: "Sterling",
    dob: "2008-01-30",
    heightInches: 72, // 6'0" — average build
    tShirtSize: "Adult L",
    paidFees: false,
    auditionNumber: "108",
    micChannel: 10,
  },
  {
    key: "DIGGORY",
    roleName: "Diggory",
    roleType: "Featured",
    vocalRange: "Baritone",
    firstName: "Tobias",
    lastName: "Finch",
    dob: "2010-06-11",
    heightInches: 68, // 5'8" — average build
    tShirtSize: "Adult M",
    paidFees: true,
    auditionNumber: "109",
    micChannel: 8,
  },
  {
    key: "LANDLORD",
    roleName: "Landlord",
    roleType: "Featured",
    vocalRange: "Bass",
    firstName: "Giles",
    lastName: "Bramwell",
    dob: "2009-10-08",
    heightInches: 70, // 5'10" — broad build
    tShirtSize: "Adult XXL",
    paidFees: true,
    auditionNumber: "110",
    micChannel: 9,
  },
  {
    key: "MAID",
    roleName: "Pimple (Maid)",
    roleType: "Featured",
    vocalRange: "Mezzo",
    firstName: "Phoebe",
    lastName: "Ashworth",
    dob: "2011-08-15",
    heightInches: 63, // 5'3" — slim build
    tShirtSize: "Adult XS",
    paidFees: true,
    auditionNumber: "111",
    micChannel: 11,
  },
  {
    key: "ROGER",
    roleName: "Roger",
    roleType: "Featured",
    vocalRange: "Tenor",
    firstName: "Oliver",
    lastName: "Hawthorne",
    dob: "2010-12-03",
    heightInches: 69, // 5'9" — average build
    tShirtSize: "Adult M",
    paidFees: true,
    auditionNumber: "112",
    micChannel: 12,
  },
  {
    key: "FIRST_SERVANT",
    roleName: "First Servant",
    roleType: "Ensemble",
    vocalRange: "Tenor",
    firstName: "Nathaniel",
    lastName: "Brooks",
    dob: "2011-05-22",
    heightInches: 66, // 5'6" — slim build
    tShirtSize: "Adult S",
    paidFees: true,
    auditionNumber: "113",
    micChannel: 13,
  },
  {
    key: "SECOND_SERVANT",
    roleName: "Second Servant",
    roleType: "Ensemble",
    vocalRange: "Mezzo",
    firstName: "Lydia",
    lastName: "Pemberton",
    dob: "2012-01-17",
    heightInches: 64, // 5'4" — slim build
    tShirtSize: "Adult S",
    paidFees: true,
    auditionNumber: "114",
    micChannel: 14,
  },
  {
    key: "THIRD_SERVANT",
    roleName: "Third Servant",
    roleType: "Ensemble",
    vocalRange: "Tenor / Alto",
    firstName: "Simon",
    lastName: "Redgrave",
    dob: "2012-09-29",
    heightInches: 65, // 5'5" — average build
    tShirtSize: "Youth XL",
    paidFees: false,
    auditionNumber: "115",
  },
  {
    key: "FIRST_FELLOW",
    roleName: "First Fellow",
    roleType: "Ensemble",
    vocalRange: "Baritone",
    firstName: "Edward",
    lastName: "Merrick",
    dob: "2009-05-06",
    heightInches: 70, // 5'10" — average build
    tShirtSize: "Adult L",
    paidFees: true,
    auditionNumber: "116",
    micChannel: 15,
  },
  {
    key: "SECOND_FELLOW",
    roleName: "Second Fellow",
    roleType: "Ensemble",
    vocalRange: "Bass",
    firstName: "Barnaby",
    lastName: "Croft",
    dob: "2010-04-21",
    heightInches: 68, // 5'8" — broad build
    tShirtSize: "Adult XL",
    paidFees: true,
    auditionNumber: "117",
    micChannel: 16,
  },
  {
    key: "THIRD_FELLOW",
    roleName: "Third Fellow",
    roleType: "Ensemble",
    vocalRange: "Tenor",
    firstName: "Wesley",
    lastName: "Aldridge",
    dob: "2011-02-14",
    heightInches: 67, // 5'7" — average build
    tShirtSize: "Adult M",
    paidFees: true,
    auditionNumber: "118",
  },
  {
    key: "FOURTH_FELLOW",
    roleName: "Fourth Fellow",
    roleType: "Ensemble",
    vocalRange: "Mezzo / Tenor",
    firstName: "Kiosk",
    lastName: "Probe",
    dob: "2013-04-04",
    heightInches: 63, // 5'3" — slim build
    tShirtSize: "Youth L",
    paidFees: true,
    auditionNumber: null,
    isKioskProbe: true,
  },
];

export function getSpotsylvaniaStageProfile(): VenueStageProfile {
  return stagePresetToVenueProfile(getStagePresetById("spotsylvania-hs"));
}

const SPOTSYLVANIA_STAGE_CONFIG = {
  widthFt: 44,
  depthFt: 30,
  showGrid: true,
  showApron: true,
};

const WARM_PARLOR_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "#fbbf24",
  USC: "#f97316",
  USR: "#fbbf24",
  CSL: "#fbbf24",
  CS: "#fbbf24",
  CSR: "#fbbf24",
  DSL: "#fbbf24",
  DSC: "#fbbf24",
  DSR: "#fbbf24",
};

const TAVERN_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "off",
  USC: "#f97316",
  USR: "#f97316",
  CSL: "#f97316",
  CS: "#fbbf24",
  CSR: "#f97316",
  DSL: "off",
  DSC: "#f97316",
  DSR: "#f97316",
};

const TENSE_PARLOR_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "#f97316",
  USC: "#fbbf24",
  USR: "#3b82f6",
  CSL: "#f97316",
  CS: "#fbbf24",
  CSR: "#f97316",
  DSL: "#fbbf24",
  DSC: "#fbbf24",
  DSR: "#fbbf24",
};

const MOONLIT_GARDEN_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "#3b82f6",
  USC: "#3b82f6",
  USR: "#3b82f6",
  CSL: "#38bdf8",
  CS: "#38bdf8",
  CSR: "#38bdf8",
  DSL: "#3b82f6",
  DSC: "#38bdf8",
  DSR: "#3b82f6",
};

const GARDEN_LANTERN_RECONCILIATION_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "#3b82f6",
  USC: "#38bdf8",
  USR: "#3b82f6",
  CSL: "#fbbf24",
  CS: "#fbbf24",
  CSR: "#fbbf24",
  DSL: "#fbbf24",
  DSC: "#fbbf24",
  DSR: "#fbbf24",
};

const EPILOGUE_SPOT_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "off",
  USC: "off",
  USR: "off",
  CSL: "off",
  CS: "#fbbf24",
  CSR: "off",
  DSL: "off",
  DSC: "#fde68a",
  DSR: "off",
};

const TAVERN_CANDLE_OVERRIDES: FixtureCueOverride[] = [
  {
    fixtureId: "wash-cs",
    enabled: true,
    intensity: 0.95,
    color: "#fbbf24",
    effect: { type: "candle-flicker", speedHz: 3.2 },
  },
  {
    fixtureId: "wash-usc",
    enabled: true,
    intensity: 0.85,
    color: "#f97316",
    effect: { type: "candle-flicker", speedHz: 2.6 },
  },
  {
    fixtureId: "wash-usl",
    enabled: false,
    intensity: 0,
  },
  {
    fixtureId: "wash-dsl",
    enabled: false,
    intensity: 0,
  },
];

const MOONLIGHT_GARDEN_OVERRIDES: FixtureCueOverride[] = [
  {
    fixtureId: "wash-cs",
    enabled: true,
    intensity: 0.72,
    color: "#38bdf8",
    effect: { type: "steady" },
  },
  {
    fixtureId: "wash-dsc",
    enabled: true,
    intensity: 0.78,
    color: "#60a5fa",
    effect: { type: "steady" },
  },
  {
    fixtureId: "wash-usc",
    enabled: true,
    intensity: 0.55,
    color: "#1d4ed8",
    effect: { type: "steady" },
  },
];

const LANTERN_REVEAL_OVERRIDES: FixtureCueOverride[] = [
  {
    fixtureId: "wash-dsc",
    enabled: true,
    intensity: 1,
    color: "#fde68a",
    effect: { type: "candle-flicker", speedHz: 2.0 },
  },
  {
    fixtureId: "wash-cs",
    enabled: true,
    intensity: 0.95,
    color: "#fbbf24",
    effect: { type: "steady" },
  },
  {
    fixtureId: "wash-usc",
    enabled: true,
    intensity: 0.45,
    color: "#38bdf8",
    effect: { type: "steady" },
  },
];

const EPILOGUE_SOLO_OVERRIDES: FixtureCueOverride[] = [
  {
    fixtureId: "wash-dsc",
    enabled: true,
    intensity: 1,
    color: "#fef3c7",
    targetNormalized: { x: 0.5, z: 0.85 },
    effect: { type: "steady" },
  },
  {
    fixtureId: "wash-usl",
    enabled: false,
    intensity: 0,
  },
  {
    fixtureId: "wash-usc",
    enabled: false,
    intensity: 0,
  },
  {
    fixtureId: "wash-usr",
    enabled: false,
    intensity: 0,
  },
];

const CURTAIN_BLACKOUT_OVERRIDES: FixtureCueOverride[] = [
  { fixtureId: "wash-usl", enabled: false, intensity: 0 },
  { fixtureId: "wash-usc", enabled: false, intensity: 0 },
  { fixtureId: "wash-usr", enabled: false, intensity: 0 },
  { fixtureId: "wash-csl", enabled: false, intensity: 0 },
  { fixtureId: "wash-cs", enabled: false, intensity: 0 },
  { fixtureId: "wash-csr", enabled: false, intensity: 0 },
  { fixtureId: "wash-dsl", enabled: false, intensity: 0 },
  { fixtureId: "wash-dsc", enabled: false, intensity: 0 },
  { fixtureId: "wash-dsr", enabled: false, intensity: 0 },
];

interface CharacterPositionSpec {
  x: number;
  y: number;
  facingDeg: number;
  choreoMove?: ChoreoMoveId;
  choreoDirection?: ChoreoDirection;
  choreoRippleOffset?: ChoreoRippleOffset;
}

type CharacterPositions = Partial<
  Record<SheStoopsCharacterKey, CharacterPositionSpec>
>;

interface BeatTemplate {
  id: string;
  label: string;
  durationSec?: number;
  bpm?: number;
  countNotes?: string;
  pageRef: string;
  cueLine: string;
  notes: string;
  lightingCue: string;
  soundCueNumber?: string;
  soundCueTitle?: string;
  lightingZones: Partial<Record<StageZoneKey, string>>;
  fixtureOverrides?: FixtureCueOverride[];
  positions: CharacterPositions;
  /** Matches the parsed script line where this blocking keyframe is attached. */
  matchLine: (
    line: ParsedScriptLineInput,
    index: number,
    total: number,
    lines?: readonly ParsedScriptLineInput[]
  ) => boolean;
}

interface SceneTemplate {
  key: string;
  sceneName: string;
  act: string;
  sceneType: string;
  location: string;
  sortOrder: number;
  pages: string;
  musicLoad: number;
  danceLoad: number;
  blockingLoad: number;
  featuredRoles: SheStoopsCharacterKey[];
  setPieces: BlockingSetPiece[];
  beats: BeatTemplate[];
}

function pos(
  x: number,
  y: number,
  facingDeg = 0,
  choreoMove?: ChoreoMoveId,
  choreoDirection?: ChoreoDirection,
  choreoRippleOffset?: ChoreoRippleOffset
): CharacterPositionSpec {
  return {
    x,
    y,
    facingDeg,
    ...(choreoMove ? { choreoMove } : {}),
    ...(choreoDirection ? { choreoDirection } : {}),
    ...(choreoRippleOffset !== undefined ? { choreoRippleOffset } : {}),
  };
}

function includesCI(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

/** Exact lyric match, counting identical lines (the refrain is sung three times). */
function matchSongLyric(expected: string, occurrence: number) {
  const target = expected.trim().toLowerCase();
  return (
    line: ParsedScriptLineInput,
    index: number,
    _total: number,
    lines?: readonly ParsedScriptLineInput[]
  ) => {
    if (!lines) return false;
    if (line.lineType !== "lyric" || line.lineText.trim().toLowerCase() !== target) return false;
    let seen = 0;
    for (let i = 0; i <= index; i += 1) {
      const candidate = lines[i];
      if (candidate?.lineType === "lyric" && candidate.lineText.trim().toLowerCase() === target) {
        seen += 1;
      }
    }
    return seen === occurrence;
  };
}

function threeJollyPigeonsBeatTemplates(): BeatTemplate[] {
  return THREE_JOLLY_PIGEONS_SONG_BEATS.map((spec, index) => ({
    id: spec.id,
    label: spec.label,
    durationSec: spec.durationSec,
    bpm: 120,
    countNotes: spec.countNotes,
    pageRef: "p. 14",
    cueLine: spec.cueLine,
    notes: spec.notes,
    lightingCue: "LX 201 — Tavern Candlelight",
    ...(index === 0
      ? {
          soundCueNumber: "SQ-03",
          soundCueTitle: THREE_JOLLY_PIGEONS_TITLE,
        }
      : {}),
    lightingZones: TAVERN_WASH,
    fixtureOverrides: TAVERN_CANDLE_OVERRIDES,
    positions: spec.positions,
    matchLine: matchSongLyric(spec.cueLine, spec.lyricOccurrence),
  }));
}

const SCENE_TEMPLATES: readonly SceneTemplate[] = [
  {
    key: "act1-sc1",
    sceneName: "Act I, Scene 1: Hardcastle's Chamber",
    act: "Act I",
    sceneType: "Dialogue",
    location: "Hardcastle's Chamber",
    sortOrder: 1,
    pages: "pp. 1–12",
    musicLoad: 1,
    danceLoad: 1,
    blockingLoad: 5,
    featuredRoles: ["HARDCASTLE", "MRS_HARDCASTLE", "TONY", "KATE", "CONSTANCE"],
    setPieces: [
      { id: "s1-hearth", label: "Parlor Hearth", shape: "rect", x: 50, y: 12, w: 22, h: 4, rotation: 0, color: "#78350f" },
      { id: "s1-settee", label: "Oak Settee", shape: "rect", x: 28, y: 46, w: 16, h: 7, rotation: 12, color: "#52525b" },
      { id: "s1-table", label: "Tea Table", shape: "circle", x: 70, y: 48, w: 9, h: 9, rotation: 0, color: "#78350f" },
      { id: "s1-chair-sr", label: "Armchair SR", shape: "block", x: 82, y: 52, w: 7, h: 7, rotation: -15, color: "#52525b" },
    ],
    beats: [
      {
        id: "a1s1-b1",
        label: "Beat 1: Town vs. Country Opening",
        pageRef: "p. 1",
        cueLine: "MRS. HARDCASTLE: I vow, Mr. Hardcastle, you're very particular. Is there a creature in the whole country but ourselves that does not take a trip to town now and then, to rub off the rust a little?",
        notes: "Hardcastle holds CSL near the settee; Mrs. Hardcastle sits CSR by the tea table defending London fashions.",
        lightingCue: "LX 101 — Morning Parlor",
        soundCueNumber: "SQ-01",
        soundCueTitle: "Harpsichord Prelude",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(34, 62, 305),
          MRS_HARDCASTLE: pos(66, 60, 55),
        },
        matchLine: (_line, idx) => idx === 0,
      },
      {
        id: "a1s1-b2",
        label: "Beat 2: Hardcastle Defends Old Times",
        pageRef: "p. 1",
        cueLine: "HARDCASTLE: I love everything that's old: old friends, old times, old manners, old books, old wine; and I believe, Dorothy, you'll own I have been pretty fond of an old wife.",
        notes: "Hardcastle rises and crosses CS toward the hearth, gesturing warmly back to Mrs. Hardcastle.",
        lightingCue: "LX 101 — Morning Parlor",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(46, 52, 45),
          MRS_HARDCASTLE: pos(66, 60, 315),
        },
        matchLine: (line) => includesCI(line.lineText, "everything that's old"),
      },
      {
        id: "a1s1-b3",
        label: "Beat 3: Mrs. Hardcastle Counters",
        pageRef: "p. 2",
        cueLine: "MRS. HARDCASTLE: Lord, Mr. Hardcastle, you're forever at your Dorothy's and your old wifes. You may be a Darby, but I'll be no Joan, I promise you.",
        notes: "Mrs. Hardcastle rises briskly from the tea table and crosses DSC, fluttering her fan.",
        lightingCue: "LX 101 — Morning Parlor",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(44, 52, 20),
          MRS_HARDCASTLE: pos(62, 74, 340),
        },
        matchLine: (line) => includesCI(line.lineText, "Darby"),
      },
      {
        id: "a1s1-b4",
        label: "Beat 4: Quarrel Over Tony's Education",
        pageRef: "p. 3",
        cueLine: "HARDCASTLE: And I'm sure I don't want to see the boy spoiled by ignorance. Twenty years hence he'll be no wiser than a parish beadle.",
        notes: "Hardcastle crosses DSL to emphasize his point; Mrs. Hardcastle folds her arms CSR.",
        lightingCue: "LX 101 — Morning Parlor",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(28, 68, 295),
          MRS_HARDCASTLE: pos(68, 58, 65),
        },
        matchLine: (line) => includesCI(line.lineText, "good fortune"),
      },
      {
        id: "a1s1-b5",
        label: "Beat 5: Mrs. Hardcastle Defends Tony",
        pageRef: "p. 3",
        cueLine: "MRS. HARDCASTLE: No matter. Tony Lumpkin has a good fortune. My son is not to live by his learning. I don't think a boy wants much learning to spend fifteen hundred a year.",
        notes: "Mrs. Hardcastle sweeps CS to confront Hardcastle head-on.",
        lightingCue: "LX 101 — Morning Parlor",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(30, 66, 285),
          MRS_HARDCASTLE: pos(52, 62, 75),
        },
        matchLine: (line) => includesCI(line.lineText, "fifteen hundred a year"),
      },
      {
        id: "a1s1-b6",
        label: "Beat 6: Tony's Boisterous Entrance (Sprint)",
        durationSec: 2.0,
        pageRef: "p. 4",
        cueLine: "[ENTER TONY, crossing the stage]",
        notes: "Tony bursts in from OFFSTAGE_SL wing, dashing across center toward Stage Right ahead of his mother.",
        lightingCue: "LX 101 — Morning Parlor",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(26, 66, 290),
          MRS_HARDCASTLE: pos(68, 60, 65),
          TONY: pos(18, 58, 280),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER TONY"),
      },
      {
        id: "a1s1-b7",
        label: "Beat 7: Tony Teases His Mother",
        pageRef: "p. 4",
        cueLine: "TONY: I won't be kept at home like a calf tied to a gate. Mother, give me the keys — the Three Pigeons is calling!",
        notes: "Tony swings around behind the oak settee CS, grinning wickedly while Hardcastle watches in dismay.",
        lightingCue: "LX 101 — Morning Parlor",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(24, 62, 295),
          MRS_HARDCASTLE: pos(64, 58, 70),
          TONY: pos(46, 54, 45),
        },
        matchLine: (line) => includesCI(line.lineText, "Three Pigeons"),
      },
      {
        id: "a1s1-b8",
        label: "Beat 8: Mother & Son Scuffle CS",
        pageRef: "p. 5",
        cueLine: "MRS. HARDCASTLE: Oh, Tony, Tony, don't leave me! You'll break my heart if you go out among those low fellows again.",
        notes: "Mrs. Hardcastle catches Tony's sleeve CSR; he gently drags her toward the SR wing.",
        lightingCue: "LX 101 — Morning Parlor",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(28, 60, 290),
          MRS_HARDCASTLE: pos(72, 56, 75),
          TONY: pos(80, 54, 85),
        },
        matchLine: (line) => line.lineType === "dialogue" && includesCI(line.lineText, "raw evening"),
      },
      {
        id: "a1s1-b9",
        label: "Beat 9: Tony Hauls Mrs. Hardcastle Out SR",
        pageRef: "p. 6",
        cueLine: "[EXIT TONY, hauling MRS. HARDCASTLE out]",
        notes: "Tony tugs Mrs. Hardcastle past OFFSTAGE_SR wing; Hardcastle shakes his head solus at CS.",
        lightingCue: "LX 102 — Warm Parlor Build",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(46, 58, 30),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "EXIT TONY"),
      },
      {
        id: "a1s1-b10",
        label: "Beat 10: Hardcastle's Soliloquy",
        pageRef: "p. 6",
        cueLine: "HARDCASTLE: Blessings on my stars! A pretty pair to be sure. Now for my daughter Kate — a girl of sense, if only she weren't so fond of French frippery.",
        notes: "Hardcastle paces slowly DSC, shaking his head before brightening at the thought of Kate.",
        lightingCue: "LX 102 — Warm Parlor Build",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(48, 68, 0),
        },
        matchLine: (line) => line.lineType === "dialogue" && includesCI(line.lineText, "French frippery"),
      },
      {
        id: "a1s1-b11",
        label: "Beat 11: Kate Enters SR in Fine Dress",
        pageRef: "p. 7",
        cueLine: "[ENTER MISS HARDCASTLE]",
        notes: "Kate enters from OFFSTAGE_SR wing in fine morning dress to meet her father CS.",
        lightingCue: "LX 102 — Warm Parlor Build",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(40, 56, 305),
          KATE: pos(66, 58, 55),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER MISS HARDCASTLE"),
      },
      {
        id: "a1s1-b12",
        label: "Beat 12: News of Young Marlow's Visit",
        pageRef: "p. 8",
        cueLine: "HARDCASTLE: I have news for you, Kate! Young Mr. Marlow, the son of my oldest friend Sir Charles Marlow, will be here this very evening to pay his addresses.",
        notes: "Hardcastle takes Kate's hand CS and crosses slightly DSC as she listens intently.",
        lightingCue: "LX 102 — Warm Parlor Build",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(42, 62, 315),
          KATE: pos(56, 62, 45),
        },
        matchLine: (line) => includesCI(line.lineText, "Marlow"),
      },
      {
        id: "a1s1-b13",
        label: "Beat 13: Kate's Curious Reaction",
        pageRef: "p. 8",
        cueLine: "KATE: A young gentleman of fortune, sense, and modesty? Why, father, you describe a monster in this town! I am almost afraid to see him.",
        notes: "Kate steps away toward the armchair SR with playful mock alarm.",
        lightingCue: "LX 102 — Warm Parlor Build",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(34, 58, 295),
          KATE: pos(68, 64, 55),
        },
        matchLine: (line) => includesCI(line.lineText, "modest") || includesCI(line.lineText, "Marlow"),
      },
      {
        id: "a1s1-b14",
        label: "Beat 14: Hardcastle Exits SL to Drill Servants",
        pageRef: "p. 9",
        cueLine: "[EXIT HARDCASTLE]",
        notes: "Hardcastle exits past OFFSTAGE_SL wing to prepare the servants; Kate crosses DSC open to the audience.",
        lightingCue: "LX 103 — Intimate DSC Pool",
        lightingZones: { ...WARM_PARLOR_WASH, USL: "off", USR: "off" },
        positions: {
          KATE: pos(50, 72, 0),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "EXIT HARDCASTLE"),
      },
      {
        id: "a1s1-b15",
        label: "Beat 15: Kate Alone in a Flutter",
        pageRef: "p. 9",
        cueLine: "KATE: What a whimsical character he must be! Reserved among ladies of modesty, yet bold among the free and easy. I shall have to study this riddle well.",
        notes: "Kate crosses slightly DSL and then back DSC, smiling mischievously at the audience.",
        lightingCue: "LX 103 — Intimate DSC Pool",
        lightingZones: { ...WARM_PARLOR_WASH, USL: "off", USR: "off" },
        positions: {
          KATE: pos(42, 74, 345),
        },
        matchLine: (line) => includesCI(line.lineText, "Kate"),
      },
      {
        id: "a1s1-b16",
        label: "Beat 16: Constance Enters SR",
        pageRef: "p. 10",
        cueLine: "[ENTER MISS NEVILLE]",
        notes: "Constance enters from OFFSTAGE_SR wing and joins Kate DSC for an open 3/4 conspiratorial duet.",
        lightingCue: "LX 103 — Intimate DSC Pool",
        lightingZones: { ...WARM_PARLOR_WASH, USL: "off", USR: "off" },
        positions: {
          KATE: pos(42, 72, 320),
          CONSTANCE: pos(60, 70, 40),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER MISS NEVILLE"),
      },
      {
        id: "a1s1-b17",
        label: "Beat 17: Kate & Constance Plot",
        pageRef: "p. 11",
        cueLine: "CONSTANCE: And Mr. Hastings comes with him! Between us both, my dear Kate, we shall lead these London gentlemen a charming chase before supper.",
        notes: "Kate and Constance lean in together DSC, sharing a delighted laugh before moving toward the garden door SR.",
        lightingCue: "LX 103 — Intimate DSC Pool",
        lightingZones: { ...WARM_PARLOR_WASH, USL: "off", USR: "off" },
        positions: {
          KATE: pos(52, 68, 300),
          CONSTANCE: pos(68, 66, 60),
        },
        matchLine: (line) => includesCI(line.lineText, "Hastings") || includesCI(line.lineText, "Constance"),
      },
      {
        id: "a1s1-b18",
        label: "Beat 18: Scene 1 Clear — Exeunt",
        pageRef: "p. 12",
        cueLine: "[EXEUNT]",
        notes: "Kate and Constance exit past OFFSTAGE_SR wing into the garden; stage clears for transition to The Three Pigeons.",
        lightingCue: "LX 104 — Transition Blackout",
        lightingZones: { USL: "off", USC: "off", USR: "off", CSL: "off", CS: "off", CSR: "off", DSL: "off", DSC: "off", DSR: "off" },
        fixtureOverrides: CURTAIN_BLACKOUT_OVERRIDES,
        positions: {},
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "[EXEUNT]"),
      },
    ],
  },
  {
    key: "act1-sc2",
    sceneName: "Act I, Scene 2: The Three Pigeons Alehouse",
    act: "Act I",
    sceneType: "Musical Number",
    location: "The Three Pigeons Alehouse",
    sortOrder: 2,
    pages: "pp. 13–22",
    musicLoad: 4,
    danceLoad: 3,
    blockingLoad: 5,
    featuredRoles: [
      "TONY",
      "LANDLORD",
      "MARLOW",
      "HASTINGS",
      "FIRST_FELLOW",
      "SECOND_FELLOW",
      "THIRD_FELLOW",
      "FOURTH_FELLOW",
    ],
    setPieces: [
      { id: "s2-bar", label: "Tavern Bar", shape: "rect", x: 50, y: 18, w: 30, h: 6, rotation: 0, color: "#78350f" },
      { id: "s2-table", label: "Alehouse Table", shape: "rect", x: 42, y: 54, w: 20, h: 9, rotation: 0, color: "#78350f" },
      { id: "s2-stool-1", label: "Stool SL", shape: "circle", x: 28, y: 56, w: 5, h: 5, rotation: 0, color: "#52525b" },
      { id: "s2-stool-2", label: "Stool SR", shape: "circle", x: 56, y: 56, w: 5, h: 5, rotation: 0, color: "#52525b" },
      { id: "s2-barrel", label: "Ale Cask", shape: "circle", x: 80, y: 26, w: 8, h: 8, rotation: 0, color: "#991b1b" },
    ],
    beats: [
      {
        id: "a1s2-b1",
        label: "Beat 1: Rowdy Alehouse Opening",
        durationSec: 5.0,
        pageRef: "p. 13",
        cueLine: "Hurrea! hurrea! hurrea! bravo!",
        notes: "Tony presides at the head of the alehouse table surrounded by the four shabby fellows.",
        lightingCue: "LX 201 — Three Pigeons Amber",
        soundCueNumber: "SQ-02",
        soundCueTitle: "Tavern Clinking & Chorus",
        lightingZones: TAVERN_WASH,
        fixtureOverrides: TAVERN_CANDLE_OVERRIDES,
        positions: {
          TONY: pos(42, 46, 0),
          FIRST_FELLOW: pos(26, 58, 300),
          SECOND_FELLOW: pos(34, 66, 335),
          THIRD_FELLOW: pos(52, 66, 25),
          FOURTH_FELLOW: pos(60, 56, 65),
        },
        matchLine: (_line, idx) => idx === 0,
      },
      ...threeJollyPigeonsBeatTemplates(),
      {
        id: "a1s2-b3",
        label: "Beat 3: Landlord Announces Two Gentlemen",
        durationSec: 4.5,
        pageRef: "p. 16",
        cueLine: "[ENTER LANDLORD]",
        notes: "Landlord enters from behind the USC bar bearing word of two lost London gentlemen.",
        lightingCue: "LX 202 — Bar & Table Focus",
        lightingZones: TAVERN_WASH,
        positions: {
          TONY: pos(44, 62, 180),
          LANDLORD: pos(52, 28, 0),
          FIRST_FELLOW: pos(24, 56, 290),
          SECOND_FELLOW: pos(32, 46, 320),
          THIRD_FELLOW: pos(58, 48, 35),
          FOURTH_FELLOW: pos(66, 58, 60),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "[ENTER LANDLORD]"),
      },
      {
        id: "a1s2-b4",
        label: "Beat 4: Fellows Clear & Tony Plots Revenge",
        durationSec: 4.0,
        pageRef: "p. 17",
        cueLine: "[EXEUNT MOB]",
        notes: "The four fellows scatter SL; Tony paces DSC rubbing his hands with mischief.",
        lightingCue: "LX 202",
        lightingZones: TAVERN_WASH,
        positions: {
          TONY: pos(46, 68, 0),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "EXEUNT MOB"),
      },
      {
        id: "a1s2-b5",
        label: "Beat 5: Lost Travelers Enter SR",
        durationSec: 5.5,
        pageRef: "p. 18",
        cueLine: "[ENTER LANDLORD, conducting MARLOW and HASTINGS]",
        notes: "Landlord ushers travel-weary Marlow and Hastings in from SR wing; Tony swaggers CS to spin the 'Buck's Head' prank.",
        lightingCue: "LX 203 — Center Table Focus",
        lightingZones: TAVERN_WASH,
        positions: {
          TONY: pos(44, 64, 300),
          LANDLORD: pos(36, 30, 325),
          MARLOW: pos(68, 62, 60),
          HASTINGS: pos(80, 68, 50),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "conducting MARLOW and HASTINGS"),
      },
      {
        id: "a1s2-b6",
        label: "Beat 6: Travelers Depart & Tony's Triumph",
        durationSec: 3.5,
        pageRef: "p. 21",
        cueLine: "[EXEUNT MARLOW and HASTINGS]",
        notes: "Marlow and Hastings exit briskly SR; Tony laughs open downstage center.",
        lightingCue: "LX 204 — Tag Focus",
        lightingZones: { ...TAVERN_WASH, CSR: "off", DSR: "off" },
        positions: {
          TONY: pos(50, 70, 0),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "EXEUNT MARLOW and HASTINGS"),
      },
      {
        id: "a1s2-b7",
        label: "Beat 7: Act I Curtain Clear",
        durationSec: 2.0,
        pageRef: "p. 22",
        cueLine: "[EXIT]",
        notes: "Tony bounds off SL; blackout on Act I.",
        lightingCue: "LX 205 — Act I Blackout",
        lightingZones: { USL: "off", USC: "off", USR: "off", CSL: "off", CS: "off", CSR: "off", DSL: "off", DSC: "off", DSR: "off" },
        fixtureOverrides: CURTAIN_BLACKOUT_OVERRIDES,
        positions: {},
        matchLine: (line, idx, total) => idx === total - 1 && line.lineType === "stage_direction",
      },
    ],
  },
  {
    key: "act2-sc1",
    sceneName: "Act II, Scene 1: Hardcastle's Parlor",
    act: "Act II",
    sceneType: "Dialogue",
    location: "Hardcastle's Parlor",
    sortOrder: 3,
    pages: "pp. 23–45",
    musicLoad: 1,
    danceLoad: 2,
    blockingLoad: 5,
    featuredRoles: [
      "HARDCASTLE",
      "DIGGORY",
      "ROGER",
      "FIRST_SERVANT",
      "SECOND_SERVANT",
      "THIRD_SERVANT",
      "MARLOW",
      "HASTINGS",
      "CONSTANCE",
      "KATE",
      "TONY",
      "MRS_HARDCASTLE",
    ],
    setPieces: [
      { id: "a2-mantel", label: "Manor Mantelpiece", shape: "rect", x: 50, y: 12, w: 24, h: 4, rotation: 0, color: "#78350f" },
      { id: "a2-table", label: "Supper Table", shape: "rect", x: 34, y: 44, w: 18, h: 9, rotation: 0, color: "#78350f" },
      { id: "a2-armchair", label: "Wingback Chair", shape: "block", x: 74, y: 52, w: 8, h: 8, rotation: -20, color: "#991b1b" },
      { id: "a2-sideboard", label: "Sideboard", shape: "rect", x: 82, y: 22, w: 14, h: 5, rotation: 0, color: "#334155" },
    ],
    beats: [
      {
        id: "a2s1-b1",
        label: "Beat 1: Drilling Diggory & the Servants",
        durationSec: 6.0,
        pageRef: "p. 23",
        cueLine: "Well, I hope you are perfect in the table exercise",
        notes: "Hardcastle inspects Diggory, Roger, and three clumsy servants lined up CSL-CSR.",
        lightingCue: "LX 301 — Candlelit Parlor",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(52, 64, 180),
          DIGGORY: pos(24, 46, 340),
          ROGER: pos(38, 42, 355),
          FIRST_SERVANT: pos(54, 42, 0),
          SECOND_SERVANT: pos(66, 44, 10),
          THIRD_SERVANT: pos(78, 48, 25),
        },
        matchLine: (_line, idx) => idx === 0,
      },
      {
        id: "a2s1-b2",
        label: "Beat 2: Servants Scatter in Panic",
        durationSec: 2.5,
        pageRef: "p. 26",
        cueLine: "[EXEUNT SERVANTS, running about as if frighted, different ways]",
        notes: "Servants scatter off every wing leaving the parlor briefly clear.",
        lightingCue: "LX 301",
        lightingZones: WARM_PARLOR_WASH,
        positions: {},
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "EXEUNT SERVANTS"),
      },
      {
        id: "a2s1-b3",
        label: "Beat 3: Marlow & Hastings Shown Into 'The Inn'",
        durationSec: 5.5,
        pageRef: "p. 27",
        cueLine: "[ENTER SERVANT with candles, showing in MARLOW and HASTINGS]",
        notes: "Servant lights the way from SR; Marlow and Hastings warm themselves by the hearth.",
        lightingCue: "LX 302 — Full Parlor Bright",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          FIRST_SERVANT: pos(20, 36, 300),
          MARLOW: pos(46, 58, 315),
          HASTINGS: pos(66, 60, 45),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "showing in MARLOW and HASTINGS"),
      },
      {
        id: "a2s1-b4",
        label: "Beat 4: Liberty Hall & Ordering Punch",
        durationSec: 6.0,
        pageRef: "p. 31",
        cueLine: "[ENTER HARDCASTLE]",
        notes: "Hardcastle enters warmly CSL; Marlow sprawls toward CSR armchair barking inn orders.",
        lightingCue: "LX 302",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(30, 64, 305),
          MARLOW: pos(68, 66, 45),
          HASTINGS: pos(52, 54, 20),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "[ENTER HARDCASTLE]"),
      },
      {
        id: "a2s1-b5",
        label: "Beat 5: Constance Reveals the Prank to Hastings",
        durationSec: 5.0,
        pageRef: "p. 36",
        cueLine: "[ENTER MISS NEVILLE]",
        notes: "Hardcastle and Marlow exit; Constance enters SR and pulls Hastings CSR to whisper the truth.",
        lightingCue: "LX 303 — Split Focus",
        lightingZones: TENSE_PARLOR_WASH,
        positions: {
          HASTINGS: pos(44, 62, 305),
          CONSTANCE: pos(64, 64, 55),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "[ENTER MISS NEVILLE]"),
      },
      {
        id: "a2s1-b6",
        label: "Beat 6: Marlow's Bashful Interview with Kate",
        durationSec: 6.5,
        pageRef: "p. 40",
        cueLine: "[ENTER MISS HARDCASTLE, as returned from walking]",
        notes: "Kate enters SL in fine dress while Marlow freezes CSR, unable to look her in the eye.",
        lightingCue: "LX 304 — Parlor Comedy Beat",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          KATE: pos(36, 70, 320),
          MARLOW: pos(62, 72, 20),
          HASTINGS: pos(74, 34, 35),
          CONSTANCE: pos(84, 36, 55),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER MISS HARDCASTLE"),
      },
      {
        id: "a2s1-b7",
        label: "Beat 7: Tony, Constance, Mrs. Hardcastle & Hastings",
        durationSec: 5.5,
        pageRef: "p. 44",
        cueLine: "[ENTER TONY and MISS NEVILLE, followed by MRS. HARDCASTLE and HASTINGS]",
        notes: "Mrs. Hardcastle tries to play matchmaker while Tony and Constance bicker DSC.",
        lightingCue: "LX 304",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          TONY: pos(28, 66, 310),
          CONSTANCE: pos(44, 68, 45),
          MRS_HARDCASTLE: pos(62, 56, 30),
          HASTINGS: pos(76, 58, 55),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER TONY and MISS NEVILLE"),
      },
      {
        id: "a2s1-b8",
        label: "Beat 8: Act II Clear — To Supper",
        durationSec: 2.0,
        pageRef: "p. 45",
        cueLine: "[EXEUNT]",
        notes: "Company exits into the supper parlour; stage clears.",
        lightingCue: "LX 305 — Act II Blackout",
        lightingZones: { USL: "off", USC: "off", USR: "off", CSL: "off", CS: "off", CSR: "off", DSL: "off", DSC: "off", DSR: "off" },
        fixtureOverrides: CURTAIN_BLACKOUT_OVERRIDES,
        positions: {},
        matchLine: (line, idx, total) => idx === total - 1 && line.lineType === "stage_direction",
      },
    ],
  },
  {
    key: "act3-sc1",
    sceneName: "Act III, Scene 1: Hardcastle's House (Barmaid Stratagem)",
    act: "Act III",
    sceneType: "Dialogue",
    location: "Hardcastle's Parlor",
    sortOrder: 4,
    pages: "pp. 46–61",
    musicLoad: 0,
    danceLoad: 1,
    blockingLoad: 5,
    featuredRoles: ["HARDCASTLE", "KATE", "MAID", "TONY", "CONSTANCE", "MRS_HARDCASTLE", "MARLOW"],
    setPieces: [
      { id: "a3-screen", label: "Folding Screen", shape: "rect", x: 20, y: 26, w: 16, h: 3.5, rotation: 22, color: "#334155" },
      { id: "a3-settee", label: "Drawing Room Settee", shape: "rect", x: 34, y: 52, w: 16, h: 7, rotation: 8, color: "#52525b" },
      { id: "a3-tea", label: "Console Table", shape: "rect", x: 72, y: 44, w: 14, h: 6, rotation: -10, color: "#78350f" },
      { id: "a3-hearth", label: "Parlor Hearth", shape: "rect", x: 52, y: 12, w: 22, h: 4, rotation: 0, color: "#78350f" },
    ],
    beats: [
      {
        id: "a3s1-b1",
        label: "Beat 1: Hardcastle Indignant, Kate Enters Plainly Dressed",
        durationSec: 5.0,
        pageRef: "p. 46",
        cueLine: "What could my old friend Sir Charles mean",
        notes: "Hardcastle paces CS fuming over Marlow's impudence.",
        lightingCue: "LX 401 — Afternoon Gold",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(44, 62, 350),
        },
        matchLine: (_line, idx) => idx === 0,
      },
      {
        id: "a3s1-b2",
        label: "Beat 2: Kate & Father Disagree on Marlow",
        durationSec: 5.5,
        pageRef: "p. 47",
        cueLine: "[ENTER MISS HARDCASTLE, plainly dressed]",
        notes: "Kate enters in her plain housewife's gown; father and daughter compare completely opposite encounters.",
        lightingCue: "LX 401",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(38, 62, 315),
          KATE: pos(60, 64, 40),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "plainly dressed"),
      },
      {
        id: "a3s1-b3",
        label: "Beat 3: Pimple Reveals the Inn Mistake",
        durationSec: 4.5,
        pageRef: "p. 50",
        cueLine: "[ENTER MAID (PIMPLE)]",
        notes: "Pimple rushes in SR whispering that Marlow thinks the house is The Buck's Head inn; Kate concocts her stratagem.",
        lightingCue: "LX 402 — Conspiracy Pool",
        lightingZones: { ...WARM_PARLOR_WASH, USL: "off" },
        positions: {
          KATE: pos(44, 66, 305),
          MAID: pos(62, 64, 55),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "PIMPLE"),
      },
      {
        id: "a3s1-b4",
        label: "Beat 4: Tony Passes the Jewel Casket",
        durationSec: 5.5,
        pageRef: "p. 52",
        cueLine: "[ENTER TONY and MISS NEVILLE]",
        notes: "Tony sneaks CS handing Constance her stolen jewels just before Mrs. Hardcastle enters.",
        lightingCue: "LX 402 — Casket Caper",
        lightingZones: TENSE_PARLOR_WASH,
        positions: {
          TONY: pos(40, 64, 305),
          CONSTANCE: pos(60, 64, 55),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER TONY and MISS NEVILLE"),
      },
      {
        id: "a3s1-b5",
        label: "Beat 5: Mrs. Hardcastle Discovers the Theft",
        durationSec: 4.5,
        pageRef: "p. 54",
        cueLine: "[RE-ENTER MRS. HARDCASTLE, wringing her hands]",
        notes: "Mrs. Hardcastle rushes CS crying thieves while Tony sends her on a wild goose chase.",
        lightingCue: "LX 402",
        lightingZones: TENSE_PARLOR_WASH,
        positions: {
          TONY: pos(34, 66, 300),
          MRS_HARDCASTLE: pos(58, 60, 45),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "wringing her hands"),
      },
      {
        id: "a3s1-b6",
        label: "Beat 6: Stage Clears Before Marlow Enters",
        durationSec: 2.0,
        pageRef: "p. 55",
        cueLine: "[EXIT TONY]",
        notes: "Tony exits laughing; room briefly clears before Marlow enters.",
        lightingCue: "LX 403 — Warm Center Spot",
        lightingZones: { ...WARM_PARLOR_WASH, USL: "off", USR: "off" },
        positions: {},
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "[EXIT TONY]"),
      },
      {
        id: "a3s1-b7",
        label: "Beat 7: Marlow Courts 'Cherry' the Barmaid",
        durationSec: 6.0,
        pageRef: "p. 56",
        cueLine: "[ENTER MARLOW, pacing anxiously]",
        notes: "Marlow enters USR and spots Kate in her plain apron; he crosses boldly CS flirting with 'Cherry'.",
        lightingCue: "LX 403 — Warm Center Spot",
        lightingZones: { ...WARM_PARLOR_WASH, USL: "off", USR: "off" },
        positions: {
          KATE: pos(42, 70, 315),
          MARLOW: pos(58, 68, 50),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER MARLOW, pacing"),
      },
      {
        id: "a3s1-b8",
        label: "Beat 8: Caught by Mr. Hardcastle!",
        durationSec: 5.0,
        pageRef: "p. 59",
        cueLine: "[ENTER HARDCASTLE, unobserved at the back]",
        notes: "Hardcastle emerges from SL behind the folding screen catching Marlow holding Kate's hand.",
        lightingCue: "LX 404 — Full Parlor Reveal",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(22, 54, 300),
          KATE: pos(46, 72, 345),
          MARLOW: pos(74, 68, 35),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "unobserved at the back"),
      },
      {
        id: "a3s1-b9",
        label: "Beat 9: Act III Clear — Outrage!",
        durationSec: 2.0,
        pageRef: "p. 61",
        cueLine: "[EXIT MARLOW in a huff; EXIT HARDCASTLE in outrage]",
        notes: "Marlow and Hardcastle storm off opposite wings; stage clears.",
        lightingCue: "LX 405 — Act III Blackout",
        lightingZones: { USL: "off", USC: "off", USR: "off", CSL: "off", CS: "off", CSR: "off", DSL: "off", DSC: "off", DSR: "off" },
        fixtureOverrides: CURTAIN_BLACKOUT_OVERRIDES,
        positions: {},
        matchLine: (line, idx, total) => idx === total - 1 && line.lineType === "stage_direction",
      },
    ],
  },
  {
    key: "act4-sc1",
    sceneName: "Act IV, Scene 1: Hardcastle's House (Casket & Awakening)",
    act: "Act IV",
    sceneType: "Dialogue",
    location: "Hardcastle's Parlor",
    sortOrder: 5,
    pages: "pp. 62–80",
    musicLoad: 0,
    danceLoad: 1,
    blockingLoad: 5,
    featuredRoles: ["HASTINGS", "CONSTANCE", "MARLOW", "FIRST_SERVANT", "HARDCASTLE", "KATE", "TONY", "MRS_HARDCASTLE"],
    setPieces: [
      { id: "a4-desk", label: "Library Desk", shape: "rect", x: 50, y: 22, w: 18, h: 7, rotation: 0, color: "#78350f" },
      { id: "a4-settee", label: "Parlor Settee", shape: "rect", x: 26, y: 54, w: 15, h: 7, rotation: 10, color: "#52525b" },
      { id: "a4-jewel-table", label: "Casket Stand", shape: "circle", x: 74, y: 52, w: 7, h: 7, rotation: 0, color: "#991b1b" },
      { id: "a4-screen", label: "Draped Flat", shape: "rect", x: 82, y: 20, w: 18, h: 3.5, rotation: -18, color: "#334155" },
    ],
    beats: [
      {
        id: "a4s1-b1",
        label: "Beat 1: News of Sir Charles's Arrival",
        durationSec: 4.5,
        pageRef: "p. 62",
        cueLine: "You surprise me! Sir Charles Marlow expected here",
        notes: "Hastings and Constance confer urgently CS over Sir Charles's imminent arrival.",
        lightingCue: "LX 501 — Dusk Amber",
        lightingZones: TENSE_PARLOR_WASH,
        positions: {
          HASTINGS: pos(42, 64, 305),
          CONSTANCE: pos(60, 64, 55),
        },
        matchLine: (_line, idx) => idx === 0,
      },
      {
        id: "a4s1-b2",
        label: "Beat 2: Lovers Separate — Empty Stage Beat",
        durationSec: 2.0,
        pageRef: "p. 64",
        cueLine: "[EXEUNT HASTINGS and MISS NEVILLE]",
        notes: "Hastings and Constance slip off SR as footsteps approach.",
        lightingCue: "LX 501",
        lightingZones: TENSE_PARLOR_WASH,
        positions: {},
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "EXEUNT HASTINGS and MISS NEVILLE"),
      },
      {
        id: "a4s1-b3",
        label: "Beat 3: Marlow Calls for His Horses",
        durationSec: 4.5,
        pageRef: "p. 65",
        cueLine: "[ENTER MARLOW, followed by a SERVANT]",
        notes: "Marlow storms in SL barking orders to the Servant about Jeremy and his horses.",
        lightingCue: "LX 502 — High Tension Amber",
        lightingZones: TENSE_PARLOR_WASH,
        positions: {
          MARLOW: pos(52, 62, 65),
          FIRST_SERVANT: pos(28, 56, 295),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER MARLOW, followed by a SERVANT"),
      },
      {
        id: "a4s1-b4",
        label: "Beat 4: Hardcastle Explodes & Orders Marlow Out",
        durationSec: 5.0,
        pageRef: "p. 67",
        cueLine: "[ENTER HARDCASTLE]",
        notes: "Hardcastle charges in SL confronting Marlow at CS in full comedic eruption.",
        lightingCue: "LX 502 — High Tension Amber",
        lightingZones: TENSE_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(34, 62, 295),
          MARLOW: pos(64, 66, 65),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "[ENTER HARDCASTLE]"),
      },
      {
        id: "a4s1-b5",
        label: "Beat 5: Kate's Half-Hour Bargain & Marlow's Awakening",
        durationSec: 6.0,
        pageRef: "p. 71",
        cueLine: "[RE-ENTER MARLOW, looking distressed and humbled]",
        notes: "Humbled after learning the house is Hardcastle's mansion, Marlow confesses his devotion to 'poor relation' Kate.",
        lightingCue: "LX 503 — Soft Center Pool",
        lightingZones: { ...TENSE_PARLOR_WASH, USL: "off", USR: "#3b82f6" },
        positions: {
          KATE: pos(40, 68, 315),
          MARLOW: pos(58, 70, 50),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "RE-ENTER MARLOW"),
      },
      {
        id: "a4s1-b6",
        label: "Beat 6: Mrs. Hardcastle Intercepts the Elopement Letter",
        durationSec: 5.5,
        pageRef: "p. 76",
        cueLine: "[ENTER MRS. HARDCASTLE and MISS NEVILLE]",
        notes: "Mrs. Hardcastle snatches the letter from Tony CS while Hastings recoils SR and Constance pleads.",
        lightingCue: "LX 504 — Dramatic Parlor",
        lightingZones: TENSE_PARLOR_WASH,
        positions: {
          TONY: pos(28, 66, 305),
          MRS_HARDCASTLE: pos(50, 60, 0),
          CONSTANCE: pos(68, 66, 50),
          HASTINGS: pos(82, 62, 65),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER MRS. HARDCASTLE and MISS NEVILLE"),
      },
      {
        id: "a4s1-b7",
        label: "Beat 7: Tony's Horse-Pond Rescue Plan",
        durationSec: 4.5,
        pageRef: "p. 79",
        cueLine: "[EXIT MRS. HARDCASTLE, dragging MISS NEVILLE offstage]",
        notes: "Mrs. Hardcastle drags Constance off USR; Tony grins DSC plotting the circular coach ride with Hastings.",
        lightingCue: "LX 505 — Twilight Blue Shift",
        lightingZones: {
          USL: "#3b82f6",
          USC: "#3b82f6",
          USR: "#3b82f6",
          CSL: "#fbbf24",
          CS: "#fbbf24",
          CSR: "#fbbf24",
          DSL: "#fbbf24",
          DSC: "#fbbf24",
          DSR: "#fbbf24",
        },
        positions: {
          TONY: pos(40, 72, 315),
          HASTINGS: pos(62, 72, 50),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "dragging MISS NEVILLE"),
      },
      {
        id: "a4s1-b8",
        label: "Beat 8: Act IV Clear",
        durationSec: 2.0,
        pageRef: "p. 80",
        cueLine: "[EXEUNT]",
        notes: "Tony and Hastings dash off for the stables; stage clears for Act V.",
        lightingCue: "LX 506 — Act IV Blackout",
        lightingZones: { USL: "off", USC: "off", USR: "off", CSL: "off", CS: "off", CSR: "off", DSL: "off", DSC: "off", DSR: "off" },
        fixtureOverrides: CURTAIN_BLACKOUT_OVERRIDES,
        positions: {},
        matchLine: (line, idx, total) => idx === total - 1 && line.lineType === "stage_direction",
      },
    ],
  },
  {
    key: "act5-sc1",
    sceneName: "Act V, Scene 1: Hardcastle's Drawing Room (The Screen Reveal)",
    act: "Act V",
    sceneType: "Dialogue",
    location: "Hardcastle's Drawing Room",
    sortOrder: 6,
    pages: "pp. 81–90",
    musicLoad: 0,
    danceLoad: 1,
    blockingLoad: 5,
    featuredRoles: ["HARDCASTLE", "SIR_CHARLES", "FIRST_SERVANT", "MARLOW", "KATE"],
    setPieces: [
      { id: "a5s1-screen", label: "Large Folding Screen", shape: "rect", x: 50, y: 24, w: 26, h: 4, rotation: 0, color: "#334155" },
      { id: "a5s1-settee", label: "Parlor Settee", shape: "rect", x: 24, y: 54, w: 16, h: 7, rotation: 14, color: "#52525b" },
      { id: "a5s1-chair", label: "Armchair SR", shape: "block", x: 78, y: 54, w: 8, h: 8, rotation: -16, color: "#991b1b" },
    ],
    beats: [
      {
        id: "a5s1-b1",
        label: "Beat 1: Old Friends Laugh Over the Blunder",
        durationSec: 5.5,
        pageRef: "p. 81",
        cueLine: "Ha! ha! ha! The peremptory tone",
        notes: "Hardcastle and Sir Charles Marlow laugh together CS planning to witness Charles's confession.",
        lightingCue: "LX 601 — Evening Drawing Room",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(38, 60, 315),
          SIR_CHARLES: pos(62, 60, 45),
        },
        matchLine: (_line, idx) => idx === 0,
      },
      {
        id: "a5s1-b2",
        label: "Beat 2: Servant Announces Marlow & Kate",
        durationSec: 3.0,
        pageRef: "p. 84",
        cueLine: "[ENTER SERVANT]",
        notes: "Servant pops in SL; Hardcastle motions Sir Charles toward the folding screen USC.",
        lightingCue: "LX 601",
        lightingZones: WARM_PARLOR_WASH,
        positions: {
          FIRST_SERVANT: pos(18, 52, 290),
          HARDCASTLE: pos(44, 48, 200),
          SIR_CHARLES: pos(60, 48, 160),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "[ENTER SERVANT]"),
      },
      {
        id: "a5s1-b3",
        label: "Beat 3: Behind the Screen — Marlow's Confession",
        durationSec: 6.5,
        pageRef: "p. 86",
        cueLine: "[HARDCASTLE and SIR CHARLES conceal themselves behind a large folding screen",
        notes: "Both fathers hide upstage of the screen as Marlow kneels DSC to Kate in her plain gown.",
        lightingCue: "LX 602 — Screen Shadow & DSC Pool",
        lightingZones: TENSE_PARLOR_WASH,
        positions: {
          HARDCASTLE: pos(42, 18, 0),
          SIR_CHARLES: pos(58, 18, 0),
          KATE: pos(42, 68, 315),
          MARLOW: pos(58, 70, 50),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "behind a large folding screen"),
      },
      {
        id: "a5s1-b4",
        label: "Beat 4: The Grand Unmasking",
        durationSec: 6.0,
        pageRef: "p. 88",
        cueLine: "[HARDCASTLE and SIR CHARLES step out from behind the screen, laughing heartily]",
        notes: "Hardcastle and Sir Charles emerge around either side of the screen into full golden light.",
        lightingCue: "LX 603 — Grand Reveal Gold",
        lightingZones: WARM_PARLOR_WASH,
        fixtureOverrides: LANTERN_REVEAL_OVERRIDES,
        positions: {
          SIR_CHARLES: pos(28, 54, 315),
          KATE: pos(44, 70, 325),
          MARLOW: pos(58, 70, 40),
          HARDCASTLE: pos(74, 54, 45),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "step out from behind the screen"),
      },
      {
        id: "a5s1-b5",
        label: "Beat 5: Exeunt to the Garden",
        durationSec: 2.0,
        pageRef: "p. 90",
        cueLine: "[EXEUNT ALL]",
        notes: "All four exit jubilantly SR toward the garden; stage clears for the moonlight finale.",
        lightingCue: "LX 604 — Crossfade to Moonlight",
        lightingZones: { USL: "off", USC: "off", USR: "off", CSL: "off", CS: "off", CSR: "off", DSL: "off", DSC: "off", DSR: "off" },
        fixtureOverrides: CURTAIN_BLACKOUT_OVERRIDES,
        positions: {},
        matchLine: (line, idx, total) => idx === total - 1 && line.lineType === "stage_direction",
      },
    ],
  },
  {
    key: "act5-sc2",
    sceneName: "Act V, Scene 2: Hardcastle's Garden (Midnight)",
    act: "Act V",
    sceneType: "Finale",
    location: "Hardcastle's Garden",
    sortOrder: 7,
    pages: "pp. 91–96",
    musicLoad: 2,
    danceLoad: 2,
    blockingLoad: 5,
    featuredRoles: ["HASTINGS", "TONY", "MRS_HARDCASTLE", "HARDCASTLE", "SIR_CHARLES", "MARLOW", "KATE", "CONSTANCE"],
    setPieces: [
      { id: "a5-hedge-sl", label: "Garden Hedge SL", shape: "rect", x: 20, y: 26, w: 18, h: 4.5, rotation: 12, color: "#14532d" },
      { id: "a5-hedge-sr", label: "Garden Hedge SR", shape: "rect", x: 80, y: 26, w: 18, h: 4.5, rotation: -12, color: "#14532d" },
      { id: "a5-arbor", label: "Garden Arbor", shape: "rect", x: 50, y: 12, w: 20, h: 4, rotation: 0, color: "#14532d" },
      { id: "a5-bench", label: "Stone Bench", shape: "rect", x: 50, y: 50, w: 15, h: 6, rotation: 0, color: "#52525b" },
      { id: "a5-pond-wall", label: "Horse-Pond Wall", shape: "circle", x: 16, y: 72, w: 10, h: 10, rotation: 0, color: "#1e3a5f" },
    ],
    beats: [
      {
        id: "a5s2-b1",
        label: "Beat 1: Hastings Waits in the Moonlit Garden",
        durationSec: 4.5,
        pageRef: "p. 91",
        cueLine: "What can detain Tony?",
        notes: "Under cool midnight moonlight, Hastings paces anxiously beside the garden stone bench.",
        lightingCue: "LX 701 — Midnight Moonlight",
        soundCueNumber: "SQ-04",
        soundCueTitle: "Night Crickets & Distant Owl",
        lightingZones: MOONLIT_GARDEN_WASH,
        fixtureOverrides: MOONLIGHT_GARDEN_OVERRIDES,
        positions: {
          HASTINGS: pos(60, 66, 65),
        },
        matchLine: (_line, idx) => idx === 0,
      },
      {
        id: "a5s2-b2",
        label: "Beat 2: Tony Enters in Mud-Splattered Boots",
        durationSec: 5.0,
        pageRef: "p. 92",
        cueLine: "[ENTER TONY in mud-splattered boots, laughing heartily]",
        notes: "Tony bounds in SL triumphant from driving his mother round Crackskull Common and the horse-pond.",
        lightingCue: "LX 701",
        lightingZones: MOONLIT_GARDEN_WASH,
        fixtureOverrides: MOONLIGHT_GARDEN_OVERRIDES,
        positions: {
          TONY: pos(36, 66, 305),
          HASTINGS: pos(64, 66, 55),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "mud-splattered boots"),
      },
      {
        id: "a5s2-b3",
        label: "Beat 3: Mrs. Hardcastle Arrives Soaked & Frantic",
        durationSec: 5.0,
        pageRef: "p. 93",
        cueLine: "[ENTER MRS. HARDCASTLE, soaked, disheveled, and out of breath]",
        notes: "Mrs. Hardcastle stumbles in from SL convinced she is forty miles from home until Tony points to her own wall.",
        lightingCue: "LX 702 — Garden Lanterns Up",
        lightingZones: { ...MOONLIT_GARDEN_WASH, CSR: "#fbbf24", DSR: "#fbbf24" },
        positions: {
          TONY: pos(30, 66, 305),
          MRS_HARDCASTLE: pos(52, 64, 55),
          HASTINGS: pos(76, 60, 65),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "soaked, disheveled"),
      },
      {
        id: "a5s2-b4",
        label: "Beat 4: Full Company Reconciliation Tableau",
        durationSec: 7.0,
        pageRef: "p. 95",
        cueLine: "[ENTER HARDCASTLE, SIR CHARLES MARLOW, MARLOW, MISS HARDCASTLE, and MISS NEVILLE]",
        notes: "Lantern glow fills the garden as Tony comes of age, frees Constance to wed Hastings, and the full cast opens downstage.",
        lightingCue: "LX 703 — Finale Lantern Warm Glow",
        soundCueNumber: "SQ-05",
        soundCueTitle: "Finale Harpsichord Flourish",
        lightingZones: GARDEN_LANTERN_RECONCILIATION_WASH,
        fixtureOverrides: LANTERN_REVEAL_OVERRIDES,
        positions: {
          TONY: pos(18, 72, 340),
          MRS_HARDCASTLE: pos(30, 60, 350),
          HARDCASTLE: pos(40, 64, 355),
          KATE: pos(50, 74, 0),
          MARLOW: pos(60, 74, 0),
          SIR_CHARLES: pos(70, 60, 10),
          CONSTANCE: pos(78, 72, 20),
          HASTINGS: pos(88, 74, 25),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "ENTER HARDCASTLE, SIR CHARLES MARLOW"),
      },
      {
        id: "a5s2-b5",
        label: "Beat 5: Kate Steps Forward for the Epilogue",
        durationSec: 3.0,
        pageRef: "p. 96",
        cueLine: "[MISS HARDCASTLE steps forward to speak the Epilogue]",
        notes: "Company parts upstage into lantern silhouette as Kate steps down onto the apron.",
        lightingCue: "LX 704 — Apron Transition",
        lightingZones: EPILOGUE_SPOT_WASH,
        fixtureOverrides: EPILOGUE_SOLO_OVERRIDES,
        positions: {
          KATE: pos(50, 82, 0),
          HARDCASTLE: pos(32, 36, 350),
          MRS_HARDCASTLE: pos(22, 34, 345),
          MARLOW: pos(64, 36, 15),
          SIR_CHARLES: pos(74, 34, 20),
        },
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "speak the Epilogue"),
      },
    ],
  },
  {
    key: "act5-epilogue",
    sceneName: "Act V, Epilogue: Spoken by Miss Hardcastle",
    act: "Act V",
    sceneType: "Reprise",
    location: "Downstage Apron",
    sortOrder: 8,
    pages: "pp. 97–98",
    musicLoad: 1,
    danceLoad: 1,
    blockingLoad: 3,
    featuredRoles: ["KATE"],
    setPieces: [
      { id: "ep-arbor", label: "Garden Arbor Silhouette", shape: "rect", x: 50, y: 12, w: 20, h: 4, rotation: 0, color: "#14532d" },
    ],
    beats: [
      {
        id: "ep-b1",
        label: "Beat 1: Kate's Solo Apron Spot",
        durationSec: 7.0,
        pageRef: "p. 97",
        cueLine: "(Spoken by MISS HARDCASTLE)",
        notes: "Kate stands center apron bathed in a warm solo ERS spot, addressing the house directly.",
        lightingCue: "LX 801 — Epilogue Solo Spot",
        lightingZones: EPILOGUE_SPOT_WASH,
        fixtureOverrides: EPILOGUE_SOLO_OVERRIDES,
        positions: {
          KATE: pos(50, 80, 0),
        },
        matchLine: (_line, idx) => idx === 0,
      },
      {
        id: "ep-b2",
        label: "Beat 2: Playful Barmaid Cross",
        durationSec: 6.0,
        pageRef: "p. 97",
        cueLine: "Next the scene shifts to town",
        notes: "Kate crosses lightly DSL then curves back DSC with a comic curtsy.",
        lightingCue: "LX 802 — Warm Apron Build",
        lightingZones: { ...EPILOGUE_SPOT_WASH, DSL: "#fde68a", DSR: "#fde68a" },
        positions: {
          KATE: pos(42, 78, 345),
        },
        matchLine: (line) => includesCI(line.lineText, "Next the scene shifts to town"),
      },
      {
        id: "ep-b3",
        label: "Beat 3: Final Bow & Curtain Falls",
        durationSec: 2.5,
        pageRef: "p. 98",
        cueLine: "[CURTAIN FALLS]",
        notes: "Final bow; curtain falls and stage clears to blackout.",
        lightingCue: "LX 803 — Final Blackout",
        soundCueNumber: "SQ-06",
        soundCueTitle: "Curtain Call Harpsichord",
        lightingZones: { USL: "off", USC: "off", USR: "off", CSL: "off", CS: "off", CSR: "off", DSL: "off", DSC: "off", DSR: "off" },
        fixtureOverrides: CURTAIN_BLACKOUT_OVERRIDES,
        positions: {},
        matchLine: (line) => line.lineType === "stage_direction" && includesCI(line.lineText, "CURTAIN FALLS"),
      },
    ],
  },
];

export interface ParsedSceneSection {
  key: string;
  rawMarkdown: string;
}

export function loadSheStoopsSceneSections(fixturesDir?: string): ParsedSceneSection[] {
  const localDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "fixtures/she-stoops"
  );
  const cwdDir = path.join(process.cwd(), "scripts/fixtures/she-stoops");
  const dir = fixturesDir ?? (existsSync(localDir) ? localDir : cwdDir);

  const readAct = (filename: string) => readFileSync(path.join(dir, filename), "utf8");

  const act1 = readAct("act1.md");
  const act2 = readAct("act2.md");
  const act3 = readAct("act3.md");
  const act4 = readAct("act4.md");
  const act5 = readAct("act5.md");

  const stripFrontmatter = (md: string): string => {
    const idx = md.indexOf("### SCENE");
    return idx >= 0 ? md.slice(idx) : md;
  };

  // Split Act I into Scene 1 and Scene 2
  const act1Body = stripFrontmatter(act1);
  const act1Sc2Idx = act1Body.indexOf("### SCENE 2");
  if (act1Sc2Idx < 0) throw new Error("Could not find ### SCENE 2 in act1.md");
  const act1Sc1Raw = act1Body.slice(0, act1Sc2Idx).trim();
  const act1Sc2Raw = act1Body.slice(act1Sc2Idx).trim();

  // Act II, III, IV are each a single scene
  const act2Sc1Raw = stripFrontmatter(act2).trim();
  const act3Sc1Raw = stripFrontmatter(act3).trim();
  const act4Sc1Raw = stripFrontmatter(act4).trim();

  // Split Act V into Scene 1, Scene 2, and Epilogue
  const act5Body = stripFrontmatter(act5);
  const act5Sc2Idx = act5Body.indexOf("### SCENE 2");
  const act5EpilogueIdx = act5Body.indexOf("## EPILOGUE");
  if (act5Sc2Idx < 0 || act5EpilogueIdx < 0) {
    throw new Error("Could not find ### SCENE 2 or ## EPILOGUE in act5.md");
  }
  const act5Sc1Raw = act5Body.slice(0, act5Sc2Idx).trim();
  const act5Sc2Raw = act5Body.slice(act5Sc2Idx, act5EpilogueIdx).trim();
  const act5EpilogueRaw = act5Body.slice(act5EpilogueIdx).trim();

  return [
    { key: "act1-sc1", rawMarkdown: act1Sc1Raw },
    { key: "act1-sc2", rawMarkdown: act1Sc2Raw },
    { key: "act2-sc1", rawMarkdown: act2Sc1Raw },
    { key: "act3-sc1", rawMarkdown: act3Sc1Raw },
    { key: "act4-sc1", rawMarkdown: act4Sc1Raw },
    { key: "act5-sc1", rawMarkdown: act5Sc1Raw },
    { key: "act5-sc2", rawMarkdown: act5Sc2Raw },
    { key: "act5-epilogue", rawMarkdown: act5EpilogueRaw },
  ];
}

export interface BuiltSheStoopsScene {
  key: string;
  sceneName: string;
  act: string;
  sceneType: string;
  location: string;
  sortOrder: number;
  pages: string;
  musicLoad: number;
  danceLoad: number;
  blockingLoad: number;
  featuredRoles: SheStoopsCharacterKey[];
  blockingData: SceneBlockingData;
  scriptLines: ParsedScriptLineInput[];
  keyframeCount: number;
}

export interface BuiltSheStoopsSeed {
  scenes: BuiltSheStoopsScene[];
  summary: {
    roles: number;
    cast: number;
    scenes: number;
    scriptLines: number;
    dialogueLines: number;
    stageDirectionLines: number;
    lyricLines: number;
    blockingBeats: number;
    scriptKeyframes: number;
  };
}

export function buildSheStoopsSeedData(
  personIdByKey: Map<SheStoopsCharacterKey, number>,
  fixturesDir?: string
): BuiltSheStoopsSeed {
  const sections = loadSheStoopsSceneSections(fixturesDir);
  const rawByKey = new Map(sections.map((s) => [s.key, s.rawMarkdown]));

  const castLookup = new Map<
    string,
    { personId: number; name: string; roleName: string }
  >();
  const micAssignments: Record<string, number> = {};

  for (const spec of SHE_STOOPS_CAST_SPECS) {
    const pid = personIdByKey.get(spec.key);
    if (!pid) {
      throw new Error(`Missing personId for She Stoops character key "${spec.key}"`);
    }
    castLookup.set(String(pid), {
      personId: pid,
      name: `${spec.firstName} ${spec.lastName}`,
      roleName: spec.roleName,
    });
    if (spec.micChannel !== undefined) {
      micAssignments[String(pid)] = spec.micChannel;
    }
  }

  const resolvePositions = (
    charPositions: CharacterPositions
  ): BlockingBeat["positions"] => {
    const out: BlockingBeat["positions"] = {};
    for (const [charKey, coords] of Object.entries(charPositions)) {
      if (!coords) continue;
      const pid = personIdByKey.get(charKey as SheStoopsCharacterKey);
      if (!pid) continue;
      out[String(pid)] = {
        x: coords.x,
        y: coords.y,
        facingDeg: coords.facingDeg,
        ...(coords.choreoMove ? { choreoMove: coords.choreoMove } : {}),
        ...(coords.choreoDirection ? { choreoDirection: coords.choreoDirection } : {}),
        ...(coords.choreoRippleOffset !== undefined
          ? { choreoRippleOffset: coords.choreoRippleOffset }
          : {}),
      };
    }
    return out;
  };

  let totalScriptLines = 0;
  let totalDialogue = 0;
  let totalDirections = 0;
  let totalLyrics = 0;
  let totalBeats = 0;
  let totalKeyframes = 0;

  const builtScenes: BuiltSheStoopsScene[] = SCENE_TEMPLATES.map((tpl) => {
    const rawMd = rawByKey.get(tpl.key);
    if (!rawMd) {
      throw new Error(`Missing markdown section for scene key "${tpl.key}"`);
    }

    const parsedLines = parseScriptText(rawMd);
    if (parsedLines.length === 0) {
      throw new Error(`Parser returned 0 lines for scene "${tpl.sceneName}"`);
    }

    const beats: BlockingBeat[] = [];
    let sceneKeyframes = 0;

    for (let bIdx = 0; bIdx < tpl.beats.length; bIdx += 1) {
      const b = tpl.beats[bIdx];
      const positions = resolvePositions(b.positions);

      beats.push({
        id: b.id,
        order: bIdx + 1,
        label: b.label,
        ...(b.durationSec !== undefined ? { durationSec: b.durationSec } : {}),
        ...(b.bpm !== undefined ? { bpm: b.bpm } : {}),
        ...(b.countNotes ? { countNotes: b.countNotes } : {}),
        pageRef: b.pageRef,
        cueLine: b.cueLine,
        notes: b.notes,
        lightingCue: b.lightingCue,
        ...(b.soundCueNumber ? { soundCueNumber: b.soundCueNumber } : {}),
        ...(b.soundCueTitle ? { soundCueTitle: b.soundCueTitle } : {}),
        lightingZones: b.lightingZones,
        ...(b.fixtureOverrides ? { fixtureOverrides: b.fixtureOverrides } : {}),
        positions,
      });

      const lineIndex = parsedLines.findIndex((line, idx) =>
        b.matchLine(line, idx, parsedLines.length, parsedLines)
      );
      if (lineIndex < 0) {
        throw new Error(
          `Could not match keyframe "${b.id}" (${b.label}) to any parsed script line in "${tpl.sceneName}"`
        );
      }

      parsedLines[lineIndex] = {
        ...parsedLines[lineIndex],
        blockingState: positionsToBlockingState(
          positions,
          castLookup,
          getActorColor,
          b.notes
        ),
      };
      sceneKeyframes += 1;
    }

    for (const line of parsedLines) {
      totalScriptLines += 1;
      if (line.lineType === "dialogue") totalDialogue += 1;
      else if (line.lineType === "stage_direction") totalDirections += 1;
      else if (line.lineType === "lyric") totalLyrics += 1;
    }
    totalBeats += beats.length;
    totalKeyframes += sceneKeyframes;

    const musicXmlSync =
      tpl.key === "act1-sc2"
        ? buildThreeJollyPigeonsSyncState(THREE_JOLLY_PIGEONS_BEAT_IDS)
        : undefined;

    const blockingData: SceneBlockingData = {
      shareWithCast: true,
      stageConfig: SPOTSYLVANIA_STAGE_CONFIG,
      setPieces: tpl.setPieces,
      beats,
      micAssignments,
      ...(musicXmlSync ? { musicXmlSync } : {}),
    };

    return {
      key: tpl.key,
      sceneName: tpl.sceneName,
      act: tpl.act,
      sceneType: tpl.sceneType,
      location: tpl.location,
      sortOrder: tpl.sortOrder,
      pages: tpl.pages,
      musicLoad: tpl.musicLoad,
      danceLoad: tpl.danceLoad,
      blockingLoad: tpl.blockingLoad,
      featuredRoles: tpl.featuredRoles,
      blockingData,
      scriptLines: parsedLines,
      keyframeCount: sceneKeyframes,
    };
  });

  return {
    scenes: builtScenes,
    summary: {
      roles: SHE_STOOPS_CAST_SPECS.length,
      cast: SHE_STOOPS_CAST_SPECS.length,
      scenes: builtScenes.length,
      scriptLines: totalScriptLines,
      dialogueLines: totalDialogue,
      stageDirectionLines: totalDirections,
      lyricLines: totalLyrics,
      blockingBeats: totalBeats,
      scriptKeyframes: totalKeyframes,
    },
  };
}

const ACT_NUMBERS: Record<string, number> = {
  I: 1,
  II: 2,
  III: 3,
  IV: 4,
  V: 5,
};

const SCRIPT_CHARACTER_NAMES: Record<SheStoopsCharacterKey, string> = {
  HARDCASTLE: "HARDCASTLE",
  MRS_HARDCASTLE: "MRS. HARDCASTLE",
  KATE: "MISS HARDCASTLE",
  MARLOW: "MARLOW",
  TONY: "TONY",
  CONSTANCE: "MISS NEVILLE",
  HASTINGS: "HASTINGS",
  SIR_CHARLES: "SIR CHARLES",
  DIGGORY: "DIGGORY",
  LANDLORD: "LANDLORD",
  MAID: "MAID",
  ROGER: "ROGER",
  FIRST_SERVANT: "FIRST SERVANT",
  SECOND_SERVANT: "SECOND SERVANT",
  THIRD_SERVANT: "THIRD SERVANT",
  FIRST_FELLOW: "FIRST FELLOW",
  SECOND_FELLOW: "SECOND FELLOW",
  THIRD_FELLOW: "THIRD FELLOW",
  FOURTH_FELLOW: "FOURTH FELLOW",
};

/** Script speaker labels (as parsed from the production markdown) to cast keys. */
const SPEAKER_TO_CHARACTER_KEY: Record<string, SheStoopsCharacterKey> = {
  HARDCASTLE: "HARDCASTLE",
  "MR. HARDCASTLE": "HARDCASTLE",
  "MR HARDCASTLE": "HARDCASTLE",
  "MRS. HARDCASTLE": "MRS_HARDCASTLE",
  "MRS HARDCASTLE": "MRS_HARDCASTLE",
  "MISS HARDCASTLE": "KATE",
  KATE: "KATE",
  "KATE HARDCASTLE": "KATE",
  MARLOW: "MARLOW",
  CHARLES: "MARLOW",
  "CHARLES MARLOW": "MARLOW",
  TONY: "TONY",
  "TONY LUMPKIN": "TONY",
  "MISS NEVILLE": "CONSTANCE",
  CONSTANCE: "CONSTANCE",
  "CONSTANCE NEVILLE": "CONSTANCE",
  HASTINGS: "HASTINGS",
  "GEORGE HASTINGS": "HASTINGS",
  "SIR CHARLES": "SIR_CHARLES",
  "SIR CHARLES MARLOW": "SIR_CHARLES",
  DIGGORY: "DIGGORY",
  LANDLORD: "LANDLORD",
  MAID: "MAID",
  PIMPLE: "MAID",
  ROGER: "ROGER",
  SERVANT: "FIRST_SERVANT",
  "FIRST SERVANT": "FIRST_SERVANT",
  "SECOND SERVANT": "SECOND_SERVANT",
  "THIRD SERVANT": "THIRD_SERVANT",
  "FIRST FELLOW": "FIRST_FELLOW",
  "SECOND FELLOW": "SECOND_FELLOW",
  "THIRD FELLOW": "THIRD_FELLOW",
  "FOURTH FELLOW": "FOURTH_FELLOW",
};

const SCRIPT_BADGE_COLORS = [
  "#b45309",
  "#db2777",
  "#7c3aed",
  "#2563eb",
  "#ea580c",
  "#0891b2",
  "#059669",
  "#4f46e5",
  "#65a30d",
  "#0f766e",
  "#e11d48",
  "#0284c7",
  "#78716c",
  "#a16207",
  "#be123c",
  "#0e7490",
  "#7c2d12",
  "#4338ca",
  "#3f6212",
  "#a21caf",
] as const;

export interface SheStoopsLicensedScriptOptions {
  productionId: string;
  blueprintRoleIdByKey?: ReadonlyMap<SheStoopsCharacterKey, number | string>;
}

function scriptCharacterId(key: string): string {
  return key.toLowerCase().replace(/_/g, "-");
}

function extraCharacterId(speaker: string): string {
  const slug = speaker
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "speaker";
}

function actNumberFromLabel(act: string): number {
  const match = act.trim().match(/^Act\s+([IVX]+)$/i);
  const roman = match?.[1]?.toUpperCase() || "";
  const actNumber = ACT_NUMBERS[roman];
  if (!actNumber) {
    throw new Error(`Unsupported She Stoops act label "${act}"`);
  }
  return actNumber;
}

function badgeColorAt(index: number): string {
  return SCRIPT_BADGE_COLORS[index % SCRIPT_BADGE_COLORS.length];
}

interface ResolvedScriptSpeaker {
  id: string;
  scriptName: string;
  key?: SheStoopsCharacterKey;
}

function resolveScriptSpeaker(characterName: string | null): ResolvedScriptSpeaker | null {
  const normalized = (characterName || "").toUpperCase().replace(/\s+/g, " ").trim();
  if (!normalized) return null;
  const key = SPEAKER_TO_CHARACTER_KEY[normalized];
  if (key) {
    return {
      id: scriptCharacterId(key),
      scriptName: SCRIPT_CHARACTER_NAMES[key],
      key,
    };
  }
  return {
    id: extraCharacterId(normalized),
    scriptName: normalized,
  };
}

/**
 * Builds the interactive Script Reader document for the QA She Stoops production.
 * `licenseStatus` is `"public_domain"` (1773 Oliver Goldsmith play) so the Script tab
 * is unlocked everywhere and publishes the same 8 scenes and 551 lines already parsed
 * for the Blocking Board, plus the Three Jolly Pigeons MusicXML musical cue in Act I, Scene 2.
 */
export function buildSheStoopsLicensedScriptDocument(
  seed: BuiltSheStoopsSeed,
  options: SheStoopsLicensedScriptOptions
): ShowScriptDocument {
  const productionId = options.productionId.trim();
  if (!productionId) {
    throw new Error("A productionId is required to build the She Stoops licensed script.");
  }

  const characters: ScriptCharacter[] = SHE_STOOPS_CAST_SPECS.map((spec, index) => {
    const blueprintRoleId = options.blueprintRoleIdByKey?.get(spec.key);
    return {
      id: scriptCharacterId(spec.key),
      scriptName: SCRIPT_CHARACTER_NAMES[spec.key],
      badgeColor: badgeColorAt(index),
      ...(blueprintRoleId !== undefined &&
      blueprintRoleId !== null &&
      String(blueprintRoleId).trim() !== ""
        ? { blueprintRoleId }
        : {}),
    };
  });

  const knownIds = new Set(characters.map((character) => character.id));
  const sceneNumberByAct = new Map<number, number>();

  const scenes = seed.scenes.map((scene) => {
    const act = actNumberFromLabel(scene.act);
    const sceneNumber = (sceneNumberByAct.get(act) ?? 0) + 1;
    sceneNumberByAct.set(act, sceneNumber);

    const elements: ScriptElement[] = [];
    let insertedPigeonsCue = false;

    for (const line of scene.scriptLines) {
      const speaker = resolveScriptSpeaker(line.characterName);
      if (speaker && !knownIds.has(speaker.id)) {
        characters.push({
          id: speaker.id,
          scriptName: speaker.scriptName,
          badgeColor: badgeColorAt(characters.length),
        });
        knownIds.add(speaker.id);
      }

      if (
        scene.key === "act1-sc2" &&
        !insertedPigeonsCue &&
        line.lineType === "lyric"
      ) {
        insertedPigeonsCue = true;
        elements.push({
          id: "act1-sc2-cue-three-jolly-pigeons",
          type: "musical_cue",
          text: `MUSIC CUE #1: ${THREE_JOLLY_PIGEONS_TITLE.toUpperCase()} — TONY LUMPKIN`,
          characterIds: ["tony"],
          musicAttachment: {
            assetId: THREE_JOLLY_PIGEONS_ASSET_ID,
            title: THREE_JOLLY_PIGEONS_TITLE,
            defaultBpm: 120,
            originalKey: "G Major",
            minTranspose: -6,
            maxTranspose: 6,
            parts: [{ id: "P1", label: "Tony Lumpkin", midiChannel: 0 }],
          },
        });
      }

      elements.push({
        id: `${scene.key}-el${String(line.sortOrder).padStart(3, "0")}`,
        type: line.lineType,
        text: line.lineText,
        ...(speaker ? { characterIds: [speaker.id] } : {}),
      });
    }

    const castCharacterIds: string[] = [];
    const seenCast = new Set<string>();
    for (const element of elements) {
      for (const characterId of element.characterIds || []) {
        if (seenCast.has(characterId)) continue;
        seenCast.add(characterId);
        castCharacterIds.push(characterId);
      }
    }
    for (const key of scene.featuredRoles) {
      const characterId = scriptCharacterId(key);
      if (seenCast.has(characterId)) continue;
      seenCast.add(characterId);
      castCharacterIds.push(characterId);
    }

    return {
      id: scene.key,
      act,
      sceneNumber,
      title: scene.sceneName,
      setting: scene.location,
      ...(castCharacterIds.length > 0 ? { castCharacterIds } : {}),
      elements,
    };
  });

  const candidate: ShowScriptDocument = {
    schemaVersion: "1.0.0",
    productionId,
    showTitle: QA_ACTIVE_SHOW_TITLE,
    licenseStatus: "public_domain",
    characters,
    scenes,
  };

  const validation = validateAndNormalizeScriptDocument(candidate);
  if (!validation.ok) {
    throw new Error(
      `She Stoops licensed script failed validation: ${validation.errors.join(" ")}`
    );
  }

  return validation.document;
}
