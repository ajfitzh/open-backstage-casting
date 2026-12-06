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

export interface ChoreoPoseInput {
  move: ChoreoMoveId;
  /** Continuous beat counter (e.g. 0.0 -> 4.0 -> 8.0 ...). Wraps on 4-count phrases. */
  beat: number;
  direction?: ChoreoDirection;
  rippleOffsetBeats?: number;
}

export interface ChoreoPoseOutput {
  /** Local lateral displacement in meters relative to actor blocking anchor (+X = stage right). */
  dx: number;
  /** Local vertical displacement in meters relative to stage deck (>= 0). */
  dy: number;
  /** Local depth displacement in meters relative to actor blocking anchor (+Z = downstage). */
  dz: number;
  /** Root yaw rotation delta in radians. */
  yawRad: number;
  /** Upper torso lateral roll in radians. */
  torsoRollRad: number;
  /** Left shoulder pitch in radians (positive lifts forward/up). */
  leftArmPitch: number;
  /** Right shoulder pitch in radians (positive lifts forward/up). */
  rightArmPitch: number;
  /** Left hip pitch in radians (positive swings leg forward). */
  leftLegPitch: number;
  /** Right hip pitch in radians (positive swings leg forward). */
  rightLegPitch: number;
  /** Wrapped beat phase in [0, 4). */
  phraseBeat: number;
  /** Current 1-indexed musical count (1, 2, 3, or 4). */
  countNumber: 1 | 2 | 3 | 4;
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
  let leftArmPitch = 0;
  let rightArmPitch = 0;
  let leftLegPitch = 0;
  let rightLegPitch = 0;

