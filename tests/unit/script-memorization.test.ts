import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createInitialMemorizationState,
  maskLineText,
  maskWordBlackout,
  maskWordFirstLetter,
  resolveElementMemorization,
  setConcealmentLevel,
  setLineMastery,
  setMemorizationCharacter,
  shouldConcealScriptElement,
  summarizeMemorizationProgress,
  toggleLinePeek,
  toggleRevealAll,
  toggleWordPeek,
} from "../../app/lib/script-memorization.ts";

describe("Line masking: concealment modes, punctuation, contractions, and Unicode", () => {
  it("preserves leading/trailing punctuation, contractions, hyphens, and non-ASCII letters in first-letter mode", () => {
    assert.equal(maskWordFirstLetter("Hello,"), "H____,");
    assert.equal(maskWordFirstLetter("Don't"), "D__'_");
    assert.equal(maskWordFirstLetter("well-known"), "w___-_____");
    assert.equal(maskWordFirstLetter("“Café!”"), "“C___!”");
    assert.equal(maskWordFirstLetter("señor?"), "s____?");
    assert.equal(maskWordFirstLetter("Éclair"), "É_____");
    assert.equal(maskWordFirstLetter("I"), "I");
    assert.equal(maskWordFirstLetter("..."), "...");
  });

  it("redacts letters while preserving punctuation in blackout mode", () => {
    assert.equal(maskWordBlackout("Hello,"), "█████,");
    assert.equal(maskWordBlackout("Don't!"), "███'█!");
    assert.equal(maskWordBlackout("“Café”"), "“████”");
  });

  it("applies visible, first-letter, partial, and blackout modes to full lines", () => {
    const line = "I think there must be something wrong with me, Linus.";

    const visible = maskLineText(line, "visible");
    assert.equal(visible.displayText, line);
    assert.equal(visible.isConcealed, false);
    assert.equal(visible.concealedWordCount, 0);
    assert.equal(visible.totalWordCount, 10);

    const firstLetter = maskLineText(line, "first-letter");
    assert.equal(firstLetter.isConcealed, true);
    assert.equal(
      firstLetter.displayText,
      "I t____ t____ m___ b_ s________ w____ w___ m_, L____."
    );

    const partialZero = maskLineText(line, "partial", {
      partialHidePercent: 0,
      lineSeed: "el-1",
    });
    assert.equal(partialZero.isConcealed, false);
    assert.equal(partialZero.displayText, line);

    const partialHalf = maskLineText(line, "partial", {
      partialHidePercent: 50,
      lineSeed: "el-1",
    });
    assert.equal(partialHalf.isConcealed, true);
    assert.ok(
      partialHalf.concealedWordCount >= 1 &&
        partialHalf.concealedWordCount < partialHalf.totalWordCount
    );
    // Deterministic across repeated calls
    const partialHalfRepeat = maskLineText(line, "partial", {
      partialHidePercent: 50,
      lineSeed: "el-1",
    });
    assert.equal(partialHalf.displayText, partialHalfRepeat.displayText);

    const partialFull = maskLineText(line, "partial", {
      partialHidePercent: 100,
      lineSeed: "el-1",
    });
    assert.equal(partialFull.concealedWordCount, 10);

    const blackout = maskLineText(line, "blackout");
    assert.equal(blackout.isConcealed, true);
    assert.equal(blackout.concealedWordCount, 10);
    assert.ok(blackout.displayText.includes(","));
    assert.ok(blackout.displayText.endsWith("."));
    assert.equal(/[A-Za-z]/.test(blackout.displayText), false);
  });

  it("handles empty lines, whitespace-only lines, and punctuation-only lines gracefully", () => {
    const empty = maskLineText("", "blackout");
    assert.equal(empty.displayText, "");
    assert.equal(empty.isConcealed, false);
    assert.equal(empty.totalWordCount, 0);

    const spaces = maskLineText("   ", "first-letter");
    assert.equal(spaces.displayText, "   ");
    assert.equal(spaces.isConcealed, false);
    assert.equal(spaces.totalWordCount, 0);

    const punct = maskLineText("— ... !", "blackout");
    assert.equal(punct.displayText, "— ... !");
    assert.equal(punct.isConcealed, false);
  });
});

