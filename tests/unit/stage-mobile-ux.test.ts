import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  ORBIT_MAX_DISTANCE_METERS,
  ORBIT_MIN_DISTANCE_METERS,
  POV_SEAT_PRESETS,
  cameraDistanceIsClose,
  clampPoseToOrbitDistance,
  computeActorPovCameraPose,
  computeOrbitPresetPose,
  computeSeatPovCameraPose,
  resolveActorLabelDetail,
} from "../../app/[tenant]/(main)/production/[id]/blocking/pov-camera-math.ts";
import {
  STAGE_DIMENSION_PRESETS,
  getStageArchitectureMeters,
} from "../../app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts";
import type { CameraPresetId } from "../../app/[tenant]/(main)/production/[id]/blocking/blocking-types.ts";

const ORBIT_PRESETS: readonly CameraPresetId[] = [
  "house-center",
  "balcony",
  "directors-table",
  "stage-left-wing",
  "top-down",
];

function poseDistance(pose: { position: number[]; target: number[] }): number {
  return Math.hypot(
    pose.position[0] - pose.target[0],
    pose.position[1] - pose.target[1],
    pose.position[2] - pose.target[2]
  );
}

function readRepo(relativePath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

describe("mobile stage orbit limits", () => {
  it("keeps built-in venue presets and seat sightlines inside the pinch range", () => {
    for (const preset of STAGE_DIMENSION_PRESETS) {
      const arch = getStageArchitectureMeters(preset);
      for (const orbitId of ORBIT_PRESETS) {
        const distance = poseDistance(computeOrbitPresetPose(orbitId, arch));
        assert.ok(
          distance >= ORBIT_MIN_DISTANCE_METERS && distance <= ORBIT_MAX_DISTANCE_METERS,
          `${preset.id} ${orbitId} is ${distance.toFixed(2)}m`
        );
      }
      for (const seat of POV_SEAT_PRESETS) {
        const distance = poseDistance(computeSeatPovCameraPose(seat.id, arch));
        assert.ok(
          distance >= ORBIT_MIN_DISTANCE_METERS && distance <= ORBIT_MAX_DISTANCE_METERS,
          `${preset.id} ${seat.id} is ${distance.toFixed(2)}m`
        );
      }
    }

    const actorDistance = poseDistance(
      computeActorPovCameraPose(
        { position: { x: 0.5, z: 0.5 }, facingDeg: 0, heightMeters: 1.7 },
        getStageArchitectureMeters(STAGE_DIMENSION_PRESETS[0])
      )
    );
    assert.ok(actorDistance >= ORBIT_MIN_DISTANCE_METERS);
    assert.ok(actorDistance <= ORBIT_MAX_DISTANCE_METERS);
  });

  it("clamps an oversized custom pose along the view ray without moving the target", () => {
    const far = {
      position: [0, 40, 80] as [number, number, number],
      target: [0, 1, 0] as [number, number, number],
      fov: 45,
    };
    const clamped = clampPoseToOrbitDistance(far);
    assert.deepEqual(clamped.target, far.target);
    assert.ok(Math.abs(poseDistance(clamped) - ORBIT_MAX_DISTANCE_METERS) < 0.02);

    const near = {
      position: [0, 1.2, 0.4] as [number, number, number],
      target: [0, 1, 0] as [number, number, number],
      fov: 45,
    };
    const pushed = clampPoseToOrbitDistance(near);
    assert.ok(Math.abs(poseDistance(pushed) - ORBIT_MIN_DISTANCE_METERS) < 0.02);

    const legal = computeOrbitPresetPose(
      "house-center",
      getStageArchitectureMeters(STAGE_DIMENSION_PRESETS[0])
    );
    assert.deepEqual(clampPoseToOrbitDistance(legal), legal);
  });
});

describe("actor name tag density", () => {
  it("shows initials until the actor is selected or the camera is close with Labels on", () => {
    assert.equal(
      resolveActorLabelDetail({
        showNames: false,
        cameraIsClose: true,
        isSelected: false,
        isDragging: false,
      }),
      "initials"
    );
    assert.equal(
      resolveActorLabelDetail({
        showNames: true,
        cameraIsClose: false,
        isSelected: false,
        isDragging: false,
      }),
      "initials"
    );
    assert.equal(
      resolveActorLabelDetail({
        showNames: true,
        cameraIsClose: true,
        isSelected: false,
        isDragging: false,
      }),
      "name"
    );
    assert.equal(
      resolveActorLabelDetail({
        showNames: false,
        cameraIsClose: false,
        isSelected: true,
        isDragging: false,
      }),
      "name"
    );
    assert.equal(
      resolveActorLabelDetail({
        showNames: false,
        cameraIsClose: false,
        isSelected: false,
        isDragging: true,
      }),
      "name"
    );
  });

  it("uses hysteresis so tags do not flicker around the zoom threshold", () => {
    assert.equal(cameraDistanceIsClose(11, false), true);
    assert.equal(cameraDistanceIsClose(12, false), false);
    assert.equal(cameraDistanceIsClose(13, true), true);
    assert.equal(cameraDistanceIsClose(14.5, true), false);
    assert.equal(cameraDistanceIsClose(Number.NaN, true), true);
  });
});

describe("mobile stage markup contract", () => {
  it("gives the canvas a tall mobile box, fullscreen toggle, and touch-action only on the canvas", () => {
    const source = readRepo(
      "app/[tenant]/(main)/production/[id]/blocking/BlockingStage3D.tsx"
    );
    assert.match(source, /min-h-\[58vh\]/);
    assert.match(source, /aria-label=\{stageExpanded \? "Exit Fullscreen" : "Expand Stage"\}/);
    assert.match(source, /fixed inset-0 z-50/);
    assert.match(source, /touchAction: "none"/);
    assert.match(source, /data-lighting-readout/);
    assert.match(source, /data-stage-canvas/);
    const readoutAt = source.indexOf("data-lighting-readout");
    const canvasAt = source.indexOf("data-stage-canvas");
    assert.ok(readoutAt > -1 && canvasAt > readoutAt);
    assert.equal(source.includes("maxDistance={maxOrbitDistance}"), false);
  });

  it("wires one-finger orbit and two-finger dolly-pan inside 2.5m to 32m", () => {
    const source = readRepo(
      "app/[tenant]/(main)/production/[id]/blocking/StageControls3D.tsx"
    );
    assert.match(source, /enableZoom/);
    assert.match(source, /enablePan/);
    assert.match(source, /minDistance=\{ORBIT_MIN_DISTANCE_METERS\}/);
    assert.match(source, /maxDistance=\{ORBIT_MAX_DISTANCE_METERS\}/);
    assert.match(source, /ONE: THREE\.TOUCH\.ROTATE/);
    assert.match(source, /TWO: THREE\.TOUCH\.DOLLY_PAN/);
    assert.match(source, /effectiveOrbitEnabled = orbitEnabled && !isPovActive/);
  });

  it("hides the production header and crew intercom while the stage is expanded", () => {
    const css = readRepo("app/globals.css");
    const header = readRepo("app/components/globalappheader/client.tsx");
    const intercom = readRepo("app/components/intercom/IntercomMiniBar.tsx");
    const layout = readRepo("app/[tenant]/(main)/layout.tsx");
    assert.match(header, /data-production-header/);
    assert.match(intercom, /data-crew-intercom/);
    assert.match(layout, /data-app-scroll-root/);
    assert.match(
      css,
      /html\[data-stage-expanded="true"\] \[data-production-header\][\s\S]*display:\s*none !important/
    );
    assert.match(css, /\[data-crew-intercom\]/);
    assert.match(css, /\[data-stage-canvas\] canvas \{\s*touch-action: none !important;/);
  });
});
