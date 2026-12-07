// app/lib/choreo-motion-helpers.ts
// Pure, zero-dependency procedural ensemble choreography engine for Milestone D4.
// Evaluates articulated 3D mannequin poses for non-dancer ensemble moves on a
// 4-count BPM phrase with Left/Right mirroring and 0/1/2-count ripple stagger.

export const CHOREO_MOVE_IDS = [
  "idle",
  "step_touch",
  "jazz_square",
  "jump",
  "grapevine",
  "sway_clap",
  "pivot_turn",
] as const;

export type ChoreoMoveId = (typeof CHOREO_MOVE_IDS)[number];
export type ChoreoDirection = "right" | "left";
export type ChoreoRippleOffset = 0 | 1 | 2;

export interface ChoreoMoveDefinition {
  id: ChoreoMoveId;
  label: string;
  shortLabel: string;
  description: string;
}

export const CHOREO_MOVE_LIBRARY: readonly ChoreoMoveDefinition[] = [
  {
    id: "idle",
    label: "Idle / Hold",
    shortLabel: "Idle",
    description: "Relaxed standing posture with subtle breathing motion.",
  },
  {
    id: "step_touch",
    label: "Step-Touch",
    shortLabel: "Step-Touch",
    description: "4-count lateral step-touch with rhythmic bounce and arm swing.",
  },
  {
    id: "jazz_square",
    label: "Jazz Square",
    shortLabel: "Jazz Sq",
    description: "Classic 4-count box step (cross, back, side, close) with jazz arms.",
  },
  {
    id: "jump",
    label: "Ensemble Jump",
    shortLabel: "Jump",
    description: "Upbeat jump on counts 1 & 3 with overhead arm lift.",
  },
  {
    id: "grapevine",
    label: "Grapevine",
    shortLabel: "Grapevine",
    description: "4-count lateral weave (side, behind, side, touch) and return.",
  },
  {
    id: "sway_clap",
    label: "Sway & Clap",
    shortLabel: "Sway/Clap",
    description: "Musical-theater chorus sway with claps on counts 2 & 4.",
  },
  {
    id: "pivot_turn",
    label: "Pivot Turn",
    shortLabel: "Pivot",
    description: "4-count step-pivot 360° turn with balanced counter-arm swing.",
  },
] as const;

export const DEFAULT_CHOREO_BPM = 112;
export const MIN_CHOREO_BPM = 60;
export const MAX_CHOREO_BPM = 180;

export const CHOREO_HARNESS_MOVE_IDS = [
  ...CHOREO_MOVE_IDS,
  "walk",
] as const;

export type ChoreoHarnessMoveId = (typeof CHOREO_HARNESS_MOVE_IDS)[number];

export interface StepTouchTuningConfig {
  /** Extra lateral shift (meters) of the pelvis/center-of-mass toward the supporting foot. */
  lateralWeightShift: number;
  /** Downward pelvis/knee weight-catch drop (meters) on weight-bearing step beats and push-off recovery. */
  verticalDip: number;
  /** Primary step distance/stride scale (meters) for the move's stepping trajectory. */
  stepWidth: number;
  /** Peak vertical clearance (meters) of the stepping/jumping foot arc off the stage deck. */
  stepArcHeight: number;
  /** When true, locks supporting stance feet to exact world X/Z floor coordinates during contact. */
  stanceFootLock: boolean;
}

export type GroundedMoveTuningConfig = StepTouchTuningConfig;

export const DEFAULT_STEP_TOUCH_TUNING: Readonly<StepTouchTuningConfig> = {
  lateralWeightShift: 0.14,
  verticalDip: 0.055,
  stepWidth: 0.34,
  stepArcHeight: 0.095,
  stanceFootLock: true,
};

export const DEFAULT_MOVE_TUNINGS: Readonly<Record<ChoreoHarnessMoveId, StepTouchTuningConfig>> = {
  step_touch: DEFAULT_STEP_TOUCH_TUNING,
  jazz_square: {
    lateralWeightShift: 0.08,
    verticalDip: 0.055,
    stepWidth: 0.32,
    stepArcHeight: 0.095,
    stanceFootLock: true,
  },
  grapevine: {
    lateralWeightShift: 0.09,
    verticalDip: 0.05,
    stepWidth: 0.34,
    stepArcHeight: 0.095,
    stanceFootLock: true,
  },
  pivot_turn: {
    lateralWeightShift: 0.08,
    verticalDip: 0.05,
    stepWidth: 0.28,
    stepArcHeight: 0.09,
    stanceFootLock: true,
  },
  jump: {
    lateralWeightShift: 0.14,
    verticalDip: 0.11,
    stepWidth: 0.16,
    stepArcHeight: 0.34,
    stanceFootLock: true,
  },
  sway_clap: {
    lateralWeightShift: 0.22,
    verticalDip: 0.045,
    stepWidth: 0.06,
    stepArcHeight: 0.0,
    stanceFootLock: true,
  },
  idle: {
    lateralWeightShift: 0.04,
    verticalDip: 0.015,
    stepWidth: 0.0,
    stepArcHeight: 0.0,
    stanceFootLock: true,
  },
  walk: {
    lateralWeightShift: 0.055,
    verticalDip: 0.042,
    stepWidth: 0.34,
    stepArcHeight: 0.085,
    stanceFootLock: true,
  },
};

export interface ChoreoHarnessMoveConfig extends StepTouchTuningConfig {
  move: ChoreoHarnessMoveId;
  bpm: number;
  direction?: ChoreoDirection;
}

export interface StepTouchFootTargets {
  /** Left ankle world-X offset relative to neutral left-hip lane (-legOffsetX). */
  leftFootLocalX: number;
  /** Left foot vertical clearance above stage deck (0 = planted on floor). */
  leftFootLiftY: number;
  /** Left foot depth offset relative to neutral stance Z. */
  leftFootLocalZ: number;
  /** Right ankle world-X offset relative to neutral right-hip lane (+legOffsetX). */
  rightFootLocalX: number;
  /** Right foot vertical clearance above stage deck (0 = planted on floor). */
  rightFootLiftY: number;
  /** Right foot depth offset relative to neutral stance Z. */
  rightFootLocalZ: number;
  /** Optional left shoe heel-toe pitch delta in radians (negative = heel strike toe-up, positive = toe-down tap/push-off). */
  leftShoePitchRad?: number;
  /** Optional right shoe heel-toe pitch delta in radians (negative = heel strike toe-up, positive = toe-down tap/push-off). */
  rightShoePitchRad?: number;
}

export type GroundedFootTargets = StepTouchFootTargets;

export interface ChoreoPoseInput {
  move: ChoreoMoveId;
  /** Continuous beat counter (e.g. 0.0 -> 4.0 -> 8.0 ...). Wraps on 4-count phrases. */
  beat: number;
  direction?: ChoreoDirection;
  rippleOffsetBeats?: number;
  /** Optional live tuning parameters for grounded weight distribution & stance-foot locking. */
  stepTouchTuning?: Partial<StepTouchTuningConfig>;
}

export interface ChoreoPoseOutput {
  /** Local lateral displacement in meters relative to actor blocking anchor (+X = stage right). */
  dx: number;
  /** Local vertical displacement in meters relative to stage deck (positive = lift, negative = plie/weight dip). */
  dy: number;
  /** Local depth displacement in meters relative to actor blocking anchor (+Z = downstage). */
  dz: number;
  /** Root yaw rotation delta in radians. */
  yawRad: number;
  /** Upper torso lateral roll in radians. */
  torsoRollRad: number;
  /** Upper torso forward/back pitch in radians (positive leans forward, negative lifts chest). */
  torsoPitchRad: number;
  /** Left shoulder pitch in radians (positive lifts forward/up; ~PI is straight overhead). */
  leftArmPitch: number;
  /** Right shoulder pitch in radians (positive lifts forward/up; ~PI is straight overhead). */
  rightArmPitch: number;
  /** Left shoulder lateral roll in radians (positive flares outward away from torso, negative sweeps inward). */
  leftArmRoll: number;
  /** Right shoulder lateral roll in radians (positive flares outward away from torso, negative sweeps inward). */
  rightArmRoll: number;
  /** Left elbow flexion in radians (0 = straight, ~1.5 = bent 90 deg forward). */
  leftElbowBend: number;
  /** Right elbow flexion in radians (0 = straight, ~1.5 = bent 90 deg forward). */
  rightElbowBend: number;
  /** Left forearm inward clap angle in radians (positive brings hand to center chest). */
  leftForearmInward: number;
  /** Right forearm inward clap angle in radians (positive brings hand to center chest). */
  rightForearmInward: number;
  /** Left hip pitch in radians (positive swings leg forward). */
  leftLegPitch: number;
  /** Right hip pitch in radians (positive swings leg forward). */
  rightLegPitch: number;
  /** Left hip lateral abduction in radians (positive steps leg outward sideways). */
  leftLegRoll: number;
  /** Right hip lateral abduction in radians (positive steps leg outward sideways). */
  rightLegRoll: number;
  /** Left knee flexion in radians (0 = straight, positive bends shin backward/up). */
  leftKneeBend: number;
  /** Right knee flexion in radians (0 = straight, positive bends shin backward/up). */
  rightKneeBend: number;
  /** Foot weight distribution: -1 = full weight on Left foot, 0 = centered, +1 = full weight on Right foot. */
  weightBalance: number;
  /** Wrapped beat phase in [0, 4). */
  phraseBeat: number;
  /** Current 1-indexed musical count (1, 2, 3, or 4). */
  countNumber: 1 | 2 | 3 | 4;
  /** Optional world-space foot targets used by 3D renderer to lock stance foot on floor with zero sliding. */
  footTargets?: StepTouchFootTargets;
}

