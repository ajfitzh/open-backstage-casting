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
 * Evaluates a grounded walking stride pose driven by distance-based phase
 * (`walkPhaseRad`) so actors step naturally when crossing between blocking marks
 * instead of sliding/floating across the stage deck.
 */
export function evaluateWalkCyclePose(
  walkPhaseRad: number,
  intensity = 1
): Pick<
  ChoreoPoseOutput,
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
  | "leftKneeBend"
  | "rightKneeBend"
  | "weightBalance"
> {
  const k = clampFinite(intensity, 0, 1);
  const s = Math.sin(walkPhaseRad);
  const leftLift = Math.max(0, Math.cos(walkPhaseRad));
  const rightLift = Math.max(0, -Math.cos(walkPhaseRad));

  return {
    dy: Math.abs(Math.sin(walkPhaseRad)) * 0.035 * k,
    torsoRollRad: -s * 0.055 * k,
    torsoPitchRad: 0.06 * k,
    leftArmPitch: -s * 0.45 * k + 0.08 * k,
    rightArmPitch: s * 0.45 * k + 0.08 * k,
    leftArmRoll: 0.1 + 0.06 * k,
    rightArmRoll: 0.1 + 0.06 * k,
    leftElbowBend: 0.22 + Math.max(0, -s) * 0.32 * k,
    rightElbowBend: 0.22 + Math.max(0, s) * 0.32 * k,
    leftLegPitch: s * 0.56 * k,
    rightLegPitch: -s * 0.56 * k,
    leftKneeBend: leftLift * 0.72 * k,
    rightKneeBend: rightLift * 0.72 * k,
    weightBalance: clampFinite(-s * k, -1, 1),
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

  switch (move) {
    case "idle": {
      const breath = Math.sin(phaseRad);
      torsoRollRad = breath * 0.03;
      leftArmPitch = 0.08 + breath * 0.06;
      rightArmPitch = 0.08 - breath * 0.06;
      leftArmRoll = 0.1 + breath * 0.03;
      rightArmRoll = 0.1 - breath * 0.03;
      leftElbowBend = 0.18;
      rightElbowBend = 0.18;
      break;
    }

    case "step_touch": {
      // Chorus Step-Touch with clear weight transfer, overhead waving hands on counts 1 & 3,
      // and crisp chest-height CLAP + toe-touch on counts 2 & 4!
      const stepOut = Math.sin(phaseRad / 2); // 0 -> 1 -> 0 over 4 counts
      const bounce = Math.abs(Math.sin(phraseBeat * Math.PI));
      const swing = Math.sin(phraseBeat * Math.PI);
      const clapPulse =
        Math.exp(-Math.pow(phraseBeat - 1.25, 2) * 16) +
        Math.exp(-Math.pow(phraseBeat - 3.25, 2) * 16);
      const openPulse = Math.max(0, 1 - clapPulse);
      const waveSweep = Math.sin(phraseBeat * Math.PI); // side-to-side overhead hand wave

      dx = stepOut * 0.56;
      dy = bounce * 0.06;
      torsoRollRad = -Math.sin(phaseRad) * 0.15;
      torsoPitchRad = clapPulse * 0.06;

      // Overhead waving hands on step counts (1 & 3) -> crisp chest clap on touch counts (2 & 4)
      leftArmPitch = lerp(2.25 + waveSweep * 0.25, 1.25, clapPulse);
      rightArmPitch = lerp(2.25 - waveSweep * 0.25, 1.25, clapPulse);
      leftArmRoll = openPulse * (0.62 - waveSweep * 0.35) - clapPulse * 0.28;
      rightArmRoll = openPulse * (0.62 + waveSweep * 0.35) - clapPulse * 0.28;
      leftElbowBend = 0.26 + clapPulse * 1.1;
      rightElbowBend = 0.26 + clapPulse * 1.1;
      leftForearmInward = clapPulse * 0.72;
      rightForearmInward = clapPulse * 0.72;

      // Clear foot stepping & weight transfer:
      // Counts 1-2: weight shifts onto Right foot (+1), Left foot lifts & touches
      // Counts 3-4: weight shifts onto Left foot (-1), Right foot lifts & touches
      const sideStepOut = Math.abs(Math.sin(phraseBeat * Math.PI));
      const rightWeightPhase = phraseBeat < 2 ? 1 : -1;
      weightBalance = rightWeightPhase * (0.65 + 0.35 * bounce);
      leftLegPitch = -swing * 0.44;
      rightLegPitch = swing * 0.44;
      leftLegRoll = phraseBeat >= 2 ? sideStepOut * 0.44 : 0.05;
      rightLegRoll = phraseBeat < 2 ? sideStepOut * 0.44 : 0.05;
      // Non-weight (touching) knee bends visibly while planted leg absorbs subtle plie
      leftKneeBend = phraseBeat < 2 ? 0.22 + clapPulse * 0.55 : 0.12 + bounce * 0.22;
      rightKneeBend = phraseBeat >= 2 ? 0.22 + clapPulse * 0.55 : 0.12 + bounce * 0.22;
      break;
    }

    case "jazz_square": {
      // Classic 4-corner box step with alternating weight transfer R -> L -> R -> L and Jazz Arms
      const seg = Math.floor(phraseBeat);
      const frac = smoothstep(phraseBeat - seg);
      const corners: Array<[number, number]> = [
        [0, 0],
        [0.32, 0.32],
        [0.36, -0.22],
        [-0.28, -0.22],
        [0, 0],
      ];
      const [x0, z0] = corners[seg];
      const [x1, z1] = corners[seg + 1];
      dx = lerp(x0, x1, frac);
      dz = lerp(z0, z1, frac);
      dy = Math.sin(frac * Math.PI) * 0.065;
      yawRad = Math.sin(phaseRad) * 0.28;
      torsoRollRad = Math.cos(phaseRad) * 0.14;
      torsoPitchRad = -0.05;

      const stride = Math.sin(phraseBeat * Math.PI);
      const jazzWave = Math.sin(phaseRad);
      leftArmPitch = 1.55 + jazzWave * 0.85;
      rightArmPitch = 1.55 - jazzWave * 0.85;
      leftArmRoll = 0.72 + Math.abs(jazzWave) * 0.35;
      rightArmRoll = 0.72 + Math.abs(jazzWave) * 0.35;
      leftElbowBend = 0.35 + Math.max(0, -jazzWave) * 0.75;
      rightElbowBend = 0.35 + Math.max(0, jazzWave) * 0.75;

      const stepLift = Math.sin(frac * Math.PI);
      const isRightStep = seg === 0 || seg === 2;
      weightBalance = isRightStep ? 0.85 : -0.85;
      leftLegPitch = -stride * 0.58;
      rightLegPitch = stride * 0.58;
      leftLegRoll = Math.max(0, -stride) * 0.26;
      rightLegRoll = Math.max(0, stride) * 0.26;
      leftKneeBend = isRightStep ? stepLift * 0.65 : 0.14;
      rightKneeBend = isRightStep ? 0.14 : stepLift * 0.65;
      break;
    }

    case "jump": {
      // Deep bent-knee crouch prep -> explosive Star Jump with arms straight UP in a wide V
      const halfPhrase = phraseBeat % 2; // [0, 2)
      const inAir = halfPhrase < 1.0 ? Math.sin(halfPhrase * Math.PI) : 0;
      const prepCrouch = halfPhrase >= 1.0 ? Math.sin((halfPhrase - 1) * Math.PI) : 0;

      dy = Math.max(0, inAir * 0.44);
      torsoRollRad = Math.sin(phaseRad) * 0.05;
      torsoPitchRad = prepCrouch * 0.22 - inAir * 0.1;

      leftArmPitch = inAir * 2.75 - prepCrouch * 0.55;
      rightArmPitch = inAir * 2.75 - prepCrouch * 0.55;
      leftArmRoll = 0.2 + inAir * 0.62 + prepCrouch * 0.15;
      rightArmRoll = 0.2 + inAir * 0.62 + prepCrouch * 0.15;
      leftElbowBend = 0.18 + prepCrouch * 0.65;
      rightElbowBend = 0.18 + prepCrouch * 0.65;

      leftLegPitch = inAir * 0.36 - prepCrouch * 0.38;
      rightLegPitch = inAir * 0.36 - prepCrouch * 0.38;
      leftLegRoll = inAir * 0.3;
      rightLegRoll = inAir * 0.3;
      leftKneeBend = prepCrouch * 0.85 + inAir * 0.45;
      rightKneeBend = prepCrouch * 0.85 + inAir * 0.45;
      weightBalance = 0; // Two-foot takeoff & landing
      break;
    }

    case "grapevine": {
      // Bold lateral weave with alternating weight transfer, visible stepping knees, & waving arms
      const travel = Math.sin(phaseRad / 2); // 0 -> 1 -> 0
      const crossWave = Math.sin(phraseBeat * Math.PI);
      const clapEnd = Math.exp(-Math.pow(phraseBeat - 3.3, 2) * 14);

      dx = travel * 0.72;
      dz = -Math.abs(Math.sin(phaseRad)) * 0.16;
      dy = Math.abs(crossWave) * 0.06;
      yawRad = Math.cos(phaseRad) * 0.22;
      torsoRollRad = -Math.sin(phaseRad) * 0.15;

      leftArmPitch = lerp(0.95 + crossWave * 0.75, 1.25, clapEnd);
      rightArmPitch = lerp(0.95 - crossWave * 0.75, 1.25, clapEnd);
      leftArmRoll = lerp(0.95 + Math.abs(crossWave) * 0.25, -0.25, clapEnd);
      rightArmRoll = lerp(0.95 + Math.abs(crossWave) * 0.25, -0.25, clapEnd);
      leftElbowBend = 0.45 + clapEnd * 0.9;
      rightElbowBend = 0.45 + clapEnd * 0.9;
      leftForearmInward = clapEnd * 0.68;
      rightForearmInward = clapEnd * 0.68;

      leftLegPitch = crossWave * 0.6;
      rightLegPitch = -crossWave * 0.6;
      leftLegRoll = Math.abs(crossWave) * 0.38;
      rightLegRoll = Math.abs(crossWave) * 0.38;
      leftKneeBend = Math.max(0, crossWave) * 0.68 + 0.12;
      rightKneeBend = Math.max(0, -crossWave) * 0.68 + 0.12;
      weightBalance = clampFinite(-crossWave * 0.95, -1, 1);
      break;
    }

    case "sway_clap": {
      // Celebratory Overhead Waving Hands / Toast on counts 1-2 + rhythmic double CLAP on counts 3-4
      const sway = Math.sin(phaseRad);
      const toastRaise =
        phraseBeat < 1.9
          ? Math.sin((phraseBeat / 1.9) * Math.PI)
          : 0;
      const handWave = Math.sin(phraseBeat * Math.PI * 2); // lively left-right wave while arms are up
      const clapPulse =
        Math.exp(-Math.pow(phraseBeat - 1.5, 2) * 18) +
        Math.exp(-Math.pow(phraseBeat - 2.6, 2) * 20) +
        Math.exp(-Math.pow(phraseBeat - 3.4, 2) * 20);
      const clampedClap = Math.min(1, clapPulse);

      dx = sway * 0.24;
      dy = toastRaise * 0.05 + clampedClap * 0.035;
      torsoRollRad = sway * 0.18;
      torsoPitchRad = -toastRaise * 0.1 + clampedClap * 0.06;

      // High overhead waving toast V on counts 1-2, crisp chest clap on counts 3-4
      leftArmPitch = Math.max(0.4 + toastRaise * 2.35, 1.25 * clampedClap);
      rightArmPitch = Math.max(0.4 + toastRaise * 2.35, 1.25 * clampedClap);
      leftArmRoll = toastRaise * (0.52 - handWave * 0.32) - clampedClap * 0.34 + 0.14;
      rightArmRoll = toastRaise * (0.52 + handWave * 0.32) - clampedClap * 0.34 + 0.14;
      leftElbowBend = 0.25 + clampedClap * 1.15;
      rightElbowBend = 0.25 + clampedClap * 1.15;
      leftForearmInward = clampedClap * 0.72;
      rightForearmInward = clampedClap * 0.72;

      leftLegPitch = sway * 0.24;
      rightLegPitch = -sway * 0.24;
      leftLegRoll = Math.max(0, -sway) * 0.22;
      rightLegRoll = Math.max(0, sway) * 0.22;
      leftKneeBend = Math.max(0, sway) * 0.45 + 0.1;
      rightKneeBend = Math.max(0, -sway) * 0.45 + 0.1;
      weightBalance = clampFinite(sway * 0.95, -1, 1);
      break;
    }

    case "pivot_turn": {
      // Counts 1-2: step onto front foot & pivot 180 deg; Counts 3-4: repeat to 360 deg
      const half = Math.floor(phraseBeat / 2); // 0 or 1
      const localT = (phraseBeat % 2) / 2; // [0, 1)
      const turnEase = smoothstep(localT);
      yawRad = (half + turnEase) * Math.PI;
      dz = Math.sin(localT * Math.PI) * 0.3 * (half === 0 ? 1 : -1);
      dy = Math.sin(localT * Math.PI) * 0.06;
      torsoRollRad = Math.sin(phaseRad) * 0.1;
      torsoPitchRad = -0.06;

      const swing = Math.sin(phraseBeat * Math.PI);
      leftArmPitch = 2.4 + swing * 0.25;
      rightArmPitch = 0.95 - swing * 0.35;
      leftArmRoll = 0.55;
      rightArmRoll = 1.18;
      leftElbowBend = 0.22;
      rightElbowBend = 0.32;
      leftLegPitch = swing * 0.56;
      rightLegPitch = -swing * 0.56;
      leftLegRoll = 0.14;
      rightLegRoll = 0.14;
      leftKneeBend = Math.max(0, swing) * 0.55 + 0.12;
      rightKneeBend = Math.max(0, -swing) * 0.55 + 0.12;
      weightBalance = half === 0 ? 0.85 : -0.85;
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
  }

  return {
    dx: clampFinite(dx, -1.5, 1.5),
    dy: clampFinite(dy, 0, 1.0),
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
    leftLegRoll: clampFinite(leftLegRoll, -0.5, 1.0),
    rightLegRoll: clampFinite(rightLegRoll, -0.5, 1.0),
    leftKneeBend: clampFinite(leftKneeBend, 0, 1.4),
    rightKneeBend: clampFinite(rightKneeBend, 0, 1.4),
    weightBalance: clampFinite(weightBalance, -1, 1),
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
