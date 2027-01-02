import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  SAMPLE_NEWSIES_SET_TRACK,
  applyBeatSetPieceStates,
  compileSetTrackImport,
  computeCalibrationScale,
  computeStairDimensionsFt,
  feetCenterToNormalized,
  getSetPieceWingAnchorPercent,
  interpolateDirectionalRotationDeg,
  interpolateSetPieces,
  normalizedToFeetCenter,
} from "../../app/lib/set-piece-track.ts";

test("computeStairDimensionsFt uses standard 11\" tread, 7.5\" rise, and 3.5' width", () => {
  const stairs8 = computeStairDimensionsFt(8);
  assert.equal(stairs8.widthFt, 3.5);
  assert.ok(Math.abs(stairs8.depthFt - 7.333) < 0.01);
  assert.equal(stairs8.heightFt, 5);

  // Invalid / zero tread count falls back to default 8 treads
  assert.deepEqual(computeStairDimensionsFt(0), stairs8);
  assert.deepEqual(computeStairDimensionsFt(Number.NaN), stairs8);
});

test("feetCenterToNormalized matches BlockingStage2D orientation (SL=-X, SR=+X, plaster=0, +Y=upstage)", () => {
  const frame = { widthFt: 40, depthFt: 24 };
  assert.deepEqual(feetCenterToNormalized({ x: 0, y: 0 }, frame), { x: 50, y: 100 });
  assert.deepEqual(feetCenterToNormalized({ x: -20, y: 24 }, frame), { x: 0, y: 0 });
  assert.deepEqual(feetCenterToNormalized({ x: 20, y: 12 }, frame), { x: 100, y: 50 });

  const roundTrip = normalizedToFeetCenter(
    feetCenterToNormalized({ x: -8, y: 14 }, frame),
    frame
  );
  assert.deepEqual(roundTrip, { x: -8, y: 14 });

  // Zero/negative dimensions and custom calibrationScale fallback cleanly
  const scaled = feetCenterToNormalized({ x: 10, y: 6 }, { widthFt: 0, depthFt: 0, calibrationScale: 2 });
  assert.deepEqual(scaled, { x: 100, y: 50 });
  const invScaled = normalizedToFeetCenter(scaled, { widthFt: 0, depthFt: 0, calibrationScale: 2 });
  assert.deepEqual(invScaled, { x: 10, y: 6 });
});

test("getSetPieceWingAnchorPercent places SR/SL/UR/UL anchors outside [0, 100]", () => {
  const sr = getSetPieceWingAnchorPercent("offstage_sr", 40, 3);
  const sl = getSetPieceWingAnchorPercent("offstage_sl", 40, 3);
  const ur = getSetPieceWingAnchorPercent("offstage_ur", 40, 3);
  const ul = getSetPieceWingAnchorPercent("offstage_ul", 40, 3);
  assert.ok(sr.x > 100 && ur.x > 100);
  assert.ok(sl.x < 0 && ul.x < 0);
  assert.ok(ur.y < sr.y);
  assert.ok(ul.y < sl.y);
});

test("interpolateDirectionalRotationDeg honors explicit CW, CCW, signed delta, and shortest arc", () => {
  // 0° -> 135° CW passes through 67.5°
  assert.equal(
    interpolateDirectionalRotationDeg(0, 135, 0.5, { rotateDeltaDeg: 135, direction: "cw" }),
    67.5
  );
  assert.equal(
    interpolateDirectionalRotationDeg(0, 135, 1, { rotateDeltaDeg: 135, direction: "cw" }),
    135
  );

  // 0° -> 135° via 225° CCW passes through 247.5° (NOT 67.5°!)
  assert.equal(
    interpolateDirectionalRotationDeg(0, 135, 0.5, { rotateDeltaDeg: 225, direction: "ccw" }),
    247.5
  );
  assert.equal(
    interpolateDirectionalRotationDeg(0, 135, 1, { rotateDeltaDeg: 225, direction: "ccw" }),
    135
  );

  // Signed rotateDeltaDeg without direction
  assert.equal(
    interpolateDirectionalRotationDeg(10, 10, 0.5, { rotateDeltaDeg: -90 }),
    325
  );

  // Direction-only CW and CCW without explicit rotateDeltaDeg
  assert.equal(
    interpolateDirectionalRotationDeg(0, 135, 0.5, { direction: "cw" }),
    67.5
  );
  assert.equal(
    interpolateDirectionalRotationDeg(0, 135, 0.5, { direction: "ccw" }),
    247.5
  );

  // No transition -> shortest arc across 0/360
  assert.equal(interpolateDirectionalRotationDeg(350, 10, 0.5), 0);
});

