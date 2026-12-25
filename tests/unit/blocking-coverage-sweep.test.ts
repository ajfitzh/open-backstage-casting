import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_STAGE_WALK_SPEED_FT_PER_SEC,
  MIN_WALK_DURATION_SEC,
  computeCrossMotionFrame,
  computeMovementHeadingDeg,
  easeInOutCubic,
  estimateWalkDurationSec,
  interpolateAngleDeg,
  shortestAngleDeltaDeg,
  stageDistanceFeet,
} from "../../app/lib/blocking-motion";

import {
  cameraDistanceIsClose,
  clampPoseToOrbitDistance,
} from "../../app/[tenant]/(main)/production/[id]/blocking/pov-camera-math";

test("blocking-motion: covers distance, duration, angle, heading, and cross motion branches", () => {
  assert.equal(easeInOutCubic(-1), 0);
  assert.equal(easeInOutCubic(2), 1);
  assert.ok(easeInOutCubic(0.25) < 0.5);
  assert.ok(easeInOutCubic(0.75) > 0.5);

  // Fallback width/depth when <= 0
  const d = stageDistanceFeet({ x: 0, y: 0 }, { x: 100, y: 0 }, { widthFt: 0, depthFt: 0 });
  assert.equal(d, 30);

  // Duration estimation edge cases
  assert.equal(estimateWalkDurationSec(0), MIN_WALK_DURATION_SEC);
  assert.equal(estimateWalkDurationSec(Number.NaN), MIN_WALK_DURATION_SEC);
  assert.equal(estimateWalkDurationSec(-5), MIN_WALK_DURATION_SEC);
  assert.ok(estimateWalkDurationSec(9, DEFAULT_STAGE_WALK_SPEED_FT_PER_SEC) >= 2);

  // Angle helpers
  assert.equal(shortestAngleDeltaDeg(350, 10), 20);
  assert.equal(shortestAngleDeltaDeg(10, 350), -20);
  assert.equal(interpolateAngleDeg(350, 10, 0.5), 0);
  assert.equal(interpolateAngleDeg(0, 90, -1), 0);
  assert.equal(interpolateAngleDeg(0, 90, 2), 90);

  // Heading
  assert.equal(computeMovementHeadingDeg({ x: 0, y: 0 }, { x: 10, y: 0 }), 90);
  assert.equal(computeMovementHeadingDeg({ x: 0, y: 0 }, { x: 0, y: 10 }), 0);

  // Cross motion: stationary (no walk)
  const still = computeCrossMotionFrame({
    from: { x: 50, y: 50 },
    to: { x: 50, y: 50 },
    rawT: 0.5,
    stageConfig: { widthFt: 30, depthFt: 20 },
  });
  assert.equal(still.isWalking, false);
  assert.equal(still.autoMoveId, "idle");

  // Cross motion: walking in all three phases (<0.15, mid, >0.85)
  const stageConfig = { widthFt: 30, depthFt: 20 };
  const early = computeCrossMotionFrame({
    from: { x: 10, y: 10, facingDeg: 0 },
    to: { x: 90, y: 10, facingDeg: 180 },
    rawT: 0.05,
    stageConfig,
  });
  assert.equal(early.isWalking, true);
  assert.equal(early.autoMoveId, "walk");

  const mid = computeCrossMotionFrame({
    from: { x: 10, y: 10, facingDeg: 0 },
    to: { x: 90, y: 10, facingDeg: 180 },
    rawT: 0.5,
    stageConfig,
  });
  assert.equal(mid.isWalking, true);
  assert.equal(mid.facingDeg, 90);

  const late = computeCrossMotionFrame({
    from: { x: 10, y: 10, facingDeg: 0 },
    to: { x: 90, y: 10, facingDeg: 180 },
    rawT: 0.9,
    stageConfig,
  });
  assert.equal(late.isWalking, true);
  assert.ok(late.facingDeg > 90 && late.facingDeg <= 180);

  const done = computeCrossMotionFrame({
    from: { x: 10, y: 10, facingDeg: 0 },
    to: { x: 90, y: 10, facingDeg: 180 },
    rawT: 1,
    stageConfig,
  });
  assert.equal(done.isWalking, false);
  assert.equal(done.autoMoveId, "idle");
});

test("pov-camera-math: covers clampPoseToOrbitDistance and cameraDistanceIsClose", () => {
  // Already within range
  const inRange = clampPoseToOrbitDistance(
    { position: [0, 0, 10], target: [0, 0, 0], fov: 50 },
    5,
    20
  );
  assert.deepEqual(inRange.position, [0, 0, 10]);

  // Zero / non-finite distance returns original pose
  const zeroPose = { position: [0, 0, 0] as [number, number, number], target: [0, 0, 0] as [number, number, number], fov: 50 };
  assert.equal(clampPoseToOrbitDistance(zeroPose, 5, 20), zeroPose);

  // Too close -> pushed out
  const tooClose = clampPoseToOrbitDistance(
    { position: [0, 0, 2], target: [0, 0, 0], fov: 50 },
    5,
    20
  );
  assert.deepEqual(tooClose.position, [0, 0, 5]);

  // Too far -> pulled in
  const tooFar = clampPoseToOrbitDistance(
    { position: [0, 0, 30], target: [0, 0, 0], fov: 50 },
    5,
    20
  );
  assert.deepEqual(tooFar.position, [0, 0, 20]);

  // Hysteresis branches
  assert.equal(cameraDistanceIsClose(Number.NaN, true), true);
  assert.equal(cameraDistanceIsClose(Number.NaN, false), false);
  assert.equal(cameraDistanceIsClose(13, true), true);
  assert.equal(cameraDistanceIsClose(15, true), false);
  assert.equal(cameraDistanceIsClose(11, false), true);
  assert.equal(cameraDistanceIsClose(12, false), false);
});
