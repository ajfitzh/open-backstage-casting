import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildQuickChangeReport,
  classifyQuickChangeSeverity,
  estimateTurnaroundSeconds,
  exportQuickChangeTrackCsv,
  formatTurnaroundDuration,
  isQuickChangeWing,
  normalizeQuickChangeConfig,
} from "../../app/lib/quick-change-helpers.ts";
import {
  addManualQuickChangeSchema,
  deleteManualQuickChangeSchema,
  saveQuickChangeOverrideSchema,
} from "../../app/lib/action-schemas.ts";

describe("B3: Timed Quick-Change & Dresser Track Calculator", () => {
  it("estimates turnaround seconds from historical run timings, back-to-back fallback, and manual overrides", () => {
    const scenes = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
    const avg = { 2: 75, 3: 110 };

    // Back-to-back (0 intervening scenes) -> 45s default
    assert.deepEqual(
      estimateTurnaroundSeconds({
        fromSceneIndex: 0,
        toSceneIndex: 1,
        scenes,
        avgDurationBySceneId: avg,
      }),
      { seconds: 45, isOverride: false }
    );

    // 1 intervening scene (scene id 2 = 75s)
    assert.deepEqual(
      estimateTurnaroundSeconds({
        fromSceneIndex: 0,
        toSceneIndex: 2,
        scenes,
        avgDurationBySceneId: avg,
      }),
      { seconds: 75, isOverride: false }
    );

    // 2 intervening scenes (75 + 110 = 185s)
    assert.deepEqual(
      estimateTurnaroundSeconds({
        fromSceneIndex: 0,
        toSceneIndex: 3,
        scenes,
        avgDurationBySceneId: avg,
      }),
      { seconds: 185, isOverride: false }
    );

    // Explicit override takes precedence
    assert.deepEqual(
      estimateTurnaroundSeconds({
        fromSceneIndex: 0,
        toSceneIndex: 3,
        scenes,
        avgDurationBySceneId: avg,
        overrideSec: 50,
      }),
      { seconds: 50, isOverride: true }
    );
  });

  it("classifies turnaround severity against configurable thresholds", () => {
    assert.equal(classifyQuickChangeSeverity(45, 90), "critical");
    assert.equal(classifyQuickChangeSeverity(59, 90), "critical");
    assert.equal(classifyQuickChangeSeverity(60, 90), "tight");
    assert.equal(classifyQuickChangeSeverity(90, 90), "tight");
    assert.equal(classifyQuickChangeSeverity(91, 90), "comfortable");
    assert.equal(classifyQuickChangeSeverity(110, 120), "tight");

    assert.equal(formatTurnaroundDuration(45), "45s");
    assert.equal(formatTurnaroundDuration(90), "1m 30s");
    assert.equal(formatTurnaroundDuration(120), "2m");
  });

  it("detects dresser double-booking conflicts across overlapping transitions and exports CSV", () => {
    const report = buildQuickChangeReport({
      scenes: [
        {
          id: 1,
          sceneName: "Prologue",
          act: "Act I",
          sortOrder: 1,
          appearances: [
            { personId: 101, roleName: "Townsperson" },
            { personId: 102, roleName: "Baker" },
          ],
        },
        {
          id: 2,
          sceneName: "Ballroom",
          act: "Act I",
          sortOrder: 2,
          appearances: [
            { personId: 101, roleName: "Napkin" },
            { personId: 102, roleName: "Fork" },
          ],
        },
      ],
      cast: [
        {
          personId: 101,
          name: "Maya Lin",
          roles: ["Townsperson", "Napkin"],
          garments: [],
          quickChangeNotes: null,
        },
        {
          personId: 102,
          name: "Liam Grant",
          roles: ["Baker", "Fork"],
          garments: [],
          quickChangeNotes: null,
        },
      ],
      config: {
        overridesByKey: {
          "auto:101:1:2": {
            transitionKey: "auto:101:1:2",
            wingLocation: "SL",
            assignedDresser: "Sarah M.",
          },
          "auto:102:1:2": {
            transitionKey: "auto:102:1:2",
            wingLocation: "SR",
            assignedDresser: "sarah m.",
          },
        },
        manualEntries: [],
      },
      thresholdSec: 90,
    });

    assert.equal(report.summary.totalCount, 2);
    assert.equal(report.summary.criticalCount, 2);
    assert.equal(report.summary.unassignedCount, 0);
    assert.equal(report.summary.dresserConflictCount, 2);
    assert.equal(report.entries[0].dresserConflict, true);
    assert.deepEqual(report.entries[0].dresserConflictWith, ["Maya Lin"]);
    assert.equal(report.entries[1].dresserConflict, true);
    assert.deepEqual(report.entries[1].dresserConflictWith, ["Liam Grant"]);

    const csv = exportQuickChangeTrackCsv(report);
    const lines = csv.split("\n");
    assert.equal(lines.length, 3);
    assert.equal(
      lines[0],
      "Actor,From Scene,To Scene,From Costume,To Costume,Est. Turnaround,Severity,Wing Location,Assigned Dresser,Dresser Conflict,Notes"
    );
    assert.match(csv, /CONFLICT \(Maya Lin\)/);
  });

  it("normalizes stored quick-change overrides and manual entries", () => {
    assert.equal(isQuickChangeWing("SL"), true);
    assert.equal(isQuickChangeWing("LOBBY"), false);
    assert.deepEqual(normalizeQuickChangeConfig(null), {
      overridesByKey: {},
      manualEntries: [],
    });

    const normalized = normalizeQuickChangeConfig({
      overridesByKey: {
        "  ": { wingLocation: "SL" },
        "auto:1:1:2": {
          wingLocation: "SR",
          assignedDresser: "  Maya  ",
          turnaroundOverrideSec: 40.6,
          fromCostume: " Dress A ",
          toCostume: " Dress B ",
          notes: "  tight  ",
        },
        "bad-wing": { wingLocation: "LOBBY", turnaroundOverrideSec: -1 },
      },
      manualEntries: [
        null,
        { id: "", personId: 1, fromSceneId: 1, toSceneId: 2 },
        {
          id: "qc-1",
          personId: 101,
          actorName: "  Maya Lin  ",
          fromSceneId: 1,
          toSceneId: 2,
          fromCostume: " Dress A ",
          toCostume: "",
          wingLocation: "Dressing Room",
          assignedDresser: "Sam",
          turnaroundOverrideSec: 12.2,
          notes: " note ",
        },
        {
          id: "qc-1",
          personId: 101,
          fromSceneId: 1,
          toSceneId: 2,
        },
      ],
    });

    assert.equal(normalized.overridesByKey["auto:1:1:2"]?.assignedDresser, "Maya");
    assert.equal(normalized.overridesByKey["auto:1:1:2"]?.turnaroundOverrideSec, 41);
    assert.equal(normalized.overridesByKey["bad-wing"]?.wingLocation, undefined);
    assert.equal(normalized.manualEntries.length, 1);
    assert.equal(normalized.manualEntries[0]?.actorName, "Maya Lin");
    assert.equal(normalized.manualEntries[0]?.toCostume, "Next Look");
  });

  it("validates quick-change Zod schemas", () => {
    assert.equal(
      saveQuickChangeOverrideSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 4,
        transitionKey: "auto:101:1:2",
        wingLocation: "SL",
        assignedDresser: "Sarah M.",
        turnaroundOverrideSec: 55,
      }).success,
      true
    );

    assert.equal(
      addManualQuickChangeSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 4,
        personId: 101,
        actorName: "Maya Lin",
        fromSceneId: 1,
        toSceneId: 2,
        fromCostume: "Dress A",
        toCostume: "Dress B",
        wingLocation: "Dressing Room",
      }).success,
      true
    );

    assert.equal(
      addManualQuickChangeSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 4,
        personId: 101,
        actorName: "Maya Lin",
        fromSceneId: 1,
        toSceneId: 2,
        fromCostume: "Dress A",
        toCostume: "Dress B",
        wingLocation: "LOBBY",
      }).success,
      false
    );

    assert.equal(
      deleteManualQuickChangeSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 4,
        entryId: "qc_123",
      }).success,
      true
    );
  });
});