export interface WalkCyclePoseOutput
  extends Pick<
    ChoreoPoseOutput,
    | "dx"
    | "dy"
    | "torsoRollRad"
    | "torsoPitchRad"
    | "leftArmPitch"
    | "rightArmPitch"
    | "leftArmRoll"
    | "rightArmRoll"
    | "leftElbowBend"
    | "rightElbowBend"
    | "leftLegPitch"
    | "rightLegPitch"
    | "leftLegRoll"
    | "rightLegRoll"
    | "leftKneeBend"
    | "rightKneeBend"
    | "weightBalance"
  > {
  footTargets?: StepTouchFootTargets;
}

export function clampChoreoBpm(bpm: number | null | undefined): number {
  if (typeof bpm !== "number" || !Number.isFinite(bpm)) return DEFAULT_CHOREO_BPM;
  return Math.max(MIN_CHOREO_BPM, Math.min(MAX_CHOREO_BPM, Math.round(bpm)));
}

export function wrapPhraseBeat(beat: number, rippleOffsetBeats = 0): number {
  const safeBeat = Number.isFinite(beat) ? beat : 0;
  const safeRipple = Number.isFinite(rippleOffsetBeats) ? rippleOffsetBeats : 0;
  const shifted = safeBeat - safeRipple;
  const mod = ((shifted % 4) + 4) % 4;
  return mod === 4 ? 0 : mod;
}

export function getMusicalCountNumber(phraseBeat: number): 1 | 2 | 3 | 4 {
  const idx = Math.floor(wrapPhraseBeat(phraseBeat)) % 4;
  return (idx + 1) as 1 | 2 | 3 | 4;
}

function smoothstep(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clampFinite(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(min, Math.min(max, value));
}

export function normalizeMoveTuning(
  move: ChoreoHarnessMoveId,
  tuning?: Partial<StepTouchTuningConfig> | null
): StepTouchTuningConfig {
  const defaults = DEFAULT_MOVE_TUNINGS[move] ?? DEFAULT_STEP_TOUCH_TUNING;
  if (!tuning) return { ...defaults };
  return {
    lateralWeightShift:
      typeof tuning.lateralWeightShift === "number" && Number.isFinite(tuning.lateralWeightShift)
        ? clampFinite(tuning.lateralWeightShift, 0, 0.45)
        : defaults.lateralWeightShift,
    verticalDip:
      typeof tuning.verticalDip === "number" && Number.isFinite(tuning.verticalDip)
        ? clampFinite(tuning.verticalDip, 0, 0.22)
        : defaults.verticalDip,
    stepWidth:
      typeof tuning.stepWidth === "number" && Number.isFinite(tuning.stepWidth)
        ? clampFinite(tuning.stepWidth, 0, 0.85)
        : defaults.stepWidth,
    stepArcHeight:
      typeof tuning.stepArcHeight === "number" && Number.isFinite(tuning.stepArcHeight)
        ? clampFinite(tuning.stepArcHeight, 0, 0.55)
        : defaults.stepArcHeight,
    stanceFootLock:
      typeof tuning.stanceFootLock === "boolean"
        ? tuning.stanceFootLock
        : defaults.stanceFootLock,
  };
}

export function normalizeStepTouchTuning(
  tuning?: Partial<StepTouchTuningConfig> | null
): StepTouchTuningConfig {
  return normalizeMoveTuning("step_touch", tuning);
}

export function parseChoreoHarnessConfigJson(
  rawJson: string
): { ok: true; config: ChoreoHarnessMoveConfig } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Invalid JSON syntax.",
    };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "JSON root must be an object." };
  }
  const obj = parsed as Record<string, unknown>;
  const rawMove = typeof obj.move === "string" ? obj.move : "step_touch";
  if (!CHOREO_HARNESS_MOVE_IDS.includes(rawMove as ChoreoHarnessMoveId)) {
    return {
      ok: false,
      error: `Unsupported move "${rawMove}". Expected one of: ${CHOREO_HARNESS_MOVE_IDS.join(", ")}.`,
    };
  }
  const moveId = rawMove as ChoreoHarnessMoveId;
  const direction: ChoreoDirection = obj.direction === "left" ? "left" : "right";
  const bpm = clampChoreoBpm(typeof obj.bpm === "number" ? obj.bpm : 120);
  const tuning = normalizeMoveTuning(moveId, {
    lateralWeightShift:
      typeof obj.lateralWeightShift === "number" ? obj.lateralWeightShift : undefined,
    verticalDip: typeof obj.verticalDip === "number" ? obj.verticalDip : undefined,
    stepWidth: typeof obj.stepWidth === "number" ? obj.stepWidth : undefined,
    stepArcHeight: typeof obj.stepArcHeight === "number" ? obj.stepArcHeight : undefined,
    stanceFootLock: typeof obj.stanceFootLock === "boolean" ? obj.stanceFootLock : undefined,
  });

  return {
    ok: true,
    config: {
      move: moveId,
      bpm,
      direction,
      ...tuning,
    },
  };
}

/**
 * Analytic 2-bone leg IK solver that computes exact hip pitch, hip lateral abduction (`legRoll`),
 * and knee flexion (`kneeBend`) so a foot reaches a world-locked stage floor coordinate
 * `(footLocalX, footLiftY, footLocalZ)` while the pelvis shifts by `(pelvisDx, pelvisDy, pelvisDz)`.
 */
export function solveGroundedLegIk(params: {
  side: "left" | "right";
  pelvisDx: number;
  pelvisDy: number;
  pelvisDz?: number;
  footLocalX: number;
  footLiftY: number;
  footLocalZ?: number;
  thighLen: number;
  shinLen: number;
}): {
  legPitch: number;
  legRoll: number;
  kneeBend: number;
} {
  const {
    side,
    pelvisDx,
    pelvisDy,
    pelvisDz = 0,
    footLocalX,
    footLiftY,
    footLocalZ = 0,
    thighLen,
    shinLen,
  } = params;

  const restReachY = thighLen + shinLen;
  // Vector from moving hip joint to target ankle position in actor-local meters
  const relX = footLocalX - pelvisDx;
  const relZ = footLocalZ - pelvisDz;
  const relY = Math.max(0.18, restReachY + pelvisDy - footLiftY);

  const reachLen = Math.hypot(relX, relY, relZ);
  const minLen = Math.abs(thighLen - shinLen) + 0.006;
  const maxLen = thighLen + shinLen - 0.0015;
  const clampedLen = clampFinite(reachLen, minLen, maxLen);

  // Law of cosines for knee interior angle -> flexion angle (0 = straight)
  const cosKnee = clampFinite(
    (thighLen * thighLen + shinLen * shinLen - clampedLen * clampedLen) /
      (2 * thighLen * shinLen),
    -1,
    1
  );
  const kneeBend = Math.PI - Math.acos(cosKnee);

  // Thigh forward pitch compensation so knee bends forward while ankle stays under hip
  const cosHipAlpha = clampFinite(
    (thighLen * thighLen + clampedLen * clampedLen - shinLen * shinLen) /
      (2 * thighLen * clampedLen),
    -1,
    1
  );
  const hipFlexOffset = Math.acos(cosHipAlpha);

  // Swing line angles toward target ankle
  const planarYZ = Math.hypot(relY, relZ);
  const swingPitch = Math.atan2(relZ, relY);
  // Outward lateral abduction: +relX is outward for right leg, -relX is outward for left leg
  const outwardX = side === "right" ? relX : -relX;
  const legRoll = Math.atan2(outwardX, Math.max(0.12, planarYZ));
  const legPitch = swingPitch + hipFlexOffset;

  return {
    legPitch: clampFinite(legPitch, -1.4, 1.4),
    legRoll: clampFinite(legRoll, -0.65, 1.05),
    kneeBend: clampFinite(kneeBend, 0, 1.45),
  };
}

