import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  saveActorMicAssignmentSchema,
  saveMicPlotDcaConfigSchema,
} from "../../app/lib/action-schemas.ts";
import {
  buildMicPlotMatrix,
  compareMicChannels,
  exportX32WingSceneSheetCsv,
  normalizeMicChannel,
  normalizeMicPlotDcaConfig,
} from "../../app/lib/mic-plot-helpers.ts";

describe("Mic Plot & DCA Zod schemas", () => {
  it("accepts valid actor mic assignment and DCA scene plot payloads", () => {
    assert.equal(
      saveActorMicAssignmentSchema.safeParse({
        tenant: "cytf",
        productionId: 10,
        personId: 55,
        micNumber: "Mic 4",
      }).success,
      true
    );

    assert.equal(
      saveMicPlotDcaConfigSchema.safeParse({
        tenant: "cytf",
        productionId: 10,
        config: {
          dcaLabels: { "1": "Leads", "2": "Ensemble" },
          bySceneId: {
            "101": {
              dcaChannels: { "1": ["Mic 1", "Mic 2"], "2": ["Mic 3"] },
              swapNote: "Hand Mic 3 off SL",
            },
          },
        },
      }).success,
      true
    );
  });

  it("rejects invalid DCA slot keys, oversized mic labels, and non-positive IDs", () => {
    assert.equal(
      saveActorMicAssignmentSchema.safeParse({
        tenant: "cytf",
        productionId: 10,
        personId: -1,
        micNumber: "Mic 1",
      }).success,
      false
    );

    assert.equal(
      saveMicPlotDcaConfigSchema.safeParse({
        tenant: "cytf",
        productionId: 10,
        config: {
          dcaLabels: { "9": "Invalid DCA" },
          bySceneId: {},
        },
      }).success,
      false
    );
  });
});

describe("Mic Plot matrix, swap detection, and X32/Wing CSV export", () => {
  it("normalizes and naturally sorts wireless mic channels", () => {
    assert.equal(normalizeMicChannel("1"), "Mic 1");
    assert.equal(normalizeMicChannel("mic 02"), "Mic 2");
    assert.equal(normalizeMicChannel("RF-10"), "RF-10");
    assert.deepEqual(["Mic 10", "Mic 2", "Mic 1"].sort(compareMicChannels), [
      "Mic 1",
      "Mic 2",
      "Mic 10",
    ]);
  });

  it("detects consecutive-scene mic swaps, same-scene double-bookings, and exports X32/Wing CSV", () => {
    const cast = [
      { personId: 1, name: "Ava", roles: ["Wendy"], micNumber: "1" },
      { personId: 2, name: "Liam", roles: ["Peter"], micNumber: "2" },
      { personId: 3, name: "Noah", roles: ["Hook"], micNumber: "Mic 2" }, // shares Mic 2 with Liam
    ];

    const scenes = [
      { id: 101, order: 1, act: "Act I", name: "Nursery", castNames: ["Ava", "Liam"] },
      { id: 102, order: 2, act: "Act I", name: "Pirate Ship", castNames: ["Noah"] }, // immediate swap on Mic 2!
      { id: 103, order: 3, act: "Act II", name: "Final Duel", castNames: ["Ava", "Liam", "Noah"] }, // double-booked Mic 2!
    ];

    const matrix = buildMicPlotMatrix(scenes, cast, 1);
    assert.deepEqual(matrix.micChannels, ["Mic 1", "Mic 2"]);
    assert.deepEqual(matrix.sharedChannels, ["Mic 2"]);

    // Scene 1 -> Scene 2: Liam -> Noah on Mic 2 (immediate swap, 0 scenes between)
    assert.equal(matrix.swapWarnings.length, 2);
    assert.equal(matrix.swapWarnings[0].micChannel, "Mic 2");
    assert.equal(matrix.swapWarnings[0].fromActor, "Liam");
    assert.equal(matrix.swapWarnings[0].toActor, "Noah");
    assert.equal(matrix.swapWarnings[0].scenesBetween, 0);

    // Scene 3: Liam and Noah both on Mic 2 -> double-booked
    assert.equal(matrix.rows[2].cellsByMic["Mic 2"].isDoubleBooked, true);
    assert.deepEqual(matrix.rows[1].mutedChannels, ["Mic 1"]);

    const dcaConfig = normalizeMicPlotDcaConfig({
      dcaLabels: { "1": "Principals", "2": "Pirates" },
      bySceneId: {
        "101": { dcaChannels: { "1": ["Mic 1", "Mic 2"] }, swapNote: "Check Lav tape" },
        "102": { dcaChannels: { "2": ["Mic 2"] }, swapNote: "Swap at SL rack" },
      },
    });

    const csv = exportX32WingSceneSheetCsv(matrix, dcaConfig);
    assert.match(csv, /Scene #,Act,Scene Name,Active Channels,Muted Channels,DCA 1 \(Principals\),DCA 2 \(Pirates\)/);
    assert.match(csv, /1,Act I,Nursery,Mic 1 \(Ava\); Mic 2 \(Liam\),,Mic 1; Mic 2,/);
    assert.match(csv, /SWAP Mic 2: Liam -> Noah \(after Nursery\) \| Swap at SL rack/);
  });
});
