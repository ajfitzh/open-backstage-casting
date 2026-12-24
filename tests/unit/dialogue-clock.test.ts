import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildWordTimingsSec,
  charIndexToWordIndex,
  estimateWordPlayheadIndex,
  shouldTriggerAnchoredCue,
  tokenizeLineWords,
} from "../../app/lib/dialogue-clock.ts";

describe("dialogue clock helpers", () => {
  it("tokenizes spoken words and ignores extra whitespace", () => {
    assert.deepEqual(tokenizeLineWords("  We  just gotta wait  "), [
      "We",
      "just",
      "gotta",
      "wait",
    ]);
    assert.deepEqual(tokenizeLineWords("   "), []);
  });

  it("adds punctuation pauses and falls back when the word rate is invalid", () => {
    const timed = buildWordTimingsSec(["Hello.", "there"]);
    assert.equal(timed.startsSec[0], 0);
    assert.ok(timed.totalDurationSec > timed.startsSec[1]!);
    const fallback = buildWordTimingsSec(["Hi"], 0);
    assert.equal(fallback.startsSec.length, 1);
  });

  it("estimates the active word playhead from elapsed seconds", () => {
    assert.equal(estimateWordPlayheadIndex("", 1), 0);
    assert.equal(estimateWordPlayheadIndex("Hello there", 0), 0);
    assert.equal(estimateWordPlayheadIndex("Hello there friend", 10), 2);
  });

  it("maps character offsets to word indexes", () => {
    assert.equal(charIndexToWordIndex("", 3), 0);
    assert.equal(charIndexToWordIndex("Hello there", 0), 0);
    assert.equal(charIndexToWordIndex("Hello there", 1), 1);
    assert.equal(charIndexToWordIndex("Hello there", 8), 2);
  });

  it("fires word-anchored cues only on the matching line at or after the word", () => {
    assert.equal(shouldTriggerAnchoredCue(undefined, "line-1", 0), true);
    assert.equal(
      shouldTriggerAnchoredCue({ timingMode: "beat" }, "line-1", 0),
      true
    );
    assert.equal(
      shouldTriggerAnchoredCue({ timingMode: "word" }, "line-1", 0),
      true
    );
    assert.equal(
      shouldTriggerAnchoredCue(
        { timingMode: "word", lineId: "line-1", wordIndex: 2 },
        "line-2",
        4
      ),
      false
    );
    assert.equal(
      shouldTriggerAnchoredCue(
        { timingMode: "word", lineId: "line-1", wordIndex: 2 },
        "line-1",
        1
      ),
      false
    );
    assert.equal(
      shouldTriggerAnchoredCue(
        { timingMode: "word", lineId: "line-1", wordIndex: 2 },
        "line-1",
        2
      ),
      true
    );
  });
});