const REF_THIGH_METERS = 1.7 * 0.46 * 0.52;
const REF_SHIN_METERS = 1.7 * 0.46 * 0.44;

/**
 * Rotates an actor-local `(dx, dz)` offset around the origin by `-yawRad` so that
 * when `choreoRootRef` is rotated by `+yawRad`, the ankle still lands at the exact
 * stage-aligned world coordinate `(worldX, worldZ)`.
 */
function worldToYawedBodyFrame(
  worldX: number,
  worldZ: number,
  yawRad: number
): { x: number; z: number } {
  if (Math.abs(yawRad) < 1e-6) return { x: worldX, z: worldZ };
  const c = Math.cos(-yawRad);
  const s = Math.sin(-yawRad);
  return {
    x: worldX * c - worldZ * s,
    z: worldX * s + worldZ * c,
  };
}

/**
 * Evaluates a grounded walking stride pose driven by distance-based phase (`walkPhaseRad`)
 * with alternating planted stance feet (`footLiftY = 0`), swing-arc clearance, lateral
 * pelvis weight shift over the stance leg, downward double-support weight catch, and heel-toe shoe pitch.
 */
export function evaluateWalkCyclePose(
  walkPhaseRad: number,
  intensity = 1,
  tuningInput?: Partial<StepTouchTuningConfig>
): WalkCyclePoseOutput {
  const k = clampFinite(intensity, 0, 1);
  const tuning = normalizeMoveTuning("walk", tuningInput);
  const tau = Math.PI * 2;
  const safePhase = Number.isFinite(walkPhaseRad) ? walkPhaseRad : 0;
  const u = (((safePhase % tau) + tau) % tau) / tau; // [0, 1)

  const halfStride = (tuning.stepWidth * 0.52 + 0.04) * k;
  const swingHeight = tuning.stepArcHeight * k;
  const s = Math.sin(safePhase);

  // u in [0, 0.5): Left leg swings rear->front (-halfStride -> +halfStride) with arc lift;
  //                Right leg is planted stance foot sweeping front->rear (+halfStride -> -halfStride) on floor (liftY=0).
  // u in [0.5, 1): Right leg swings rear->front (-halfStride -> +halfStride) with arc lift;
  //                Left leg is planted stance foot sweeping front->rear (+halfStride -> -halfStride) on floor (liftY=0).
  let leftFootLocalZ = 0;
  let leftFootLiftY = 0;
  let leftShoePitchRad = 0;
  let rightFootLocalZ = 0;
  let rightFootLiftY = 0;
  let rightShoePitchRad = 0;

  if (u < 0.5) {
    const t = u / 0.5; // [0, 1)
    const swingEase = smoothstep(t);
    leftFootLocalZ = lerp(-halfStride, halfStride, swingEase);
    leftFootLiftY = Math.sin(t * Math.PI) * swingHeight;
    // Push-off toe-down early in swing -> heel-strike toe-up as foot approaches landing
    leftShoePitchRad = lerp(0.22, -0.18, swingEase) * Math.sin(t * Math.PI) * k;

    // Right foot stays firmly planted on deck (zero vertical float)
    rightFootLocalZ = lerp(halfStride, -halfStride, t);
    rightFootLiftY = 0;
    rightShoePitchRad = lerp(-0.08, 0.16, t) * k;
  } else {
    const t = (u - 0.5) / 0.5; // [0, 1)
    const swingEase = smoothstep(t);
    rightFootLocalZ = lerp(-halfStride, halfStride, swingEase);
    rightFootLiftY = Math.sin(t * Math.PI) * swingHeight;
    rightShoePitchRad = lerp(0.22, -0.18, swingEase) * Math.sin(t * Math.PI) * k;

    // Left foot stays firmly planted on deck (zero vertical float)
    leftFootLocalZ = lerp(halfStride, -halfStride, t);
    leftFootLiftY = 0;
    leftShoePitchRad = lerp(-0.08, 0.16, t) * k;
  }

  // Weight sits on Right stance leg during u in [0, 0.5) (+1) and Left stance leg during u in [0.5, 1) (-1)
  // Note: at u=0.25 (walkPhaseRad = PI/2), s = +1 -> left swings forward (+legPitch), right stance is planted (+weight or transitioning)
  // Preserve classic sign convention where walkPhaseRad=PI/2 shifts onto Left lead foot (-s) at contact while grounding IK
  const stanceWeight = Math.sin(u * tau); // + on [0, 0.5) (Right stance), - on [0.5, 1) (Left stance)
  const dx = stanceWeight * tuning.lateralWeightShift * k;
  // Double-support downward weight catch at u=0 and u=0.5; mid-stance pass-over recovery at u=0.25 and u=0.75
  const passOver = Math.abs(Math.sin(u * Math.PI * 2));
  const dy = (-tuning.verticalDip * (1 - 0.65 * passOver) - 0.006) * k;

  const leftIk = solveGroundedLegIk({
    side: "left",
    pelvisDx: tuning.stanceFootLock ? dx : 0,
    pelvisDy: dy,
    footLocalX: 0,
    footLiftY: leftFootLiftY,
    footLocalZ: leftFootLocalZ,
    thighLen: REF_THIGH_METERS,
    shinLen: REF_SHIN_METERS,
  });
  const rightIk = solveGroundedLegIk({
    side: "right",
    pelvisDx: tuning.stanceFootLock ? dx : 0,
    pelvisDy: dy,
    footLocalX: 0,
    footLiftY: rightFootLiftY,
    footLocalZ: rightFootLocalZ,
    thighLen: REF_THIGH_METERS,
    shinLen: REF_SHIN_METERS,
  });

  const out: WalkCyclePoseOutput = {
    dx: clampFinite(dx, -0.4, 0.4),
    dy: clampFinite(dy, -0.2, 0.2),
    torsoRollRad: -stanceWeight * 0.065 * k,
    torsoPitchRad: 0.055 * k,
    leftArmPitch: -s * 0.48 * k + 0.08 * k,
    rightArmPitch: s * 0.48 * k + 0.08 * k,
    leftArmRoll: 0.1 + 0.06 * k,
    rightArmRoll: 0.1 + 0.06 * k,
    leftElbowBend: 0.22 + Math.max(0, -s) * 0.34 * k,
    rightElbowBend: 0.22 + Math.max(0, s) * 0.34 * k,
    leftLegPitch: leftIk.legPitch,
    rightLegPitch: rightIk.legPitch,
    leftLegRoll: leftIk.legRoll,
    rightLegRoll: rightIk.legRoll,
    leftKneeBend: leftIk.kneeBend,
    rightKneeBend: rightIk.kneeBend,
    weightBalance: clampFinite(stanceWeight * 0.95 * k, -1, 1),
  };

  if (tuning.stanceFootLock) {
    out.footTargets = {
      leftFootLocalX: 0,
      leftFootLiftY,
      leftFootLocalZ,
      rightFootLocalX: 0,
      rightFootLiftY,
      rightFootLocalZ,
      leftShoePitchRad,
      rightShoePitchRad,
    };
  }

  return out;
}

/**
 * Helper to apply grounded 2-bone IK to left/right legs and populate optional world-locked `footTargets`.
 */