describe("Stage direction exclusion, multi-character lines, peek/reveal, and mastery tracking", () => {
  it("excludes stage directions, cues, transitions, and other characters while including multi-character lines", () => {
    const direction = {
      id: "d1",
      type: "stage_direction" as const,
      text: "Charlie Brown crosses downstage center.",
      characterIds: ["charlie"],
    };
    const otherCue = {
      id: "c1",
      type: "dialogue" as const,
      text: "Good grief, Charlie Brown!",
      characterIds: ["lucy"],
    };
    const unisonLyric = {
      id: "u1",
      type: "lyric" as const,
      text: "Christmastime is here!",
      characterIds: ["lucy", "charlie"],
    };

    assert.equal(shouldConcealScriptElement(direction, "charlie"), false);
    assert.equal(shouldConcealScriptElement(otherCue, "charlie"), false);
    assert.equal(shouldConcealScriptElement(unisonLyric, "charlie"), true);

    let state = createInitialMemorizationState("charlie");
    state = setConcealmentLevel(state, "blackout");

    const dirResolved = resolveElementMemorization(direction, state);
    assert.equal(dirResolved.isTargetLine, false);
    assert.equal(dirResolved.isConcealed, false);
    assert.equal(dirResolved.displayText, direction.text);

    const cueResolved = resolveElementMemorization(otherCue, state);
    assert.equal(cueResolved.isTargetLine, false);
    assert.equal(cueResolved.isConcealed, false);
    assert.equal(cueResolved.displayText, otherCue.text);

    const unisonResolved = resolveElementMemorization(unisonLyric, state);
    assert.equal(unisonResolved.isTargetLine, true);
    assert.equal(unisonResolved.isConcealed, true);
    assert.notEqual(unisonResolved.displayText, unisonLyric.text);
  });

  it("supports single-word peek, whole-line peek, reveal-all toggle, and character switch reset", () => {
    const line = {
      id: "l1",
      type: "dialogue" as const,
      text: "Good grief!",
      characterIds: ["charlie"],
    };

    let state = createInitialMemorizationState("charlie");
    state = setConcealmentLevel(state, "blackout");

    // Initially fully blacked out
    const masked = resolveElementMemorization(line, state);
    assert.equal(masked.displayText, "████ █████!");

    // Peek single word (index 0 -> "Good")
    state = toggleWordPeek(state, "l1", 0);
    const wordPeeked = resolveElementMemorization(line, state);
    assert.equal(wordPeeked.displayText, "Good █████!");
    assert.equal(wordPeeked.concealedWordCount, 1);

    // Peek whole line
    state = toggleLinePeek(state, "l1");
    const linePeeked = resolveElementMemorization(line, state);
    assert.equal(linePeeked.displayText, "Good grief!");
    assert.equal(linePeeked.isConcealed, false);

    // Un-peek whole line restores word-level state
    state = toggleLinePeek(state, "l1");
    assert.equal(resolveElementMemorization(line, state).displayText, "Good █████!");

    // Reveal All shows everything and clears peeks
    state = toggleRevealAll(state);
    assert.equal(state.revealAll, true);
    assert.equal(resolveElementMemorization(line, state).isConcealed, false);

    // Hide All re-conceals cleanly
    state = toggleRevealAll(state);
    assert.equal(state.revealAll, false);
    assert.equal(resolveElementMemorization(line, state).displayText, "████ █████!");

    // Switching character clears peeks
    state = toggleLinePeek(state, "l1");
    state = setMemorizationCharacter(state, "lucy");
    assert.deepEqual(state.peekedLineIds, {});
    assert.equal(state.characterId, "lucy");
  });

  it("tracks per-line mastery (got_it / needs_work / toggle-off) and summarizes session progress", () => {
    let state = createInitialMemorizationState("charlie");
    state = setLineMastery(state, "l1", "got_it");
    state = setLineMastery(state, "l2", "needs_work");
    state = setLineMastery(state, "l3", "got_it");

    const summary = summarizeMemorizationProgress(
      ["l1", "l2", "l3", "l4"],
      state.masteryByLineId
    );
    assert.deepEqual(summary, {
      totalTargetLines: 4,
      gotItCount: 2,
      needsWorkCount: 1,
      unmarkedCount: 1,
      masteryPercent: 50,
    });

    // Clicking the same mastery status toggles it back to unmarked
    state = setLineMastery(state, "l1", "got_it");
    assert.equal(state.masteryByLineId["l1"], undefined);
  });
});
