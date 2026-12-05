import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { updateStageClockSchema } from "../../app/lib/action-schemas.ts";
import {
  adjustStageClockSeconds,
  computeStageClockDisplay,
  formatCountdownClock,
  normalizeStageClockState,
  pauseStageClockState,
  resumeStageClockState,
  setHoldStageClockState,
  startStageClockState,
} from "../../app/lib/stage-clock-helpers.ts";

describe("updateStageClockSchema Zod validation", () => {
  it("accepts valid start, pause, resume, adjust, hold, and callout commands", () => {
    assert.equal(
      updateStageClockSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        command: { action: "start", label: "5 Min to Places", durationSeconds: 300 },
      }).success,
      true
    );
    assert.equal(
      updateStageClockSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        command: { action: "adjust", deltaSeconds: -60 },
      }).success,
      true
    );
    assert.equal(
      updateStageClockSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        command: { action: "hold", holdReason: "Mic pack swap" },
      }).success,
      true
    );
    assert.equal(
      updateStageClockSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        command: {
          action: "callout",
          message: "All Lost Boys to Stage Left",
          urgency: "urgent",
        },
      }).success,
      true
    );
  });

  it("rejects out-of-range durations, empty labels/callouts, and unknown actions", () => {
    assert.equal(
      updateStageClockSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        command: { action: "start", label: "5m", durationSeconds: -10 },
      }).success,
      false
    );
    assert.equal(
      updateStageClockSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        command: { action: "start", label: "Too Long", durationSeconds: 20_000 },
      }).success,
      false
    );
    assert.equal(
      updateStageClockSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        command: { action: "callout", message: "   ", urgency: "info" },
      }).success,
      false
    );
    assert.equal(
      updateStageClockSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        command: { action: "explode" },
      }).success,
      false
    );
  });
});

describe("stage clock countdown math & state transitions", () => {
  it("formats MM:SS, HH:MM:SS, and +MM:SS overtime accurately", () => {
    assert.equal(formatCountdownClock(300), "05:00");
    assert.equal(formatCountdownClock(3665), "1:01:05");
    assert.equal(formatCountdownClock(0), "00:00");
    assert.equal(formatCountdownClock(-75), "+01:15");
  });

  it("transitions cleanly across start -> pause -> adjust -> hold -> resume -> overtime", () => {
    const t0 = Date.UTC(2027, 4, 1, 18, 0, 0);
    const started = startStageClockState(null, { label: "15 Min to Places", durationSeconds: 900 }, t0);
    assert.equal(started.status, "running");

    // 5 minutes later -> 10:00 remaining -> normal severity
    const d1 = computeStageClockDisplay(started, t0 + 300_000);
    assert.equal(d1.formattedClock, "10:00");
    assert.equal(d1.severity, "normal");

    // Pause at 10:00 remaining
    const paused = pauseStageClockState(started, t0 + 300_000);
    assert.equal(paused.status, "paused");
    assert.equal(paused.pausedRemainingSeconds, 600);

    // Adjust -6 minutes -> 4:00 remaining -> warning severity (<= 5 min)
    const adjusted = adjustStageClockSeconds(paused, -360, t0 + 310_000);
    const d2 = computeStageClockDisplay(adjusted, t0 + 310_000);
    assert.equal(d2.formattedClock, "04:00");
    assert.equal(d2.severity, "warning");

    // Trigger hold
    const held = setHoldStageClockState(adjusted, "Audio check", t0 + 320_000);
    assert.equal(held.status, "hold");
    assert.equal(held.holdReason, "Audio check");
    assert.equal(computeStageClockDisplay(held, t0 + 400_000).severity, "hold");

    // Resume from hold, then advance 5 minutes past zero -> +01:00 overtime critical
    const resumed = resumeStageClockState(held, t0 + 400_000);
    assert.equal(resumed.status, "running");
    assert.equal(resumed.holdReason, null);
    const dOver = computeStageClockDisplay(resumed, t0 + 400_000 + 300_000);
    assert.equal(dOver.isOvertime, true);
    assert.equal(dOver.formattedClock, "+01:00");
    assert.equal(dOver.severity, "critical");
  });

  it("normalizes raw JSONB payloads safely and includes Drizzle migration", () => {
    assert.equal(normalizeStageClockState(null), null);
    const norm = normalizeStageClockState({
      status: "running",
      label: "Intermission",
      durationSeconds: 900,
      targetEndsAtIso: "2027-05-01T19:00:00.000Z",
      callout: { id: "c1", message: "Act II in 5", urgency: "urgent", createdBy: "SM" },
    });
    assert.equal(norm?.status, "running");
    assert.equal(norm?.callout?.message, "Act II in 5");
    assert.equal(norm?.callout?.urgency, "urgent");

    const migrationPath = path.resolve(
      process.cwd(),
      "drizzle/0010_production_stage_clock.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");
    assert.match(sql, /ALTER TABLE "production_live_state" ADD COLUMN "stage_clock" jsonb/i);
  });
});
