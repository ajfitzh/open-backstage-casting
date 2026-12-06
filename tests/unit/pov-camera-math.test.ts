import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ACTOR_POV_FOV_DEG,
  DEFAULT_EYE_HEIGHT_RATIO,
  DEFAULT_ORBIT_FOV_DEG,
  MAX_EYE_HEIGHT_METERS,
  MIN_EYE_HEIGHT_METERS,
  POV_SEAT_PRESETS,
  computeActorEyeHeightMeters,
  computeActorPovCameraPose,
  computeFacingForwardVector,
  computeOrbitPresetPose,
  computeSeatPovCameraPose,
  easeCameraTransitionT,
  formatEyeHeightFeetInches,
  interpolateCameraPose,
  isCameraPoseSettled,
  parsePovTargetValue,
  resolvePovCameraPose,
  serializePovTargetValue,
} from "../../app/[tenant]/(main)/production/[id]/blocking/pov-camera-math.ts";
import {
  DEFAULT_HEIGHT_INCHES,
  INCHES_TO_METERS,
  STAGE_DIMENSION_PRESETS,
  getStageArchitectureMeters,
} from "../../app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts";
import type { StageActorMarker } from "../../app/[tenant]/(main)/production/[id]/blocking/blocking-types.ts";

const defaultArch = getStageArchitectureMeters(STAGE_DIMENSION_PRESETS[0]);

function makeActorMarker(overrides: Partial<StageActorMarker> = {}): StageActorMarker {
  return {
    personId: "42",
    name: "Jane Doe",
    roleName: "Kate Hardcastle",
    initials: "JD",
    shortLabel: "Jane D.",
    color: "#3b82f6",
    position: { x: 0.5, z: 0.5 },
    previousPosition: null,
    facingDeg: 0,
    opacity: 1,
    isSelected: false,
    isHighlighted: false,
    heightInches: 66,
    buildType: "average",
    dimensions: {
      heightMeters: 1.676,
      shoulderWidthMeters: 0.42,
      depthMeters: 0.24,
    },
    ...overrides,
  };
}

describe("POV camera eye-height and facing vector math", () => {
  it("computes eye height at ~93% stature with optional offset and safe clamping", () => {
    const standardEye = computeActorEyeHeightMeters(1.8);
    assert.equal(standardEye, Math.round(1.8 * DEFAULT_EYE_HEIGHT_RATIO * 1000) / 1000);

    // Sitting / kneeling negative offset
    const seatedEye = computeActorEyeHeightMeters(1.8, -0.45);
    assert.ok(seatedEye < standardEye);
    assert.ok(Math.abs(seatedEye - (1.8 * DEFAULT_EYE_HEIGHT_RATIO - 0.45)) < 0.002);

    // Clamping at lower and upper bounds
    assert.equal(computeActorEyeHeightMeters(0.4), MIN_EYE_HEIGHT_METERS);
    assert.equal(computeActorEyeHeightMeters(3.5), MAX_EYE_HEIGHT_METERS);

    // Invalid / non-finite fallback to default actor height
    const expectedDefault =
      Math.round(DEFAULT_HEIGHT_INCHES * INCHES_TO_METERS * DEFAULT_EYE_HEIGHT_RATIO * 1000) /
      1000;
    assert.equal(computeActorEyeHeightMeters(Number.NaN), expectedDefault);
    assert.equal(computeActorEyeHeightMeters(-2), expectedDefault);
    assert.equal(computeActorEyeHeightMeters(0, Number.NaN), expectedDefault);
  });

  it("formats eye height meters into readable feet and inches", () => {
    assert.equal(formatEyeHeightFeetInches(1.524), `5'0"`);
    assert.equal(formatEyeHeightFeetInches(1.676), `5'6"`);
  });

  it("computes horizontal unit forward vectors matching stage facing conventions", () => {
    // 0 deg -> downstage (+Z)
    assert.deepEqual(computeFacingForwardVector(0), [0, 0, 1]);
    // 90 deg -> stage left (-X)
    assert.deepEqual(computeFacingForwardVector(90), [-1, 0, 0]);
    // 180 deg -> upstage (-Z)
    assert.deepEqual(computeFacingForwardVector(180), [0, 0, -1]);
    // 270 deg -> stage right (+X)
    assert.deepEqual(computeFacingForwardVector(270), [1, 0, 0]);

    // 45 deg -> downstage + stage left
    const [fx, fy, fz] = computeFacingForwardVector(45);
    assert.equal(fy, 0);
    assert.ok(fx < 0 && fz > 0);
    assert.ok(Math.abs(Math.hypot(fx, fz) - 1) < 0.002);

    // Negative / wrapped angles normalize identically
    assert.deepEqual(computeFacingForwardVector(-90), computeFacingForwardVector(270));
    assert.deepEqual(computeFacingForwardVector(720), [0, 0, 1]);
  });
});

