import test from "node:test";
import assert from "node:assert/strict";
import {
  SAMPLE_NEWSIES_SET_TRACK,
  applyBeatSetPieceStates,
  compileSetTrackImport,
  computeStairDimensionsFt,
  feetCenterToNormalized,
  interpolateDirectionalRotationDeg,
  interpolateSetPieces,
  normalizedToFeetCenter,
} from "../../app/lib/set-piece-track.ts";
import { normalizeBlockingData } from "../../app/lib/db/blocking-repo.ts";

test("computeStairDimensionsFt uses standard 11\" tread, 7.5\" rise, and 3.5' width", () => {
  const stairs8 = computeStairDimensionsFt(8);
  assert.equal(stairs8.widthFt, 3.5);
  assert.ok(Math.abs(stairs8.depthFt - 7.333) < 0.01);
  assert.equal(stairs8.heightFt, 5);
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
});

test("interpolateDirectionalRotationDeg honors explicit 135° CW and 225° CCW spins", () => {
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

  // Direction-only CCW without explicit rotateDeltaDeg still goes CCW
  assert.equal(
    interpolateDirectionalRotationDeg(0, 135, 0.5, { direction: "ccw" }),
    247.5
  );
});

test("compileSetTrackImport handles calibration scaling, stair defaults, offstage staging, and beat overrides", () => {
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

  // Scaling by a 7 ft reference stair doubles all physical dimensions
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
  const scaledSetA = scaled.scenes[0].setPieces.find((p) => p.id === "set-a");
  assert.equal(scaledSetA?.widthFt, 16);
});

test("interpolateSetPieces handles mid-scene beat overrides, CW/CCW spins, and attachedToId children", () => {
  const compiled = compileSetTrackImport(SAMPLE_NEWSIES_SET_TRACK);
  const basePieces = compiled.scenes[0].setPieces;
  const beat2Overrides = compiled.scenes[0].beatOverrides[0].setPieceStates;
  const beat2Pieces = applyBeatSetPieceStates(basePieces, beat2Overrides);

  const mid = interpolateSetPieces(basePieces, beat2Pieces, 0.5, { useEasing: false });
  const setA = mid.find((p) => p.id === "set-a")!;
  const setB = mid.find((p) => p.id === "set-b")!;
  const stairs = mid.find((p) => p.id === "stairs-main")!;

  assert.equal(setA.rotation, 67.5);
  assert.equal(setB.rotation, 247.5);
  // Attached child stair follows parent rotation delta
  assert.equal(stairs.rotation, 67.5);
});

test("normalizeBlockingData stays backward-compatible with legacy data and preserves new wagon fields", () => {
  // Legacy scene with no setPieces at all
  const legacyEmpty = normalizeBlockingData({
    beats: [{ id: "b1", order: 1, label: "Open", positions: { "1": { x: 50, y: 50 } } }],
  });
  assert.deepEqual(legacyEmpty.setPieces, []);
  assert.equal(legacyEmpty.beats.length, 1);

  // Legacy 0..100 rect setPiece untouched
  const legacyRect = normalizeBlockingData({
    setPieces: [{ id: "tbl", label: "Table", shape: "rect", x: 50, y: 40, w: 12, h: 8, rotation: 15 }],
    beats: [],
  });
  assert.equal(legacyRect.setPieces[0].shape, "rect");
  assert.equal(legacyRect.setPieces[0].x, 50);
  assert.equal(legacyRect.setPieces[0].rotation, 15);

  // New offstage wedge + beat setPieceStates survive round-trip without clamping to [0, 100]
  const modern = normalizeBlockingData({
    stageConfig: {
      widthFt: 40,
      depthFt: 24,
      showGrid: true,
      showApron: true,
      wingPortalsPerSide: 3,
      calibrationScale: 1.25,
      referenceUnitLabel: "Stair unit width = 3.5 ft",
    },
    setPieces: [
      {
        id: "set-b",
        label: "Set B",
        shape: "wedge",
        x: 115,
        y: 25,
        w: 15,
        h: 25,
        rotation: 135,
        widthFt: 6,
        depthFt: 6,
        heightFt: 10,
        coordSpace: "feet_center",
        visibility: "offstage_ur",
        attachedToId: "set-a",
        transition: { rotateDeltaDeg: 225, direction: "ccw", durationSec: 4 },
      },
    ],
    beats: [
      {
        id: "b1",
        order: 1,
        label: "Carry the Banner",
        positions: {},
        setPieceStates: {
          "set-b": {
            x: 65,
            y: 45,
            rotation: 135,
            visibility: "onstage",
            transition: { rotateDeltaDeg: 225, direction: "ccw", durationSec: 4 },
          },
        },
      },
    ],
  });

  assert.equal(modern.stageConfig?.wingPortalsPerSide, 3);
  assert.equal(modern.stageConfig?.calibrationScale, 1.25);
  assert.equal(modern.setPieces[0].x, 115);
  assert.equal(modern.setPieces[0].shape, "wedge");
  assert.equal(modern.setPieces[0].visibility, "offstage_ur");
  assert.deepEqual(modern.setPieces[0].transition, {
    rotateDeltaDeg: 225,
    direction: "ccw",
    durationSec: 4,
  });
  assert.equal(modern.beats[0].setPieceStates?.["set-b"]?.visibility, "onstage");
});
