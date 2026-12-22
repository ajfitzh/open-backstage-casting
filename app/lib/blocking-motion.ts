// app/lib/blocking-motion.ts
// Pure helpers for Task 2: smooth ease-in-out cross interpolation,
// automatic walk/idle cycle switching, auto-facing rotation, and
// default brisk stage walk duration estimation (~4.5 ft/sec).

export const DEFAULT_STAGE_WALK_SPEED_FT_PER_SEC = 4.5;
export const WALK_DISTANCE_THRESHOLD_FT = 0.2;
export const MIN_WALK_DURATION_SEC = 0.6;

/** Smooth cubic ease-in-out curve (0..1 -> 0..1). */
export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

/** Distance in feet between two normalized (0..100) stage coordinates. */
export function stageDistanceFeet(
  from: { x: number; y: number },
  to: { x: number; y: number },
  stageConfig: { widthFt: number; depthFt: number }
): number {
  const dxFt = ((to.x - from.x) / 100) * (stageConfig.widthFt > 0 ? stageConfig.widthFt : 30);
  const dyFt = ((to.y - from.y) / 100) * (stageConfig.depthFt > 0 ? stageConfig.depthFt : 20);
  return Math.hypot(dxFt, dyFt);
}

/**
 * Default duration estimate when a beat has no explicit `durationSec`:
 * `distanceFt / 4.5` (~4.5 ft/sec brisk stage walk), clamped to a sensible minimum.
 */
export function estimateWalkDurationSec(
  distanceFt: number,
  walkSpeedFtPerSec = DEFAULT_STAGE_WALK_SPEED_FT_PER_SEC,
  minSec = MIN_WALK_DURATION_SEC
): number {
  if (!Number.isFinite(distanceFt) || distanceFt <= 0) return minSec;
  return Math.max(minSec, distanceFt / walkSpeedFtPerSec);
}

/** Shortest signed angle delta in degrees (-180..180]. */
export function shortestAngleDeltaDeg(fromDeg: number, toDeg: number): number {
  let delta = ((toDeg - fromDeg + 180) % 360) - 180;
  if (delta < -180) delta += 360;
  return delta;
}

/** Interpolates between two angles along the shortest arc. */
export function interpolateAngleDeg(fromDeg: number, toDeg: number, t: number): number {
  const c = Math.max(0, Math.min(1, t));
  const raw = fromDeg + shortestAngleDeltaDeg(fromDeg, toDeg) * c;
  return ((raw % 360) + 360) % 360;
}

/** Heading in degrees (0 = downstage/+Y, 90 = stage right/+X) for a movement vector. */
export function computeMovementHeadingDeg(
  from: { x: number; y: number },
  to: { x: number; y: number }
): number {
  const rad = Math.atan2(to.x - from.x, to.y - from.y);
  return ((rad * 180) / Math.PI + 360) % 360;
}

export interface CrossMotionFrame {
  x: number;
  y: number;
  facingDeg: number;
  distanceMovedFt: number;
  isWalking: boolean;
  autoMoveId: "walk" | "idle";
}

/**
 * Evaluates a continuous cross frame between Beat N (`from`) and Beat N+1 (`to`)
 * at normalized progress `rawT` (0..1).
 */
export function computeCrossMotionFrame(params: {
  from: { x: number; y: number; facingDeg?: number };
  to: { x: number; y: number; facingDeg?: number };
  rawT: number;
  stageConfig: { widthFt: number; depthFt: number };
}): CrossMotionFrame {
  const { from, to, rawT, stageConfig } = params;
  const clampedT = Math.max(0, Math.min(1, rawT));
  const easedT = easeInOutCubic(clampedT);
  const distanceMovedFt = stageDistanceFeet(from, to, stageConfig);
  const shouldWalk = distanceMovedFt > WALK_DISTANCE_THRESHOLD_FT;
  const isWalking = shouldWalk && clampedT > 0.01 && clampedT < 0.98;

  const fromFacing = from.facingDeg ?? 0;
  const toFacing = to.facingDeg ?? fromFacing;

  let facingDeg = interpolateAngleDeg(fromFacing, toFacing, easedT);
  if (shouldWalk) {
    const travelHeading = computeMovementHeadingDeg(from, to);
    if (clampedT < 0.15) {
      facingDeg = interpolateAngleDeg(fromFacing, travelHeading, clampedT / 0.15);
    } else if (clampedT <= 0.85) {
      facingDeg = travelHeading;
    } else {
      facingDeg = interpolateAngleDeg(travelHeading, toFacing, (clampedT - 0.85) / 0.15);
    }
  }

  return {
    x: from.x + (to.x - from.x) * easedT,
    y: from.y + (to.y - from.y) * easedT,
    facingDeg,
    distanceMovedFt,
    isWalking,
    autoMoveId: isWalking ? "walk" : "idle",
  };
}
