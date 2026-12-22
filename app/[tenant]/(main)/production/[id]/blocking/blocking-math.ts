import {
  extractAudioFilename,
  sanitizeVenueLightingRig,
  stripJsonCodeFences,
} from "../../../../../lib/blocking-export.ts";
import { clampChoreoBpm } from "../../../../../lib/choreo-motion-helpers.ts";
import { resolveEnterExitTransition } from "../../../../../lib/stage-zones.ts";
import { computeCrossMotionFrame } from "../../../../../lib/blocking-motion.ts";
import {
  buildWordTimingsSec,
  tokenizeLineWords,
} from "../../../../../lib/dialogue-clock.ts";
import type {
  ActorBuildType,
  ActorFootprintSvg,
  ActorMovementMetric,
  ActorPhysicalDimensions,
  ActorPhysicalInput,
  ArchitecturalGridGeometry,
  ArchitecturalGridLine,
  BeatTimingInfo,
  BlockingBeat,
  BlockingCastMember,
  BlockingExportStats,
  BlockingFrameLike,
  BlockingSceneItem,
  BlockingSetPiece,
  BlockingStageConfig,
  CycloramaWashPalette,
  ExportAudioFileEntry,
  ExportableScene,
  FixtureCueOverride,
  FixtureEffectConfig,
  FixtureEffectFrameSample,
  HeightFallbackContext,
  InterpolatedActorPose,
  InterpolatedBlockingFrame,
  MotionArrowSvgGeometry,
  MovementPaceTier,
  NormalizedPositionsMap,
  NormalizedSetPiece,
  NormalizedStageCoord,
  PiecePreset,
  ResolvedBeatDuration,
  ResolvedVenueLightFixture,
  SceneBlockingData,
  SceneMovementAnalysis,
  SceneScriptLineDto,
  SceneTimeline,
  StageActorMarker,
  StageArchitectureMeters,
  StageDimensionPreset,
  StageDimensionsMeters,
  StageFeetCoord,
  StageMetersCoord,
  StagePercentPosition,
  StagePositionsMap,
  StageViewMode,
  StageZoneKey,
  SvgPoint,
  TheatricalSpotFixture,
  TimelineSample,
  VenueLightFixture,
  VenueLightingRig,
  VenueRigValidationResult,
  VenueStageProfile,
} from "./blocking-types";

export const VIEWBOX_W = 100;
export const VIEWBOX_H = 65;
export const STAGE_X = 8;
export const STAGE_Y = 3.5;
export const STAGE_W = 84;
export const STAGE_H = 50.5;

export const INCHES_TO_METERS = 0.0254;
export const FEET_TO_METERS = 0.3048;
export const FIVE_FEET_METERS = 5 * FEET_TO_METERS;
export const MIN_HEIGHT_INCHES = 30;
export const MAX_HEIGHT_INCHES = 90;
export const DEFAULT_HEIGHT_INCHES = 64;

export const DEFAULT_STAGE_PRESET_ID = "spotsylvania-hs";

export const STAGE_DIMENSION_PRESETS: readonly StageDimensionPreset[] = [
  {
    id: "spotsylvania-hs",
    label: "Spotsylvania High School (44' × 30')",
    widthFt: 44,
    depthFt: 30,
    apronDepthFt: 6,
    wingWidthFt: 12,
    prosceniumHeightFt: 20,
    deckElevationFt: 3.25,
    defaultLightingRigId: "full-wash",
  },
  {
    id: "king-george-hs",
    label: "King George High School (48' × 32')",
    widthFt: 48,
    depthFt: 32,
    apronDepthFt: 6,
    wingWidthFt: 14,
    prosceniumHeightFt: 22,
    deckElevationFt: 3.5,
    defaultLightingRigId: "full-wash",
  },
  {
    id: "fredericksburg-academy",
    label: "Fredericksburg Academy (36' × 24')",
    widthFt: 36,
    depthFt: 24,
    apronDepthFt: 4,
    wingWidthFt: 8,
    prosceniumHeightFt: 16,
    deckElevationFt: 2.5,
    defaultLightingRigId: "full-wash",
  },
  {
    id: "kingdom-baptist-church",
    label: "Kingdom Baptist Church — CYT Lite (32' × 18')",
    widthFt: 32,
    depthFt: 18,
    apronDepthFt: 3,
    wingWidthFt: 4,
    prosceniumHeightFt: 12,
    deckElevationFt: 1.5,
    defaultLightingRigId: "kbc-house-plus-booth",
  },
  {
    id: "small-studio-blackbox",
    label: "Small Studio / Cabin / Black Box (22' × 14')",
    widthFt: 22,
    depthFt: 14,
    apronDepthFt: 0,
    wingWidthFt: 2,
    prosceniumHeightFt: 9,
    deckElevationFt: 0,
    defaultLightingRigId: "studio-portable",
  },
];

export const DEFAULT_STAGE_CONFIG: BlockingStageConfig = {
  widthFt: 36,
  depthFt: 24,
  showGrid: true,
  showApron: true,
};

export const ZONE_GRID: readonly (readonly StageZoneKey[])[] = [
  ["USL", "USC", "USR"],
  ["CSL", "CS", "CSR"],
  ["DSL", "DSC", "DSR"],
];

export const ACTOR_COLORS: readonly string[] = [
  "#3b82f6",
  "#10b981",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#f97316",
  "#6366f1",
  "#14b8a6",
];

export const PIECE_PRESETS: readonly PiecePreset[] = [
  {
    key: "block",
    label: "Acting Block",
    defaultName: "Acting Block",
    shape: "block",
    w: 8,
    h: 8,
    color: "#52525b",
  },
  {
    key: "table",
    label: "Table / Booth",
    defaultName: "Table",
    shape: "rect",
    w: 15,
    h: 8,
    color: "#78350f",
  },
  {
    key: "prop",
    label: "Doghouse / Prop",
    defaultName: "Prop",
    shape: "circle",
    w: 9,
    h: 9,
    color: "#991b1b",
  },
  {
    key: "flat",
    label: "Flat / Drape",
    defaultName: "Flat",
    shape: "rect",
    w: 22,
    h: 3.5,
    color: "#334155",
  },
];

export const PIECE_COLORS: readonly string[] = [
  "#52525b",
  "#78350f",
  "#991b1b",
  "#334155",
  "#1e3a5f",
  "#14532d",
  "#581c87",
];

export const MIC_CHANNELS: readonly number[] = Array.from(
  { length: 16 },
  (_, idx) => idx + 1
);

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function roundToTenth(val: number): number {
  return Math.round(val * 10) / 10;
}

export function roundToThousandth(val: number): number {
  return Math.round(val * 1000) / 1000;
}

export function lerp(a: number, b: number, t: number): number {
  const clampedT = clamp(t, 0, 1);
  return a + (b - a) * clampedT;
}

export function percentToNormalized(
  pos: StagePercentPosition
): NormalizedStageCoord {
  return {
    x: roundToThousandth(clamp(pos.x, 0, 100) / 100),
    z: roundToThousandth(clamp(pos.y, 0, 100) / 100),
  };
}

export function normalizedToPercent(
  coord: NormalizedStageCoord
): StagePercentPosition {
  return {
    x: roundToTenth(clamp(coord.x, 0, 1) * 100),
    y: roundToTenth(clamp(coord.z, 0, 1) * 100),
  };
}

export function positionsToNormalizedMap(
  positions: StagePositionsMap
): NormalizedPositionsMap {
  const result: NormalizedPositionsMap = {};
  for (const [personId, pos] of Object.entries(positions)) {
    result[personId] = percentToNormalized(pos);
  }
  return result;
}

export function normalizedToStageFeet(
  coord: NormalizedStageCoord,
  stageConfig: Pick<BlockingStageConfig, "widthFt" | "depthFt"> = DEFAULT_STAGE_CONFIG
): StageFeetCoord {
  const widthFt = stageConfig.widthFt > 0 ? stageConfig.widthFt : DEFAULT_STAGE_CONFIG.widthFt;
  const depthFt = stageConfig.depthFt > 0 ? stageConfig.depthFt : DEFAULT_STAGE_CONFIG.depthFt;
  return {
    xFt: (clamp(coord.x, 0, 1) - 0.5) * widthFt,
    zFt: (clamp(coord.z, 0, 1) - 1) * depthFt,
  };
}

export function stageFeetToNormalized(
  feet: StageFeetCoord,
  stageConfig: Pick<BlockingStageConfig, "widthFt" | "depthFt"> = DEFAULT_STAGE_CONFIG
): NormalizedStageCoord {
  const widthFt = stageConfig.widthFt > 0 ? stageConfig.widthFt : DEFAULT_STAGE_CONFIG.widthFt;
  const depthFt = stageConfig.depthFt > 0 ? stageConfig.depthFt : DEFAULT_STAGE_CONFIG.depthFt;
  return {
    x: roundToThousandth(clamp(feet.xFt / widthFt + 0.5, 0, 1)),
    z: roundToThousandth(clamp(feet.zFt / depthFt + 1, 0, 1)),
  };
}

export function getStagePresetById(
  presetId?: string | null
): StageDimensionPreset {
  if (!presetId) return STAGE_DIMENSION_PRESETS[0];
  return (
    STAGE_DIMENSION_PRESETS.find((preset) => preset.id === presetId) ??
    STAGE_DIMENSION_PRESETS[0]
  );
}

export function getStageDimensionsMeters(
  stageConfig: Pick<BlockingStageConfig, "widthFt" | "depthFt"> = DEFAULT_STAGE_CONFIG
): StageDimensionsMeters {
  const widthFt = stageConfig.widthFt > 0 ? stageConfig.widthFt : DEFAULT_STAGE_CONFIG.widthFt;
  const depthFt = stageConfig.depthFt > 0 ? stageConfig.depthFt : DEFAULT_STAGE_CONFIG.depthFt;
  return {
    widthMeters: roundToThousandth(widthFt * FEET_TO_METERS),
    depthMeters: roundToThousandth(depthFt * FEET_TO_METERS),
  };
}

export function getStageArchitectureMeters(
  preset: StageDimensionPreset = STAGE_DIMENSION_PRESETS[0]
): StageArchitectureMeters {
  const base = getStageDimensionsMeters(preset);
  return {
    ...base,
    apronDepthMeters: roundToThousandth(Math.max(0, preset.apronDepthFt) * FEET_TO_METERS),
    wingWidthMeters: roundToThousandth(Math.max(0, preset.wingWidthFt) * FEET_TO_METERS),
    prosceniumHeightMeters: roundToThousandth(
      Math.max(8, preset.prosceniumHeightFt) * FEET_TO_METERS
    ),
    deckElevationMeters: roundToThousandth(
      Math.max(0, preset.deckElevationFt) * FEET_TO_METERS
    ),
  };
}

export function normalizedToWorldMeters(
  coord: NormalizedStageCoord,
  stageDimensionsMeters: StageDimensionsMeters
): StageMetersCoord {
  const widthMeters =
    stageDimensionsMeters.widthMeters > 0
      ? stageDimensionsMeters.widthMeters
      : DEFAULT_STAGE_CONFIG.widthFt * FEET_TO_METERS;
  const depthMeters =
    stageDimensionsMeters.depthMeters > 0
      ? stageDimensionsMeters.depthMeters
      : DEFAULT_STAGE_CONFIG.depthFt * FEET_TO_METERS;
  return {
    xMeters: roundToThousandth((clamp(coord.x, 0, 1) - 0.5) * widthMeters),
    zMeters: roundToThousandth((clamp(coord.z, 0, 1) - 1) * depthMeters),
  };
}

export function worldMetersToNormalized(
  world: StageMetersCoord,
  stageDimensionsMeters: StageDimensionsMeters
): NormalizedStageCoord {
  const widthMeters =
    stageDimensionsMeters.widthMeters > 0
      ? stageDimensionsMeters.widthMeters
      : DEFAULT_STAGE_CONFIG.widthFt * FEET_TO_METERS;
  const depthMeters =
    stageDimensionsMeters.depthMeters > 0
      ? stageDimensionsMeters.depthMeters
      : DEFAULT_STAGE_CONFIG.depthFt * FEET_TO_METERS;
  return {
    x: roundToThousandth(clamp(world.xMeters / widthMeters + 0.5, 0, 1)),
    z: roundToThousandth(clamp(world.zMeters / depthMeters + 1, 0, 1)),
  };
}

export function normalizedToStageMeters(
  coord: NormalizedStageCoord,
  stageConfig: Pick<BlockingStageConfig, "widthFt" | "depthFt"> = DEFAULT_STAGE_CONFIG
): StageMetersCoord {
  return normalizedToWorldMeters(coord, getStageDimensionsMeters(stageConfig));
}

/**
 * Formats a normalized stage coordinate into a readable stage-feet callout
 * relative to Center Line (SL/CL/SR) and Plaster Line (US/PL), e.g. "SR 4.0' · US 8.5'".
 */
export function formatStageFeetLabel(
  coord: NormalizedStageCoord,
  stageDimensionsMeters: StageDimensionsMeters
): string {
  const widthFt =
    stageDimensionsMeters.widthMeters > 0
      ? stageDimensionsMeters.widthMeters / FEET_TO_METERS
      : DEFAULT_STAGE_CONFIG.widthFt;
  const depthFt =
    stageDimensionsMeters.depthMeters > 0
      ? stageDimensionsMeters.depthMeters / FEET_TO_METERS
      : DEFAULT_STAGE_CONFIG.depthFt;

  const xFt = (clamp(coord.x, 0, 1) - 0.5) * widthFt;
  const usFt = (1 - clamp(coord.z, 0, 1)) * depthFt;

  const lateral =
    Math.abs(xFt) < 0.05
      ? "CL 0.0'"
      : xFt < 0
      ? `SL ${Math.abs(xFt).toFixed(1)}'`
      : `SR ${xFt.toFixed(1)}'`;
  const depth = usFt < 0.05 ? "PL 0.0'" : `US ${usFt.toFixed(1)}'`;

  return `${lateral} · ${depth}`;
}

