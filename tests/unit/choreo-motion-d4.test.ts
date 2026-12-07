import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CHOREO_HARNESS_MOVE_IDS,
  CHOREO_MOVE_IDS,
  DEFAULT_CHOREO_BPM,
  MAX_CHOREO_BPM,
  MIN_CHOREO_BPM,
  assignChoreoToActorGroup,
  clampChoreoBpm,
  evaluateChoreoPose,
  evaluateWalkCyclePose,
  getMusicalCountNumber,
  parseChoreoHarnessConfigJson,
  wrapPhraseBeat,
} from "../../app/lib/choreo-motion-helpers.ts";

describe("Milestone D4 — Procedural Ensemble Choreography Engine", () => {
  it("wraps continuous beat counts cleanly on 4-count phrases including negative and large values", () => {
    assert.equal(wrapPhraseBeat(0), 0);
    assert.equal(wrapPhraseBeat(4), 0);
    assert.equal(wrapPhraseBeat(5.5), 1.5);
    assert.equal(wrapPhraseBeat(-1), 3);
    assert.equal(wrapPhraseBeat(2, 1), 1);
    assert.equal(wrapPhraseBeat(0.5, 2), 2.5);
    assert.equal(wrapPhraseBeat(Number.NaN), 0);

    assert.equal(getMusicalCountNumber(0.0), 1);
    assert.equal(getMusicalCountNumber(1.2), 2);
    assert.equal(getMusicalCountNumber(2.9), 3);
    assert.equal(getMusicalCountNumber(3.99), 4);
    assert.equal(getMusicalCountNumber(4.0), 1);
  });

  it("produces bounded, finite, non-NaN grounded IK pose outputs across all 7 move presets and beats", () => {
    assert.equal(CHOREO_MOVE_IDS.length, 7);
    assert.equal(CHOREO_HARNESS_MOVE_IDS.length, 8);
    const sampleBeats = [0, 0.25, 0.5, 1, 1.5, 2, 2.5, 3, 3.75, 4, 17.3, -2.5];

    for (const move of CHOREO_MOVE_IDS) {
      for (const beat of sampleBeats) {
        for (const direction of ["right", "left"] as const) {
          const pose = evaluateChoreoPose({ move, beat, direction });
          const values = [
            pose.dx,
            pose.dy,
            pose.dz,
            pose.yawRad,
            pose.torsoRollRad,
            pose.torsoPitchRad,
            pose.leftArmPitch,
            pose.rightArmPitch,
            pose.leftArmRoll,
            pose.rightArmRoll,
            pose.leftElbowBend,
            pose.rightElbowBend,
            pose.leftForearmInward,
            pose.rightForearmInward,
            pose.leftLegPitch,
            pose.rightLegPitch,
            pose.leftLegRoll,
            pose.rightLegRoll,
            pose.leftKneeBend,
            pose.rightKneeBend,
            pose.weightBalance,
            pose.phraseBeat,
          ];
          for (const v of values) {
            assert.ok(Number.isFinite(v), `Expected finite value for ${move} @ beat ${beat}`);
          }
          assert.ok(pose.dy >= -0.25 && pose.dy <= 1.0, `dy out of bounds for ${move}: ${pose.dy}`);
          assert.ok(pose.dx >= -1.5 && pose.dx <= 1.5, `dx out of bounds for ${move}: ${pose.dx}`);
          assert.ok(pose.dz >= -1.5 && pose.dz <= 1.5, `dz out of bounds for ${move}: ${pose.dz}`);
          assert.ok(pose.weightBalance >= -1 && pose.weightBalance <= 1, `weightBalance out of bounds for ${move}`);
          assert.ok(pose.phraseBeat >= 0 && pose.phraseBeat < 4);
          assert.ok([1, 2, 3, 4].includes(pose.countNumber));
          assert.ok(pose.footTargets, `Expected grounded footTargets by default for ${move}`);
        }
      }
    }

    // Jump: downward anticipation crouch -> airborne two-foot lift -> soft landing catch
    const jumpPeak = evaluateChoreoPose({ move: "jump", beat: 0.5 });
    assert.ok(jumpPeak.dy > 0.25, "jump should lift actor off the stage deck at beat 0.5");
    assert.ok(jumpPeak.leftArmPitch > 2.0, "jump should raise arms high overhead");
    assert.ok(jumpPeak.leftArmRoll > 0.4, "jump should flare arms into a wide overhead V");
    assert.ok(
      jumpPeak.footTargets &&
        jumpPeak.footTargets.leftFootLiftY > 0.15 &&
        jumpPeak.footTargets.rightFootLiftY > 0.15,
      "jump should lift both footTargets off the deck while airborne"
    );
    const jumpLandCatch = evaluateChoreoPose({ move: "jump", beat: 1.12 });
    assert.ok(jumpLandCatch.dy < -0.04, "jump should absorb landing with downward pelvis catch");
    assert.equal(jumpLandCatch.footTargets?.leftFootLiftY, 0);
    assert.equal(jumpLandCatch.footTargets?.rightFootLiftY, 0);
    const jumpPrepCrouch = evaluateChoreoPose({ move: "jump", beat: 1.9 });
    assert.ok(jumpPrepCrouch.dy < -0.05, "jump should dip into downward anticipation crouch before takeoff");

    // Sway & Clap: overhead arms + chest claps while both feet stay world-locked to deck
    const toastPeak = evaluateChoreoPose({ move: "sway_clap", beat: 0.95 });
    assert.ok(toastPeak.leftArmPitch > 2.0, "sway_clap should raise arms overhead on counts 1-2");
    assert.equal(toastPeak.footTargets?.leftFootLiftY, 0);
    assert.equal(toastPeak.footTargets?.rightFootLiftY, 0);
    const clapPeak = evaluateChoreoPose({ move: "sway_clap", beat: 2.6 });
    assert.ok(clapPeak.leftElbowBend > 1.0 && clapPeak.leftForearmInward > 0.5, "sway_clap should bend elbows inward to clap");

    // Step-Touch: foot leads pelvis + downward weight catch + count-2 clap
    const stepTouchArc = evaluateChoreoPose({ move: "step_touch", beat: 0.35 });
    assert.ok(stepTouchArc.rightLegRoll > 0.12, "step_touch should visibly step leg outward sideways");
    assert.ok(stepTouchArc.leftArmPitch > 2.0, "step_touch should lift waving hands overhead on step counts");
    const stepTouchPlant = evaluateChoreoPose({ move: "step_touch", beat: 0.78 });
    assert.ok(stepTouchPlant.weightBalance > 0.7, "step_touch should shift weight onto stepping foot");
    assert.ok(stepTouchPlant.dy < -0.02, "step_touch should drop pelvis into a subtle downward weight catch");
    const stepTouchClap = evaluateChoreoPose({ move: "step_touch", beat: 1.25 });
    assert.ok(stepTouchClap.leftForearmInward > 0.5, "step_touch should clap on count 2");
    assert.ok(stepTouchClap.leftKneeBend > 0.45, "step_touch should bend touching knee on count 2");

    // Jazz Square & Pivot Turn motion checks
    const jazzStep = evaluateChoreoPose({ move: "jazz_square", beat: 0.85 });
    assert.ok(Math.abs(jazzStep.dx) > 0.05 && Math.abs(jazzStep.dz) > 0.1, "jazz_square should step in both X and Z");

    const pivotHalf = evaluateChoreoPose({ move: "pivot_turn", beat: 1.5 });
    assert.ok(Math.abs(pivotHalf.yawRad) > 1.5, "pivot_turn should rotate actor yaw");
  });

  it("parses all 8 JSON move harness fixtures and enforces world-locked stance foot stability across all D4 moves & walk cycle", () => {
    const fixtureFiles: Array<{ file: string; move: string }> = [
      { file: "../../src/data/choreo/step-touch-harness.json", move: "step_touch" },
      { file: "../../src/data/choreo/jazz-square-harness.json", move: "jazz_square" },
      { file: "../../src/data/choreo/grapevine-harness.json", move: "grapevine" },
      { file: "../../src/data/choreo/pivot-turn-harness.json", move: "pivot_turn" },
      { file: "../../src/data/choreo/jump-harness.json", move: "jump" },
      { file: "../../src/data/choreo/sway-clap-harness.json", move: "sway_clap" },
      { file: "../../src/data/choreo/idle-harness.json", move: "idle" },
      { file: "../../src/data/choreo/walk-harness.json", move: "walk" },
    ];

    for (const entry of fixtureFiles) {
      const raw = readFileSync(new URL(entry.file, import.meta.url), "utf8");
      const parsed = parseChoreoHarnessConfigJson(raw);
      assert.equal(parsed.ok, true, `Failed to parse ${entry.file}`);
      if (!parsed.ok) continue;
      assert.equal(parsed.config.move, entry.move);
      assert.equal(parsed.config.stanceFootLock, true);
    }

    // 1. step_touch stance foot world lock
    for (const b of [1.0, 1.3, 1.6, 1.9]) {
      const p = evaluateChoreoPose({ move: "step_touch", beat: b });
      assert.equal(p.footTargets?.rightFootLiftY, 0);
      assert.equal(p.footTargets?.rightFootLocalX, 0.34);
    }

    // 2. jazz_square 4-beat box step stance foot world lock:
    // Beat 1 [0..1): Left foot locked at (0, 0)
    for (const b of [0.1, 0.4, 0.8]) {
      const p = evaluateChoreoPose({ move: "jazz_square", beat: b });
      assert.equal(p.footTargets?.leftFootLocalX, 0);
      assert.equal(p.footTargets?.leftFootLocalZ, 0);
      assert.equal(p.footTargets?.leftFootLiftY, 0);
    }
    // Beat 2 [1..2): Right foot locked at cross-front mark while Left steps back
    const j2a = evaluateChoreoPose({ move: "jazz_square", beat: 1.1 }).footTargets!;
    const j2b = evaluateChoreoPose({ move: "jazz_square", beat: 1.8 }).footTargets!;
    assert.equal(j2a.rightFootLocalX, j2b.rightFootLocalX);
    assert.equal(j2a.rightFootLocalZ, j2b.rightFootLocalZ);
    assert.equal(j2a.rightFootLiftY, 0);
    assert.equal(j2b.rightFootLiftY, 0);
    // Beat 3 [2..3): Left foot locked at back mark while Right steps side
    const j3a = evaluateChoreoPose({ move: "jazz_square", beat: 2.1 }).footTargets!;
    const j3b = evaluateChoreoPose({ move: "jazz_square", beat: 2.8 }).footTargets!;
    assert.equal(j3a.leftFootLocalX, j3b.leftFootLocalX);
    assert.equal(j3a.leftFootLocalZ, j3b.leftFootLocalZ);
    assert.equal(j3a.leftFootLiftY, 0);

    // 3. grapevine alternating stance foot world lock:
    // Beat 2 [1..2): Right foot locked at (+w, 0) while Left crosses behind
    const g2a = evaluateChoreoPose({ move: "grapevine", beat: 1.1 }).footTargets!;
    const g2b = evaluateChoreoPose({ move: "grapevine", beat: 1.8 }).footTargets!;
    assert.equal(g2a.rightFootLocalX, g2b.rightFootLocalX);
    assert.equal(g2a.rightFootLocalZ, 0);
    assert.equal(g2a.rightFootLiftY, 0);
    // Beat 3 [2..3): Left foot locked at behind mark while Right steps side
    const g3a = evaluateChoreoPose({ move: "grapevine", beat: 2.1 }).footTargets!;
    const g3b = evaluateChoreoPose({ move: "grapevine", beat: 2.8 }).footTargets!;
    assert.equal(g3a.leftFootLocalX, g3b.leftFootLocalX);
    assert.equal(g3a.leftFootLocalZ, g3b.leftFootLocalZ);
    assert.equal(g3a.leftFootLiftY, 0);

    // 4. pivot_turn world-locked pivot foot across entire 360° turn:
    for (const b of [0.2, 0.9, 1.5, 2.3, 3.1, 3.7]) {
      const p = evaluateChoreoPose({ move: "pivot_turn", beat: b });
      assert.equal(p.footTargets?.leftFootLocalX, 0);
      assert.equal(p.footTargets?.leftFootLocalZ, 0);
      assert.equal(p.footTargets?.leftFootLiftY, 0);
    }

    // 5. sway_clap & idle keep both feet world-locked on stage deck throughout phrase:
    for (const move of ["sway_clap", "idle"] as const) {
      const ref = evaluateChoreoPose({ move, beat: 0 }).footTargets!;
      for (const b of [0.4, 1.2, 2.3, 3.5]) {
        const cur = evaluateChoreoPose({ move, beat: b }).footTargets!;
        assert.equal(cur.leftFootLocalX, ref.leftFootLocalX);
        assert.equal(cur.rightFootLocalX, ref.rightFootLocalX);
        assert.equal(cur.leftFootLiftY, 0);
        assert.equal(cur.rightFootLiftY, 0);
      }
    }

    // 6. evaluateWalkCyclePose alternates planted stance feet (liftY === 0) with clear swingArc lift:
    const walkLeftSwing = evaluateWalkCyclePose(Math.PI * 0.5, 1); // u = 0.25 -> Left swings, Right planted
    const walkRightSwing = evaluateWalkCyclePose(Math.PI * 1.5, 1); // u = 0.75 -> Right swings, Left planted
    assert.ok(walkLeftSwing.footTargets && walkRightSwing.footTargets);
    assert.ok(walkLeftSwing.footTargets.leftFootLiftY > 0.05, "Left foot should arc off floor during left swing");
    assert.equal(walkLeftSwing.footTargets.rightFootLiftY, 0, "Right stance foot must stay planted at liftY=0");
    assert.ok(walkRightSwing.footTargets.rightFootLiftY > 0.05, "Right foot should arc off floor during right swing");
    assert.equal(walkRightSwing.footTargets.leftFootLiftY, 0, "Left stance foot must stay planted at liftY=0");
    assert.ok(walkLeftSwing.weightBalance > 0.5 && walkRightSwing.weightBalance < -0.5);
    assert.ok(walkLeftSwing.dy < 0 && walkRightSwing.dy < 0, "Walk cycle should maintain grounded pelvis height without upward float");

    // Disabling stanceFootLock omits world footTargets across all moves & walk cycle
    for (const move of CHOREO_MOVE_IDS) {
      const unlocked = evaluateChoreoPose({
        move,
        beat: 1.25,
        stepTouchTuning: { stanceFootLock: false },
      });
      assert.equal(unlocked.footTargets, undefined, `Expected undefined footTargets when unlocked for ${move}`);
    }
    const unlockedWalk = evaluateWalkCyclePose(Math.PI * 0.5, 1, { stanceFootLock: false });
    assert.equal(unlockedWalk.footTargets, undefined);
  });

  it("enforces exact Left/Right mirroring symmetry across dx, yaw, torso roll, limbs, and footTargets", () => {
    for (const move of CHOREO_MOVE_IDS) {
      for (const beat of [0.3, 1.1, 2.4, 3.6]) {
        const right = evaluateChoreoPose({ move, beat, direction: "right" });
        const left = evaluateChoreoPose({ move, beat, direction: "left" });

        assert.ok(Math.abs(left.dx + right.dx) < 1e-9, `dx mirror mismatch on ${move}`);
        assert.ok(Math.abs(left.dy - right.dy) < 1e-9, `dy mirror mismatch on ${move}`);
        assert.ok(Math.abs(left.dz - right.dz) < 1e-9, `dz mirror mismatch on ${move}`);
        assert.ok(Math.abs(left.yawRad + right.yawRad) < 1e-9, `yaw mirror mismatch on ${move}`);
        assert.ok(
          Math.abs(left.torsoRollRad + right.torsoRollRad) < 1e-9,
          `torsoRoll mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.torsoPitchRad - right.torsoPitchRad) < 1e-9,
          `torsoPitch mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.weightBalance + right.weightBalance) < 1e-9,
          `weightBalance mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.leftArmPitch - right.rightArmPitch) < 1e-9,
          `arm mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.rightArmPitch - right.leftArmPitch) < 1e-9,
          `arm mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.leftArmRoll - right.rightArmRoll) < 1e-9,
          `armRoll mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.rightArmRoll - right.leftArmRoll) < 1e-9,
          `armRoll mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.leftElbowBend - right.rightElbowBend) < 1e-9,
          `elbowBend mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.leftForearmInward - right.rightForearmInward) < 1e-9,
          `forearmInward mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.leftLegPitch - right.rightLegPitch) < 1e-9,
          `leg mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.rightLegPitch - right.leftLegPitch) < 1e-9,
          `leg mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.leftLegRoll - right.rightLegRoll) < 1e-9,
          `legRoll mirror mismatch on ${move}`
        );
        assert.ok(
          Math.abs(left.leftKneeBend - right.rightKneeBend) < 1e-9,
          `kneeBend mirror mismatch on ${move}`
        );
        if (right.footTargets && left.footTargets) {
          assert.ok(
            Math.abs(left.footTargets.leftFootLocalX + right.footTargets.rightFootLocalX) < 1e-9,
            `footTarget X mirror mismatch on ${move}`
          );
          assert.ok(
            Math.abs(left.footTargets.rightFootLocalX + right.footTargets.leftFootLocalX) < 1e-9,
            `footTarget X mirror mismatch on ${move}`
          );
          assert.ok(
            Math.abs(left.footTargets.leftFootLocalZ - right.footTargets.rightFootLocalZ) < 1e-9,
            `footTarget Z mirror mismatch on ${move}`
          );
          assert.ok(
            Math.abs(left.footTargets.rightFootLocalZ - right.footTargets.leftFootLocalZ) < 1e-9,
            `footTarget Z mirror mismatch on ${move}`
          );
          assert.ok(
            Math.abs(left.footTargets.leftFootLiftY - right.footTargets.rightFootLiftY) < 1e-9,
            `footTarget liftY mirror mismatch on ${move}`
          );
          assert.ok(
            Math.abs(left.footTargets.rightFootLiftY - right.footTargets.leftFootLiftY) < 1e-9,
            `footTarget liftY mirror mismatch on ${move}`
          );
        }
      }
    }
  });

  it("applies ripple/canon stagger offsets identically to delayed beat phase", () => {
    const delayed = evaluateChoreoPose({
      move: "step_touch",
      beat: 2.5,
      rippleOffsetBeats: 1,
    });
    const direct = evaluateChoreoPose({
      move: "step_touch",
      beat: 1.5,
      rippleOffsetBeats: 0,
    });
    assert.deepEqual(delayed, direct);

    const ripple2 = evaluateChoreoPose({
      move: "grapevine",
      beat: 0.75,
      rippleOffsetBeats: 2,
    });
    const directWrap = evaluateChoreoPose({
      move: "grapevine",
      beat: 2.75,
      rippleOffsetBeats: 0,
    });
    assert.deepEqual(ripple2, directWrap);
  });

  it("clamps BPM cleanly and bulk-assigns choreography & canon ripple across selected actors", () => {
    assert.equal(clampChoreoBpm(undefined), DEFAULT_CHOREO_BPM);
    assert.equal(clampChoreoBpm(40), MIN_CHOREO_BPM);
    assert.equal(clampChoreoBpm(240), MAX_CHOREO_BPM);
    assert.equal(clampChoreoBpm(124.6), 125);

    const basePositions = {
      p1: { x: 20, y: 50, facingDeg: 0 },
      p2: { x: 40, y: 50, facingDeg: 0 },
      p3: { x: 60, y: 50, facingDeg: 0 },
      p4: { x: 80, y: 50, facingDeg: 0 },
    };

    const updated = assignChoreoToActorGroup(basePositions, ["p1", "p2", "p3"], {
      move: "jazz_square",
      direction: "left",
      rippleStep: 1,
    });

    assert.equal(updated.p1.choreoMove, "jazz_square");
    assert.equal(updated.p1.choreoDirection, "left");
    assert.equal(updated.p1.choreoRippleOffset, 0);
    assert.equal(updated.p2.choreoRippleOffset, 1);
    assert.equal(updated.p3.choreoRippleOffset, 2);
    assert.equal(updated.p4.choreoMove, undefined);
    assert.equal(updated.p1.x, 20);
  });
});