describe("Actor POV, Auditorium Seat POV, and Orbit preset poses", () => {
  it("computes first-person actor POV position and lookAt target along facing heading", () => {
    const pose = computeActorPovCameraPose(
      {
        position: { x: 0.5, z: 0.5 }, // Center stage: x=0, z=-depth/2
        facingDeg: 0, // Facing downstage (+Z)
        heightMeters: 1.7,
        forwardOffsetMeters: 0.15,
        lookDistanceMeters: 6.0,
        pitchOffsetMeters: -0.1,
      },
      defaultArch
    );

    const expectedEyeY = computeActorEyeHeightMeters(1.7);
    const centerZ = -defaultArch.depthMeters / 2;

    assert.equal(pose.fov, ACTOR_POV_FOV_DEG);
    assert.equal(pose.position[0], 0);
    assert.equal(pose.position[1], expectedEyeY);
    assert.ok(Math.abs(pose.position[2] - (centerZ + 0.15)) < 0.002);

    assert.equal(pose.target[0], 0);
    assert.ok(Math.abs(pose.target[1] - (expectedEyeY - 0.1)) < 0.002);
    assert.ok(Math.abs(pose.target[2] - (centerZ + 6.15)) < 0.002);
    assert.ok(pose.target[2] > pose.position[2], "Downstage facing looks toward +Z");
  });

  it("rotates actor POV target toward stage left at 90 deg and upstage at 180 deg", () => {
    const slPose = computeActorPovCameraPose(
      { position: { x: 0.5, z: 0.5 }, facingDeg: 90, heightMeters: 1.65 },
      defaultArch
    );
    assert.ok(slPose.target[0] < slPose.position[0]);
    assert.equal(slPose.target[2], slPose.position[2]);

    const usPose = computeActorPovCameraPose(
      { position: { x: 0.5, z: 0.5 }, facingDeg: 180, heightMeters: 1.65 },
      defaultArch
    );
    assert.equal(usPose.target[0], usPose.position[0]);
    assert.ok(usPose.target[2] < usPose.position[2]);
  });

  it("computes finite, geometrically distinct seat POV poses for all auditorium presets", () => {
    assert.ok(POV_SEAT_PRESETS.length >= 6);
    for (const preset of POV_SEAT_PRESETS) {
      const pose = computeSeatPovCameraPose(preset.id, defaultArch);
      for (const coord of [...pose.position, ...pose.target, pose.fov]) {
        assert.ok(Number.isFinite(coord), `Expected finite coord for ${preset.id}`);
      }
      assert.ok(pose.position[2] > 0, `${preset.id} should sit in the house (+Z)`);
      assert.ok(pose.target[2] < 0, `${preset.id} should look onto the stage (-Z)`);
    }

    const frontRow = computeSeatPovCameraPose("front-row-center", defaultArch);
    const houseCenter = computeSeatPovCameraPose("house-center", defaultArch);
    const houseLeft = computeSeatPovCameraPose("house-left", defaultArch);
    const houseRight = computeSeatPovCameraPose("house-right", defaultArch);
    const balcony = computeSeatPovCameraPose("balcony-center", defaultArch);
    const booth = computeSeatPovCameraPose("tech-booth", defaultArch);

    // Front row is closer to stage than house center, balcony is higher than house center
    assert.ok(frontRow.position[2] < houseCenter.position[2]);
    assert.ok(balcony.position[1] > houseCenter.position[1]);
    assert.ok(booth.position[2] > houseCenter.position[2]);

    // House Left and House Right are symmetric across center line (x = 0)
    assert.equal(houseLeft.position[0], -houseRight.position[0]);
    assert.equal(houseLeft.position[1], houseRight.position[1]);
    assert.equal(houseLeft.position[2], houseRight.position[2]);
  });

  it("computes default orbit/director poses with standard 45 deg FOV", () => {
    const presets = [
      "house-center",
      "balcony",
      "directors-table",
      "stage-left-wing",
      "top-down",
    ] as const;

    for (const preset of presets) {
      const pose = computeOrbitPresetPose(preset, defaultArch);
      assert.equal(pose.fov, DEFAULT_ORBIT_FOV_DEG);
      assert.ok(pose.position.every(Number.isFinite));
      assert.ok(pose.target.every(Number.isFinite));
    }
  });
});