export function normalizedToSvg(coord: NormalizedStageCoord): SvgPoint {
  return {
    sx: STAGE_X + coord.x * STAGE_W,
    sy: STAGE_Y + coord.z * STAGE_H,
  };
}

export function svgToNormalized(sx: number, sy: number): NormalizedStageCoord {
  const x = clamp((sx - STAGE_X) / STAGE_W, 0, 1);
  const z = clamp((sy - STAGE_Y) / STAGE_H, 0, 1);
  return {
    x: roundToThousandth(x),
    z: roundToThousandth(z),
  };
}

export function stageToSvg(x: number, y: number): SvgPoint {
  return normalizedToSvg(percentToNormalized({ x, y }));
}

export function resolveZoneCenterSvg(rowIndex: number, colIndex: number): SvgPoint {
  return {
    sx: STAGE_X + ((colIndex + 0.5) * STAGE_W) / 3,
    sy: STAGE_Y + ((rowIndex + 0.5) * STAGE_H) / 3,
  };
}

export function setPieceToNormalized(piece: BlockingSetPiece): NormalizedSetPiece {
  return {
    id: piece.id,
    label: piece.label,
    shape: piece.shape,
    x: roundToThousandth(clamp(piece.x, 0, 100) / 100),
    z: roundToThousandth(clamp(piece.y, 0, 100) / 100),
    w: clamp(piece.w, 0, 100) / 100,
    d: clamp(piece.h, 0, 100) / 100,
    rotation: piece.rotation || 0,
    color: piece.color || "#52525b",
  };
}

export function interpolateNormalizedCoord(
  from: NormalizedStageCoord,
  to: NormalizedStageCoord,
  t: number
): NormalizedStageCoord {
  return {
    x: roundToThousandth(lerp(from.x, to.x, t)),
    z: roundToThousandth(lerp(from.z, to.z, t)),
  };
}

export function interpolatePositions(
  from: NormalizedPositionsMap,
  to: NormalizedPositionsMap,
  t: number
): NormalizedPositionsMap {
  const result: NormalizedPositionsMap = {};
  for (const [personId, targetPos] of Object.entries(to)) {
    const startPos = from[personId];
    result[personId] = startPos
      ? interpolateNormalizedCoord(startPos, targetPos, t)
      : targetPos;
  }
  return result;
}

export function computeNormalizedDistance(
  from: NormalizedStageCoord,
  to: NormalizedStageCoord
): number {
  return Math.hypot(to.x - from.x, to.z - from.z);
}

export function normalizeAngleDeg(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const mod = deg % 360;
  const normalized = mod < 0 ? mod + 360 : mod;
  return normalized === 0 || normalized === 360 ? 0 : normalized;
}

export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  const raw = (((toDeg - fromDeg) % 360) + 540) % 360 - 180;
  return raw === -180 ? 180 : raw;
}

export function interpolateAngleDeg(
  fromDeg: number,
  toDeg: number,
  t: number
): number {
  const clampedT = clamp(t, 0, 1);
  const delta = shortestAngleDeltaDeg(fromDeg, toDeg);
  return roundToTenth(normalizeAngleDeg(fromDeg + delta * clampedT));
}

/**
 * Computes clockwise SVG facing angle in degrees from a normalized stage movement vector.
 * 0° faces downstage (+z / audience), 90° faces viewer-left (-x), 180° faces upstage (-z), 270° faces viewer-right (+x).
 */
export function computeFacingAngleDeg(
  from: NormalizedStageCoord,
  to: NormalizedStageCoord
): number {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (Math.hypot(dx, dz) < 1e-6) return 0;
  return roundToTenth(normalizeAngleDeg((Math.atan2(-dx, dz) * 180) / Math.PI));
}

/**
 * Computes stage facing angle in degrees from a 3D world-meter delta (dx = targetX - actorX, dz = targetZ - actorZ).
 * 0° faces downstage (+Z / house), 90° faces SL (-X), 180° faces upstage (-Z), 270° faces SR (+X).
 */
export function computeFacingAngleFromWorldDelta(
  dxMeters: number,
  dzMeters: number
): number {
  if (Math.hypot(dxMeters, dzMeters) < 1e-6) return 0;
  return roundToTenth(
    normalizeAngleDeg((Math.atan2(-dxMeters, dzMeters) * 180) / Math.PI)
  );
}

const FACING_CARDINAL_LABELS = [
  "DS",
  "DS-SL",
  "SL",
  "US-SL",
  "US",
  "US-SR",
  "SR",
  "DS-SR",
] as const;

/**
 * Formats a stage facing angle into a concise degree + cardinal readout (e.g. "45° DS-SL").
 */
export function formatFacingReadout(facingDeg: number): string {
  const rounded = Math.round(normalizeAngleDeg(facingDeg)) % 360;
  const sector = Math.round(rounded / 45) % 8;
  return `${rounded}° ${FACING_CARDINAL_LABELS[sector]}`;
}

/**
 * Resolves incoming travel facing hints for actors on the current beat who do not
 * have an explicit facing angle. If an actor moved at least 0.018 normalized units
 * from the prior beat, computes the clockwise facing angle along that travel vector.
 */
export function resolveIncomingFacingHints(
  beats: ReadonlyArray<BlockingFrameLike>,
  beatIndex: number
): Record<string, number> {
  if (beatIndex <= 0 || beatIndex >= beats.length) {
    return {};
  }
  const currentBeat = beats[beatIndex];
  const priorBeat = beats[beatIndex - 1];
  if (!currentBeat?.positions || !priorBeat?.positions) {
    return {};
  }

  const hints: Record<string, number> = {};
  for (const [personId, currentPos] of Object.entries(currentBeat.positions)) {
    if (currentPos.facingDeg !== undefined) {
      continue;
    }
    const priorPos = priorBeat.positions[personId];
    if (!priorPos) {
      continue;
    }
    const normalizedPrev = percentToNormalized(priorPos);
    const normalizedCur = percentToNormalized(currentPos);
    if (computeNormalizedDistance(normalizedPrev, normalizedCur) >= 0.018) {
      hints[personId] = computeFacingAngleDeg(normalizedPrev, normalizedCur);
    }
  }
  return hints;
}

export function interpolateBlockingFrame(
  prevBeat: BlockingFrameLike | null | undefined,
  nextBeat: BlockingFrameLike | null | undefined,
  progress: number,
  fromFacingHints?: Readonly<Record<string, number>> | null
): InterpolatedBlockingFrame {
  const t = clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  const prevPositions = prevBeat?.positions ?? {};
  const nextPositions = nextBeat?.positions ?? {};
  const actorIds = new Set<string>([
    ...Object.keys(prevPositions),
    ...Object.keys(nextPositions),
  ]);

  const positions: StagePositionsMap = {};
  const normalizedPositions: NormalizedPositionsMap = {};
  const facingAngles: Record<string, number> = {};
  const actors: Record<string, InterpolatedActorPose> = {};

  const wingStageConfig = { widthFt: 30, depthFt: 20 };

  for (const personId of actorIds) {
    const prevPos = prevPositions[personId];
    const nextPos = nextPositions[personId];
    const transition = resolveEnterExitTransition({
      from: prevPos ?? null,
      to: nextPos ?? null,
      stageConfig: wingStageConfig,
    });
    if (!transition) continue;

    if (transition.kind === "enter" && t <= 0) continue;
    if (transition.kind === "exit" && t >= 1) continue;

    const hintFacing = fromFacingHints?.[personId];
    const fromFacing =
      prevPos?.facingDeg !== undefined
        ? normalizeAngleDeg(prevPos.facingDeg)
        : hintFacing !== undefined
        ? normalizeAngleDeg(hintFacing)
        : nextPos?.facingDeg !== undefined
        ? normalizeAngleDeg(nextPos.facingDeg)
        : 0;
    const toFacing =
      nextPos?.facingDeg !== undefined
        ? normalizeAngleDeg(nextPos.facingDeg)
        : fromFacing;

    const motion = computeCrossMotionFrame({
      from: { x: transition.from.x, y: transition.from.y, facingDeg: fromFacing },
      to: { x: transition.to.x, y: transition.to.y, facingDeg: toFacing },
      rawT: t,
      stageConfig: wingStageConfig,
    });

    const coord = percentToNormalized({ x: motion.x, y: motion.y });
    const facingDeg = normalizeAngleDeg(motion.facingDeg);
    const opacity =
      transition.kind === "enter"
        ? roundToThousandth(clamp(t * 2.5, 0, 1))
        : transition.kind === "exit"
        ? roundToThousandth(clamp((1 - t) * 2.5, 0, 1))
        : 1;

    normalizedPositions[personId] = coord;
    positions[personId] = { x: motion.x, y: motion.y, facingDeg };
    facingAngles[personId] = facingDeg;
    actors[personId] = { position: coord, facingDeg, opacity };
  }

  const lightingZones =
    t < 0.5
      ? { ...(prevBeat?.lightingZones ?? {}) }
      : { ...(nextBeat?.lightingZones ?? {}) };

  return {
    progress: roundToThousandth(t),
    positions,
    normalizedPositions,
    facingAngles,
    actors,
    lightingZones,
  };
}

export function getActorFootprintSvg(
  dimensions: ActorPhysicalDimensions,
  stageDimensionsMeters: StageDimensionsMeters
): ActorFootprintSvg {
  const safeWidthM =
    stageDimensionsMeters.widthMeters > 0
      ? stageDimensionsMeters.widthMeters
      : DEFAULT_STAGE_CONFIG.widthFt * FEET_TO_METERS;
  const safeDepthM =
    stageDimensionsMeters.depthMeters > 0
      ? stageDimensionsMeters.depthMeters
      : DEFAULT_STAGE_CONFIG.depthFt * FEET_TO_METERS;

  const scaleX = STAGE_W / safeWidthM;
  const scaleZ = STAGE_H / safeDepthM;

  const rawShoulderRx = (dimensions.shoulderWidthMeters * scaleX) / 2;
  const rawDepthRy = (dimensions.depthMeters * scaleZ) / 2;

  const shoulderRx = roundToThousandth(clamp(rawShoulderRx, 1.15, 4.5));
  const depthRy = roundToThousandth(clamp(rawDepthRy, 0.65, 2.8));
  const headR = roundToThousandth(clamp(depthRy * 0.88, 0.72, 1.65));
  const noseTipY = roundToThousandth(Math.max(depthRy, headR) + 0.62);

  return {
    shoulderRx,
    depthRy,
    headR,
    noseTipY,
    selectionRx: roundToThousandth(shoulderRx + 0.95),
    selectionRy: roundToThousandth(Math.max(depthRy, headR) + 0.95),
  };
}

export function computeArchitecturalGrid(
  stageDimensionsMeters: StageDimensionsMeters
): ArchitecturalGridGeometry {
  const safeWidthM =
    stageDimensionsMeters.widthMeters > 0
      ? stageDimensionsMeters.widthMeters
      : DEFAULT_STAGE_CONFIG.widthFt * FEET_TO_METERS;
  const safeDepthM =
    stageDimensionsMeters.depthMeters > 0
      ? stageDimensionsMeters.depthMeters
      : DEFAULT_STAGE_CONFIG.depthFt * FEET_TO_METERS;

  const centerLineSvgX = roundToThousandth(STAGE_X + STAGE_W / 2);
  const plasterLineSvgY = roundToThousandth(STAGE_Y + STAGE_H);

  const verticalLines: ArchitecturalGridLine[] = [];
  const halfWidthM = safeWidthM / 2;
  for (let step = 1; step * FIVE_FEET_METERS < halfWidthM - 0.05; step += 1) {
    const offsetM = step * FIVE_FEET_METERS;
    const feet = step * 5;
    const normOffset = offsetM / safeWidthM;
    verticalLines.push(
      {
        feetFromOrigin: -feet,
        label: `${feet}'`,
        svgCoord: roundToThousandth(STAGE_X + (0.5 - normOffset) * STAGE_W),
      },
      {
        feetFromOrigin: feet,
        label: `${feet}'`,
        svgCoord: roundToThousandth(STAGE_X + (0.5 + normOffset) * STAGE_W),
      }
    );
  }
  verticalLines.sort((a, b) => a.svgCoord - b.svgCoord);

  const horizontalLines: ArchitecturalGridLine[] = [];
  for (let step = 1; step * FIVE_FEET_METERS < safeDepthM - 0.05; step += 1) {
    const offsetM = step * FIVE_FEET_METERS;
    const feet = step * 5;
    const normZ = 1 - offsetM / safeDepthM;
    horizontalLines.push({
      feetFromOrigin: feet,
      label: `${feet}'`,
      svgCoord: roundToThousandth(STAGE_Y + normZ * STAGE_H),
    });
  }

  return {
    centerLineSvgX,
    plasterLineSvgY,
    verticalLines,
    horizontalLines,
  };
}

export function computeMotionArrowGeometry(
  from: NormalizedStageCoord,
  to: NormalizedStageCoord,
  minNormalizedDist = 0.018,
  minSvgLen = 3,
  shrinkSvg = 2.9
): MotionArrowSvgGeometry | null {
  if (computeNormalizedDistance(from, to) < minNormalizedDist) {
    return null;
  }

  const fromSvg = normalizedToSvg(from);
  const toSvg = normalizedToSvg(to);
  const dx = toSvg.sx - fromSvg.sx;
  const dy = toSvg.sy - fromSvg.sy;
  const len = Math.hypot(dx, dy);
  if (len < minSvgLen) {
    return null;
  }

  return {
    fromSvg,
    endSvg: {
      sx: toSvg.sx - (dx / len) * shrinkSvg,
      sy: toSvg.sy - (dy / len) * shrinkSvg,
    },
  };
}

export function computeDefaultActorPlacement(
  existingCount: number
): StagePercentPosition {
  const angle = (existingCount * 137.5 * Math.PI) / 180;
  const radius = existingCount === 0 ? 0 : Math.min(26, 8 + existingCount * 2.4);
  const defaultX = clamp(
    roundToTenth(50 + Math.cos(angle) * radius),
    8,
    92
  );
  const defaultY = clamp(
    roundToTenth(55 + Math.sin(angle) * (radius * 0.75)),
    12,
    90
  );
  return { x: defaultX, y: defaultY };
}

