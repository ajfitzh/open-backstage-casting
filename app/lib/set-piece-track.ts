import { z } from "zod";
import { easeInOutCubic, shortestAngleDeltaDeg } from "./blocking-motion.ts";

/** Standard theatrical stair dimensions (11" tread, 7.5" rise, 3.5' width). */
export const STANDARD_STAIR_TREAD_IN = 11;
export const STANDARD_STAIR_RISE_IN = 7.5;
export const STANDARD_STAIR_WIDTH_FT = 3.5;
export const DEFAULT_STAIR_TREAD_COUNT = 8;
export const DEFAULT_SET_TRACK_STAGE_WIDTH_FT = 40;
export const DEFAULT_SET_TRACK_STAGE_DEPTH_FT = 24;
export const DEFAULT_WING_PORTALS_PER_SIDE = 3;

export const SET_PIECE_SHAPES = [
  "rect",
  "circle",
  "block",
  "wedge",
  "stairs",
  "custom",
] as const;
export type SetPieceShape = (typeof SET_PIECE_SHAPES)[number];

export const SET_PIECE_VISIBILITIES = [
  "onstage",
  "offstage_sr",
  "offstage_sl",
  "offstage_ur",
  "offstage_ul",
] as const;
export type SetPieceVisibility = (typeof SET_PIECE_VISIBILITIES)[number];

export type RotationDirection = "cw" | "ccw";

export interface SetPieceTransition {
  rotateDeltaDeg?: number;
  direction?: RotationDirection;
  durationSec?: number;
}

export interface SetPieceBeatOverride {
  x?: number;
  y?: number;
  rotation?: number;
  visibility?: SetPieceVisibility;
  attachedToId?: string | null;
  transition?: SetPieceTransition;
}

export interface SetPieceTrackLike {
  id: string;
  label: string;
  shape: SetPieceShape;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  color?: string;
  coordSpace?: "normalized" | "feet_center";
  widthFt?: number;
  depthFt?: number;
  heightFt?: number;
  attachedToId?: string;
  visibility?: SetPieceVisibility;
  transition?: SetPieceTransition;
}

export interface StageFrameFt {
  widthFt: number;
  depthFt: number;
  wingPortalsPerSide?: number;
  calibrationScale?: number;
}

/**
 * Returns standard theatre stair footprint and height in feet.
 * 8 treads = 88" deep (~7.33 ft) × 3.5 ft wide × 60" high (5.0 ft).
 */
export function computeStairDimensionsFt(
  treadCount = DEFAULT_STAIR_TREAD_COUNT
): { widthFt: number; depthFt: number; heightFt: number } {
  const safeTreads = Number.isFinite(treadCount) && treadCount > 0 ? treadCount : DEFAULT_STAIR_TREAD_COUNT;
  return {
    widthFt: STANDARD_STAIR_WIDTH_FT,
    depthFt: Number(((safeTreads * STANDARD_STAIR_TREAD_IN) / 12).toFixed(3)),
    heightFt: Number(((safeTreads * STANDARD_STAIR_RISE_IN) / 12).toFixed(3)),
  };
}

/**
 * Offstage wing anchor positions in normalized stage percent space (`-60..160`).
 * Matches BlockingStage2D orientation: viewer-left = SL (`x < 0`), viewer-right = SR (`x > 100`),
 * upstage = lower `y` (`~20`), mid/downstage = higher `y` (`~55`).
 */
export function getSetPieceWingAnchorPercent(
  visibility: Exclude<SetPieceVisibility, "onstage">,
  widthFt = DEFAULT_SET_TRACK_STAGE_WIDTH_FT,
  wingPortalsPerSide = DEFAULT_WING_PORTALS_PER_SIDE
): { x: number; y: number } {
  const safeWidth = widthFt > 0 ? widthFt : DEFAULT_SET_TRACK_STAGE_WIDTH_FT;
  const wingOffsetPct = Math.max(10, Math.min(28, (6 / safeWidth) * 100));
  const portals = Math.max(1, Math.min(6, Math.round(wingPortalsPerSide)));
  const isRight = visibility === "offstage_sr" || visibility === "offstage_ur";
  const isUpstage = visibility === "offstage_ur" || visibility === "offstage_ul";
  const y = isUpstage
    ? Math.max(12, Math.round(100 / (portals + 1)))
    : Math.min(75, Math.round((portals / (portals + 1)) * 75));
  return {
    x: Number((isRight ? 100 + wingOffsetPct : -wingOffsetPct).toFixed(2)),
    y,
  };
}