describe("Camera transition interpolation and POV target resolution", () => {
  it("eases and interpolates camera poses cleanly across [0, 1] and checks settlement", () => {
    assert.equal(easeCameraTransitionT(-0.5), 0);
    assert.equal(easeCameraTransitionT(0), 0);
    assert.equal(easeCameraTransitionT(0.5), 0.5);
    assert.equal(easeCameraTransitionT(1), 1);
    assert.equal(easeCameraTransitionT(2), 1);

    const orbitPose = computeOrbitPresetPose("house-center", defaultArch);
    const actorPose = computeActorPovCameraPose(
      { position: { x: 0.6, z: 0.4 }, facingDeg: 270, heightMeters: 1.75 },
      defaultArch
    );

    const start = interpolateCameraPose(orbitPose, actorPose, 0);
    assert.deepEqual(start, orbitPose);

    const end = interpolateCameraPose(orbitPose, actorPose, 1);
    assert.deepEqual(end, actorPose);

    const mid = interpolateCameraPose(orbitPose, actorPose, 0.5);
    assert.ok(mid.fov > orbitPose.fov && mid.fov < actorPose.fov);
    assert.equal(isCameraPoseSettled(mid, actorPose), false);
    assert.equal(isCameraPoseSettled(end, actorPose), true);
  });

  it("resolves POV disabled, on-stage actor POV, offstage fallback, and seat POV", () => {
    const kate = makeActorMarker({ personId: "42", roleName: "Kate", name: "Jane Doe" });

    // Disabled -> restores orbit preset cleanly
    const orbitResolved = resolvePovCameraPose({
      povEnabled: false,
      povTarget: { kind: "actor", personId: "42" },
      orbitPreset: "directors-table",
      actors: [kate],
      arch: defaultArch,
    });
    assert.equal(orbitResolved.isPovActive, false);
    assert.equal(orbitResolved.activeActorId, null);
    assert.equal(orbitResolved.isActorOffstageFallback, false);
    assert.deepEqual(
      orbitResolved.pose,
      computeOrbitPresetPose("directors-table", defaultArch)
    );

    // Enabled targeting on-stage actor -> actor POV
    const actorResolved = resolvePovCameraPose({
      povEnabled: true,
      povTarget: { kind: "actor", personId: "42" },
      orbitPreset: "house-center",
      actors: [kate],
      arch: defaultArch,
    });
    assert.equal(actorResolved.isPovActive, true);
    assert.equal(actorResolved.activeActorId, "42");
    assert.equal(actorResolved.isActorOffstageFallback, false);
    assert.equal(actorResolved.pose.fov, ACTOR_POV_FOV_DEG);
    assert.ok(actorResolved.eyeHeightMeters !== null && actorResolved.eyeHeightMeters > 1.4);

    // Enabled targeting offstage actor -> safe fallback to house-center seat POV
    const offstageResolved = resolvePovCameraPose({
      povEnabled: true,
      povTarget: { kind: "actor", personId: "999" },
      orbitPreset: "house-center",
      actors: [kate],
      arch: defaultArch,
    });
    assert.equal(offstageResolved.isPovActive, true);
    assert.equal(offstageResolved.activeActorId, null);
    assert.equal(offstageResolved.isActorOffstageFallback, true);
    assert.deepEqual(
      offstageResolved.pose,
      computeSeatPovCameraPose("house-center", defaultArch)
    );

    // Enabled targeting auditorium seat -> seat POV
    const seatResolved = resolvePovCameraPose({
      povEnabled: true,
      povTarget: { kind: "seat", seatId: "front-row-center" },
      orbitPreset: "house-center",
      actors: [kate],
      arch: defaultArch,
    });
    assert.equal(seatResolved.isPovActive, true);
    assert.equal(seatResolved.activeActorId, null);
    assert.equal(seatResolved.isActorOffstageFallback, false);
    assert.equal(seatResolved.label, "Front Row Center");
  });

  it("serializes and parses POV target selector values safely", () => {
    assert.equal(
      serializePovTargetValue({ kind: "actor", personId: "42" }),
      "actor:42"
    );
    assert.deepEqual(parsePovTargetValue("actor:42"), {
      kind: "actor",
      personId: "42",
    });

    assert.equal(
      serializePovTargetValue({ kind: "seat", seatId: "balcony-center" }),
      "seat:balcony-center"
    );
    assert.deepEqual(parsePovTargetValue("seat:balcony-center"), {
      kind: "seat",
      seatId: "balcony-center",
    });

    assert.equal(parsePovTargetValue("seat:nonexistent"), null);
    assert.equal(parsePovTargetValue("actor:"), null);
    assert.equal(parsePovTargetValue("invalid"), null);
  });
});