export function computeDefaultSetPiecePlacement(
  existingCount: number
): StagePercentPosition {
  return {
    x: clamp(50 + ((existingCount % 5) - 2) * 8, 12, 88),
    y: clamp(32 + Math.floor(existingCount / 5) * 12, 12, 85),
  };
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getShortName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return name.slice(0, 10);
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

export function getActorColor(personId: number): string {
  return ACTOR_COLORS[Math.abs(personId) % ACTOR_COLORS.length];
}

export function slugifyFilename(input: string): string {
  return (
    input
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "production"
  );
}

export function ensureInitialBeat(data: SceneBlockingData): SceneBlockingData {
  if (data.beats && data.beats.length > 0) {
    return {
      ...data,
      micAssignments: data.micAssignments || {},
    };
  }
  return {
    ...data,
    stageConfig: data.stageConfig || { ...DEFAULT_STAGE_CONFIG },
    setPieces: data.setPieces || [],
    micAssignments: data.micAssignments || {},
    beats: [
      {
        id: "beat-1",
        order: 1,
        label: "Beat 1: Opening Picture",
        pageRef: "",
        cueLine: "",
        notes: "",
        lightingCue: "",
        soundCueNumber: "",
        soundCueTitle: "",
        audioUrl: "",
        lightingZones: {},
        positions: {},
      },
    ],
  };
}

export function mergeInitialMicAssignments(
  scenes: readonly BlockingSceneItem[]
): Record<string, number> {
  const merged: Record<string, number> = {};
  for (const scene of scenes) {
    const mics = scene.blockingData?.micAssignments;
    if (mics) {
      Object.assign(merged, mics);
    }
  }
  return merged;
}

export function filterCastMembers(
  cast: readonly BlockingCastMember[],
  query: string
): BlockingCastMember[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...cast];
  return cast.filter(
    (m) =>
      m.name.toLowerCase().includes(q) ||
      m.roleName.toLowerCase().includes(q)
  );
}

export function filterKeyframeScriptLines(
  lines: readonly SceneScriptLineDto[]
): SceneScriptLineDto[] {
  return lines.filter((line) => line.blockingState !== null);
}

export function countScriptKeyframes(
  lines: readonly SceneScriptLineDto[]
): number {
  return filterKeyframeScriptLines(lines).length;
}

export function computeExportStats(
  scenes: readonly ExportableScene[],
  effectiveMicAssignments: Record<string, number>
): BlockingExportStats {
  let totalBeats = 0;
  let totalSoundCues = 0;
  const audioFiles: ExportAudioFileEntry[] = [];

  for (const s of scenes) {
    for (const b of s.blockingData.beats || []) {
      totalBeats += 1;
      const fname = extractAudioFilename(b.audioUrl);
      if (fname || b.soundCueNumber?.trim() || b.soundCueTitle?.trim()) {
        totalSoundCues += 1;
      }
      if (b.audioUrl?.trim()) {
        audioFiles.push({
          sceneName: s.name,
          cueNum: b.soundCueNumber?.trim() || `Beat ${b.order}`,
          filename: fname || "audio-cue",
          url: b.audioUrl.trim(),
        });
      }
    }
  }

  return {
    totalScenes: scenes.length,
    totalBeats,
    totalSoundCues,
    assignedMics: Object.keys(effectiveMicAssignments).length,
    audioFiles,
  };
}

const AGE_HEIGHT_TABLE_INCHES: ReadonlyArray<readonly [number, number]> = [
  [4, 40],
  [5, 43],
  [6, 46],
  [7, 48],
  [8, 50],
  [9, 52],
  [10, 54],
  [11, 57],
  [12, 59],
  [13, 62],
  [14, 64],
  [15, 65],
  [16, 66],
  [17, 67],
  [18, 67],
];

const BUILD_PROPORTION_MULTIPLIERS: Readonly<
  Record<ActorBuildType, { shoulder: number; depth: number }>
> = {
  slim: { shoulder: 0.88, depth: 0.85 },
  average: { shoulder: 1, depth: 1 },
  broad: { shoulder: 1.16, depth: 1.18 },
};

const BASE_SHOULDER_WIDTH_RATIO = 0.255;
const BASE_TORSO_DEPTH_RATIO = 0.145;

export function estimateAgeFromDateOfBirth(
  dateOfBirth: string | null | undefined,
  referenceDate: Date = new Date()
): number | null {
  if (!dateOfBirth) return null;
  const trimmed = dateOfBirth.trim();
  if (!trimmed) return null;

  let year: number;
  let month: number;
  let day: number;

  const isoMatch = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]);
    day = Number(isoMatch[3]);
  } else {
    const usMatch = trimmed.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (usMatch) {
      month = Number(usMatch[1]);
      day = Number(usMatch[2]);
      year = Number(usMatch[3]);
    } else {
      const parsed = new Date(trimmed);
      if (Number.isNaN(parsed.getTime())) return null;
      year = parsed.getUTCFullYear();
      month = parsed.getUTCMonth() + 1;
      day = parsed.getUTCDate();
    }
  }

  if (
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return null;
  }

  let age = referenceDate.getUTCFullYear() - year;
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();
  if (refMonth < month || (refMonth === month && refDay < day)) {
    age -= 1;
  }

  if (age < 2 || age > 110) return null;
  return age;
}

export function estimateAgeFromGrade(
  grade: string | null | undefined
): number | null {
  if (!grade) return null;
  const trimmed = grade.trim().toLowerCase();
  if (!trimmed) return null;

  if (/^(pre[\s-]?k|pk|preschool|toddler)$/.test(trimmed)) return 4;
  if (/^(k|kg|kindergarten)$/.test(trimmed)) return 5;
  if (/^(college|university|undergrad|adult|grad|post[\s-]?hs)$/.test(trimmed)) {
    return 18;
  }

  const numMatch = trimmed.match(/\b(\d{1,2})(?:st|nd|rd|th)?\b/);
  if (numMatch) {
    const gradeNum = Number(numMatch[1]);
    if (Number.isFinite(gradeNum) && gradeNum >= 1 && gradeNum <= 12) {
      return gradeNum + 5;
    }
  }

  return null;
}

export function estimateDefaultHeightInches(
  fallback?: HeightFallbackContext
): number {
  const ageYears =
    typeof fallback?.ageYears === "number" &&
    Number.isFinite(fallback.ageYears) &&
    fallback.ageYears >= 2
      ? Math.floor(fallback.ageYears)
      : estimateAgeFromDateOfBirth(
          fallback?.dateOfBirth,
          fallback?.referenceDate
        ) ?? estimateAgeFromGrade(fallback?.grade);

  if (ageYears === null) {
    return DEFAULT_HEIGHT_INCHES;
  }

  if (ageYears <= AGE_HEIGHT_TABLE_INCHES[0][0]) {
    return AGE_HEIGHT_TABLE_INCHES[0][1];
  }
  const lastEntry = AGE_HEIGHT_TABLE_INCHES[AGE_HEIGHT_TABLE_INCHES.length - 1];
  if (ageYears >= lastEntry[0]) {
    return lastEntry[1];
  }

  const exact = AGE_HEIGHT_TABLE_INCHES.find(([a]) => a === ageYears);
  return exact ? exact[1] : DEFAULT_HEIGHT_INCHES;
}