/**
 * Converts theatrical `"feet_center"` coordinates to board normalized percent coordinates (`x, y`):
 * - `xFt = 0` at centerline, **SL = `-X` (viewer-left → 0%)**, **SR = `+X` (viewer-right → 100%)**
 * - `yFt = 0` at plaster line (downstage edge → 100%), **`+Y` = upstage (away from audience → 0%)**
 */
export function feetCenterToNormalized(
  coord: { x: number; y: number },
  frame: StageFrameFt
): { x: number; y: number } {
  const widthFt = frame.widthFt > 0 ? frame.widthFt : DEFAULT_SET_TRACK_STAGE_WIDTH_FT;
  const depthFt = frame.depthFt > 0 ? frame.depthFt : DEFAULT_SET_TRACK_STAGE_DEPTH_FT;
  const scale =
    typeof frame.calibrationScale === "number" &&
    Number.isFinite(frame.calibrationScale) &&
    frame.calibrationScale > 0
      ? frame.calibrationScale
      : 1;
  return {
    x: Number((50 + ((coord.x * scale) / widthFt) * 100).toFixed(3)),
    y: Number((100 - ((coord.y * scale) / depthFt) * 100).toFixed(3)),
  };
}

/** Inverse of `feetCenterToNormalized()`. */
export function normalizedToFeetCenter(
  coord: { x: number; y: number },
  frame: StageFrameFt
): { x: number; y: number } {
  const widthFt = frame.widthFt > 0 ? frame.widthFt : DEFAULT_SET_TRACK_STAGE_WIDTH_FT;
  const depthFt = frame.depthFt > 0 ? frame.depthFt : DEFAULT_SET_TRACK_STAGE_DEPTH_FT;
  const scale =
    typeof frame.calibrationScale === "number" &&
    Number.isFinite(frame.calibrationScale) &&
    frame.calibrationScale > 0
      ? frame.calibrationScale
      : 1;
  return {
    x: Number((((coord.x - 50) / 100) * widthFt / scale).toFixed(3)),
    y: Number((((100 - coord.y) / 100) * depthFt / scale).toFixed(3)),
  };
}