function resolvePoseLegIk(params: {
  stanceFootLock: boolean;
  pelvisDx: number;
  pelvisDy: number;
  pelvisDz: number;
  yawRad?: number;
  targets: StepTouchFootTargets;
}): {
  leftIk: { legPitch: number; legRoll: number; kneeBend: number };
  rightIk: { legPitch: number; legRoll: number; kneeBend: number };
  footTargets?: StepTouchFootTargets;
} {
  const { stanceFootLock, pelvisDx, pelvisDy, pelvisDz, yawRad = 0, targets } = params;

  const leftDeltaWorldX = stanceFootLock ? targets.leftFootLocalX - pelvisDx : targets.leftFootLocalX;
  const leftDeltaWorldZ = stanceFootLock ? targets.leftFootLocalZ - pelvisDz : targets.leftFootLocalZ;
  const rightDeltaWorldX = stanceFootLock ? targets.rightFootLocalX - pelvisDx : targets.rightFootLocalX;
  const rightDeltaWorldZ = stanceFootLock ? targets.rightFootLocalZ - pelvisDz : targets.rightFootLocalZ;

  const leftBody = worldToYawedBodyFrame(leftDeltaWorldX, leftDeltaWorldZ, yawRad);
  const rightBody = worldToYawedBodyFrame(rightDeltaWorldX, rightDeltaWorldZ, yawRad);

  const leftIk = solveGroundedLegIk({
    side: "left",
    pelvisDx: 0,
    pelvisDy,
    pelvisDz: 0,
    footLocalX: leftBody.x,
    footLiftY: targets.leftFootLiftY,
    footLocalZ: leftBody.z,
    thighLen: REF_THIGH_METERS,
    shinLen: REF_SHIN_METERS,
  });
  const rightIk = solveGroundedLegIk({
    side: "right",
    pelvisDx: 0,
    pelvisDy,
    pelvisDz: 0,
    footLocalX: rightBody.x,
    footLiftY: targets.rightFootLiftY,
    footLocalZ: rightBody.z,
    thighLen: REF_THIGH_METERS,
    shinLen: REF_SHIN_METERS,
  });

  return {
    leftIk,
    rightIk,
    footTargets: stanceFootLock ? targets : undefined,
  };
}

/**
 * Evaluates a canonical "right"-leading pose on a 4-count phrase [0, 4),
 * then mirrors cleanly if direction === "left".
 */