test("compileSetTrackImport handles calibration modes, normalized space, stair defaults, and offstage staging", () => {
  const compiled = compileSetTrackImport(SAMPLE_NEWSIES_SET_TRACK);
  assert.equal(compiled.scaleFactor, 1);
  assert.equal(compiled.pieceCount, 4);
  assert.equal(compiled.scenes.length, 1);

  const press = compiled.scenes[0].setPieces.find((p) => p.id === "press");
  assert.ok(press);
  assert.equal(press.visibility, "offstage_sr");
  assert.ok(press.x > 100, `Expected offstage_sr x > 100, got ${press.x}`);

  const stairs = compiled.scenes[0].setPieces.find((p) => p.id === "stairs-main");
  assert.ok(stairs);
  assert.equal(stairs.widthFt, 3.5);
  assert.ok(Math.abs((stairs.depthFt ?? 0) - 7.333) < 0.01);

  // Proscenium width calibration
  const prosceniumScaled = compileSetTrackImport({
    ...SAMPLE_NEWSIES_SET_TRACK,
    calibration: {
      mode: "proscenium_width",
      referenceValueFt: 60,
      label: "Proscenium = 60 ft",
    },
  });
  assert.equal(prosceniumScaled.scaleFactor, 1.5);
  assert.equal(prosceniumScaled.stageConfig.referenceUnitLabel, "Proscenium = 60 ft");

  // Reference piece calibration (widthFt & depthFt & missing piece fallback)
  const scaled = compileSetTrackImport({
    ...SAMPLE_NEWSIES_SET_TRACK,
    calibration: {
      mode: "reference_piece",
      referencePieceId: "stairs-main",
      referenceDimension: "widthFt",
      referenceValueFt: 7,
    },
  });
  assert.equal(scaled.scaleFactor, 2);
  assert.equal(scaled.scenes[0].setPieces.find((p) => p.id === "set-a")?.widthFt, 16);

  assert.equal(
    computeCalibrationScale({
      ...SAMPLE_NEWSIES_SET_TRACK,
      calibration: {
        mode: "reference_piece",
        referencePieceId: "stairs-main",
        referenceDimension: "depthFt",
        referenceValueFt: 14.666,
      },
    }),
    2
  );
  assert.equal(
    computeCalibrationScale({
      ...SAMPLE_NEWSIES_SET_TRACK,
      calibration: {
        mode: "reference_piece",
        referencePieceId: "missing-piece",
        referenceDimension: "widthFt",
        referenceValueFt: 7,
      },
    }),
    1
  );

  // Normalized coordSpace pass-through + unknown pieceId skipped + null attachedToId cleared
  const norm = compileSetTrackImport({
    coordSpace: "normalized",
    pieces: [{ id: "w1", label: "Wagon", shape: "rect", widthFt: 6, depthFt: 4 }],
    scenes: [
      {
        sceneId: 1,
        transforms: [
          { pieceId: "w1", x: 42, y: 55, rotationDeg: 90, visibility: "onstage", attachedToId: null },
          { pieceId: "unknown", x: 0, y: 0, rotationDeg: 0, visibility: "onstage" },
        ],
        beats: [
          {
            beatId: "b1",
            transforms: [
              {
                pieceId: "w1",
                x: 60,
                y: 55,
                rotationDeg: 180,
                visibility: "offstage_sr",
                attachedToId: null,
                transition: { rotateDeltaDeg: 90, direction: "cw", durationSec: 2 },
              },
            ],
          },
        ],
      },
    ],
  });
  assert.equal(norm.scenes[0].setPieces.length, 1);
  assert.equal(norm.scenes[0].setPieces[0].x, 42);
  assert.equal(norm.scenes[0].setPieces[0].attachedToId, undefined);
  assert.equal(norm.scenes[0].beatOverrides[0].setPieceStates.w1.visibility, "offstage_sr");
});

test("applyBeatSetPieceStates and interpolateSetPieces handle overrides, entering/exiting pieces, and attached children", () => {
  const compiled = compileSetTrackImport(SAMPLE_NEWSIES_SET_TRACK);
  const basePieces = compiled.scenes[0].setPieces;
  const unchanged = applyBeatSetPieceStates(basePieces, null);
  assert.equal(unchanged.length, basePieces.length);

  const detached = applyBeatSetPieceStates(basePieces, {
    "stairs-main": { attachedToId: null, x: 10, y: 20, rotation: 45, visibility: "offstage_sl" },
  });
  assert.equal(detached.find((p) => p.id === "stairs-main")?.attachedToId, undefined);

  const beat2Overrides = compiled.scenes[0].beatOverrides[0].setPieceStates;
  const beat2Pieces = applyBeatSetPieceStates(basePieces, beat2Overrides);
  const mid = interpolateSetPieces(basePieces, beat2Pieces, 0.5, { useEasing: false });
  assert.equal(mid.find((p) => p.id === "set-a")?.rotation, 67.5);
  assert.equal(mid.find((p) => p.id === "set-b")?.rotation, 247.5);
  assert.equal(mid.find((p) => p.id === "stairs-main")?.rotation, 67.5);

  // Piece entering from wing (only in `to`) and piece exiting to wing (only in `from`)
  const enteringExiting = interpolateSetPieces(
    [{ id: "old", label: "Old", shape: "rect", x: 50, y: 50, w: 10, h: 10, rotation: 0 }],
    [{ id: "new", label: "New", shape: "wedge", x: 50, y: 50, w: 10, h: 10, rotation: 90, visibility: "onstage" }],
    0.5,
    { stageConfig: { widthFt: 40, depthFt: 24, wingPortalsPerSide: 3 }, useEasing: true }
  );
  assert.equal(enteringExiting.length, 2);
  assert.ok(enteringExiting.find((p) => p.id === "old")!.x > 50);
  assert.ok(enteringExiting.find((p) => p.id === "new")!.x > 50);
});

test("blocking-repo preserves offstage [-60, 160] clamps and new set-piece fields", () => {
  const repoPath = path.resolve(process.cwd(), "app/lib/db/blocking-repo.ts");
  const source = fs.readFileSync(repoPath, "utf8");
  assert.match(source, /clamp\(Number\(p\.x \?\? 50\), -60, 160\)/);
  assert.match(source, /clamp\(Number\(p\.y \?\? 30\), -60, 160\)/);
  assert.match(source, /sanitizeSetPieceTransition/);
  assert.match(source, /setPieceStates/);
});
