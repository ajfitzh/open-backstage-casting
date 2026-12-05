import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  deleteRunTimingSchema,
  finishRunTimingSchema,
  logRunTimingSplitSchema,
  startRunTimingSchema,
} from "../../app/lib/action-schemas.ts";
import {
  closeOpenTimingEntries,
  computeSceneBaselineAverages,
  evaluateRunPace,
  formatDurationMmSs,
  formatPostShowTimingReportCsv,
  formatPostShowTimingReportText,
  formatSignedDeltaSec,
  type ProductionRunTimingDto,
} from "../../app/lib/run-of-show-helpers.ts";

describe("Run-of-Show timing Zod schemas", () => {
  it("accepts valid start, split, finish, and delete payloads", () => {
    assert.equal(
      startRunTimingSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        runLabel: "Opening Night",
        runType: "performance",
        initialSceneId: 3,
        initialSceneLabel: "Prologue",
        initialActLabel: "Act I",
      }).success,
      true
    );
    assert.equal(
      logRunTimingSplitSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        runId: 5,
        sceneId: null,
        sceneLabel: "Intermission",
        actLabel: "Intermission",
      }).success,
      true
    );
    assert.equal(
      finishRunTimingSchema.safeParse({ tenant: "cytf", productionId: 12, runId: 5 }).success,
      true
    );
    assert.equal(
      deleteRunTimingSchema.safeParse({ tenant: "cytf", productionId: 12, runId: 5 }).success,
      true
    );
  });

  it("rejects empty labels, unknown run types, and invalid IDs", () => {
    assert.equal(
      startRunTimingSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        runLabel: "   ",
        runType: "performance",
      }).success,
      false
    );
    assert.equal(
      startRunTimingSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        runLabel: "Run 1",
        runType: "tech_week",
      }).success,
      false
    );
    assert.equal(
      logRunTimingSplitSchema.safeParse({
        tenant: "cytf",
        productionId: 12,
        runId: -1,
        sceneLabel: "Scene 2",
        actLabel: "Act I",
      }).success,
      false
    );
  });
});