function normalizeDeg360(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Directional angle interpolation honoring explicit CW/CCW deltas so theatrical
 * wagon turns like `135° CW` or `225° CCW` never flip to the shortest arc.
 */
export function interpolateDirectionalRotationDeg(
  fromDeg: number,
  toDeg: number,
  t: number,
  transition?: SetPieceTransition
): number {
  const c = Math.max(0, Math.min(1, Number.isFinite(t) ? t : 0));
  const start = Number.isFinite(fromDeg) ? fromDeg : 0;
  const end = Number.isFinite(toDeg) ? toDeg : start;

  let signedDelta: number;
  if (
    transition?.rotateDeltaDeg !== undefined &&
    Number.isFinite(transition.rotateDeltaDeg)
  ) {
    if (transition.direction === "ccw") {
      signedDelta = -Math.abs(transition.rotateDeltaDeg);
    } else if (transition.direction === "cw") {
      signedDelta = Math.abs(transition.rotateDeltaDeg);
    } else {
      signedDelta = transition.rotateDeltaDeg;
    }
  } else if (transition?.direction === "cw") {
    signedDelta = normalizeDeg360(end - start);
  } else if (transition?.direction === "ccw") {
    signedDelta = -normalizeDeg360(start - end);
  } else {
    signedDelta = shortestAngleDeltaDeg(start, end);
  }

  return normalizeDeg360(start + signedDelta * c);
}

/**
 * Applies optional mid-scene `beat.setPieceStates` overrides to a base scene `setPieces` array.
 */
export function applyBeatSetPieceStates<T extends SetPieceTrackLike>(
  basePieces: readonly T[],
  overrides?: Readonly<Record<string, SetPieceBeatOverride>> | null
): T[] {
  if (!overrides || Object.keys(overrides).length === 0) {
    return basePieces.map((p) => ({ ...p }));
  }
  return basePieces.map((piece) => {
    const ov = overrides[piece.id];
    if (!ov) return { ...piece };
    return {
      ...piece,
      ...(ov.x !== undefined && Number.isFinite(ov.x) ? { x: ov.x } : {}),
      ...(ov.y !== undefined && Number.isFinite(ov.y) ? { y: ov.y } : {}),
      ...(ov.rotation !== undefined && Number.isFinite(ov.rotation)
        ? { rotation: ov.rotation }
        : {}),
      ...(ov.visibility !== undefined ? { visibility: ov.visibility } : {}),
      ...(ov.attachedToId !== undefined
        ? { attachedToId: ov.attachedToId ?? undefined }
        : {}),
      ...(ov.transition !== undefined ? { transition: ov.transition } : {}),
    };
  });
}

function resolvePieceCoords<T extends SetPieceTrackLike>(
  piece: T,
  frame?: StageFrameFt
): { x: number; y: number } {
  if (piece.visibility && piece.visibility !== "onstage") {
    // Preserve explicit offstage coordinates if already placed outside [0, 100];
    // otherwise snap to the designated wing portal anchor.
    if (piece.x < 0 || piece.x > 100) {
      return { x: piece.x, y: piece.y };
    }
    return getSetPieceWingAnchorPercent(
      piece.visibility,
      frame?.widthFt,
      frame?.wingPortalsPerSide
    );
  }
  return { x: piece.x, y: piece.y };
}

/**
 * Smoothly interpolates set pieces/wagons between two scenes or two mid-scene beats.
 * - Matches pieces by `id`
 * - Eases `x`, `y` with `easeInOutCubic`
 * - Uses `interpolateDirectionalRotationDeg` to honor CW/CCW spin deltas
 * - Propagates parent translation & rotation deltas to `attachedToId` children
 */
export function interpolateSetPieces<T extends SetPieceTrackLike>(
  fromPieces: readonly T[],
  toPieces: readonly T[],
  rawT: number,
  options?: { stageConfig?: StageFrameFt; useEasing?: boolean }
): T[] {
  const c = Math.max(0, Math.min(1, Number.isFinite(rawT) ? rawT : 0));
  const t = options?.useEasing === false ? c : easeInOutCubic(c);
  const frame = options?.stageConfig;

  const fromMap = new Map<string, T>();
  for (const p of fromPieces) fromMap.set(p.id, p);
  const toMap = new Map<string, T>();
  for (const p of toPieces) toMap.set(p.id, p);

  const orderedIds = [...new Set([...toPieces.map((p) => p.id), ...fromPieces.map((p) => p.id)])];
  const baseResults = new Map<string, T>();
  const parentDeltas = new Map<
    string,
    { dx: number; dy: number; dRot: number; fromX: number; fromY: number }
  >();

  for (const id of orderedIds) {
    const prev = fromMap.get(id);
    const next = toMap.get(id);
    const template = next ?? prev!;
    const fromVis = prev?.visibility ?? "onstage";
    const toVis = next?.visibility ?? "onstage";

    const startPt = prev
      ? resolvePieceCoords(prev, frame)
      : toVis !== "onstage"
        ? resolvePieceCoords(next!, frame)
        : getSetPieceWingAnchorPercent(
            "offstage_sr",
            frame?.widthFt,
            frame?.wingPortalsPerSide
          );

    const endPt = next
      ? resolvePieceCoords(next, frame)
      : getSetPieceWingAnchorPercent(
          fromVis !== "onstage" ? fromVis : "offstage_sr",
          frame?.widthFt,
          frame?.wingPortalsPerSide
        );

    const fromRot = prev?.rotation ?? next?.rotation ?? 0;
    const toRot = next?.rotation ?? fromRot;
    const transition = next?.transition ?? prev?.transition;
    const rot = interpolateDirectionalRotationDeg(fromRot, toRot, t, transition);

    const x = Number((startPt.x + (endPt.x - startPt.x) * t).toFixed(3));
    const y = Number((startPt.y + (endPt.y - startPt.y) * t).toFixed(3));
    const effectiveVisibility: SetPieceVisibility =
      t >= 0.99 ? (next ? toVis : "offstage_sr") : t <= 0.01 ? fromVis : "onstage";

    baseResults.set(id, {
      ...template,
      x,
      y,
      rotation: Number(rot.toFixed(3)),
      visibility: effectiveVisibility,
    });

    parentDeltas.set(id, {
      dx: x - startPt.x,
      dy: y - startPt.y,
      dRot: rot - fromRot,
      fromX: startPt.x,
      fromY: startPt.y,
    });
  }

  // Propagate parent movement/rotation to children that stay attached and don't define their own distinct target
  const out: T[] = [];
  for (const id of orderedIds) {
    const piece = baseResults.get(id)!;
    const prev = fromMap.get(id);
    const next = toMap.get(id);
    const parentId = piece.attachedToId;
    if (parentId && parentDeltas.has(parentId) && (!next || !prev || (next.x === prev.x && next.y === prev.y))) {
      const parentDelta = parentDeltas.get(parentId)!;
      const baseChild = resolvePieceCoords(prev ?? next!, frame);
      const rad = (parentDelta.dRot * Math.PI) / 180;
      const relX = baseChild.x - parentDelta.fromX;
      const relY = baseChild.y - parentDelta.fromY;
      const rotX = relX * Math.cos(rad) - relY * Math.sin(rad);
      const rotY = relX * Math.sin(rad) + relY * Math.cos(rad);
      out.push({
        ...piece,
        x: Number((parentDelta.fromX + parentDelta.dx + rotX).toFixed(3)),
        y: Number((parentDelta.fromY + parentDelta.dy + rotY).toFixed(3)),
        rotation: normalizeDeg360(Number(((prev?.rotation ?? next?.rotation ?? 0) + parentDelta.dRot).toFixed(3))),
      });
    } else {
      out.push(piece);
    }
  }
  return out;
}

const transitionSchema = z.object({
  rotateDeltaDeg: z.number().finite().min(-720).max(720).optional(),
  direction: z.enum(["cw", "ccw"]).optional(),
  durationSec: z.number().finite().min(0.1).max(120).optional(),
});

const setPieceDefinitionSchema = z.object({
  id: z.string().trim().min(1).max(80),
  label: z.string().trim().min(1).max(60),
  shape: z.enum(SET_PIECE_SHAPES).default("rect"),
  widthFt: z.number().finite().positive().max(120).optional(),
  depthFt: z.number().finite().positive().max(120).optional(),
  heightFt: z.number().finite().positive().max(60).optional(),
  treadCount: z.number().int().min(1).max(30).optional(),
  color: z.string().trim().max(40).optional(),
  attachedToId: z.string().trim().max(80).optional(),
});

const setPieceSceneTransformSchema = z.object({
  pieceId: z.string().trim().min(1).max(80),
  x: z.number().finite(),
  y: z.number().finite(),
  rotationDeg: z.number().finite().optional().default(0),
  attachedToId: z.string().trim().max(80).optional().nullable(),
  visibility: z.enum(SET_PIECE_VISIBILITIES).optional().default("onstage"),
  transition: transitionSchema.optional(),
});

const beatOverrideSchema = z.object({
  beatOrder: z.number().int().positive().optional(),
  beatId: z.string().trim().min(1).max(80).optional(),
  transforms: z.array(setPieceSceneTransformSchema).min(1),
});

export const setTrackImportSchema = z.object({
  stageFrame: z
    .object({
      widthFt: z.number().finite().min(12).max(120).default(DEFAULT_SET_TRACK_STAGE_WIDTH_FT),
      depthFt: z.number().finite().min(10).max(80).default(DEFAULT_SET_TRACK_STAGE_DEPTH_FT),
      wingPortalsPerSide: z.number().int().min(1).max(6).default(DEFAULT_WING_PORTALS_PER_SIDE),
    })
    .optional()
    .default({
      widthFt: DEFAULT_SET_TRACK_STAGE_WIDTH_FT,
      depthFt: DEFAULT_SET_TRACK_STAGE_DEPTH_FT,
      wingPortalsPerSide: DEFAULT_WING_PORTALS_PER_SIDE,
    }),
  calibration: z
    .object({
      mode: z.enum(["none", "proscenium_width", "reference_piece"]).default("none"),
      referenceValueFt: z.number().finite().positive().max(120).optional(),
      referencePieceId: z.string().trim().min(1).max(80).optional(),
      referenceDimension: z.enum(["widthFt", "depthFt"]).optional().default("widthFt"),
      label: z.string().trim().max(80).optional(),
    })
    .optional(),
  coordSpace: z.enum(["feet_center", "normalized"]).optional().default("feet_center"),
  pieces: z.array(setPieceDefinitionSchema).min(1, "Provide at least one set piece definition."),
  scenes: z
    .array(
      z.object({
        sceneId: z.number().int().positive().optional(),
        sceneName: z.string().trim().min(1).max(200).optional(),
        transforms: z.array(setPieceSceneTransformSchema),
        beats: z.array(beatOverrideSchema).optional(),
      })
    )
    .min(1, "Provide at least one scene transform block."),
});

export type SetTrackImportInput = z.infer<typeof setTrackImportSchema>;

export interface CompiledSetTrackScene {
  sceneId?: number;
  sceneName?: string;
  setPieces: SetPieceTrackLike[];
  beatOverrides: Array<{
    beatId?: string;
    beatOrder?: number;
    setPieceStates: Record<string, SetPieceBeatOverride>;
  }>;
}

export interface CompiledSetTrack {
  stageConfig: {
    widthFt: number;
    depthFt: number;
    wingPortalsPerSide: number;
    calibrationScale: number;
    referenceUnitLabel?: string;
  };
  scaleFactor: number;
  pieceCount: number;
  scenes: CompiledSetTrackScene[];
}

export function computeCalibrationScale(input: SetTrackImportInput): number {
  const cal = input.calibration;
  if (!cal || cal.mode === "none" || !cal.referenceValueFt) return 1;

  if (cal.mode === "proscenium_width") {
    const base = input.stageFrame.widthFt;
    return base > 0 ? Number((cal.referenceValueFt / base).toFixed(4)) : 1;
  }

  if (cal.mode === "reference_piece" && cal.referencePieceId) {
    const piece = input.pieces.find((p) => p.id === cal.referencePieceId);
    if (!piece) return 1;
    const stairDefaults = piece.shape === "stairs" ? computeStairDimensionsFt(piece.treadCount) : null;
    const rawDim =
      cal.referenceDimension === "depthFt"
        ? piece.depthFt ?? stairDefaults?.depthFt
        : piece.widthFt ?? stairDefaults?.widthFt;
    return rawDim && rawDim > 0 ? Number((cal.referenceValueFt / rawDim).toFixed(4)) : 1;
  }

  return 1;
}

export function compileSetTrackImport(rawInput: unknown): CompiledSetTrack {
  const parsed = setTrackImportSchema.parse(rawInput);
  const scaleFactor = computeCalibrationScale(parsed);
  const stageWidthFt = parsed.stageFrame.widthFt;
  const stageDepthFt = parsed.stageFrame.depthFt;
  const frame: StageFrameFt = {
    widthFt: stageWidthFt,
    depthFt: stageDepthFt,
    wingPortalsPerSide: parsed.stageFrame.wingPortalsPerSide,
    calibrationScale: scaleFactor,
  };

  const defMap = new Map(parsed.pieces.map((p) => [p.id, p]));

  const convertTransform = (tf: z.infer<typeof setPieceSceneTransformSchema>) => {
    const isOffstage = tf.visibility && tf.visibility !== "onstage";
    if (parsed.coordSpace === "normalized") {
      return { x: tf.x, y: tf.y };
    }
    if (isOffstage && Math.abs(tf.x) <= 0.01 && Math.abs(tf.y) <= 0.01) {
      return getSetPieceWingAnchorPercent(
        tf.visibility as Exclude<SetPieceVisibility, "onstage">,
        stageWidthFt,
        parsed.stageFrame.wingPortalsPerSide
      );
    }
    return feetCenterToNormalized({ x: tf.x, y: tf.y }, frame);
  };

  const compiledScenes: CompiledSetTrackScene[] = parsed.scenes.map((scene) => {
    const setPieces: SetPieceTrackLike[] = [];
    for (const tf of scene.transforms) {
      const def = defMap.get(tf.pieceId);
      if (!def) continue;
      const stairDefaults =
        def.shape === "stairs" ? computeStairDimensionsFt(def.treadCount) : null;
      const rawW = def.widthFt ?? stairDefaults?.widthFt ?? 6;
      const rawD = def.depthFt ?? stairDefaults?.depthFt ?? 4;
      const rawH = def.heightFt ?? stairDefaults?.heightFt ?? (def.shape === "rect" ? 10 : 4);
      const scaledW = Number((rawW * scaleFactor).toFixed(3));
      const scaledD = Number((rawD * scaleFactor).toFixed(3));
      const scaledH = Number((rawH * scaleFactor).toFixed(3));
      const pt = convertTransform(tf);

      setPieces.push({
        id: def.id,
        label: def.label,
        shape: def.shape,
        x: pt.x,
        y: pt.y,
        w: Number(Math.max(1, Math.min(100, (scaledW / stageWidthFt) * 100)).toFixed(3)),
        h: Number(Math.max(1, Math.min(100, (scaledD / stageDepthFt) * 100)).toFixed(3)),
        rotation: normalizeDeg360(tf.rotationDeg ?? 0),
        color: def.color || (def.shape === "stairs" ? "#92400e" : "#475569"),
        coordSpace: parsed.coordSpace,
        widthFt: scaledW,
        depthFt: scaledD,
        heightFt: scaledH,
        visibility: tf.visibility ?? "onstage",
        ...(tf.attachedToId === null
          ? {}
          : tf.attachedToId || def.attachedToId
            ? { attachedToId: tf.attachedToId || def.attachedToId }
            : {}),
        ...(tf.transition ? { transition: tf.transition } : {}),
      });
    }

    const beatOverrides = (scene.beats ?? []).map((beat) => {
      const states: Record<string, SetPieceBeatOverride> = {};
      for (const tf of beat.transforms) {
        const pt = convertTransform(tf);
        states[tf.pieceId] = {
          x: pt.x,
          y: pt.y,
          rotation: normalizeDeg360(tf.rotationDeg ?? 0),
          visibility: tf.visibility ?? "onstage",
          ...(tf.attachedToId !== undefined ? { attachedToId: tf.attachedToId } : {}),
          ...(tf.transition ? { transition: tf.transition } : {}),
        };
      }
      return {
        beatId: beat.beatId,
        beatOrder: beat.beatOrder,
        setPieceStates: states,
      };
    });

    return {
      sceneId: scene.sceneId,
      sceneName: scene.sceneName,
      setPieces,
      beatOverrides,
    };
  });

  return {
    stageConfig: {
      widthFt: stageWidthFt,
      depthFt: stageDepthFt,
      wingPortalsPerSide: parsed.stageFrame.wingPortalsPerSide,
      calibrationScale: scaleFactor,
      ...(parsed.calibration?.label ? { referenceUnitLabel: parsed.calibration.label } : {}),
    },
    scaleFactor,
    pieceCount: parsed.pieces.length,
    scenes: compiledScenes,
  };
}

export const SAMPLE_NEWSIES_SET_TRACK: SetTrackImportInput = {
  stageFrame: {
    widthFt: 40,
    depthFt: 24,
    wingPortalsPerSide: 3,
  },
  calibration: {
    mode: "reference_piece",
    referencePieceId: "stairs-main",
    referenceDimension: "widthFt",
    referenceValueFt: 3.5,
    label: "Stair unit width = 3.5 ft",
  },
  coordSpace: "feet_center",
  pieces: [
    { id: "set-a", label: "Set A", shape: "rect", widthFt: 8, depthFt: 6, heightFt: 12, color: "#475569" },
    { id: "set-b", label: "Set B", shape: "wedge", widthFt: 6, depthFt: 6, heightFt: 10, color: "#334155" },
    { id: "stairs-main", label: "Stair Unit", shape: "stairs", treadCount: 8, color: "#92400e", attachedToId: "set-a" },
    { id: "press", label: "Printing Press", shape: "block", widthFt: 7, depthFt: 5, heightFt: 6, color: "#1e293b" },
  ],
  scenes: [
    {
      sceneName: "Act I, Scene 1",
      transforms: [
        { pieceId: "set-a", x: -8, y: 12, rotationDeg: 0, visibility: "onstage" },
        { pieceId: "set-b", x: 10, y: 12, rotationDeg: 0, visibility: "onstage" },
        { pieceId: "stairs-main", x: -4, y: 10, rotationDeg: 0, visibility: "onstage", attachedToId: "set-a" },
        { pieceId: "press", x: 0, y: 0, rotationDeg: 0, visibility: "offstage_sr" },
      ],
      beats: [
        {
          beatOrder: 2,
          transforms: [
            {
              pieceId: "set-a",
              x: -6,
              y: 10,
              rotationDeg: 135,
              visibility: "onstage",
              transition: { rotateDeltaDeg: 135, direction: "cw", durationSec: 4 },
            },
            {
              pieceId: "set-b",
              x: 6,
              y: 10,
              rotationDeg: 135,
              visibility: "onstage",
              transition: { rotateDeltaDeg: 225, direction: "ccw", durationSec: 4 },
            },
          ],
        },
      ],
    },
  ],
};
