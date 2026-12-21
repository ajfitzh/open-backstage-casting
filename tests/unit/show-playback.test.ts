import test from "node:test";
import assert from "node:assert/strict";
import {
  DEMO_PLAY_THE_PLAY_SEQUENCE,
  WING_COORDINATES,
  evaluateShowPlayback,
  getShowTotalDurationMs,
} from "../../app/lib/show-playback.ts";

test("clamps cleanly at elapsedMs = 0 and totalDurationMs", () => {
  const total = getShowTotalDurationMs(DEMO_PLAY_THE_PLAY_SEQUENCE);
  assert.equal(total, 75000);

  const start = evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, -500);
  assert.equal(start.elapsedMs, 0);
  assert.equal(start.progress, 0);
  assert.equal(start.activeSegment.id, "seg-1-opening-dialogue");

  const end = evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, total + 10000);
  assert.equal(end.elapsedMs, total);
  assert.equal(end.progress, 1);
  assert.equal(end.activeSegment.id, "seg-6-curtain-call");
});

test("transitions across all 6 segments at exact boundaries", () => {
  assert.equal(
    evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 0).activeSegment.type,
    "dialogue"
  );
  assert.equal(
    evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 12000).activeSegment.type,
    "musical_dance"
  );
  assert.equal(
    evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 30000).activeSegment.type,
    "crew_transition"
  );
  assert.equal(
    evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 40000).activeSegment.type,
    "dialogue"
  );
  assert.equal(
    evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 52000).activeSegment.type,
    "crew_transition"
  );
  assert.equal(
    evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 62000).activeSegment.type,
    "curtain_call"
  );
});

test("attaches prop to crew during set_in and drops it on stage", () => {
  // seg-3-crew-set-in starts at 30,000ms and lasts 10,000ms.
  // At 32,500ms (segmentProgress = 0.25), crew is halfway carrying prop from offstage_left (4,50) to (28,40).
  const midCarry = evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 32500);
  const crew1 = midCarry.actors.find((a) => a.id === "crew-1");
  const crate = midCarry.props.find((p) => p.id === "prop-crate-1");
  assert.ok(crew1 && crate);
  assert.equal(crew1.carryingPropId, "prop-crate-1");
  assert.equal(crate.carriedByCrewId, "crew-1");
  assert.equal(crate.visible, true);
  assert.equal(crate.x, crew1.x);
  assert.equal(crate.y, crew1.y);
  assert.equal(crate.x, (WING_COORDINATES.offstage_left.x + 28) / 2);

  // At 37,500ms (segmentProgress = 0.75), crate is dropped cleanly at (28,40) while crew returns.
  const afterDrop = evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 37500);
  const droppedCrate = afterDrop.props.find((p) => p.id === "prop-crate-1");
  const returningCrew = afterDrop.actors.find((a) => a.id === "crew-1");
  assert.ok(droppedCrate && returningCrew);
  assert.equal(droppedCrate.carriedByCrewId, null);
  assert.equal(droppedCrate.x, 28);
  assert.equal(droppedCrate.y, 40);
  assert.equal(returningCrew.carryingPropId, null);
});

test("carries prop back offstage during strike transition", () => {
  // seg-5-crew-strike starts at 52,000ms and lasts 10,000ms.
  const afterStrike = evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 62000);
  const crate = afterStrike.props.find((p) => p.id === "prop-crate-1");
  assert.ok(crate);
  assert.equal(crate.visible, false);
  assert.equal(crate.x, WING_COORDINATES.offstage_left.x);
  assert.equal(crate.y, WING_COORDINATES.offstage_left.y);
});

test("positions cast in downstage-center line and triggers bow pose during curtain_call", () => {
  // seg-6-curtain-call starts at 62,000ms and lasts 13,000ms (walkRatio = 0.45).
  const bowFrame = evaluateShowPlayback(DEMO_PLAY_THE_PLAY_SEQUENCE, 72000);
  const aria = bowFrame.actors.find((a) => a.id === "cast-aria");
  const leo = bowFrame.actors.find((a) => a.id === "cast-leo");
  const maya = bowFrame.actors.find((a) => a.id === "cast-maya");
  assert.ok(aria && leo && maya);
  assert.equal(aria.y, 84);
  assert.equal(leo.y, 84);
  assert.equal(maya.y, 84);
  assert.equal(leo.x, 50);
  assert.equal(aria.pose, "bow");
  assert.equal(leo.pose, "bow");
  assert.equal(maya.pose, "bow");
});