describe("Run-of-Show scene split math, baseline averages, and cumulative pace", () => {
  it("closes open entries cleanly and calculates exact durationSec", () => {
    const entries = [
      {
        id: "e1",
        sceneId: 1,
        sceneLabel: "Scene 1",
        actLabel: "Act I",
        startedAt: "2027-05-01T19:00:00.000Z",
        endedAt: null,
        durationSec: null,
      },
    ];
    const closed = closeOpenTimingEntries(entries, "2027-05-01T19:04:30.000Z");
    assert.equal(closed[0].endedAt, "2027-05-01T19:04:30.000Z");
    assert.equal(closed[0].durationSec, 270);
  });

  it("compares live performance splits against historical rehearsal/dress averages and builds Act totals & reports", () => {
    const historicalRuns: ProductionRunTimingDto[] = [
      {
        id: 1,
        productionId: 10,
        runLabel: "Dress #1",
        runType: "dress",
        startedAt: "2027-04-28T18:00:00.000Z",
        endedAt: "2027-04-28T18:30:00.000Z",
        createdBy: "SM",
        updatedAt: null,
        entries: [
          {
            id: "a",
            sceneId: 101,
            sceneLabel: "Opening",
            actLabel: "Act I",
            startedAt: "2027-04-28T18:00:00.000Z",
            endedAt: "2027-04-28T18:10:00.000Z",
            durationSec: 600,
          },
          {
            id: "b",
            sceneId: null,
            sceneLabel: "Intermission",
            actLabel: "Intermission",
            startedAt: "2027-04-28T18:10:00.000Z",
            endedAt: "2027-04-28T18:25:00.000Z",
            durationSec: 900,
          },
          {
            id: "c",
            sceneId: 102,
            sceneLabel: "Finale",
            actLabel: "Act II",
            startedAt: "2027-04-28T18:25:00.000Z",
            endedAt: "2027-04-28T18:30:00.000Z",
            durationSec: 300,
          },
        ],
      },
      {
        id: 2,
        productionId: 10,
        runLabel: "Rehearsal #2",
        runType: "rehearsal",
        startedAt: "2027-04-29T18:00:00.000Z",
        endedAt: "2027-04-29T18:32:00.000Z",
        createdBy: "SM",
        updatedAt: null,
        entries: [
          {
            id: "d",
            sceneId: 101,
            sceneLabel: "Opening",
            actLabel: "Act I",
            startedAt: "2027-04-29T18:00:00.000Z",
            endedAt: "2027-04-29T18:12:00.000Z",
            durationSec: 720, // avg with 600 = 660
          },
        ],
      },
    ];

    const baselines = computeSceneBaselineAverages(historicalRuns);
    assert.equal(baselines.get("id:101")?.avgDurationSec, 660);
    assert.equal(baselines.get("label:intermission")?.avgDurationSec, 900);
    assert.equal(baselines.get("id:102")?.avgDurationSec, 300);

    const liveEntries = [
      {
        id: "l1",
        sceneId: 101,
        sceneLabel: "Opening",
        actLabel: "Act I",
        startedAt: "2027-05-01T19:00:00.000Z",
        endedAt: "2027-05-01T19:09:30.000Z",
        durationSec: 570, // -90s vs 660
      },
      {
        id: "l2",
        sceneId: null,
        sceneLabel: "Intermission",
        actLabel: "Intermission",
        startedAt: "2027-05-01T19:09:30.000Z",
        endedAt: "2027-05-01T19:25:15.000Z",
        durationSec: 945, // +45s vs 900
      },
      {
        id: "l3",
        sceneId: 102,
        sceneLabel: "Finale",
        actLabel: "Act II",
        startedAt: "2027-05-01T19:25:15.000Z",
        endedAt: "2027-05-01T19:30:15.000Z",
        durationSec: 300, // Even vs 300
      },
    ];

    const pace = evaluateRunPace(liveEntries, baselines);
    assert.equal(pace.rows[0].deltaSec, -90);
    assert.equal(pace.rows[1].deltaSec, 45);
    assert.equal(pace.rows[2].deltaSec, 0);
    assert.equal(pace.totalActualSec, 1815);
    assert.equal(pace.totalBaselineSec, 1860);
    assert.equal(pace.cumulativeDeltaSec, -45);
    assert.equal(pace.actTotals.length, 3);
    assert.equal(formatDurationMmSs(1815), "30:15");
    assert.equal(formatSignedDeltaSec(-90), "-1:30");
    assert.equal(formatSignedDeltaSec(45), "+45s");
    assert.equal(formatSignedDeltaSec(0), "Even");

    const textReport = formatPostShowTimingReportText(
      {
        runLabel: "Opening Night",
        runType: "performance",
        startedAt: "2027-05-01T19:00:00.000Z",
        endedAt: "2027-05-01T19:30:15.000Z",
      },
      pace
    );
    assert.match(textReport, /SHOW TIMING REPORT — Opening Night \(PERFORMANCE\)/);
    assert.match(textReport, /Total Running Time: 30:15 \(-45s vs\. avg\)/);
    assert.match(textReport, /\[Act I\] Opening: 09:30 \| Avg 11:00 \| Δ -1:30/);

    const csv = formatPostShowTimingReportCsv(
      { runLabel: "Opening Night", runType: "performance" },
      pace
    );
    assert.match(csv, /^Run,Type,Act,Scene,Actual,Avg Baseline,Scene Delta,Cumulative,Cumulative Delta/);
    assert.match(csv, /Opening Night,performance,Act I,Opening,09:30,11:00,-1:30,09:30,-1:30/);
  });

  it("includes Drizzle migration for production_run_timings", () => {
    const migrationPath = path.resolve(
      process.cwd(),
      "drizzle/0011_production_run_timings.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");
    assert.match(sql, /CREATE TABLE "production_run_timings"/i);
  });
});