export function evaluateChoreoPose(input: ChoreoPoseInput): ChoreoPoseOutput {
  const move: ChoreoMoveId = CHOREO_MOVE_IDS.includes(input.move) ? input.move : "idle";
  const direction: ChoreoDirection = input.direction === "left" ? "left" : "right";
  const phraseBeat = wrapPhraseBeat(input.beat, input.rippleOffsetBeats ?? 0);
  const countNumber = getMusicalCountNumber(phraseBeat);
  const tau = Math.PI * 2;
  const phaseRad = (phraseBeat / 4) * tau;

  let dx = 0;
  let dy = 0;
  let dz = 0;
  let yawRad = 0;
  let torsoRollRad = 0;
  let torsoPitchRad = 0;
  let leftArmPitch = 0;
  let rightArmPitch = 0;
  let leftArmRoll = 0.08;
  let rightArmRoll = 0.08;
  let leftElbowBend = 0.14;
  let rightElbowBend = 0.14;
  let leftForearmInward = 0;
  let rightForearmInward = 0;
  let leftLegPitch = 0;
  let rightLegPitch = 0;
  let leftLegRoll = 0;
  let rightLegRoll = 0;
  let leftKneeBend = 0;
  let rightKneeBend = 0;
  let weightBalance = 0;

  let footTargets: StepTouchFootTargets | undefined;

  switch (move) {
    case "idle": {
      // Grounded standing posture: both feet stay 100% world-locked on the stage deck (liftY = 0)
      // while pelvis gently shifts weight side-to-side with subtle knee flexion.
      const tuning = normalizeMoveTuning("idle", input.stepTouchTuning);
      const breath = Math.sin(phaseRad);
      dx = breath * tuning.lateralWeightShift;
      dy = -tuning.verticalDip * (0.5 + 0.5 * Math.abs(breath));
      torsoRollRad = -breath * 0.035;
      leftArmPitch = 0.08 + breath * 0.06;
      rightArmPitch = 0.08 - breath * 0.06;
      leftArmRoll = 0.1 + breath * 0.03;
      rightArmRoll = 0.1 - breath * 0.03;
      leftElbowBend = 0.18;
      rightElbowBend = 0.18;
      weightBalance = clampFinite(breath * 0.35, -1, 1);

      const solved = resolvePoseLegIk({
        stanceFootLock: tuning.stanceFootLock,
        pelvisDx: dx,
        pelvisDy: dy,
        pelvisDz: dz,
        targets: {
          leftFootLocalX: -tuning.stepWidth * 0.5,
          leftFootLiftY: 0,
          leftFootLocalZ: 0,
          rightFootLocalX: tuning.stepWidth * 0.5,
          rightFootLiftY: 0,
          rightFootLocalZ: 0,
        },
      });
      leftLegPitch = solved.leftIk.legPitch;
      leftLegRoll = solved.leftIk.legRoll;
      leftKneeBend = solved.leftIk.kneeBend;
      rightLegPitch = solved.rightIk.legPitch;
      rightLegRoll = solved.rightIk.legRoll;
      rightKneeBend = solved.rightIk.kneeBend;
      footTargets = solved.footTargets;
      break;
    }

    case "step_touch": {
      // Grounded 4-count Step-Touch with physical weight transfer, stance-foot floor lock,
      // downward weight-catch dip on step beats (1 & 3), overhead waving arms, and touch-beat claps (2 & 4).
      const tuning = normalizeMoveTuning("step_touch", input.stepTouchTuning);
      const {
        lateralWeightShift,
        verticalDip,
        stepWidth,
        stepArcHeight,
        stanceFootLock,
      } = tuning;

      const clapPulse =
        Math.exp(-Math.pow(phraseBeat - 1.25, 2) * 16) +
        Math.exp(-Math.pow(phraseBeat - 3.25, 2) * 16);
      const openPulse = Math.max(0, 1 - clapPulse);
      const waveSweep = Math.sin(phraseBeat * Math.PI);

      // Overhead waving hands on step counts (1 & 3) -> crisp chest clap on touch counts (2 & 4)
      leftArmPitch = lerp(2.25 + waveSweep * 0.25, 1.25, clapPulse);
      rightArmPitch = lerp(2.25 - waveSweep * 0.25, 1.25, clapPulse);
      leftArmRoll = openPulse * (0.62 - waveSweep * 0.35) - clapPulse * 0.28;
      rightArmRoll = openPulse * (0.62 + waveSweep * 0.35) - clapPulse * 0.28;
      leftElbowBend = 0.26 + clapPulse * 1.1;
      rightElbowBend = 0.26 + clapPulse * 1.1;
      leftForearmInward = clapPulse * 0.72;
      rightForearmInward = clapPulse * 0.72;

      let rightFootLocalX = 0;
      let rightFootLiftY = 0;
      let rightFootLocalZ = 0;
      let leftFootLocalX = 0;
      let leftFootLiftY = 0;
      let leftFootLocalZ = 0;
      let comTargetX = 0;
      let weightCatchDip = 0;

      if (phraseBeat < 1) {
        const stepTravelT = smoothstep(Math.min(1, phraseBeat / 0.72));
        const arcPhase = phraseBeat < 0.72 ? Math.sin((phraseBeat / 0.72) * Math.PI) : 0;
        rightFootLocalX = stepWidth * stepTravelT;
        rightFootLiftY = stepArcHeight * arcPhase;
        leftFootLocalX = 0;
        leftFootLiftY = 0;

        const weightTransferT = smoothstep(Math.max(0, (phraseBeat - 0.26) / 0.74));
        comTargetX = lerp(0, stepWidth + lateralWeightShift, weightTransferT);
        const catchPulse = Math.sin(
          clampFinite((phraseBeat - 0.42) / 0.58, 0, 1) * Math.PI
        );
        weightCatchDip = verticalDip * (0.78 * catchPulse + 0.22 * weightTransferT);
        weightBalance = lerp(-0.35, 1.0, weightTransferT);
      } else if (phraseBeat < 2) {
        const localBeat = phraseBeat - 1;
        rightFootLocalX = stepWidth;
        rightFootLiftY = 0;

        const touchTravelT = smoothstep(Math.min(1, localBeat / 0.56));
        const tapPoseLift = 0.038 * smoothstep(Math.min(1, localBeat / 0.5));
        const touchSwingArc =
          localBeat < 0.56
            ? Math.sin((localBeat / 0.56) * Math.PI) * (stepArcHeight * 0.85)
            : 0;
        leftFootLocalX = stepWidth * 0.92 * touchTravelT;
        leftFootLiftY = Math.max(
          tapPoseLift * (1 - 0.5 * smoothstep(Math.max(0, (localBeat - 0.7) / 0.3))),
          touchSwingArc + tapPoseLift * 0.55
        );
        leftFootLocalZ = 0.04 * Math.sin(Math.min(1, localBeat / 0.85) * Math.PI);

        const settleT = Math.sin(localBeat * Math.PI);
        comTargetX = stepWidth + lateralWeightShift * (1 - 0.18 * settleT);
        weightCatchDip = verticalDip * (0.22 + 0.32 * settleT);
        weightBalance = 0.96;
      } else if (phraseBeat < 3) {
        const localBeat = phraseBeat - 2;
        const stepTravelT = smoothstep(Math.min(1, localBeat / 0.72));
        const arcPhase = localBeat < 0.72 ? Math.sin((localBeat / 0.72) * Math.PI) : 0;

        leftFootLocalX = lerp(stepWidth * 0.92, 0, stepTravelT);
        leftFootLiftY = stepArcHeight * arcPhase;
        rightFootLocalX = stepWidth;
        rightFootLiftY = 0;

        const weightTransferT = smoothstep(Math.max(0, (localBeat - 0.26) / 0.74));
        comTargetX = lerp(
          stepWidth + lateralWeightShift * 0.85,
          -lateralWeightShift,
          weightTransferT
        );
        const catchPulse = Math.sin(
          clampFinite((localBeat - 0.42) / 0.58, 0, 1) * Math.PI
        );
        weightCatchDip = verticalDip * (0.78 * catchPulse + 0.22 * weightTransferT);
        weightBalance = lerp(0.85, -1.0, weightTransferT);
      } else {
        const localBeat = phraseBeat - 3;
        leftFootLocalX = 0;
        leftFootLiftY = 0;

        const touchTravelT = smoothstep(Math.min(1, localBeat / 0.56));
        const tapPoseLift = 0.038 * smoothstep(Math.min(1, localBeat / 0.5));
        const touchSwingArc =
          localBeat < 0.56
            ? Math.sin((localBeat / 0.56) * Math.PI) * (stepArcHeight * 0.85)
            : 0;
        rightFootLocalX = lerp(stepWidth, stepWidth * 0.08, touchTravelT);
        rightFootLiftY = Math.max(
          tapPoseLift * (1 - 0.5 * smoothstep(Math.max(0, (localBeat - 0.7) / 0.3))),
          touchSwingArc + tapPoseLift * 0.55
        );
        rightFootLocalZ = 0.04 * Math.sin(Math.min(1, localBeat / 0.85) * Math.PI);

        const settleT = Math.sin(localBeat * Math.PI);
        comTargetX = -lateralWeightShift * (1 - 0.35 * smoothstep(localBeat));
        weightCatchDip = verticalDip * (0.22 + 0.32 * settleT);
        weightBalance = -0.96;
      }

      dx = comTargetX;
      dy = -weightCatchDip;
      torsoRollRad = -clampFinite(weightBalance * (0.06 + lateralWeightShift * 0.45), -0.24, 0.24);
      torsoPitchRad =
        clapPulse * 0.05 + (weightCatchDip / Math.max(0.04, verticalDip || 0.055)) * 0.025;

      const solved = resolvePoseLegIk({
        stanceFootLock,
        pelvisDx: dx,
        pelvisDy: dy,
        pelvisDz: dz,
        targets: {
          leftFootLocalX,
          leftFootLiftY,
          leftFootLocalZ,
          rightFootLocalX,
          rightFootLiftY,
          rightFootLocalZ,
          leftShoePitchRad: leftFootLiftY > 0.005 ? 0.16 : 0,
          rightShoePitchRad: rightFootLiftY > 0.005 ? 0.16 : 0,
        },
      });
      leftLegPitch = solved.leftIk.legPitch;
      leftLegRoll = solved.leftIk.legRoll;
      leftKneeBend = solved.leftIk.kneeBend;
      rightLegPitch = solved.rightIk.legPitch;
      rightLegRoll = solved.rightIk.legRoll;
      rightKneeBend = solved.rightIk.kneeBend;
      footTargets = solved.footTargets;
      break;
    }

    case "jazz_square": {
      // Grounded 4-count Jazz Square box step with world-locked stance foot on every beat:
      // - Count 1 [0..1): Left foot LOCKED at (0, 0); Right foot cross-steps front to (-0.18, +0.26) & takes weight.
      // - Count 2 [1..2): Right foot LOCKED at (-0.18, +0.26); Left foot steps back to (0, -0.22) & takes weight.
      // - Count 3 [2..3): Left foot LOCKED at (0, -0.22); Right foot steps side to (+stepWidth, -0.20) & takes weight.
      // - Count 4 [3..4): Right foot LOCKED at (+stepWidth, -0.20); Left foot steps together/front to (0, 0) & returns to home.
      const tuning = normalizeMoveTuning("jazz_square", input.stepTouchTuning);
      const { lateralWeightShift, verticalDip, stepWidth, stepArcHeight, stanceFootLock } = tuning;

      const seg = Math.floor(phraseBeat); // 0, 1, 2, 3
      const localBeat = phraseBeat - seg;
      const stepT = smoothstep(Math.min(1, localBeat / 0.72));
      const arcLift = localBeat < 0.72 ? Math.sin((localBeat / 0.72) * Math.PI) * stepArcHeight : 0;
      const weightT = smoothstep(Math.max(0, (localBeat - 0.22) / 0.78));
      const catchPulse = Math.sin(clampFinite((localBeat - 0.4) / 0.6, 0, 1) * Math.PI);

      const crossX = -Math.max(0.14, stepWidth * 0.56);
      const frontZ = Math.max(0.22, stepWidth * 0.82);
      const backZ = -Math.max(0.2, stepWidth * 0.68);
      const sideX = stepWidth;

      let leftFootLocalX = 0;
      let leftFootLiftY = 0;
      let leftFootLocalZ = 0;
      let rightFootLocalX = 0;
      let rightFootLiftY = 0;
      let rightFootLocalZ = 0;
      let leftShoePitchRad = 0;
      let rightShoePitchRad = 0;

      if (seg === 0) {
        // 1: Right crosses in front of Left; Left stance foot stays locked at (0, 0)
        leftFootLocalX = 0;
        leftFootLocalZ = 0;
        leftFootLiftY = 0;
        rightFootLocalX = lerp(0, crossX, stepT);
        rightFootLocalZ = lerp(0, frontZ, stepT);
        rightFootLiftY = arcLift;
        rightShoePitchRad = arcLift > 0.005 ? lerp(0.16, -0.12, stepT) : 0;

        dx = lerp(-lateralWeightShift * 0.5, crossX + lateralWeightShift, weightT);
        dz = lerp(0, frontZ * 0.88, weightT);
        weightBalance = lerp(-0.85, 0.92, weightT);
      } else if (seg === 1) {
        // 2: Left steps back; Right stance foot stays locked at (crossX, frontZ)
        rightFootLocalX = crossX;
        rightFootLocalZ = frontZ;
        rightFootLiftY = 0;
        leftFootLocalX = 0;
        leftFootLocalZ = lerp(0, backZ, stepT);
        leftFootLiftY = arcLift;
        leftShoePitchRad = arcLift > 0.005 ? 0.18 : 0;

        dx = lerp(crossX + lateralWeightShift, -lateralWeightShift, weightT);
        dz = lerp(frontZ * 0.88, backZ * 0.88, weightT);
        weightBalance = lerp(0.92, -0.92, weightT);
      } else if (seg === 2) {
        // 3: Right steps out to Stage Right; Left stance foot stays locked at (0, backZ)
        leftFootLocalX = 0;
        leftFootLocalZ = backZ;
        leftFootLiftY = 0;
        rightFootLocalX = lerp(crossX, sideX, stepT);
        rightFootLocalZ = lerp(frontZ, backZ, stepT);
        rightFootLiftY = arcLift;
        rightShoePitchRad = arcLift > 0.005 ? 0.14 : 0;

        dx = lerp(-lateralWeightShift, sideX + lateralWeightShift, weightT);
        dz = backZ * 0.88;
        weightBalance = lerp(-0.92, 0.92, weightT);
      } else {
        // 4: Left steps forward/together to (0, 0) while Right closes back to 0 cleanly at end of beat
        // Keep Right stance foot locked at (sideX, backZ) through primary weight transfer, then close!
        const closeT = smoothstep(Math.max(0, (localBeat - 0.68) / 0.32));
        rightFootLocalX = lerp(sideX, 0, closeT);
        rightFootLocalZ = lerp(backZ, 0, closeT);
        rightFootLiftY = closeT > 0 && closeT < 1 ? Math.sin(closeT * Math.PI) * (stepArcHeight * 0.45) : 0;

        const leftStepT = smoothstep(Math.min(1, localBeat / 0.62));
        leftFootLocalX = 0;
        leftFootLocalZ = lerp(backZ, 0, leftStepT);
        leftFootLiftY =
          localBeat < 0.62 ? Math.sin((localBeat / 0.62) * Math.PI) * stepArcHeight : 0;
        leftShoePitchRad = leftFootLiftY > 0.005 ? lerp(0.14, -0.1, leftStepT) : 0;

        const earlyWeightT = smoothstep(Math.min(1, localBeat / 0.66));
        dx = lerp(sideX + lateralWeightShift, -lateralWeightShift * (1 - closeT * 0.5), earlyWeightT);
        dz = lerp(backZ * 0.88, 0, earlyWeightT);
        weightBalance = lerp(0.92, -0.85, earlyWeightT);
      }

      dy = -verticalDip * (0.32 + 0.68 * catchPulse);
      yawRad = Math.sin(phaseRad) * 0.16;
      torsoRollRad = -weightBalance * 0.09;
      torsoPitchRad = -0.04 + catchPulse * 0.03;

      const jazzWave = Math.sin(phaseRad);
      leftArmPitch = 1.55 + jazzWave * 0.85;
      rightArmPitch = 1.55 - jazzWave * 0.85;
      leftArmRoll = 0.72 + Math.abs(jazzWave) * 0.35;
      rightArmRoll = 0.72 + Math.abs(jazzWave) * 0.35;
      leftElbowBend = 0.35 + Math.max(0, -jazzWave) * 0.75;
      rightElbowBend = 0.35 + Math.max(0, jazzWave) * 0.75;

      const solved = resolvePoseLegIk({
        stanceFootLock,
        pelvisDx: dx,
        pelvisDy: dy,
        pelvisDz: dz,
        yawRad,
        targets: {
          leftFootLocalX,
          leftFootLiftY,
          leftFootLocalZ,
          rightFootLocalX,
          rightFootLiftY,
          rightFootLocalZ,
          leftShoePitchRad,
          rightShoePitchRad,
        },
      });
      leftLegPitch = solved.leftIk.legPitch;
      leftLegRoll = solved.leftIk.legRoll;
      leftKneeBend = solved.leftIk.kneeBend;
      rightLegPitch = solved.rightIk.legPitch;
      rightLegRoll = solved.rightIk.legRoll;
      rightKneeBend = solved.rightIk.kneeBend;
      footTargets = solved.footTargets;
      break;
    }

    case "jump": {
      // Grounded Ensemble Jump (2 jumps per 4-count phrase):
      // Clear downward anticipation crouch (-verticalDip) with both feet locked on deck ->
      // explosive airborne Star Jump with both footTargets rising off deck ->
      // soft knee-bend landing catch (-verticalDip) on contact with zero sliding.
      const tuning = normalizeMoveTuning("jump", input.stepTouchTuning);
      const { verticalDip, stepWidth, stepArcHeight, stanceFootLock } = tuning;

      // Half-phrase [0, 2):
      // - [0.00, 0.18): quick takeoff push-off into air
      // - [0.18, 0.82): airborne arc (peak at 0.50, matching jumpPeak @ beat 0.5)
      // - [0.82, 1.35): soft knee-bend landing catch on floor
      // - [1.35, 2.00): deep anticipation crouch prep before next jump
      const halfPhrase = phraseBeat % 2;
      let pelvisY = 0;
      let footLift = 0;
      let starSpread = 0;
      let crouchAmount = 0;
      let shoePitch = 0;

      if (halfPhrase >= 0.12 && halfPhrase < 0.88) {
        const airT = (halfPhrase - 0.12) / 0.76; // [0, 1)
        const parabola = Math.sin(airT * Math.PI);
        const jumpHeight = Math.max(0.24, stepArcHeight + 0.1);
        pelvisY = parabola * jumpHeight;
        footLift = parabola * Math.max(0.18, stepArcHeight * 0.82);
        starSpread = parabola * stepWidth;
        shoePitch = parabola * 0.28; // pointed toes in air
      } else if (halfPhrase < 0.12) {
        // Transition from deep prep crouch through push-off at beat 0
        const pushT = halfPhrase / 0.12;
        crouchAmount = 1 - smoothstep(pushT);
        pelvisY = -verticalDip * crouchAmount;
        footLift = 0;
      } else if (halfPhrase < 1.38) {
        // Landing impact absorption catch [0.88, 1.38)
        const landT = (halfPhrase - 0.88) / 0.5;
        crouchAmount = Math.sin(landT * Math.PI) * 0.92;
        pelvisY = -verticalDip * crouchAmount;
        footLift = 0;
      } else {
        // Anticipation crouch prep [1.38, 2.00) building into takeoff
        const prepT = (halfPhrase - 1.38) / 0.62;
        crouchAmount = smoothstep(prepT);
        pelvisY = -verticalDip * crouchAmount;
        footLift = 0;
      }

      const inAirNorm = footLift > 0 ? Math.min(1, pelvisY / Math.max(0.24, stepArcHeight + 0.1)) : 0;
      dy = pelvisY;
      torsoRollRad = Math.sin(phaseRad) * 0.04;
      torsoPitchRad = crouchAmount * 0.2 - inAirNorm * 0.1;

      leftArmPitch = inAirNorm * 2.75 - crouchAmount * 0.5;
      rightArmPitch = inAirNorm * 2.75 - crouchAmount * 0.5;
      leftArmRoll = 0.2 + inAirNorm * 0.62 + crouchAmount * 0.15;
      rightArmRoll = 0.2 + inAirNorm * 0.62 + crouchAmount * 0.15;
      leftElbowBend = 0.18 + crouchAmount * 0.65;
      rightElbowBend = 0.18 + crouchAmount * 0.65;
      weightBalance = 0;

      const solved = resolvePoseLegIk({
        stanceFootLock,
        pelvisDx: 0,
        pelvisDy: dy,
        pelvisDz: 0,
        targets: {
          leftFootLocalX: -starSpread,
          leftFootLiftY: footLift,
          leftFootLocalZ: inAirNorm * 0.04,
          rightFootLocalX: starSpread,
          rightFootLiftY: footLift,
          rightFootLocalZ: inAirNorm * 0.04,
          leftShoePitchRad: shoePitch,
          rightShoePitchRad: shoePitch,
        },
      });
      leftLegPitch = solved.leftIk.legPitch;
      leftLegRoll = solved.leftIk.legRoll;
      leftKneeBend = solved.leftIk.kneeBend;
      rightLegPitch = solved.rightIk.legPitch;
      rightLegRoll = solved.rightIk.legRoll;
      rightKneeBend = solved.rightIk.kneeBend;
      footTargets = solved.footTargets;
      break;
    }

    case "grapevine": {
      // Grounded 4-count Grapevine (side -> behind -> side/return -> tap) with world-locked stance feet:
      // - Count 1 [0..1): Left foot LOCKED at (0, 0); Right steps side to (+w, 0) & takes weight.
      // - Count 2 [1..2): Right foot LOCKED at (+w, 0); Left crosses behind to (+w * 1.42, -0.18) & takes weight.
      // - Count 3 [2..3): Left foot LOCKED at (+w * 1.42, -0.18); Right steps back toward (+w * 0.48, 0) & takes weight.
      // - Count 4 [3..4): Right foot LOCKED while Left steps home to (0, 0), finishing with crisp tap & clap!
      const tuning = normalizeMoveTuning("grapevine", input.stepTouchTuning);
      const { lateralWeightShift, verticalDip, stepWidth, stepArcHeight, stanceFootLock } = tuning;

      const seg = Math.floor(phraseBeat);
      const localBeat = phraseBeat - seg;
      const stepT = smoothstep(Math.min(1, localBeat / 0.72));
      const arcLift = localBeat < 0.72 ? Math.sin((localBeat / 0.72) * Math.PI) * stepArcHeight : 0;
      const weightT = smoothstep(Math.max(0, (localBeat - 0.22) / 0.78));
      const catchPulse = Math.sin(clampFinite((localBeat - 0.4) / 0.6, 0, 1) * Math.PI);

      const w = stepWidth;
      const crossBehindX = w * 1.38;
      const behindZ = -0.18;
      const midReturnX = w * 0.36;

      let leftFootLocalX = 0;
      let leftFootLiftY = 0;
      let leftFootLocalZ = 0;
      let rightFootLocalX = 0;
      let rightFootLiftY = 0;
      let rightFootLocalZ = 0;

      if (seg === 0) {
        // 1: Side step Right; Left stance foot locked at (0, 0)
        leftFootLocalX = 0;
        leftFootLocalZ = 0;
        leftFootLiftY = 0;
        rightFootLocalX = lerp(0, w, stepT);
        rightFootLocalZ = 0;
        rightFootLiftY = arcLift;

        dx = lerp(0, w + lateralWeightShift, weightT);
        dz = 0;
        weightBalance = lerp(-0.6, 0.95, weightT);
      } else if (seg === 1) {
        // 2: Left crosses behind locked Right stance foot at (+w, 0)
        rightFootLocalX = w;
        rightFootLocalZ = 0;
        rightFootLiftY = 0;
        leftFootLocalX = lerp(0, crossBehindX, stepT);
        leftFootLocalZ = lerp(0, behindZ, stepT);
        leftFootLiftY = arcLift;

        dx = lerp(w + lateralWeightShift, crossBehindX * 0.78 - lateralWeightShift * 0.4, weightT);
        dz = lerp(0, behindZ * 0.75, weightT);
        weightBalance = lerp(0.95, -0.95, weightT);
      } else if (seg === 2) {
        // 3: Left stance foot locked at (crossBehindX, behindZ); Right steps back toward home lane
        leftFootLocalX = crossBehindX;
        leftFootLocalZ = behindZ;
        leftFootLiftY = 0;
        rightFootLocalX = lerp(w, midReturnX, stepT);
        rightFootLocalZ = 0;
        rightFootLiftY = arcLift;

        dx = lerp(crossBehindX * 0.78 - lateralWeightShift * 0.4, midReturnX + lateralWeightShift, weightT);
        dz = lerp(behindZ * 0.75, 0, weightT);
        weightBalance = lerp(-0.95, 0.95, weightT);
      } else {
        // 4: Right stance foot locked at midReturnX during tap/clap, then settles cleanly to 0 for seamless loop
        const closeT = smoothstep(Math.max(0, (localBeat - 0.72) / 0.28));
        rightFootLocalX = lerp(midReturnX, 0, closeT);
        rightFootLocalZ = 0;
        rightFootLiftY = 0;

        const tapT = smoothstep(Math.min(1, localBeat / 0.58));
        leftFootLocalX = lerp(crossBehindX, 0, tapT);
        leftFootLocalZ = lerp(behindZ, 0, tapT);
        leftFootLiftY =
          localBeat < 0.58
            ? Math.sin((localBeat / 0.58) * Math.PI) * stepArcHeight
            : 0.024 * (1 - closeT);

        dx = lerp(midReturnX + lateralWeightShift, 0, smoothstep(localBeat));
        dz = 0;
        weightBalance = lerp(0.95, 0.55, closeT);
      }

      const crossWave = Math.sin(phraseBeat * Math.PI);
      const clapEnd = Math.exp(-Math.pow(phraseBeat - 3.3, 2) * 14);
      dy = -verticalDip * (0.28 + 0.72 * catchPulse);
      yawRad = (seg === 1 ? -0.22 : seg === 2 ? 0.14 : 0) * Math.sin(localBeat * Math.PI);
      torsoRollRad = -weightBalance * 0.11;

      leftArmPitch = lerp(0.95 + crossWave * 0.75, 1.25, clapEnd);
      rightArmPitch = lerp(0.95 - crossWave * 0.75, 1.25, clapEnd);
      leftArmRoll = lerp(0.95 + Math.abs(crossWave) * 0.25, -0.25, clapEnd);
      rightArmRoll = lerp(0.95 + Math.abs(crossWave) * 0.25, -0.25, clapEnd);
      leftElbowBend = 0.45 + clapEnd * 0.9;
      rightElbowBend = 0.45 + clapEnd * 0.9;
      leftForearmInward = clapEnd * 0.68;
      rightForearmInward = clapEnd * 0.68;

      const solved = resolvePoseLegIk({
        stanceFootLock,
        pelvisDx: dx,
        pelvisDy: dy,
        pelvisDz: dz,
        yawRad,
        targets: {
          leftFootLocalX,
          leftFootLiftY,
          leftFootLocalZ,
          rightFootLocalX,
          rightFootLiftY,
          rightFootLocalZ,
          leftShoePitchRad: leftFootLiftY > 0.005 ? 0.15 : 0,
          rightShoePitchRad: rightFootLiftY > 0.005 ? 0.15 : 0,
        },
      });
      leftLegPitch = solved.leftIk.legPitch;
      leftLegRoll = solved.leftIk.legRoll;
      leftKneeBend = solved.leftIk.kneeBend;
      rightLegPitch = solved.rightIk.legPitch;
      rightLegRoll = solved.rightIk.legRoll;
      rightKneeBend = solved.rightIk.kneeBend;
      footTargets = solved.footTargets;
      break;
    }

    case "sway_clap": {
      // Grounded Chorus Sway & Clap: both feet remain 100% world-locked on the stage deck (liftY = 0)
      // while pelvis shifts weight side-to-side with natural knee flexion on the loaded leg.
      const tuning = normalizeMoveTuning("sway_clap", input.stepTouchTuning);
      const { lateralWeightShift, verticalDip, stepWidth, stanceFootLock } = tuning;

      const sway = Math.sin(phaseRad);
      const toastRaise =
        phraseBeat < 1.9
          ? Math.sin((phraseBeat / 1.9) * Math.PI)
          : 0;
      const handWave = Math.sin(phraseBeat * Math.PI * 2);
      const clapPulse =
        Math.exp(-Math.pow(phraseBeat - 1.5, 2) * 18) +
        Math.exp(-Math.pow(phraseBeat - 2.6, 2) * 20) +
        Math.exp(-Math.pow(phraseBeat - 3.4, 2) * 20);
      const clampedClap = Math.min(1, clapPulse);

      dx = sway * lateralWeightShift;
      // Subtle knee-loading weight dip at peak lateral sway & clap accents (both feet stay planted)
      dy = -verticalDip * (0.35 + 0.65 * Math.abs(sway)) - clampedClap * 0.012;
      torsoRollRad = -sway * 0.14;
      torsoPitchRad = -toastRaise * 0.09 + clampedClap * 0.05;

      leftArmPitch = Math.max(0.4 + toastRaise * 2.35, 1.25 * clampedClap);
      rightArmPitch = Math.max(0.4 + toastRaise * 2.35, 1.25 * clampedClap);
      leftArmRoll = toastRaise * (0.52 - handWave * 0.32) - clampedClap * 0.34 + 0.14;
      rightArmRoll = toastRaise * (0.52 + handWave * 0.32) - clampedClap * 0.34 + 0.14;
      leftElbowBend = 0.25 + clampedClap * 1.15;
      rightElbowBend = 0.25 + clampedClap * 1.15;
      leftForearmInward = clampedClap * 0.72;
      rightForearmInward = clampedClap * 0.72;
      weightBalance = clampFinite(sway * 0.95, -1, 1);

      const solved = resolvePoseLegIk({
        stanceFootLock,
        pelvisDx: dx,
        pelvisDy: dy,
        pelvisDz: dz,
        targets: {
          leftFootLocalX: -stepWidth * 0.5,
          leftFootLiftY: 0,
          leftFootLocalZ: 0,
          rightFootLocalX: stepWidth * 0.5,
          rightFootLiftY: 0,
          rightFootLocalZ: 0,
        },
      });
      leftLegPitch = solved.leftIk.legPitch;
      leftLegRoll = solved.leftIk.legRoll;
      leftKneeBend = solved.leftIk.kneeBend;
      rightLegPitch = solved.rightIk.legPitch;
      rightLegRoll = solved.rightIk.legRoll;
      rightKneeBend = solved.rightIk.kneeBend;
      footTargets = solved.footTargets;
      break;
    }

    case "pivot_turn": {
      // Grounded 4-count Step-Pivot 360° Turn:
      // Left foot is the world-locked PIVOT FOOT at (0, 0, liftY = 0) across all 4 counts!
      // - Counts 1-2 [0..2): Right foot arcs forward (+stepWidth) on count 1, plants, and pushes 180° rotation around Left pivot axis on count 2.
      // - Counts 3-4 [2..4): Right foot arcs out (-stepWidth in world Z since facing upstage) on count 3, plants, and pushes back to 360° on count 4.
      const tuning = normalizeMoveTuning("pivot_turn", input.stepTouchTuning);
      const { lateralWeightShift, verticalDip, stepWidth, stepArcHeight, stanceFootLock } = tuning;

      const half = Math.floor(phraseBeat / 2); // 0 or 1
      const halfBeat = phraseBeat % 2; // [0, 2)
      const forwardSign = half === 0 ? 1 : -1;

      // Pivot rotation happens primarily during the second half of each 2-beat unit [0.75..1.95) after the stepping foot plants
      const turnProgress = smoothstep(clampFinite((halfBeat - 0.55) / 1.35, 0, 1));
      yawRad = (half + turnProgress) * Math.PI;

      // Left pivot foot remains strictly locked at world (0, 0) on the deck!
      const leftFootLocalX = 0;
      const leftFootLiftY = 0;
      const leftFootLocalZ = 0;

      let rightFootLocalX = 0;
      let rightFootLiftY = 0;
      let rightFootLocalZ = 0;

      if (halfBeat < 0.72) {
        // Step-out phase: Right foot arcs forward to plant point
        const stepT = smoothstep(halfBeat / 0.72);
        rightFootLocalZ = forwardSign * stepWidth * stepT;
        rightFootLiftY = Math.sin((halfBeat / 0.72) * Math.PI) * stepArcHeight;
      } else if (halfBeat < 1.68) {
        // Planted push-pivot phase: Right foot stays planted on deck while pushing rotation around Left pivot foot
        rightFootLocalZ = forwardSign * stepWidth;
        rightFootLiftY = 0;
      } else {
        // Collect Right foot cleanly back toward neutral pivot axis at end of 180° turn
        const collectT = smoothstep((halfBeat - 1.68) / 0.32);
        rightFootLocalZ = lerp(forwardSign * stepWidth, 0, collectT);
        rightFootLiftY = Math.sin(collectT * Math.PI) * (stepArcHeight * 0.45);
      }

      const pushWeight = Math.sin(clampFinite(halfBeat / 1.7, 0, 1) * Math.PI);
      dx = -lateralWeightShift * (1 - 0.55 * pushWeight);
      dz = rightFootLocalZ * 0.45 * pushWeight;
      dy = -verticalDip * (0.3 + 0.7 * pushWeight);
      torsoRollRad = Math.sin(phaseRad) * 0.08;
      torsoPitchRad = -0.04 + pushWeight * 0.04;
      weightBalance = lerp(-0.92, 0.45, pushWeight);

      const swing = Math.sin(phraseBeat * Math.PI);
      leftArmPitch = 2.35 + swing * 0.25;
      rightArmPitch = 0.95 - swing * 0.35;
      leftArmRoll = 0.55;
      rightArmRoll = 1.15;
      leftElbowBend = 0.24;
      rightElbowBend = 0.34;

      const solved = resolvePoseLegIk({
        stanceFootLock,
        pelvisDx: dx,
        pelvisDy: dy,
        pelvisDz: dz,
        yawRad,
        targets: {
          leftFootLocalX,
          leftFootLiftY,
          leftFootLocalZ,
          rightFootLocalX,
          rightFootLiftY,
          rightFootLocalZ,
          leftShoePitchRad: 0,
          rightShoePitchRad: rightFootLiftY > 0.005 ? 0.14 : 0.08 * pushWeight,
        },
      });
      leftLegPitch = solved.leftIk.legPitch;
      leftLegRoll = solved.leftIk.legRoll;
      leftKneeBend = solved.leftIk.kneeBend;
      rightLegPitch = solved.rightIk.legPitch;
      rightLegRoll = solved.rightIk.legRoll;
      rightKneeBend = solved.rightIk.kneeBend;
      footTargets = solved.footTargets;
      break;
    }
  }

  // Exact Left/Right mirror symmetry
  if (direction === "left") {
    dx = -dx;
    yawRad = -yawRad;
    torsoRollRad = -torsoRollRad;
    weightBalance = -weightBalance;
    const tmpArmPitch = leftArmPitch;
    leftArmPitch = rightArmPitch;
    rightArmPitch = tmpArmPitch;
    const tmpArmRoll = leftArmRoll;
    leftArmRoll = rightArmRoll;
    rightArmRoll = tmpArmRoll;
    const tmpElbow = leftElbowBend;
    leftElbowBend = rightElbowBend;
    rightElbowBend = tmpElbow;
    const tmpInward = leftForearmInward;
    leftForearmInward = rightForearmInward;
    rightForearmInward = tmpInward;
    const tmpLegPitch = leftLegPitch;
    leftLegPitch = rightLegPitch;
    rightLegPitch = tmpLegPitch;
    const tmpLegRoll = leftLegRoll;
    leftLegRoll = rightLegRoll;
    rightLegRoll = tmpLegRoll;
    const tmpKnee = leftKneeBend;
    leftKneeBend = rightKneeBend;
    rightKneeBend = tmpKnee;
    if (footTargets) {
      footTargets = {
        leftFootLocalX: -footTargets.rightFootLocalX,
        leftFootLiftY: footTargets.rightFootLiftY,
        leftFootLocalZ: footTargets.rightFootLocalZ,
        rightFootLocalX: -footTargets.leftFootLocalX,
        rightFootLiftY: footTargets.leftFootLiftY,
        rightFootLocalZ: footTargets.leftFootLocalZ,
        leftShoePitchRad: footTargets.rightShoePitchRad,
        rightShoePitchRad: footTargets.leftShoePitchRad,
      };
    }
  }

  const out: ChoreoPoseOutput = {
    dx: clampFinite(dx, -1.5, 1.5),
    dy: clampFinite(dy, -0.25, 1.0),
    dz: clampFinite(dz, -1.5, 1.5),
    yawRad: clampFinite(yawRad, -Math.PI * 2, Math.PI * 2),
    torsoRollRad: clampFinite(torsoRollRad, -0.6, 0.6),
    torsoPitchRad: clampFinite(torsoPitchRad, -0.45, 0.45),
    leftArmPitch: clampFinite(leftArmPitch, -Math.PI, Math.PI),
    rightArmPitch: clampFinite(rightArmPitch, -Math.PI, Math.PI),
    leftArmRoll: clampFinite(leftArmRoll, -1.2, Math.PI),
    rightArmRoll: clampFinite(rightArmRoll, -1.2, Math.PI),
    leftElbowBend: clampFinite(leftElbowBend, 0, 2.2),
    rightElbowBend: clampFinite(rightElbowBend, 0, 2.2),
    leftForearmInward: clampFinite(leftForearmInward, -0.6, 1.2),
    rightForearmInward: clampFinite(rightForearmInward, -0.6, 1.2),
    leftLegPitch: clampFinite(leftLegPitch, -1.4, 1.4),
    rightLegPitch: clampFinite(rightLegPitch, -1.4, 1.4),
    leftLegRoll: clampFinite(leftLegRoll, -0.65, 1.05),
    rightLegRoll: clampFinite(rightLegRoll, -0.65, 1.05),
    leftKneeBend: clampFinite(leftKneeBend, 0, 1.45),
    rightKneeBend: clampFinite(rightKneeBend, 0, 1.45),
    weightBalance: clampFinite(weightBalance, -1, 1),
    phraseBeat,
    countNumber,
  };
  if (footTargets) {
    out.footTargets = footTargets;
  }
  return out;
}

