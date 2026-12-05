import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeCueExecutionStates,
  computeWarnLineIndex,
  deriveAutoWarnMarkers,
  exportCallingScriptCueListCsv,
  getCueAnchorKey,
  getNextCueAfter,
  groupCuesAndWarnsByAnchor,
  normalizeScriptCueFlags,
  sortScriptCuesInOrder,
  type ScriptCueFlag,
} from "../../app/lib/script-cue-helpers.ts";
import {
  deleteScriptCueFlagSchema,
  upsertScriptCueFlagSchema,
} from "../../app/lib/action-schemas.ts";

describe("A4: Inline Script Cue Margin Flags", () => {
  it("validates upsertScriptCueFlagSchema and deleteScriptCueFlagSchema with Zod", () => {
    const validUpsert = upsertScriptCueFlagSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 42,
      cue: {
        sceneId: "act1-sc1",
        lineIndex: 12,
        department: "LX",
        cueNumber: "14.5",
        label: "Blackout on final chord",
        autoFollowSec: 2.5,
      },
    });
    assert.equal(validUpsert.success, true);
    if (validUpsert.success) {
      assert.equal(validUpsert.data.cue.warnOffsetLines, 3);
      assert.equal(validUpsert.data.cue.autoFollowSec, 2.5);
    }

    const badDept = upsertScriptCueFlagSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 42,
      cue: {
        sceneId: "act1-sc1",
        lineIndex: 5,
        department: "PYRO",
        cueNumber: "1",
      },
    });
    assert.equal(badDept.success, false);

    const negativeLine = upsertScriptCueFlagSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 42,
      cue: {
        sceneId: "act1-sc1",
        lineIndex: -2,
        department: "SQ",
        cueNumber: "2",
      },
    });
    assert.equal(negativeLine.success, false);

    const validDelete = deleteScriptCueFlagSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 42,
      cueId: "cue_abc123",
    });
    assert.equal(validDelete.success, true);

    const emptyDelete = deleteScriptCueFlagSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 42,
      cueId: "   ",
    });
    assert.equal(emptyDelete.success, false);
  });

  it("derives automatic WARN markers warnOffsetLines above GO cues and clamps to line 0", () => {
    assert.equal(computeWarnLineIndex(10, 3), 7);
    assert.equal(computeWarnLineIndex(2, 3), 0);
    assert.equal(computeWarnLineIndex(0, 5), 0);
    assert.equal(computeWarnLineIndex(8, 0), 8);

    const cues: ScriptCueFlag[] = [
      {
        id: "c1",
        sceneId: "s1",
        lineIndex: 1,
        department: "LX",
        cueNumber: "1",
        label: "Lights up",
        warnOffsetLines: 3,
      },
      {
        id: "c2",
        sceneId: "s1",
        lineIndex: 9,
        department: "SQ",
        cueNumber: "4",
        label: "Doorbell SFX",
        warnOffsetLines: 4,
      },
    ];

    const warns = deriveAutoWarnMarkers(cues);
    assert.equal(warns.length, 2);
    assert.equal(warns[0].warnLineIndex, 0);
    assert.equal(warns[0].goLineIndex, 1);
    assert.equal(warns[1].warnLineIndex, 5);
    assert.equal(warns[1].goLineIndex, 9);

    const { goByAnchor, warnByAnchor } = groupCuesAndWarnsByAnchor(cues);
    assert.equal(goByAnchor.get(getCueAnchorKey("s1", 1))?.length, 1);
    assert.equal(warnByAnchor.get(getCueAnchorKey("s1", 0))?.[0]?.cueId, "c1");
    assert.equal(warnByAnchor.get(getCueAnchorKey("s1", 5))?.[0]?.cueId, "c2");
  });

  it("sorts cues in script execution order, resolves getNextCueAfter, and computes execution states", () => {
    const cues: ScriptCueFlag[] = [
      {
        id: "c3",
        sceneId: "sc-2",
        lineIndex: 2,
        department: "FLY",
        cueNumber: "1",
        label: "Fly out backdrop",
        warnOffsetLines: 3,
      },
      {
        id: "c2",
        sceneId: "sc-1",
        lineIndex: 5,
        department: "SQ",
        cueNumber: "2",
        label: "Thunder",
        warnOffsetLines: 3,
      },
      {
        id: "c1",
        sceneId: "sc-1",
        lineIndex: 5,
        department: "LX",
        cueNumber: "10",
        label: "Lightning flash",
        warnOffsetLines: 3,
      },
      {
        id: "c0",
        sceneId: "sc-1",
        lineIndex: 1,
        department: "SPOT",
        cueNumber: "1",
        label: "Spot 1 on lead",
        warnOffsetLines: 2,
      },
    ];

    const sorted = sortScriptCuesInOrder(cues, ["sc-1", "sc-2"]);
    assert.deepEqual(
      sorted.map((c) => c.id),
      ["c0", "c1", "c2", "c3"]
    );

    assert.equal(getNextCueAfter(sorted, null)?.id, "c0");
    assert.equal(getNextCueAfter(sorted, "c0")?.id, "c1");
    assert.equal(getNextCueAfter(sorted, "c2")?.id, "c3");
    assert.equal(getNextCueAfter(sorted, "c3"), null);

    const states = computeCueExecutionStates(sorted, new Set(["c0", "c1"]));
    assert.equal(states["c0"], "fired");
    assert.equal(states["c1"], "fired");
    assert.equal(states["c2"], "standby");
    assert.equal(states["c3"], "upcoming");
  });

  it("exports a clean Calling Script Cue List CSV in scene/line order", () => {
    const cues = normalizeScriptCueFlags([
      {
        id: "c2",
        sceneId: "sc-2",
        lineIndex: 1,
        department: "FLY",
        cueNumber: "3",
        label: "Drop scrim, slow",
        warnOffsetLines: 4,
        autoFollowSec: 5,
      },
      {
        id: "c1",
        sceneId: "sc-1",
        lineIndex: 7,
        department: "LX",
        cueNumber: "12",
        label: "Warm wash",
        warnOffsetLines: 3,
      },
    ]);

    const csv = exportCallingScriptCueListCsv(cues, [
      { id: "sc-1", act: 1, sceneNumber: 1, title: "Prologue" },
      { id: "sc-2", act: 1, sceneNumber: 2, title: "Town Square" },
    ]);

    const lines = csv.split("\n");
    assert.equal(lines.length, 3);
    assert.equal(
      lines[0],
      "Act / Scene,Line #,Department,Cue #,Label,Warn Line,Auto-Follow (s)"
    );
    // sc-1 lineIndex 7 -> Line # 8, Warn Line = max(0, 7-3) + 1 = 5
    assert.equal(lines[1], "Act 1 Scene 1 — Prologue,8,LX,12,Warm wash,5,");
    // sc-2 lineIndex 1 -> Line # 2, Warn Line clamped to 0 -> 1, label quoted for comma
    assert.equal(
      lines[2],
      'Act 1 Scene 2 — Town Square,2,FLY,3,"Drop scrim, slow",1,5'
    );
  });
});
