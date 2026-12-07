import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CHOREO_MOVE_IDS,
  DEFAULT_CHOREO_BPM,
  MAX_CHOREO_BPM,
  MIN_CHOREO_BPM,
  assignChoreoToActorGroup,
  clampChoreoBpm,
  evaluateChoreoPose,
  evaluateWalkCyclePose,
  getMusicalCountNumber,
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

  it("produces bounded, finite, non-NaN pose outputs across all 7 move presets and beats", () => {
    assert.equal(CHOREO_MOVE_IDS.length, 7);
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
          assert.ok(pose.dy >= 0 && pose.dy <= 1.0, `dy out of bounds for ${move}: ${pose.dy}`);
          assert.ok(pose.dx >= -1.5 && pose.dx <= 1.5, `dx out of bounds for ${move}: ${pose.dx}`);
          assert.ok(pose.dz >= -1.5 && pose.dz <= 1.5, `dz out of bounds for ${move}: ${pose.dz}`);
          assert.ok(pose.weightBalance >= -1 && pose.weightBalance <= 1, `weightBalance out of bounds for ${move}`);
          assert.ok(pose.phraseBeat >= 0 && pose.phraseBeat < 4);
          assert.ok([1, 2, 3, 4].includes(pose.countNumber));
        }
      }
    }

    // Spot-check that dynamic moves actually produce visible motion, arm raises, claps, & step-touches
    const jumpPeak = evaluateChoreoPose({ move: "jump", beat: 0.5 });
    assert.ok(jumpPeak.dy > 0.2, "jump should lift actor off the stage deck at beat 0.5");
    assert.ok(jumpPeak.leftArmPitch > 2.0, "jump should raise arms high overhead");
    assert.ok(jumpPeak.leftArmRoll > 0.4, "jump should flare arms into a wide overhead V");

    const toastPeak = evaluateChoreoPose({ move: "sway_clap", beat: 0.95 });
    assert.ok(toastPeak.leftArmPitch > 2.0, "sway_clap should raise arms overhead on counts 1-2");
    const clapPeak = evaluateChoreoPose({ move: "sway_clap", beat: 2.6 });
    assert.ok(clapPeak.leftElbowBend > 1.0 && clapPeak.leftForearmInward > 0.5, "sway_clap should bend elbows inward to clap");

    const stepTouchOpen = evaluateChoreoPose({ move: "step_touch", beat: 0.5 });
    assert.ok(stepTouchOpen.rightLegRoll > 0.3, "step_touch should visibly step leg outward sideways");
    assert.ok(stepTouchOpen.leftArmPitch > 2.0, "step_touch should lift waving hands overhead on step counts");
    assert.ok(stepTouchOpen.weightBalance > 0.5, "step_touch should shift weight onto stepping foot");
    const stepTouchClap = evaluateChoreoPose({ move: "step_touch", beat: 1.25 });
    assert.ok(stepTouchClap.leftForearmInward > 0.5, "step_touch should clap on count 2");
    assert.ok(stepTouchClap.leftKneeBend > 0.5, "step_touch should bend touching knee on count 2");

    // Verify grounded walking cycle produces alternating stride, knee lift, and weight transfer
    const walkStepA = evaluateWalkCyclePose(Math.PI / 2, 1);
    const walkStepB = evaluateWalkCyclePose((3 * Math.PI) / 2, 1);
    assert.ok(walkStepA.leftLegPitch > 0.4 && walkStepA.rightLegPitch < -0.4);
    assert.ok(walkStepB.rightLegPitch > 0.4 && walkStepB.leftLegPitch < -0.4);
    assert.ok(walkStepA.weightBalance < -0.5 && walkStepB.weightBalance > 0.5);

    const jazzStep = evaluateChoreoPose({ move: "jazz_square", beat: 1.0 });
    assert.ok(Math.abs(jazzStep.dx) > 0.1 && Math.abs(jazzStep.dz) > 0.1, "jazz_square should step in both X and Z");

    const pivotHalf = evaluateChoreoPose({ move: "pivot_turn", beat: 1.5 });
    assert.ok(Math.abs(pivotHalf.yawRad) > 1.5, "pivot_turn should rotate actor yaw");
  });

  it("enforces exact Left/Right mirroring symmetry across dx, yaw, torso roll, and limbs", () => {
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
    // Unselected actor p4 remains untouched
    assert.equal(updated.p4.choreoMove, undefined);
    // Coordinates preserved
    assert.equal(updated.p1.x, 20);
  });
});