export interface ChoreoActorPositionLike {
  x: number;
  y: number;
  facingDeg?: number;
  choreoMove?: ChoreoMoveId;
  choreoDirection?: ChoreoDirection;
  choreoRippleOffset?: ChoreoRippleOffset;
}

/**
 * Bulk-assigns a move preset, Left/Right direction, and optional 0/1/2-count
 * canon/ripple stagger across a multi-selected group of actors on a beat.
 */
export function assignChoreoToActorGroup<T extends ChoreoActorPositionLike>(
  positions: Record<string, T>,
  selectedPersonIds: string[],
  options: {
    move: ChoreoMoveId;
    direction: ChoreoDirection;
    rippleStep: ChoreoRippleOffset;
  }
): Record<string, T & ChoreoActorPositionLike> {
  if (selectedPersonIds.length === 0) return { ...positions };
  const next: Record<string, T & ChoreoActorPositionLike> = { ...positions };
  const validIds = selectedPersonIds.filter((id) => Boolean(next[id]));

  validIds.forEach((personId, idx) => {
    const rippleOffset: ChoreoRippleOffset =
      options.rippleStep === 0
        ? 0
        : (((idx * options.rippleStep) % 3) as ChoreoRippleOffset);
    next[personId] = {
      ...next[personId],
      choreoMove: options.move,
      choreoDirection: options.direction,
      choreoRippleOffset: rippleOffset,
    };
  });

  return next;
}