export function parseHeightInches(
  raw: number | string | null | undefined,
  fallback?: HeightFallbackContext
): number {
  if (typeof raw === "number") {
    if (!Number.isFinite(raw) || raw <= 0) {
      return estimateDefaultHeightInches(fallback);
    }
    if (raw >= MIN_HEIGHT_INCHES && raw <= MAX_HEIGHT_INCHES) {
      return roundToTenth(raw);
    }
    if (raw >= 100 && raw <= 240) {
      return roundToTenth(
        clamp(raw / 2.54, MIN_HEIGHT_INCHES, MAX_HEIGHT_INCHES)
      );
    }
    return estimateDefaultHeightInches(fallback);
  }

  if (typeof raw !== "string") {
    return estimateDefaultHeightInches(fallback);
  }

  const trimmed = raw.trim();
  if (!trimmed) {
    return estimateDefaultHeightInches(fallback);
  }

  // Centimeters: "162cm", "165 cm", "170.5 centimeters"
  const cmMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:cm|centimeters?|centimetres?)$/i);
  if (cmMatch) {
    const cm = Number(cmMatch[1]);
    if (Number.isFinite(cm) && cm >= 75 && cm <= 240) {
      return roundToTenth(
        clamp(cm / 2.54, MIN_HEIGHT_INCHES, MAX_HEIGHT_INCHES)
      );
    }
    return estimateDefaultHeightInches(fallback);
  }

  // Meters: "1.65m", "1.72 m"
  const mMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:m|meters?|metres?)$/i);
  if (mMatch) {
    const meters = Number(mMatch[1]);
    if (Number.isFinite(meters) && meters >= 0.75 && meters <= 2.4) {
      return roundToTenth(
        clamp(meters / INCHES_TO_METERS, MIN_HEIGHT_INCHES, MAX_HEIGHT_INCHES)
      );
    }
    return estimateDefaultHeightInches(fallback);
  }

  // Feet & inches: 5'4", 5' 10", 5'10, 5ft 4in, 5 ft 10.5 in
  const ftInMatch = trimmed.match(
    /^(\d+)\s*(?:'|’|′|ft\.?|feet)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|”|″|''|in\.?|inches?)?)?$/i
  );
  if (ftInMatch) {
    const feet = Number(ftInMatch[1]);
    const inches = ftInMatch[2] !== undefined ? Number(ftInMatch[2]) : 0;
    if (
      Number.isFinite(feet) &&
      Number.isFinite(inches) &&
      feet >= 2 &&
      feet <= 7 &&
      inches >= 0 &&
      inches < 12
    ) {
      return roundToTenth(
        clamp(feet * 12 + inches, MIN_HEIGHT_INCHES, MAX_HEIGHT_INCHES)
      );
    }
    return estimateDefaultHeightInches(fallback);
  }

  // Explicit inches: 64", 62 in, 62.5 inches
  const inMatch = trimmed.match(/^(\d+(?:\.\d+)?)\s*(?:"|”|″|''|in\.?|inches?)$/i);
  if (inMatch) {
    const inches = Number(inMatch[1]);
    if (Number.isFinite(inches) && inches >= MIN_HEIGHT_INCHES && inches <= MAX_HEIGHT_INCHES) {
      return roundToTenth(inches);
    }
    return estimateDefaultHeightInches(fallback);
  }

  // Bare numeric string: "64", "62", or "165" (cm)
  const bareNumMatch = trimmed.match(/^(\d+(?:\.\d+)?)$/);
  if (bareNumMatch) {
    const val = Number(bareNumMatch[1]);
    if (Number.isFinite(val)) {
      if (val >= MIN_HEIGHT_INCHES && val <= MAX_HEIGHT_INCHES) {
        return roundToTenth(val);
      }
      if (val >= 100 && val <= 240) {
        return roundToTenth(
          clamp(val / 2.54, MIN_HEIGHT_INCHES, MAX_HEIGHT_INCHES)
        );
      }
    }
  }

  return estimateDefaultHeightInches(fallback);
}

export function deriveBuildType(
  input?: ActorPhysicalInput | null
): ActorBuildType {
  if (!input) return "average";

  if (
    input.buildType === "slim" ||
    input.buildType === "average" ||
    input.buildType === "broad"
  ) {
    return input.buildType;
  }

  const heightInches = parseHeightInches(input.heightInches, {
    ageYears: input.ageYears,
    dateOfBirth: input.dateOfBirth,
    grade: input.grade,
    referenceDate: input.referenceDate,
  });

  if (
    typeof input.chestInches === "number" &&
    Number.isFinite(input.chestInches) &&
    input.chestInches > 12
  ) {
    const ratio = input.chestInches / heightInches;
    if (ratio < 0.48) return "slim";
    if (ratio >= 0.59) return "broad";
    return "average";
  }

  if (
    typeof input.waistInches === "number" &&
    Number.isFinite(input.waistInches) &&
    input.waistInches > 10
  ) {
    const ratio = input.waistInches / heightInches;
    if (ratio < 0.4) return "slim";
    if (ratio >= 0.51) return "broad";
    return "average";
  }

  const rawSize = input.tShirtSize?.trim().toUpperCase().replace(/\s+/g, " ") || "";
  if (rawSize) {
    if (
      /^(?:(?:YOUTH|ADULT)\s+)?(?:XL|XXL|XXXL|[2-5]XL|X-?LARGE|2X|3X|4X)$/.test(
        rawSize
      ) ||
      /^(?:Y|A)(?:XL|XXL|XXXL|[2-5]XL)$/.test(rawSize)
    ) {
      return "broad";
    }
    if (
      /^(?:(?:YOUTH|ADULT)\s+)?(?:XXS|XS|S|SMALL)$/.test(rawSize) ||
      /^(?:Y|A)(?:XXS|XS|S)$/.test(rawSize)
    ) {
      return "slim";
    }
  }

  return "average";
}

export function getActorDimensions(
  person?: ActorPhysicalInput | null
): ActorPhysicalDimensions {
  const heightInches = parseHeightInches(person?.heightInches, {
    ageYears: person?.ageYears,
    dateOfBirth: person?.dateOfBirth,
    grade: person?.grade,
    referenceDate: person?.referenceDate,
  });
  const buildType = deriveBuildType({
    ...person,
    heightInches,
  });
  const mult = BUILD_PROPORTION_MULTIPLIERS[buildType];
  const heightMeters = heightInches * INCHES_TO_METERS;

  return {
    heightMeters: roundToThousandth(heightMeters),
    shoulderWidthMeters: roundToThousandth(
      heightMeters * BASE_SHOULDER_WIDTH_RATIO * mult.shoulder
    ),
    depthMeters: roundToThousandth(
      heightMeters * BASE_TORSO_DEPTH_RATIO * mult.depth
    ),
  };
}

export function buildStageActorMarkers(params: {
  activePositions: StagePositionsMap;
  previousPositions: StagePositionsMap | null;
  castById: ReadonlyMap<string, BlockingCastMember>;
  effectiveMicAssignments: Readonly<Record<string, number>>;
  highlightedSet: ReadonlySet<string>;
  selectedActorId: string | null;
  canEdit: boolean;
  facingAngles?: Readonly<Record<string, number>> | null;
  actorOpacities?: Readonly<Record<string, number>> | null;
  actorMovements?: Readonly<Record<string, ActorMovementMetric>> | null;
}): StageActorMarker[] {
  const {
    activePositions,
    previousPositions,
    castById,
    effectiveMicAssignments,
    highlightedSet,
    selectedActorId,
    canEdit,
    facingAngles,
    actorOpacities,
    actorMovements,
  } = params;

  return Object.entries(activePositions).map(([personId, pos]) => {
    const actor = castById.get(personId);
    const name = actor?.name || `Actor #${personId}`;
    const roleName = actor?.roleName || "";
    const isHighlighted = !canEdit && highlightedSet.has(personId);
    const prevPos = previousPositions?.[personId] ?? null;
    const normalizedPos = percentToNormalized(pos);
    const normalizedPrev = prevPos ? percentToNormalized(prevPos) : null;

    const explicitFacing = facingAngles?.[personId] ?? pos.facingDeg;
    const facingDeg =
      explicitFacing !== undefined && Number.isFinite(explicitFacing)
        ? normalizeAngleDeg(explicitFacing)
        : normalizedPrev &&
          computeNormalizedDistance(normalizedPrev, normalizedPos) >= 0.018
        ? computeFacingAngleDeg(normalizedPrev, normalizedPos)
        : 0;

    const rawOpacity = actorOpacities?.[personId];
    const opacity =
      rawOpacity !== undefined && Number.isFinite(rawOpacity)
        ? clamp(rawOpacity, 0, 1)
        : 1;

    const heightInches = parseHeightInches(actor?.heightInches, {
      dateOfBirth: actor?.dateOfBirth,
      grade: actor?.grade,
    });
    const buildType = deriveBuildType({
      buildType: actor?.buildType,
      heightInches,
      tShirtSize: actor?.tShirtSize,
    });
    const dimensions = getActorDimensions({
      heightInches,
      buildType,
      dateOfBirth: actor?.dateOfBirth,
      grade: actor?.grade,
      tShirtSize: actor?.tShirtSize,
    });

    return {
      personId,
      name,
      roleName,
      initials: getInitials(name),
      shortLabel: getShortName(
        roleName ? roleName.split("/")[0].trim() : name
      ).slice(0, 11),
      color: isHighlighted ? "#f59e0b" : getActorColor(Number(personId) || 0),
      micChannel: effectiveMicAssignments[personId],
      position: normalizedPos,
      previousPosition: normalizedPrev,
      facingDeg,
      opacity,
      isSelected: selectedActorId === personId,
      isHighlighted,
      heightInches,
      buildType,
      dimensions,
      movement: actorMovements?.[personId] ?? null,
    };
  });
}

export const MAX_SHADOW_SPOTLIGHTS = 4;

const ZONE_SHADOW_PRIORITY: Readonly<Record<StageZoneKey, number>> = {
  CS: 9,
  DSC: 8,
  CSL: 7,
  CSR: 6,
  DSL: 5,
  DSR: 4,
  USC: 3,
  USL: 2,
  USR: 1,
};

function parseHexRgb(color: string): [number, number, number] | null {
  const cleaned = color.trim().replace(/^#/, "");
  if (cleaned.length === 3) {
    const r = Number.parseInt(cleaned[0] + cleaned[0], 16);
    const g = Number.parseInt(cleaned[1] + cleaned[1], 16);
    const b = Number.parseInt(cleaned[2] + cleaned[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  if (cleaned.length === 6) {
    const r = Number.parseInt(cleaned.slice(0, 2), 16);
    const g = Number.parseInt(cleaned.slice(2, 4), 16);
    const b = Number.parseInt(cleaned.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  return null;
}

function rgbToHex(r: number, g: number, b: number): string {
  const toByte = (v: number) =>
    Math.round(clamp(v, 0, 255))
      .toString(16)
      .padStart(2, "0");
  return `#${toByte(r)}${toByte(g)}${toByte(b)}`;
}

/**
 * Computes Rec. 709 relative luminance in [0, 1] for a CSS hex color string.
 * Falls back to 0.5 for non-hex strings.
 */
export function getHexLuminance(color: string): number {
  const rgb = parseHexRgb(color);
  if (!rgb) return 0.5;
  const [r, g, b] = rgb;
  return roundToThousandth(
    (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  );
}

/**
 * Computes overhead FOH catwalk and 1st Electric SpotLight fixtures for active lighting zones.
 * Fixtures are positioned at proscenium trim height offset downstage so throws angle ~45°
 * onto each zone's (x, z) target, and shadow casting is capped to the top 4 brightest zones.
 */
export function computeTheatricalLightFixtures(
  lightingZones: Partial<Record<StageZoneKey, string>> | undefined,
  arch: StageArchitectureMeters
): TheatricalSpotFixture[] {
  if (!lightingZones) return [];

  const {
    widthMeters: W,
    depthMeters: D,
    prosceniumHeightMeters: prosH,
  } = arch;

  // Hang instruments just beneath trim height so beams clear the proscenium valance cleanly
  const fixtureY = Math.max(3.2, prosH - 0.18);
  const cellSpan = Math.max(W / 3, D / 3);
  const poolRadius = cellSpan * 0.62;

  const rawActive: Array<{
    zoneKey: StageZoneKey;
    color: string;
    luminance: number;
    fixturePosition: [number, number, number];
    targetPosition: [number, number, number];
    throwDistance: number;
    angle: number;
    beamRadius: number;
    rigPositionLabel: "FOH" | "1st Electric";
  }> = [];

  for (let rIdx = 0; rIdx < ZONE_GRID.length; rIdx += 1) {
    const row = ZONE_GRID[rIdx];
    for (let cIdx = 0; cIdx < row.length; cIdx += 1) {
      const zoneKey = row[cIdx];
      const rawColor = lightingZones[zoneKey];
      if (!rawColor || rawColor === "off") continue;

      const targetX = ((cIdx + 0.5) / 3 - 0.5) * W;
      const targetZ = ((rIdx + 0.5) / 3 - 1) * D;

      // Inset SL/SR hangs slightly so beams clear proscenium legs and sculpt across center
      const fixtureX = targetX * 0.88;
      // Offset downstage by fixtureY so vertical throw angle onto (targetX, 0, targetZ) is ~45°
      let fixtureZ = targetZ + fixtureY;
      // Avoid hanging directly inside the proscenium arch thickness at Z = 0
      if (fixtureZ > -0.55 && fixtureZ < 0.65) {
        fixtureZ = fixtureZ >= 0 ? 0.75 : -0.75;
      }

      const throwDistance = Math.hypot(
        targetX - fixtureX,
        -fixtureY,
        targetZ - fixtureZ
      );
      const angle = clamp(Math.atan2(poolRadius, throwDistance), 0.24, 0.52);
      const beamRadius = Math.tan(angle) * throwDistance * 0.88;
      const luminance = getHexLuminance(rawColor);

      rawActive.push({
        zoneKey,
        color: rawColor,
        luminance,
        fixturePosition: [
          roundToThousandth(fixtureX),
          roundToThousandth(fixtureY),
          roundToThousandth(fixtureZ),
        ],
        targetPosition: [
          roundToThousandth(targetX),
          0,
          roundToThousandth(targetZ),
        ],
        throwDistance: roundToThousandth(throwDistance),
        angle: roundToThousandth(angle),
        beamRadius: roundToThousandth(beamRadius),
        rigPositionLabel: fixtureZ >= 0 ? "FOH" : "1st Electric",
      });
    }
  }

  if (rawActive.length === 0) return [];

  // Rank by perceptual brightness (luminance), breaking ties toward center/downstage acting zones
  const shadowWinnerKeys = new Set<StageZoneKey>(
    [...rawActive]
      .sort((a, b) => {
        if (Math.abs(b.luminance - a.luminance) > 0.001) {
          return b.luminance - a.luminance;
        }
        return ZONE_SHADOW_PRIORITY[b.zoneKey] - ZONE_SHADOW_PRIORITY[a.zoneKey];
      })
      .slice(0, MAX_SHADOW_SPOTLIGHTS)
      .map((item) => item.zoneKey)
  );

  // Calibrate physical candela (decay=2) for consistent deck exposure across stage presets & active counts
  const overlapScale = 1 / Math.pow(Math.max(1, rawActive.length / 2.5), 0.34);
  const baseDeckLux = 2.85 * overlapScale;

  return rawActive.map((item) => {
    const colorGain = 0.85 + (1 - item.luminance) * 0.45;
    const intensity = roundToTenth(
      baseDeckLux * colorGain * item.throwDistance * item.throwDistance
    );
    return {
      zoneKey: item.zoneKey,
      color: item.color,
      luminance: item.luminance,
      castShadow: shadowWinnerKeys.has(item.zoneKey),
      fixturePosition: item.fixturePosition,
      targetPosition: item.targetPosition,
      throwDistance: item.throwDistance,
      angle: item.angle,
      intensity,
      beamRadius: item.beamRadius,
      poolRadius: roundToThousandth(poolRadius),
      rigPositionLabel: item.rigPositionLabel,
    };
  });
}

function shapeCycloramaColor(
  color: string,
  mode: "wash" | "zenith"
): string {
  const rgb = parseHexRgb(color);
  if (!rgb) return mode === "zenith" ? "#111827" : "#334155";
  const [r, g, b] = rgb;

  const isBlueDominant = b > r * 1.25 && b >= g;
  const isWarmDominant = r > b * 1.4 && r >= g;

  if (mode === "zenith") {
    if (isBlueDominant) {
      // Deep midnight indigo zenith for blue/cool moonlight cues
      return rgbToHex(r * 0.3, g * 0.32, b * 0.62);
    }
    if (isWarmDominant) {
      // Rich warm amber/burgundy-gold shadow near top border
      return rgbToHex(r * 0.5, g * 0.3, b * 0.12);
    }
    return rgbToHex(r * 0.4, g * 0.4, b * 0.4);
  }

  if (isBlueDominant) {
    // Rich theatrical indigo-blue cyclorama wash
    return rgbToHex(r * 0.62, g * 0.72, Math.min(255, b * 0.96));
  }
  if (isWarmDominant) {
    // Warm incandescent amber/gold cyclorama wash
    return rgbToHex(Math.min(255, r * 0.96), g * 0.78, b * 0.5);
  }
  return rgbToHex(r * 0.88, g * 0.88, b * 0.88);
}

function averageHexColors(colors: readonly string[]): string {
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (const hex of colors) {
    const rgb = parseHexRgb(hex);
    if (!rgb) continue;
    rSum += rgb[0];
    gSum += rgb[1];
    bSum += rgb[2];
    count += 1;
  }
  if (count === 0) return "#1e293b";
  return rgbToHex(rSum / count, gSum / count, bSum / count);
}

/**
 * Derives a 3-column (SL / C / SR) theatrical cyclorama backlight strip wash palette
 * from active lightingZones, preferring upstage zones and falling back down each column.
 */
export function computeCycloramaPalette(
  lightingZones: Partial<Record<StageZoneKey, string>> | undefined
): CycloramaWashPalette {
  const entries = Object.entries(lightingZones || {}) as Array<
    [StageZoneKey, string | undefined]
  >;
  const activeColors = entries
    .map(([, val]) => val)
    .filter((val): val is string => Boolean(val && val !== "off"));

  if (activeColors.length === 0) {
    return {
      hasActive: false,
      isBlackout: entries.length > 0,
      leftColor: "#14161f",
      centerColor: "#14161f",
      rightColor: "#14161f",
      zenithColor: "#0c0e14",
      baseEmissiveColor: "#000000",
      stripIntensity: 0,
    };
  }

  const pickColumnColor = (
    keys: readonly StageZoneKey[],
    fallback: string
  ): string => {
    for (const key of keys) {
      const value = lightingZones?.[key];
      if (value && value !== "off") return value;
    }
    return fallback;
  };

  const overallAverage = averageHexColors(activeColors);
  const rawLeft = pickColumnColor(["USL", "CSL", "DSL"], overallAverage);
  const rawCenter = pickColumnColor(["USC", "CS", "DSC"], overallAverage);
  const rawRight = pickColumnColor(["USR", "CSR", "DSR"], overallAverage);

  const leftColor = shapeCycloramaColor(rawLeft, "wash");
  const centerColor = shapeCycloramaColor(rawCenter, "wash");
  const rightColor = shapeCycloramaColor(rawRight, "wash");
  const blendedRaw = averageHexColors([rawLeft, rawCenter, rawRight]);
  const zenithColor = shapeCycloramaColor(blendedRaw, "zenith");
  const baseEmissiveColor = shapeCycloramaColor(blendedRaw, "wash");

  return {
    hasActive: true,
    isBlackout: false,
    leftColor,
    centerColor,
    rightColor,
    zenithColor,
    baseEmissiveColor,
    stripIntensity: roundToThousandth(
      clamp(0.45 + (activeColors.length / 9) * 0.4, 0.45, 0.85)
    ),
  };
}

export const DEFAULT_LIGHTING_RIG_ID = "full-wash";

function buildStandardProsceniumWashFixtures(): VenueLightFixture[] {
  const defaultArch = getStageArchitectureMeters(STAGE_DIMENSION_PRESETS[0]);
  const W = defaultArch.widthMeters;
  const D = defaultArch.depthMeters;
  const fixtureY = roundToThousandth(Math.max(3.2, defaultArch.prosceniumHeightMeters - 0.18));
  const fixtures: VenueLightFixture[] = [];
  let channel = 1;

  for (let rIdx = 0; rIdx < ZONE_GRID.length; rIdx += 1) {
    const row = ZONE_GRID[rIdx];
    for (let cIdx = 0; cIdx < row.length; cIdx += 1) {
      const zoneKey = row[cIdx];
      const normX = roundToThousandth((cIdx + 0.5) / 3);
      const normZ = roundToThousandth((rIdx + 0.5) / 3);
      const targetX = (normX - 0.5) * W;
      const targetZ = (normZ - 1) * D;
      let fixtureZ = targetZ + fixtureY;
      if (fixtureZ > -0.55 && fixtureZ < 0.65) {
        fixtureZ = fixtureZ >= 0 ? 0.75 : -0.75;
      }
      fixtures.push({
        id: `wash-${zoneKey.toLowerCase()}`,
        label: `${zoneKey} ERS Spot`,
        type: "ers-spot",
        dmxChannel: channel,
        mountPositionMeters: {
          x: roundToThousandth(targetX * 0.88),
          y: fixtureY,
          z: roundToThousandth(fixtureZ),
        },
        defaultTargetNormalized: { x: normX, z: normZ },
        beamAngleDeg: 36,
        penumbra: 0.68,
        maxCandela: 185,
        colorTempOrHex: "#fbbf24",
        capabilities: ["dimmer", "rgb-wash", "gobo", "zoom"],
      });
      channel += 1;
    }
  }
  return fixtures;
}

const KBC_HOUSE_PUCKS: readonly VenueLightFixture[] = [
  {
    id: "house-puck-usl",
    label: "House Puck USL",
    type: "house-puck",
    dmxChannel: 1,
    mountPositionMeters: { x: -3.2, y: 5.4, z: -6.2 },
    defaultTargetNormalized: { x: 0.26, z: 0.32 },
    beamAngleDeg: 62,
    penumbra: 0.72,
    maxCandela: 82,
    colorTempOrHex: "#fde68a",
    capabilities: ["dimmer"],
  },
  {
    id: "house-puck-usr",
    label: "House Puck USR",
    type: "house-puck",
    dmxChannel: 2,
    mountPositionMeters: { x: 3.2, y: 5.4, z: -6.2 },
    defaultTargetNormalized: { x: 0.74, z: 0.32 },
    beamAngleDeg: 62,
    penumbra: 0.72,
    maxCandela: 82,
    colorTempOrHex: "#fde68a",
    capabilities: ["dimmer"],
  },
  {
    id: "house-puck-dsl",
    label: "House Puck DSL",
    type: "house-puck",
    dmxChannel: 3,
    mountPositionMeters: { x: -3.2, y: 5.4, z: -2.4 },
    defaultTargetNormalized: { x: 0.26, z: 0.74 },
    beamAngleDeg: 62,
    penumbra: 0.72,
    maxCandela: 86,
    colorTempOrHex: "#fde68a",
    capabilities: ["dimmer"],
  },
  {
    id: "house-puck-dsr",
    label: "House Puck DSR",
    type: "house-puck",
    dmxChannel: 4,
    mountPositionMeters: { x: 3.2, y: 5.4, z: -2.4 },
    defaultTargetNormalized: { x: 0.74, z: 0.74 },
    beamAngleDeg: 62,
    penumbra: 0.72,
    maxCandela: 86,
    colorTempOrHex: "#fde68a",
    capabilities: ["dimmer"],
  },
];

const KBC_BOOTH_SPOT: VenueLightFixture = {
  id: "booth-spot-1",
  label: "Sound Booth Spot #1",
  type: "ers-spot",
  dmxChannel: 5,
  mountPositionMeters: { x: 0, y: 4.8, z: 14.0 },
  defaultTargetNormalized: { x: 0.5, z: 0.62 },
  beamAngleDeg: 18,
  penumbra: 0.45,
  maxCandela: 1050,
  colorTempOrHex: "#fff3d6",
  capabilities: ["dimmer", "zoom", "gobo"],
};

const KBC_SIDE_TREE: VenueLightFixture = {
  id: "tree-side-1",
  label: "Portable SL Tree #1",
  type: "led-wash",
  dmxChannel: 6,
  mountPositionMeters: { x: -7.2, y: 3.1, z: 2.2 },
  defaultTargetNormalized: { x: 0.46, z: 0.58 },
  beamAngleDeg: 38,
  penumbra: 0.65,
  maxCandela: 290,
  colorTempOrHex: "#fbbf24",
  capabilities: ["dimmer", "rgb-wash", "pulse"],
};

export const LIGHTING_RIG_PRESETS: readonly VenueLightingRig[] = [
  {
    id: "full-wash",
    name: "Standard Proscenium Wash",
    ambientFill: 0.08,
    ambientColor: "#cbd5e1",
    fixtures: buildStandardProsceniumWashFixtures(),
  },
  {
    id: "kbc-house-plus-booth",
    name: "KBC — House Pucks + 1 Sound Booth Spot",
    ambientFill: 0.26,
    ambientColor: "#dbeafe",
    fixtures: [...KBC_HOUSE_PUCKS, KBC_BOOTH_SPOT],
  },
  {
    id: "kbc-booth-plus-tree",
    name: "KBC — Booth Spot + House Pucks + 1 Side Tree",
    ambientFill: 0.24,
    ambientColor: "#dbeafe",
    fixtures: [...KBC_HOUSE_PUCKS, KBC_BOOTH_SPOT, KBC_SIDE_TREE],
  },
  {
    id: "cyt-lite-4",
    name: "CYT Lite — 2 Trees + 2 Effect Bars",
    ambientFill: 0.14,
    ambientColor: "#cbd5e1",
    fixtures: [
      {
        id: "tree-front-sl",
        label: "Front Tree SL",
        type: "led-wash",
        dmxChannel: 1,
        mountPositionMeters: { x: -6.8, y: 3.2, z: 3.8 },
        defaultTargetNormalized: { x: 0.42, z: 0.62 },
        beamAngleDeg: 40,
        penumbra: 0.68,
        maxCandela: 340,
        colorTempOrHex: "#fbbf24",
        capabilities: ["dimmer", "rgb-wash", "pulse"],
      },
      {
        id: "tree-front-sr",
        label: "Front Tree SR",
        type: "led-wash",
        dmxChannel: 2,
        mountPositionMeters: { x: 6.8, y: 3.2, z: 3.8 },
        defaultTargetNormalized: { x: 0.58, z: 0.62 },
        beamAngleDeg: 40,
        penumbra: 0.68,
        maxCandela: 340,
        colorTempOrHex: "#38bdf8",
        capabilities: ["dimmer", "rgb-wash", "pulse"],
      },
      {
        id: "etc-ionosphere-1",
        label: "ETC Ionosphere #1",
        type: "effect-bar",
        dmxChannel: 10,
        mountPositionMeters: { x: -3.6, y: 4.9, z: -1.4 },
        defaultTargetNormalized: { x: 0.34, z: 0.48 },
        beamAngleDeg: 52,
        penumbra: 0.72,
        maxCandela: 220,
        colorTempOrHex: "#818cf8",
        capabilities: ["dimmer", "rgb-wash", "thunderstorm", "strobe", "pulse"],
      },
      {
        id: "etc-ionosphere-2",
        label: "ETC Ionosphere #2",
        type: "effect-bar",
        dmxChannel: 14,
        mountPositionMeters: { x: 3.6, y: 4.9, z: -1.4 },
        defaultTargetNormalized: { x: 0.66, z: 0.48 },
        beamAngleDeg: 52,
        penumbra: 0.72,
        maxCandela: 220,
        colorTempOrHex: "#818cf8",
        capabilities: ["dimmer", "rgb-wash", "thunderstorm", "strobe", "pulse"],
      },
    ],
  },
  {
    id: "studio-portable",
    name: "Studio / Cabin — Portable Single Wash",
    ambientFill: 0.18,
    ambientColor: "#e2e8f0",
    fixtures: [
      {
        id: "studio-wash-sl",
        label: "Portable Wash SL",
        type: "led-wash",
        dmxChannel: 1,
        mountPositionMeters: { x: -2.4, y: 2.55, z: 1.8 },
        defaultTargetNormalized: { x: 0.42, z: 0.55 },
        beamAngleDeg: 50,
        penumbra: 0.72,
        maxCandela: 140,
        colorTempOrHex: "#fbbf24",
        capabilities: ["dimmer", "rgb-wash", "pulse"],
      },
      {
        id: "studio-wash-sr",
        label: "Portable Wash SR",
        type: "led-wash",
        dmxChannel: 2,
        mountPositionMeters: { x: 2.4, y: 2.55, z: 1.8 },
        defaultTargetNormalized: { x: 0.58, z: 0.55 },
        beamAngleDeg: 50,
        penumbra: 0.72,
        maxCandela: 140,
        colorTempOrHex: "#fde68a",
        capabilities: ["dimmer", "rgb-wash", "pulse"],
      },
    ],
  },
];

export function cloneVenueLightingRig(rig: VenueLightingRig): VenueLightingRig {
  return {
    ...rig,
    fixtures: rig.fixtures.map((f) => ({
      ...f,
      mountPositionMeters: { ...f.mountPositionMeters },
      defaultTargetNormalized: { ...f.defaultTargetNormalized },
      capabilities: [...f.capabilities],
    })),
  };
}

export function getLightingRigPresetById(
  rigId?: string | null
): VenueLightingRig {
  const found =
    (rigId && LIGHTING_RIG_PRESETS.find((r) => r.id === rigId)) ||
    LIGHTING_RIG_PRESETS[0];
  return cloneVenueLightingRig(found);
}

/**
 * Resolves either a CSS hex color or a Kelvin color temperature string (e.g. "3200K", "5600K")
 * to a renderable hex color for Three.js lights.
 */
export function resolveColorTempOrHex(colorTempOrHex: string): string {
  const trimmed = colorTempOrHex.trim();
  if (/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed)) {
    return trimmed;
  }
  const kelvinMatch = trimmed.match(/^(\d{4,5})\s*k$/i);
  if (kelvinMatch) {
    const k = Number.parseInt(kelvinMatch[1], 10);
    if (k <= 2800) return "#fdba74"; // Warm candlelight / tungsten
    if (k <= 3400) return "#fde68a"; // Standard 3200K theatrical halogen
    if (k <= 4500) return "#fffbeb"; // Neutral warm-white
    if (k <= 6000) return "#f0f9ff"; // 5600K daylight
    return "#bae6fd"; // Cool high-K blue-white
  }
  return "#fbbf24";
}

function getZoneKeyForNormalizedCoord(coord: NormalizedStageCoord): StageZoneKey {
  const col = coord.x < 1 / 3 ? 0 : coord.x < 2 / 3 ? 1 : 2;
  const row = coord.z < 1 / 3 ? 0 : coord.z < 2 / 3 ? 1 : 2;
  return ZONE_GRID[row][col];
}

const WASH_ID_TO_ZONE: Readonly<Record<string, StageZoneKey>> = {
  "wash-usl": "USL",
  "wash-usc": "USC",
  "wash-usr": "USR",
  "wash-csl": "CSL",
  "wash-cs": "CS",
  "wash-csr": "CSR",
  "wash-dsl": "DSL",
  "wash-dsc": "DSC",
  "wash-dsr": "DSR",
};

/**
 * Resolves a customizable VenueLightingRig + active beat lightingZones + FixtureCueOverrides
 * into concrete 3D SpotLight fixture descriptors capped to MAX_SHADOW_SPOTLIGHTS shadow casters.
 */
export function resolveVenueRigFixtures(params: {
  rig: VenueLightingRig;
  lightingZones?: Partial<Record<StageZoneKey, string>>;
  fixtureOverrides?: readonly FixtureCueOverride[];
  arch: StageArchitectureMeters;
}): ResolvedVenueLightFixture[] {
  const { rig, lightingZones, fixtureOverrides, arch } = params;
  const overridesById = new Map<string, FixtureCueOverride>(
    (fixtureOverrides ?? []).map((o) => [o.fixtureId, o])
  );

  const zoneEntries = Object.entries(lightingZones || {}) as Array<
    [StageZoneKey, string | undefined]
  >;
  const activeZoneColors = zoneEntries
    .map(([, val]) => val)
    .filter((val): val is string => Boolean(val && val !== "off"));
  const isExplicitBlackout = zoneEntries.length > 0 && activeZoneColors.length === 0;
  const dominantZoneColor =
    activeZoneColors.length > 0 ? averageHexColors(activeZoneColors) : null;

  // For full-wash zone-mapped fixtures, precompute architecture-adapted 45-degree hang positions
  const standardZoneFixtures =
    rig.id === "full-wash"
      ? new Map(
          computeTheatricalLightFixtures(lightingZones, arch).map((f) => [
            f.zoneKey,
            f,
          ])
        )
      : null;

  const resolved: Array<ResolvedVenueLightFixture & { deckLux: number; zoneKey?: StageZoneKey }> = [];

  for (const fixture of rig.fixtures) {
    const override = overridesById.get(fixture.id);
    if (override?.enabled === false) continue;

    const mappedZone = WASH_ID_TO_ZONE[fixture.id];
    const zoneWashFixture = mappedZone ? standardZoneFixtures?.get(mappedZone) : undefined;

    // For standard proscenium zone-mapped wash spots, turn off when the zone is off (unless explicitly enabled by override)
    if (rig.id === "full-wash" && mappedZone && !zoneWashFixture) {
      if (override?.enabled !== true) continue;
    }

    // For constrained/custom rigs, respect explicit blackout cues unless an override turns the fixture on
    if (isExplicitBlackout && override?.enabled !== true) {
      continue;
    }

    const intensityScale = override ? clamp(override.intensity, 0, 1) : 1;
    if (intensityScale <= 0.001) continue;

    const targetNormalized: NormalizedStageCoord = override?.targetNormalized
      ? {
          x: clamp(override.targetNormalized.x, 0, 1),
          z: clamp(override.targetNormalized.z, 0, 1),
        }
      : {
          x: clamp(fixture.defaultTargetNormalized.x, 0, 1),
          z: clamp(fixture.defaultTargetNormalized.z, 0, 1),
        };

    // Determine fixture mount & deck target world coordinates
    let fx = fixture.mountPositionMeters.x;
    let fy = fixture.mountPositionMeters.y;
    let fz = fixture.mountPositionMeters.z;
    let tx: number;
    let tz: number;

    if (zoneWashFixture && !override?.targetNormalized) {
      [fx, fy, fz] = zoneWashFixture.fixturePosition;
      [tx, , tz] = zoneWashFixture.targetPosition;
    } else if (fixture.type === "house-puck" && !override?.targetNormalized) {
      // Fixed overhead ceiling pucks fire straight down from their ceiling mount
      tx = fx;
      tz = fz;
    } else {
      const worldTarget = normalizedToWorldMeters(targetNormalized, arch);
      tx = worldTarget.xMeters;
      tz = worldTarget.zMeters;
      if (zoneWashFixture) {
        [fx, fy, fz] = zoneWashFixture.fixturePosition;
      }
    }

    const throwDistance = Math.max(0.5, Math.hypot(tx - fx, -fy, tz - fz));
    const halfAngleRad = zoneWashFixture
      ? zoneWashFixture.angle
      : clamp(((fixture.beamAngleDeg * Math.PI) / 180) / 2, 0.08, Math.PI / 2 - 0.08);
    const beamRadius = Math.tan(halfAngleRad) * throwDistance * 0.88;

    // Color priority: explicit override > full-wash zone color > RGB-capable zone tint > native fixture color
    const nearestZone = mappedZone ?? getZoneKeyForNormalizedCoord(targetNormalized);
    const zoneColor = lightingZones?.[nearestZone];
    const hasRgbCapability = fixture.capabilities.includes("rgb-wash");
    let effectiveColor = resolveColorTempOrHex(fixture.colorTempOrHex);
    if (override?.color) {
      effectiveColor = resolveColorTempOrHex(override.color);
    } else if (zoneWashFixture) {
      effectiveColor = zoneWashFixture.color;
    } else if (hasRgbCapability && zoneColor && zoneColor !== "off") {
      effectiveColor = zoneColor;
    } else if (hasRgbCapability && dominantZoneColor) {
      effectiveColor = dominantZoneColor;
    }

    const luminance = getHexLuminance(effectiveColor);
    const candela = zoneWashFixture
      ? roundToTenth(zoneWashFixture.intensity * intensityScale)
      : roundToTenth(fixture.maxCandela * intensityScale);
    const deckLux = candela / Math.max(1, throwDistance * throwDistance);

    resolved.push({
      id: fixture.id,
      label: fixture.label,
      type: fixture.type,
      dmxChannel: fixture.dmxChannel,
      color: effectiveColor,
      luminance,
      castShadow: false,
      isAimable: fixture.type !== "house-puck",
      fixturePosition: [
        roundToThousandth(fx),
        roundToThousandth(fy),
        roundToThousandth(fz),
      ],
      targetPosition: [roundToThousandth(tx), 0, roundToThousandth(tz)],
      targetNormalized:
        fixture.type === "house-puck" && !override?.targetNormalized
          ? worldMetersToNormalized({ xMeters: tx, zMeters: tz }, arch)
          : targetNormalized,
      throwDistance: roundToThousandth(throwDistance),
      angle: roundToThousandth(halfAngleRad),
      penumbra: clamp(fixture.penumbra, 0, 1),
      intensity: candela,
      beamRadius: roundToThousandth(beamRadius),
      effect: override?.effect,
      deckLux,
      zoneKey: mappedZone,
    });
  }

  // Cap shadow-casting spotlights to the top 4 brightest active instruments
  const shadowWinners = new Set<string>(
    [...resolved]
      .sort((a, b) => {
        if (Math.abs(b.deckLux - a.deckLux) > 0.05) {
          return b.deckLux - a.deckLux;
        }
        if (Math.abs(b.luminance - a.luminance) > 0.001) {
          return b.luminance - a.luminance;
        }
        const pa = a.zoneKey ? ZONE_SHADOW_PRIORITY[a.zoneKey] : 5;
        const pb = b.zoneKey ? ZONE_SHADOW_PRIORITY[b.zoneKey] : 5;
        return pb - pa;
      })
      .slice(0, MAX_SHADOW_SPOTLIGHTS)
      .map((item) => item.id)
  );

  return resolved.map(({ deckLux: _deckLux, zoneKey: _zoneKey, ...fixture }) => ({
    ...fixture,
    castShadow: shadowWinners.has(fixture.id),
  }));
}

/**
 * Evaluates a real-time per-fixture theatrical effect at elapsed time `elapsedSec`.
 * Pure deterministic function suitable for R3F `useFrame` and unit tests.
 */
export function evaluateFixtureEffect(
  effect: FixtureEffectConfig | undefined,
  elapsedSec: number,
  seedOffset = 0
): FixtureEffectFrameSample {
  if (!effect || effect.type === "steady") {
    return { intensityMultiplier: 1, secondaryColorMix: 0 };
  }

  const t = Math.max(0, elapsedSec);

  switch (effect.type) {
    case "strobe": {
      const hz = clamp(effect.speedHz ?? 8, 0.5, 25);
      const phase = ((t * hz + seedOffset * 0.17) % 1 + 1) % 1;
      const on = phase < 0.22;
      return {
        intensityMultiplier: on ? 1.45 : 0.04,
        secondaryColorMix: on ? 0 : 0.6,
      };
    }
    case "pulse": {
      const hz = clamp(effect.speedHz ?? 0.65, 0.1, 8);
      const wave = 0.5 + 0.5 * Math.sin(t * hz * Math.PI * 2 + seedOffset);
      return {
        intensityMultiplier: roundToThousandth(0.32 + wave * 0.78),
        secondaryColorMix: roundToThousandth(1 - wave),
      };
    }
    case "candle-flicker": {
      const hz = clamp(effect.speedHz ?? 3.4, 0.5, 12);
      const w = hz * Math.PI * 2;
      const flicker =
        0.92 +
        0.13 * Math.sin(t * w + seedOffset) +
        0.09 * Math.sin(t * w * 2.37 + seedOffset * 1.9) +
        0.05 * Math.sin(t * w * 4.91 + seedOffset * 0.6);
      const clamped = clamp(flicker, 0.6, 1.2);
      return {
        intensityMultiplier: roundToThousandth(clamped),
        secondaryColorMix: roundToThousandth(clamp((1 - clamped) * 1.4, 0, 0.45)),
      };
    }
    case "thunderstorm": {
      const rate = clamp(effect.speedHz ?? 1, 0.25, 4);
      const cycleLen = 4.2 / rate;
      const u = (((t + seedOffset * 1.37) % cycleLen) + cycleLen) % cycleLen / cycleLen;

      // Irregular double-flash lightning burst followed by distant after-flicker
      if (u >= 0.12 && u < 0.18) {
        return { intensityMultiplier: 2.75, secondaryColorMix: 1 };
      }
      if (u >= 0.18 && u < 0.23) {
        return { intensityMultiplier: 0.24, secondaryColorMix: 0.2 };
      }
      if (u >= 0.23 && u < 0.30) {
        return { intensityMultiplier: 2.25, secondaryColorMix: 0.92 };
      }
      if (u >= 0.30 && u < 0.39) {
        const decay = 1 - (u - 0.3) / 0.09;
        return {
          intensityMultiplier: roundToThousandth(0.18 + decay * 1.15),
          secondaryColorMix: roundToThousandth(decay * 0.5),
        };
      }
      if (u >= 0.72 && u < 0.76) {
        return { intensityMultiplier: 1.45, secondaryColorMix: 0.7 };
      }
      const rumble = 0.16 + 0.05 * Math.sin(t * 2.1 + seedOffset);
      return {
        intensityMultiplier: roundToThousandth(rumble),
        secondaryColorMix: 0,
      };
    }
  }
}

export function getAmbientSpillLabel(ambientFill: number): string {
  if (ambientFill <= 0.1) return "Blackout Ready";
  if (ambientFill <= 0.17) return "Low Spill";
  if (ambientFill >= 0.22) return "Daylight Spill";
  return "House Spill";
}

/**
 * Formats a concise 3D HUD badge summarizing the active VenueLightingRig and ambient spill level.
 */
export function formatRigHudSummary(rig: VenueLightingRig): string {
  const spillLabel = getAmbientSpillLabel(rig.ambientFill);

  const counts = {
    pucks: 0,
    spots: 0,
    washes: 0,
    effectBars: 0,
    cycBars: 0,
  };
  for (const f of rig.fixtures) {
    if (f.type === "house-puck") counts.pucks += 1;
    else if (f.type === "ers-spot") counts.spots += 1;
    else if (f.type === "led-wash") counts.washes += 1;
    else if (f.type === "effect-bar") counts.effectBars += 1;
    else if (f.type === "cyc-bar") counts.cycBars += 1;
  }

  if (rig.id === "kbc-house-plus-booth") {
    return `KBC: ${counts.pucks} House Pucks + ${counts.spots} Booth Spot · ${spillLabel}`;
  }
  if (rig.id === "kbc-booth-plus-tree") {
    return `KBC: ${counts.pucks} House Pucks + ${counts.spots} Booth + ${counts.washes} Tree · ${spillLabel}`;
  }
  if (rig.id === "cyt-lite-4") {
    return `CYT Lite: ${counts.washes} Trees + ${counts.effectBars} Effect Bars · ${spillLabel}`;
  }
  if (rig.id === "full-wash") {
    return `Proscenium Wash: ${rig.fixtures.length} ERS Spots · ${spillLabel}`;
  }
  if (rig.id === "studio-portable") {
    return `Studio Portable: ${counts.washes} Washes · ${spillLabel}`;
  }

  const countText = `${rig.fixtures.length} Fixture${rig.fixtures.length === 1 ? "" : "s"}`;
  return `${rig.name}: ${countText} · ${spillLabel}`;
}

export function parseAndValidateVenueLightingRigJson(
  raw: string
): VenueRigValidationResult {
  const cleaned = stripJsonCodeFences(raw);
  if (!cleaned) {
    return {
      ok: false,
      error: "Paste a VenueLightingRig JSON object to validate and apply.",
    };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    return {
      ok: false,
      error: `Malformed JSON: ${err instanceof Error ? err.message : "Invalid syntax"}`,
    };
  }
  const rig = sanitizeVenueLightingRig(parsed);
  if (!rig) {
    return {
      ok: false,
      error: 'Rig JSON must be an object containing a "fixtures" array.',
    };
  }
  return { ok: true, rig };
}

export function stagePresetToVenueProfile(
  preset: StageDimensionPreset
): VenueStageProfile {
  return {
    stagePresetId: preset.id,
    widthFeet: preset.widthFt,
    depthFeet: preset.depthFt,
    apronFeet: preset.apronDepthFt,
    wingWidthFeet: preset.wingWidthFt,
    prosceniumHeightFeet: preset.prosceniumHeightFt,
    deckElevationFeet: preset.deckElevationFt,
    defaultLightingRig: getLightingRigPresetById(preset.defaultLightingRigId),
  };
}

export function venueStageProfileToArchitectureMeters(
  profile: Pick<
    VenueStageProfile,
    | "widthFeet"
    | "depthFeet"
    | "apronFeet"
    | "wingWidthFeet"
    | "prosceniumHeightFeet"
    | "deckElevationFeet"
  >
): StageArchitectureMeters {
  const widthFt = profile.widthFeet > 0 ? profile.widthFeet : DEFAULT_STAGE_CONFIG.widthFt;
  const depthFt = profile.depthFeet > 0 ? profile.depthFeet : DEFAULT_STAGE_CONFIG.depthFt;
  return {
    widthMeters: roundToThousandth(widthFt * FEET_TO_METERS),
    depthMeters: roundToThousandth(depthFt * FEET_TO_METERS),
    apronDepthMeters: roundToThousandth(Math.max(0, profile.apronFeet) * FEET_TO_METERS),
    wingWidthMeters: roundToThousandth(Math.max(0, profile.wingWidthFeet) * FEET_TO_METERS),
    prosceniumHeightMeters: roundToThousandth(
      Math.max(8, profile.prosceniumHeightFeet) * FEET_TO_METERS
    ),
    deckElevationMeters: roundToThousandth(
      Math.max(0, profile.deckElevationFeet) * FEET_TO_METERS
    ),
  };
}

/**
 * Infers the closest built-in StageDimensionPreset from a venue's name when
 * `venues.stage_profile` is NULL in Postgres.
 */
export function inferStagePresetFromVenueName(
  venueName?: string | null
): StageDimensionPreset {
  const normalized = (venueName ?? "").trim().toLowerCase();
  if (!normalized) {
    return getStagePresetById(DEFAULT_STAGE_PRESET_ID);
  }

  if (normalized.includes("spotsylvania") || /\bshs\b/.test(normalized)) {
    return getStagePresetById("spotsylvania-hs");
  }
  if (normalized.includes("king george") || /\bkghs\b/.test(normalized)) {
    return getStagePresetById("king-george-hs");
  }
  if (
    normalized.includes("fredericksburg academy") ||
    normalized.includes("fred academy") ||
    normalized.includes("fredericksburg acad")
  ) {
    return getStagePresetById("fredericksburg-academy");
  }
  if (
    normalized.includes("kingdom baptist") ||
    /\bkbc\b/.test(normalized) ||
    normalized.includes("sanctuary") ||
    normalized.includes("church")
  ) {
    return getStagePresetById("kingdom-baptist-church");
  }
  if (
    normalized.includes("cabin") ||
    normalized.includes("studio") ||
    normalized.includes("black box") ||
    normalized.includes("blackbox") ||
    normalized.includes("rehearsal room")
  ) {
    return getStagePresetById("small-studio-blackbox");
  }

  return getStagePresetById(DEFAULT_STAGE_PRESET_ID);
}

/**
 * Sanitizes an untrusted VenueStageProfile payload (from DB JSONB or client action).
 */
export function sanitizeVenueStageProfile(
  raw: unknown
): VenueStageProfile | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const widthFeet = Number(obj.widthFeet);
  const depthFeet = Number(obj.depthFeet);
  if (!Number.isFinite(widthFeet) || !Number.isFinite(depthFeet)) {
    return null;
  }

  const stagePresetId =
    typeof obj.stagePresetId === "string" && obj.stagePresetId.trim()
      ? obj.stagePresetId.trim().slice(0, 64)
      : undefined;
  const fallbackPreset = getStagePresetById(stagePresetId);

  const rawApron = Number(obj.apronFeet);
  const rawWings = Number(obj.wingWidthFeet);
  const rawTrim = Number(obj.prosceniumHeightFeet);
  const rawDeck = Number(obj.deckElevationFeet);

  const sanitizedRig = sanitizeVenueLightingRig(obj.defaultLightingRig);

  return {
    ...(stagePresetId ? { stagePresetId } : {}),
    widthFeet: roundToTenth(clamp(widthFeet, 10, 120)),
    depthFeet: roundToTenth(clamp(depthFeet, 8, 80)),
    apronFeet: roundToTenth(
      Number.isFinite(rawApron) ? clamp(rawApron, 0, 24) : fallbackPreset.apronDepthFt
    ),
    wingWidthFeet: roundToTenth(
      Number.isFinite(rawWings) ? clamp(rawWings, 0, 30) : fallbackPreset.wingWidthFt
    ),
    prosceniumHeightFeet: roundToTenth(
      Number.isFinite(rawTrim)
        ? clamp(rawTrim, 8, 45)
        : fallbackPreset.prosceniumHeightFt
    ),
    deckElevationFeet: roundToTenth(
      Number.isFinite(rawDeck)
        ? clamp(rawDeck, 0, 8)
        : fallbackPreset.deckElevationFt
    ),
    defaultLightingRig:
      sanitizedRig ??
      getLightingRigPresetById(fallbackPreset.defaultLightingRigId),
  };
}

/**
 * Resolves the effective VenueStageProfile for a production's assigned venue:
 * uses the saved `venue.stageProfile` JSONB when present, otherwise infers the
 * closest built-in preset from `venue.name` before falling back to Spotsylvania HS.
 */
export function resolveVenueStageProfile(
  venue?: { name?: string | null; stageProfile?: VenueStageProfile | null } | null
): VenueStageProfile {
  const saved = sanitizeVenueStageProfile(venue?.stageProfile);
  if (saved) {
    return {
      ...saved,
      defaultLightingRig: cloneVenueLightingRig(saved.defaultLightingRig),
    };
  }
  const matchedPreset = inferStagePresetFromVenueName(venue?.name);
  return stagePresetToVenueProfile(matchedPreset);
}

export function areVenueStageProfilesEqual(
  a: VenueStageProfile,
  b: VenueStageProfile
): boolean {
  return (
    (a.stagePresetId ?? "") === (b.stagePresetId ?? "") &&
    Math.abs(a.widthFeet - b.widthFeet) < 0.05 &&
    Math.abs(a.depthFeet - b.depthFeet) < 0.05 &&
    Math.abs(a.apronFeet - b.apronFeet) < 0.05 &&
    Math.abs(a.wingWidthFeet - b.wingWidthFeet) < 0.05 &&
    Math.abs(a.prosceniumHeightFeet - b.prosceniumHeightFeet) < 0.05 &&
    Math.abs(a.deckElevationFeet - b.deckElevationFeet) < 0.05 &&
    JSON.stringify(a.defaultLightingRig) === JSON.stringify(b.defaultLightingRig)
  );
}

export const ESTIMATED_SPEECH_WPM = 145;
export const ESTIMATED_ACTION_BUFFER_SEC = 1.5;
export const MIN_ESTIMATED_BEAT_DURATION_SEC = 2.0;
export const DEFAULT_EMPTY_BEAT_DURATION_SEC = 4.0;

export const STATIONARY_DISTANCE_FT = 0.5;
export const NORMAL_MAX_SPEED_FT_PER_SEC = 4.8;
export const BRISK_MAX_SPEED_FT_PER_SEC = 7.5;

function roundToHundredth(val: number): number {
  return Math.round(val * 100) / 100;
}

function countWords(text?: string | null): number {
  if (!text) return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

/**
 * Resolves a beat's real-time duration in seconds.
 * Uses explicit `beat.durationSec` (> 0) when provided; otherwise estimates from
 * dialogue (`cueLine`) and `notes` word count at 145 WPM + 1.5s action buffer
 * (min 2.0s, default 4.0s when empty).
 */
export function resolveBeatDurationSec(
  beat?: Pick<BlockingBeat, "durationSec" | "cueLine" | "notes"> | null
): ResolvedBeatDuration {
  const cueWords = tokenizeLineWords(beat?.cueLine || "");
  const dialogueTiming =
    cueWords.length > 0 ? buildWordTimingsSec(cueWords) : null;
  const dialogueDurationSec = dialogueTiming
    ? dialogueTiming.totalDurationSec + ESTIMATED_ACTION_BUFFER_SEC
    : 0;

  if (
    beat &&
    typeof beat.durationSec === "number" &&
    Number.isFinite(beat.durationSec) &&
    beat.durationSec > 0
  ) {
    // Prevent rushed summary beats (e.g. 2-6s for long dialogue) from compressing speech.
    if (dialogueDurationSec > beat.durationSec && cueWords.length >= 6) {
      return {
        durationSec: roundToHundredth(
          Math.max(MIN_ESTIMATED_BEAT_DURATION_SEC, dialogueDurationSec)
        ),
        isEstimated: true,
      };
    }
    return {
      durationSec: roundToHundredth(beat.durationSec),
      isEstimated: false,
    };
  }

  const wordCount = countWords(beat?.cueLine) + countWords(beat?.notes);
  if (wordCount === 0) {
    return {
      durationSec: DEFAULT_EMPTY_BEAT_DURATION_SEC,
      isEstimated: true,
    };
  }

  const fallbackRawSec =
    (wordCount / ESTIMATED_SPEECH_WPM) * 60 + ESTIMATED_ACTION_BUFFER_SEC;
  const rawSec = Math.max(dialogueDurationSec, fallbackRawSec);
  return {
    durationSec: roundToHundredth(
      Math.max(MIN_ESTIMATED_BEAT_DURATION_SEC, rawSec)
    ),
    isEstimated: true,
  };
}

/**
 * Builds a cumulative real-time scene timeline from an ordered array of beats.
 */
export function buildSceneTimeline(
  beats: readonly Pick<BlockingBeat, "id" | "label" | "durationSec" | "cueLine" | "notes">[]
): SceneTimeline {
  const entries: BeatTimingInfo[] = [];
  let cursor = 0;

  for (let i = 0; i < beats.length; i += 1) {
    const beat = beats[i];
    const { durationSec, isEstimated } = resolveBeatDurationSec(beat);
    const startTimeSec = roundToHundredth(cursor);
    const endTimeSec = roundToHundredth(cursor + durationSec);
    entries.push({
      beatId: beat.id,
      beatIndex: i,
      label: beat.label || `Beat ${i + 1}`,
      durationSec,
      isEstimated,
      startTimeSec,
      endTimeSec,
    });
    cursor = endTimeSec;
  }

  return {
    beats: entries,
    totalDurationSec: roundToHundredth(cursor),
  };
}

/**
 * Samples a continuous scene timeline at `timeSec`, returning the active beat index,
 * target next beat index, local interpolation progress in [0, 1], and clamped playhead.
 */
export function sampleTimelineAtTime(
  timeline: SceneTimeline,
  timeSec: number
): TimelineSample {
  const count = timeline.beats.length;
  if (count === 0) {
    return {
      beatIndex: 0,
      nextBeatIndex: 0,
      progress: 0,
      clampedTimeSec: 0,
    };
  }

  const total = Math.max(0, timeline.totalDurationSec);
  const safeTime = Number.isFinite(timeSec) ? timeSec : 0;
  const clampedTimeSec = roundToHundredth(clamp(safeTime, 0, total));

  if (count === 1) {
    const only = timeline.beats[0];
    const progress =
      only.durationSec > 0
        ? roundToThousandth(clamp(clampedTimeSec / only.durationSec, 0, 1))
        : 0;
    return {
      beatIndex: 0,
      nextBeatIndex: 0,
      progress,
      clampedTimeSec,
    };
  }

  if (clampedTimeSec >= total) {
    const lastIdx = count - 1;
    return {
      beatIndex: lastIdx,
      nextBeatIndex: lastIdx,
      progress: 1,
      clampedTimeSec: total,
    };
  }

  for (let i = 0; i < count; i += 1) {
    const entry = timeline.beats[i];
    const isLast = i === count - 1;
    if (clampedTimeSec < entry.endTimeSec || isLast) {
      const span = Math.max(0.001, entry.endTimeSec - entry.startTimeSec);
      const localProgress = clamp((clampedTimeSec - entry.startTimeSec) / span, 0, 1);
      return {
        beatIndex: i,
        nextBeatIndex: isLast ? i : i + 1,
        progress: roundToThousandth(localProgress),
        clampedTimeSec,
      };
    }
  }

  const lastIdx = count - 1;
  return {
    beatIndex: lastIdx,
    nextBeatIndex: lastIdx,
    progress: 1,
    clampedTimeSec: total,
  };
}

function toNormalizedCoord(
  pos: StagePercentPosition | NormalizedStageCoord
): NormalizedStageCoord {
  if ("z" in pos) {
    return {
      x: clamp(pos.x, 0, 1),
      z: clamp(pos.z, 0, 1),
    };
  }
  return percentToNormalized(pos);
}

/**
 * Evaluates real-world stage cross distance (ft), velocity (ft/s), and physical pace tier
 * for an actor moving between two stage positions over `durationSec`.
 */
export function evaluateActorCrossSpeed(params: {
  personId: string;
  actorName: string;
  fromPosition: StagePercentPosition | NormalizedStageCoord;
  toPosition: StagePercentPosition | NormalizedStageCoord;
  durationSec: number;
  stageConfig: Pick<BlockingStageConfig, "widthFt" | "depthFt">;
  fromBeatIndex?: number;
  beatIndex?: number;
}): ActorMovementMetric {
  const {
    personId,
    actorName,
    fromPosition,
    toPosition,
    durationSec,
    stageConfig,
    fromBeatIndex = 0,
    beatIndex = 1,
  } = params;

  const widthFt =
    Number.isFinite(stageConfig.widthFt) && stageConfig.widthFt > 0
      ? stageConfig.widthFt
      : DEFAULT_STAGE_CONFIG.widthFt;
  const depthFt =
    Number.isFinite(stageConfig.depthFt) && stageConfig.depthFt > 0
      ? stageConfig.depthFt
      : DEFAULT_STAGE_CONFIG.depthFt;

  const fromNorm = toNormalizedCoord(fromPosition);
  const toNorm = toNormalizedCoord(toPosition);
  const dxFt = (toNorm.x - fromNorm.x) * widthFt;
  const dzFt = (toNorm.z - fromNorm.z) * depthFt;
  const rawDistanceFt = Math.hypot(dxFt, dzFt);
  const safeDurationSec =
    Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0.1;

  const distanceFt = roundToTenth(rawDistanceFt);
  const roundedDurationSec = roundToHundredth(safeDurationSec);

  if (rawDistanceFt < STATIONARY_DISTANCE_FT) {
    return {
      personId,
      actorName,
      fromBeatIndex,
      beatIndex,
      distanceFt,
      durationSec: roundedDurationSec,
      speedFtPerSec: 0,
      paceTier: "stationary",
      warning: null,
    };
  }

  const rawSpeedFtPerSec = rawDistanceFt / safeDurationSec;
  const speedFtPerSec = roundToTenth(rawSpeedFtPerSec);

  let paceTier: MovementPaceTier;
  let warning: string | null = null;

  if (rawSpeedFtPerSec <= NORMAL_MAX_SPEED_FT_PER_SEC) {
    paceTier = "normal";
  } else if (rawSpeedFtPerSec <= BRISK_MAX_SPEED_FT_PER_SEC) {
    paceTier = "brisk";
  } else {
    paceTier = "sprint";
    warning = `${actorName}: ${distanceFt.toFixed(1)} ft in ${roundedDurationSec.toFixed(
      1
    )}s (${speedFtPerSec.toFixed(1)} ft/s) — sprint/impossible cross`;
  }

  return {
    personId,
    actorName,
    fromBeatIndex,
    beatIndex,
    distanceFt,
    durationSec: roundedDurationSec,
    speedFtPerSec,
    paceTier,
    warning,
  };
}

/**
 * Evaluates all beat-to-beat actor crosses across a scene using the active stage's
 * real-world dimensions and each beat's resolved duration.
 */
export function evaluateSceneMovementMetrics(
  beats: readonly BlockingBeat[],
  stageConfig: Pick<BlockingStageConfig, "widthFt" | "depthFt">,
  castById: ReadonlyMap<string, Pick<BlockingCastMember, "name" | "roleName">>
): SceneMovementAnalysis {
  const timeline = buildSceneTimeline(beats);
  const outgoingByBeat: Record<number, Record<string, ActorMovementMetric>> = {};
  const incomingByBeat: Record<number, Record<string, ActorMovementMetric>> = {};
  const warnings: ActorMovementMetric[] = [];
  const briskMetrics: ActorMovementMetric[] = [];

  for (let i = 0; i < beats.length - 1; i += 1) {
    const fromBeat = beats[i];
    const toBeat = beats[i + 1];
    const durationSec =
      timeline.beats[i]?.durationSec ?? DEFAULT_EMPTY_BEAT_DURATION_SEC;

    for (const [personId, fromPos] of Object.entries(fromBeat.positions || {})) {
      const toPos = toBeat.positions?.[personId];
      if (!toPos) continue;

      const castMember = castById.get(personId);
      const actorName =
        castMember?.roleName?.split("/")[0]?.trim() ||
        castMember?.name ||
        `Actor #${personId}`;

      const metric = evaluateActorCrossSpeed({
        personId,
        actorName,
        fromPosition: fromPos,
        toPosition: toPos,
        durationSec,
        stageConfig,
        fromBeatIndex: i,
        beatIndex: i + 1,
      });

      if (!outgoingByBeat[i]) outgoingByBeat[i] = {};
      if (!incomingByBeat[i + 1]) incomingByBeat[i + 1] = {};
      outgoingByBeat[i][personId] = metric;
      incomingByBeat[i + 1][personId] = metric;

      if (metric.paceTier === "sprint") {
        warnings.push(metric);
      } else if (metric.paceTier === "brisk") {
        briskMetrics.push(metric);
      }
    }
  }

  return {
    timeline,
    outgoingByBeat,
    incomingByBeat,
    warnings,
    briskMetrics,
  };
}

/**
 * Formats seconds as MM:SS for timeline transport readouts.
 */
export function formatTimecodeMMSS(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, totalSeconds) : 0;
  const roundedWhole = Math.floor(safe + 1e-6);
  const mins = Math.floor(roundedWhole / 60);
  const secs = roundedWhole % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Returns the startTimeSec of the next beat in `timeline`, clamping cleanly at the
 * final beat (or returning 0 for an empty timeline).
 */
export function getNextBeatStartTime(
  timeline: SceneTimeline,
  currentBeatIndex: number
): number {
  const count = timeline.beats.length;
  if (count === 0) return 0;
  const safeCurrent = Number.isFinite(currentBeatIndex)
    ? clamp(Math.floor(currentBeatIndex), 0, count - 1)
    : 0;
  const nextIndex = Math.min(count - 1, safeCurrent + 1);
  return timeline.beats[nextIndex]?.startTimeSec ?? 0;
}

/**
 * Returns the startTimeSec of the previous beat in `timeline`, clamping cleanly at
 * beat 0 (or returning 0 for an empty timeline).
 */
export function getPrevBeatStartTime(
  timeline: SceneTimeline,
  currentBeatIndex: number
): number {
  const count = timeline.beats.length;
  if (count === 0) return 0;
  const safeCurrent = Number.isFinite(currentBeatIndex)
    ? clamp(Math.floor(currentBeatIndex), 0, count - 1)
    : 0;
  const prevIndex = Math.max(0, safeCurrent - 1);
  return timeline.beats[prevIndex]?.startTimeSec ?? 0;
}

/**
 * Returns `value` clamped to `[min, max]` when finite, otherwise `fallback`.
 */
export function safeFiniteNumber(
  value: unknown,
  fallback: number,
  min = -Infinity,
  max = Infinity
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return clamp(value, min, max);
}

/**
 * Sanitizes StageArchitectureMeters so Three.js geometry and camera rigs never receive
 * NaN, Infinity, or zero/negative dimensions (e.g. when venues.stage_profile is null).
 */
export function sanitizeStageArchitectureMeters(
  arch?: Partial<StageArchitectureMeters> | null
): StageArchitectureMeters {
  const widthMeters = safeFiniteNumber(arch?.widthMeters, 12.192, 3, 60);
  const depthMeters = safeFiniteNumber(arch?.depthMeters, 8.534, 2.5, 50);
  const apronDepthMeters = safeFiniteNumber(arch?.apronDepthMeters, 1.829, 0, 12);
  const wingWidthMeters = safeFiniteNumber(arch?.wingWidthMeters, 2.438, 0.5, 20);
  const prosceniumHeightMeters = safeFiniteNumber(
    arch?.prosceniumHeightMeters,
    5.486,
    2.4,
    24
  );
  const deckElevationMeters = safeFiniteNumber(arch?.deckElevationMeters, 0.914, 0, 5);

  return {
    widthMeters,
    depthMeters,
    apronDepthMeters,
    wingWidthMeters,
    prosceniumHeightMeters,
    deckElevationMeters,
  };
}

/**
 * Sanitizes a VenueLightingRig for 3D rendering, falling back to the default rig preset
 * when null/undefined or malformed and ensuring every fixture has finite coordinates.
 */
export function sanitizeVenueLightingRigFor3D(
  rig?: VenueLightingRig | null
): VenueLightingRig {
  const fallbackRig = getLightingRigPresetById(DEFAULT_LIGHTING_RIG_ID);
  if (!rig || !Array.isArray(rig.fixtures)) {
    return fallbackRig;
  }

  return {
    id: typeof rig.id === "string" && rig.id.trim() ? rig.id : fallbackRig.id,
    name: typeof rig.name === "string" && rig.name.trim() ? rig.name : fallbackRig.name,
    ambientFill: safeFiniteNumber(rig.ambientFill, fallbackRig.ambientFill, 0, 1),
    ambientColor:
      typeof rig.ambientColor === "string" && rig.ambientColor.trim()
        ? rig.ambientColor
        : fallbackRig.ambientColor,
    fixtures: rig.fixtures
      .filter((f): f is VenueLightFixture => Boolean(f && typeof f === "object" && f.id))
      .map((f) => ({
        ...f,
        label: typeof f.label === "string" && f.label.trim() ? f.label : f.id,
        mountPositionMeters: {
          x: safeFiniteNumber(f.mountPositionMeters?.x, 0, -40, 40),
          y: safeFiniteNumber(f.mountPositionMeters?.y, 5.5, 1, 30),
          z: safeFiniteNumber(f.mountPositionMeters?.z, 4, -40, 40),
        },
        defaultTargetNormalized: {
          x: safeFiniteNumber(f.defaultTargetNormalized?.x, 0.5, 0, 1),
          z: safeFiniteNumber(f.defaultTargetNormalized?.z, 0.5, 0, 1),
        },
        beamAngleDeg: safeFiniteNumber(f.beamAngleDeg, 36, 5, 140),
        maxCandela: safeFiniteNumber(f.maxCandela, 45, 0, 500),
        colorTempOrHex:
          typeof f.colorTempOrHex === "string" && f.colorTempOrHex.trim()
            ? f.colorTempOrHex
            : "#fff4e0",
        capabilities: Array.isArray(f.capabilities) ? f.capabilities : [],
      })),
  };
}

/**
 * Sanitizes a NormalizedSetPiece so BoxGeometry/CylinderGeometry and scale factors
 * never receive NaN, Infinity, or zero dimensions.
 */
export function sanitizeSetPieceFor3D(piece: NormalizedSetPiece): NormalizedSetPiece {
  return {
    ...piece,
    id: String(piece.id || "piece"),
    label: typeof piece.label === "string" && piece.label.trim() ? piece.label : "Set Piece",
    shape: piece.shape === "circle" ? "circle" : "rect",
    x: safeFiniteNumber(piece.x, 0.5, 0, 1),
    z: safeFiniteNumber(piece.z, 0.5, 0, 1),
    w: safeFiniteNumber(piece.w, 0.12, 0.02, 1),
    d: safeFiniteNumber(piece.d, 0.12, 0.02, 1),
    rotation: safeFiniteNumber(piece.rotation, 0, -3600, 3600),
    color: typeof piece.color === "string" && piece.color.trim() ? piece.color : "#71717a",
  };
}

/**
 * Sanitizes a StageActorMarker so Three.js actor mannequins never receive NaN positions,
 * rotations, opacities, or physical dimensions.
 */
export function sanitizeStageActorFor3D(actor: StageActorMarker): StageActorMarker {
  return {
    ...actor,
    position: {
      x: safeFiniteNumber(actor.position?.x, 0.5, 0, 1),
      z: safeFiniteNumber(actor.position?.z, 0.5, 0, 1),
    },
    previousPosition: actor.previousPosition
      ? {
          x: safeFiniteNumber(actor.previousPosition.x, 0.5, 0, 1),
          z: safeFiniteNumber(actor.previousPosition.z, 0.5, 0, 1),
        }
      : null,
    facingDeg: safeFiniteNumber(actor.facingDeg, 0, -3600, 3600),
    opacity: safeFiniteNumber(actor.opacity, 1, 0, 1),
    color: typeof actor.color === "string" && actor.color.trim() ? actor.color : "#60a5fa",
    dimensions: {
      heightMeters: safeFiniteNumber(actor.dimensions?.heightMeters, 1.65, 0.8, 2.5),
      shoulderWidthMeters: safeFiniteNumber(actor.dimensions?.shoulderWidthMeters, 0.42, 0.2, 0.9),
      depthMeters: safeFiniteNumber(actor.dimensions?.depthMeters, 0.24, 0.12, 0.6),
    },
  };
}

export interface BlockingDeepLinkSceneLike {
  id: number;
  name: string;
  act?: string | null;
  order?: number;
  blockingData?: SceneBlockingData | null;
  scriptLines?: Array<{ blockingState?: unknown | null }>;
}

export interface InitialBlockingSelection {
  sceneId: number | null;
  viewMode: StageViewMode;
  beatIndex: number;
  beatId: string | null;
  activeLineIndex: number;
  playheadSec: number;
}

function normalizeSceneSearchToken(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function actRomanToArabicSlug(value: string): string {
  return value
    .replace(/\bact\s+v\b/gi, "act 5")
    .replace(/\bact\s+iv\b/gi, "act 4")
    .replace(/\bact\s+iii\b/gi, "act 3")
    .replace(/\bact\s+ii\b/gi, "act 2")
    .replace(/\bact\s+i\b/gi, "act 1")
    .replace(/\bsc\.?\s*(\d+)/gi, "scene $1");
}

/**
 * Resolves URL query params (`?scene=<id|slug>&view=3d&beat=<beatId|order>`)
 * into deterministic initial scene, 2D/3D view mode, beat index, script line
 * index, and playhead position for `/production/[id]/blocking`.
 */
export function resolveInitialBlockingSelection(
  scenes: readonly BlockingDeepLinkSceneLike[],
  query: {
    scene?: string | null;
    view?: string | null;
    beat?: string | null;
  }
): InitialBlockingSelection {
  const rawView = (query.view ?? "").trim().toLowerCase();
  const viewMode: StageViewMode =
    rawView === "3d" || rawView === "stage3d" || rawView === "choreo"
      ? "3d"
      : "2d";

  if (scenes.length === 0) {
    return {
      sceneId: null,
      viewMode,
      beatIndex: 0,
      beatId: null,
      activeLineIndex: 0,
      playheadSec: 0,
    };
  }

  let matchedScene: BlockingDeepLinkSceneLike | undefined;
  const rawScene = (query.scene ?? "").trim();

  if (rawScene) {
    const asNumeric = Number(rawScene);
    if (Number.isInteger(asNumeric) && asNumeric > 0) {
      matchedScene = scenes.find((s) => s.id === asNumeric);
    }

    if (!matchedScene) {
      const normalizedQuery = normalizeSceneSearchToken(actRomanToArabicSlug(rawScene));
      // Support compact keys like "act1-sc2" -> "act-1-scene-2"
      const expandedQuery = normalizeSceneSearchToken(
        rawScene
          .replace(/\bact(\d+)\b/gi, "act $1")
          .replace(/\bsc(?:ene)?(\d+)\b/gi, "scene $1")
      );

      matchedScene = scenes.find((s) => {
        const combined = `${s.act ?? ""} ${s.name}`;
        const normalizedCombined = normalizeSceneSearchToken(actRomanToArabicSlug(combined));
        const normalizedName = normalizeSceneSearchToken(actRomanToArabicSlug(s.name));
        return (
          normalizedName === normalizedQuery ||
          normalizedCombined === normalizedQuery ||
          normalizedName.includes(normalizedQuery) ||
          normalizedCombined.includes(normalizedQuery) ||
          (expandedQuery.length > 0 &&
            (normalizedName.includes(expandedQuery) ||
              normalizedCombined.includes(expandedQuery)))
        );
      });
    }
  }

  const targetScene = matchedScene ?? scenes[0];
  const ensured = ensureInitialBeat(
    targetScene.blockingData ?? {
      shareWithCast: false,
      stageConfig: DEFAULT_STAGE_CONFIG,
      setPieces: [],
      beats: [],
      micAssignments: {},
    }
  );
  const beats = ensured.beats;

  let beatIndex = 0;
  const rawBeat = (query.beat ?? "").trim();
  if (rawBeat && beats.length > 0) {
    const lowerBeat = rawBeat.toLowerCase();
    const byId = beats.findIndex((b) => b.id.toLowerCase() === lowerBeat);
    if (byId >= 0) {
      beatIndex = byId;
    } else {
      const asOrder = Number(rawBeat);
      if (Number.isInteger(asOrder) && asOrder >= 1 && asOrder <= beats.length) {
        beatIndex = asOrder - 1;
      } else {
        const byLabel = beats.findIndex((b) =>
          b.label.toLowerCase().startsWith(`${lowerBeat}:`) ||
          b.label.toLowerCase().includes(lowerBeat)
        );
        if (byLabel >= 0) {
          beatIndex = byLabel;
        }
      }
    }
  }

  const scriptLines = targetScene.scriptLines ?? [];
  const keyframeLineIndices: number[] = [];
  for (let i = 0; i < scriptLines.length; i += 1) {
    if (scriptLines[i]?.blockingState) {
      keyframeLineIndices.push(i);
    }
  }
  const activeLineIndex = keyframeLineIndices[beatIndex] ?? 0;

  const timeline = buildSceneTimeline(beats);
  const playheadSec = timeline.beats[beatIndex]?.startTimeSec ?? 0;

  return {
    sceneId: targetScene.id,
    viewMode,
    beatIndex,
    beatId: beats[beatIndex]?.id ?? null,
    activeLineIndex,
    playheadSec,
  };
}

/**
 * Resolves the continuous ensemble choreography phrase beat at a given timeline playhead position.
 * Sums elapsed seconds per beat times clampChoreoBpm(beat.bpm) / 60, clamped to the timeline.
 */
export function resolvePhraseBeatAtPlayhead(
  beats: readonly Partial<Pick<BlockingBeat, "id" | "bpm">>[],
  timeline: SceneTimeline,
  playheadSec: number
): number {
  const totalDuration = timeline.totalDurationSec;
  if (!timeline.beats || timeline.beats.length === 0 || totalDuration <= 0) {
    return 0;
  }

  const clampedPlayhead = clamp(playheadSec, 0, totalDuration);
  let totalPhraseBeats = 0;

  for (let i = 0; i < timeline.beats.length; i += 1) {
    const timing = timeline.beats[i]!;
    if (clampedPlayhead <= timing.startTimeSec) {
      break;
    }

    const elapsedSec = clamp(clampedPlayhead - timing.startTimeSec, 0, timing.durationSec);
    if (elapsedSec > 0) {
      const beat =
        beats[i]?.id === timing.beatId
          ? beats[i]
          : (beats.find((b) => b?.id === timing.beatId) ?? beats[i]);
      const bpm = clampChoreoBpm(beat?.bpm);
      totalPhraseBeats += elapsedSec * (bpm / 60);
    }
  }

  return totalPhraseBeats;
}