  switch (move) {
    case "idle": {
      const breath = Math.sin(phaseRad);
      torsoRollRad = breath * 0.025;
      leftArmPitch = breath * 0.05;
      rightArmPitch = -breath * 0.05;
      break;
    }

    case "step_touch": {
      // Counts 1-2: step out to +X; Counts 3-4: return to 0
      const stepOut = Math.sin(phaseRad / 2); // 0 -> 1 -> 0 over 4 counts
      const bounce = Math.abs(Math.sin(phraseBeat * Math.PI));
      const swing = Math.sin(phraseBeat * Math.PI);
      dx = stepOut * 0.42;
      dy = bounce * 0.06;
      torsoRollRad = -Math.sin(phaseRad) * 0.1;
      leftArmPitch = swing * 0.48 + 0.15;
      rightArmPitch = -swing * 0.48 + 0.15;
      leftLegPitch = -swing * 0.36;
      rightLegPitch = swing * 0.36;
      break;
    }

    case "jazz_square": {
      // 4 corners on counts 1, 2, 3, 4:
      // 0->1: cross front (+0.24, +0.26)
      // 1->2: step back   (+0.28, -0.18)
      // 2->3: step side   (-0.22, -0.18)
      // 3->4: close front (0, 0)
      const seg = Math.floor(phraseBeat);
      const frac = smoothstep(phraseBeat - seg);
      const corners: Array<[number, number]> = [
        [0, 0],
        [0.24, 0.26],
        [0.28, -0.18],
        [-0.22, -0.18],
        [0, 0],
      ];
      const [x0, z0] = corners[seg];
      const [x1, z1] = corners[seg + 1];
      dx = lerp(x0, x1, frac);
      dz = lerp(z0, z1, frac);
      dy = Math.sin(frac * Math.PI) * 0.07;
      yawRad = Math.sin(phaseRad) * 0.22;
      torsoRollRad = Math.cos(phaseRad) * 0.09;
      const stride = Math.sin(phraseBeat * Math.PI);
      leftArmPitch = 0.55 + stride * 0.38;
      rightArmPitch = 0.55 - stride * 0.38;
      leftLegPitch = -stride * 0.45;
      rightLegPitch = stride * 0.45;
      break;
    }

    case "jump": {
      // Jumps peak on beats 0.5 (count 1) and 2.5 (count 3)
      const halfPhrase = phraseBeat % 2; // [0, 2)
      const inAir = halfPhrase < 1.0 ? Math.sin(halfPhrase * Math.PI) : 0;
      const prepCrouch = halfPhrase >= 1.0 ? Math.sin((halfPhrase - 1) * Math.PI) : 0;
      dy = Math.max(0, inAir * 0.34);
      torsoRollRad = Math.sin(phaseRad) * 0.04;
      leftArmPitch = inAir * 1.95 - prepCrouch * 0.35;
      rightArmPitch = inAir * 1.95 - prepCrouch * 0.35;
      leftLegPitch = inAir * 0.32 - prepCrouch * 0.18;
      rightLegPitch = inAir * 0.32 - prepCrouch * 0.18;
      break;
    }

    case "grapevine": {
      // Smooth 4-count lateral weave out (+0.65m) and back with behind-cross depth
      const travel = Math.sin(phaseRad / 2); // 0 -> 1 -> 0
      const crossWave = Math.sin(phraseBeat * Math.PI);
      dx = travel * 0.65;
      dz = -Math.abs(Math.sin(phaseRad)) * 0.14;
      dy = Math.abs(crossWave) * 0.055;
      yawRad = Math.cos(phaseRad) * 0.18;
      torsoRollRad = -Math.sin(phaseRad) * 0.11;
      leftArmPitch = 0.35 + crossWave * 0.42;
      rightArmPitch = 0.35 - crossWave * 0.42;
      leftLegPitch = crossWave * 0.48;
      rightLegPitch = -crossWave * 0.48;
      break;
    }

    case "sway_clap": {
      // Smooth sway across 4 counts + clap lift on counts 2 (beat ~1.2) and 4 (beat ~3.2)
      const sway = Math.sin(phaseRad);
      const clapPulse =
        Math.exp(-Math.pow(phraseBeat - 1.2, 2) * 14) +
        Math.exp(-Math.pow(phraseBeat - 3.2, 2) * 14);
      dx = sway * 0.2;
      dy = clapPulse * 0.04;
      torsoRollRad = sway * 0.16;
      leftArmPitch = 0.25 + clapPulse * 1.15;
      rightArmPitch = 0.25 + clapPulse * 1.15;
      leftLegPitch = sway * 0.14;
      rightLegPitch = -sway * 0.14;
      break;
    }

    case "pivot_turn": {
      // Counts 1-2: step forward & pivot 180°; Counts 3-4: step forward & pivot back to 360°
      const half = Math.floor(phraseBeat / 2); // 0 or 1
      const localT = (phraseBeat % 2) / 2; // [0, 1)
      const turnEase = smoothstep(localT);
      yawRad = (half + turnEase) * Math.PI;
      dz = Math.sin(localT * Math.PI) * 0.26 * (half === 0 ? 1 : -1);
      dy = Math.sin(localT * Math.PI) * 0.05;
      torsoRollRad = Math.sin(phaseRad) * 0.08;
      const swing = Math.sin(phraseBeat * Math.PI);
      leftArmPitch = 0.3 + swing * 0.5;
      rightArmPitch = 0.3 - swing * 0.5;
      leftLegPitch = swing * 0.44;
      rightLegPitch = -swing * 0.44;
      break;
    }
  }

  // Exact Left/Right mirror symmetry
  if (direction === "left") {
    dx = -dx;
    yawRad = -yawRad;
    torsoRollRad = -torsoRollRad;
    const tmpArm = leftArmPitch;
    leftArmPitch = rightArmPitch;
    rightArmPitch = tmpArm;
    const tmpLeg = leftLegPitch;
    leftLegPitch = rightLegPitch;
    rightLegPitch = tmpLeg;
  }

  return {
    dx: clampFinite(dx, -1.5, 1.5),
    dy: clampFinite(dy, 0, 1.0),
    dz: clampFinite(dz, -1.5, 1.5),
    yawRad: clampFinite(yawRad, -Math.PI * 2, Math.PI * 2),
    torsoRollRad: clampFinite(torsoRollRad, -0.6, 0.6),
    leftArmPitch: clampFinite(leftArmPitch, -Math.PI, Math.PI),
    rightArmPitch: clampFinite(rightArmPitch, -Math.PI, Math.PI),
    leftLegPitch: clampFinite(leftLegPitch, -1.4, 1.4),
    rightLegPitch: clampFinite(rightLegPitch, -1.4, 1.4),
    phraseBeat,
    countNumber,
  };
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
