import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  resolveBlockingAtLine,
  findNextKeyframeIndex,
  findPrevKeyframeIndex,
  parseScriptText,
  type ScriptLineBlockingState,
} from "../../app/lib/blocking-script.ts";
import { assertSoftLatencyBudget } from "../helpers/timing.ts";

describe("resolveBlockingAtLine", () => {
  const defaultState: ScriptLineBlockingState = {
    tokens: [{ id: "1", personId: 1, label: "LIZ", x: 20, y: 50 }],
  };
  const keyframeA: ScriptLineBlockingState = {
    tokens: [{ id: "1", personId: 1, label: "LIZ", x: 50, y: 50 }],
    notes: "Cross to CS",
  };
  const keyframeB: ScriptLineBlockingState = {
    tokens: [
      { id: "1", personId: 1, label: "LIZ", x: 75, y: 40 },
      { id: "2", personId: 2, label: "CHARLIE", x: 30, y: 60 },
    ],
  };

  const lines = [
    { blockingState: null },
    { blockingState: keyframeA },
    { blockingState: null },
    { blockingState: null },
    { blockingState: keyframeB },
    { blockingState: null },
  ];

  it("falls back to defaultBlockingState before the first keyframe", () => {
    const res = resolveBlockingAtLine(lines, 0, defaultState);
    assert.deepEqual(res.blockingState, defaultState);
    assert.equal(res.isKeyframeOnThisLine, false);
    assert.equal(res.keyframeLineIndex, null);
    assert.equal(res.previousBlockingState, null);
  });

  it("returns isKeyframeOnThisLine=true and default as previousBlockingState on first keyframe", () => {
    const res = resolveBlockingAtLine(lines, 1, defaultState);
    assert.deepEqual(res.blockingState, keyframeA);
    assert.equal(res.isKeyframeOnThisLine, true);
    assert.equal(res.keyframeLineIndex, 1);
    assert.deepEqual(res.previousBlockingState, defaultState);
  });

  it("inherits the most recent preceding keyframe across sparse null lines", () => {
    const res = resolveBlockingAtLine(lines, 3, defaultState);
    assert.deepEqual(res.blockingState, keyframeA);
    assert.equal(res.isKeyframeOnThisLine, false);
    assert.equal(res.keyframeLineIndex, 1);
    assert.deepEqual(res.previousBlockingState, defaultState);
  });

  it("treats an explicit empty token state as a keyframe that stops inheritance", () => {
    const emptyStage: ScriptLineBlockingState = {
      tokens: [],
    };
    const linesWithEmptyStage = [
      { blockingState: keyframeA },
      { blockingState: null },
      { blockingState: emptyStage },
      { blockingState: null },
    ];

    const onEmptyStage = resolveBlockingAtLine(
      linesWithEmptyStage,
      2,
      defaultState
    );
    assert.deepEqual(onEmptyStage.blockingState, emptyStage);
    assert.equal(onEmptyStage.isKeyframeOnThisLine, true);
    assert.equal(onEmptyStage.keyframeLineIndex, 2);
    assert.deepEqual(onEmptyStage.previousBlockingState, keyframeA);

    const afterEmptyStage = resolveBlockingAtLine(
      linesWithEmptyStage,
      3,
      defaultState
    );
    assert.deepEqual(afterEmptyStage.blockingState, emptyStage);
    assert.equal(afterEmptyStage.isKeyframeOnThisLine, false);
    assert.equal(afterEmptyStage.keyframeLineIndex, 2);
    assert.deepEqual(afterEmptyStage.previousBlockingState, keyframeA);
  });

  it("returns prior keyframe as previousBlockingState on subsequent keyframes", () => {
    const res = resolveBlockingAtLine(lines, 4, defaultState);
    assert.deepEqual(res.blockingState, keyframeB);
    assert.equal(res.isKeyframeOnThisLine, true);
    assert.equal(res.keyframeLineIndex, 4);
    assert.deepEqual(res.previousBlockingState, keyframeA);
  });

  it("clamps out-of-range indices and handles empty arrays", () => {
    const high = resolveBlockingAtLine(lines, 99, defaultState);
    assert.deepEqual(high.blockingState, keyframeB);
    assert.equal(high.isKeyframeOnThisLine, false);

    const empty = resolveBlockingAtLine([], 0, defaultState);
    assert.deepEqual(empty.blockingState, defaultState);
    assert.equal(empty.isKeyframeOnThisLine, false);
  });

  it("finds next and previous keyframe indices accurately", () => {
    assert.equal(findNextKeyframeIndex(lines, 0), 1);
    assert.equal(findNextKeyframeIndex(lines, 1), 4);
    assert.equal(findNextKeyframeIndex(lines, 4), null);
    assert.equal(findPrevKeyframeIndex(lines, 5), 4);
    assert.equal(findPrevKeyframeIndex(lines, 4), 1);
    assert.equal(findPrevKeyframeIndex(lines, 1), null);
  });
});

describe("parseScriptText (bulkImportSceneScript parser)", () => {
  it("parses CHARACTER: Line, parenthetical stage directions, and lyrics", () => {
    const raw = `
(Lights up on Stage Left.)
LIZ: Oh hi!
CHARLIE BROWN: Good grief, I missed my cue.
[CHARLIE crosses to Center Stage]
LIZ: ♪ We're putting on a show!
`;
    const parsed = parseScriptText(raw);
    assert.equal(parsed.length, 5);

    assert.equal(parsed[0].lineType, "stage_direction");
    assert.equal(parsed[0].characterName, null);
    assert.equal(parsed[0].lineText, "(Lights up on Stage Left.)");

    assert.equal(parsed[1].lineType, "dialogue");
    assert.equal(parsed[1].characterName, "LIZ");
    assert.equal(parsed[1].lineText, "Oh hi!");

    assert.equal(parsed[2].lineType, "dialogue");
    assert.equal(parsed[2].characterName, "CHARLIE BROWN");
    assert.equal(parsed[2].lineText, "Good grief, I missed my cue.");

    assert.equal(parsed[3].lineType, "stage_direction");
    assert.equal(parsed[3].characterName, null);

    assert.equal(parsed[4].lineType, "lyric");
    assert.equal(parsed[4].characterName, "LIZ");
    assert.equal(parsed[4].sortOrder, 5);
  });

  it("parses CHARACTER\\nLine screenplay cue blocks", () => {
    const raw = `
CHARLIE BROWN
Good grief!
Why does this always happen to me?

LUCY
Because you never listen.
`;
    const parsed = parseScriptText(raw);
    assert.equal(parsed.length, 3);
    assert.equal(parsed[0].characterName, "CHARLIE BROWN");
    assert.equal(parsed[0].lineText, "Good grief!");
    assert.equal(parsed[1].characterName, "CHARLIE BROWN");
    assert.equal(parsed[1].lineText, "Why does this always happen to me?");
    assert.equal(parsed[2].characterName, "LUCY");
    assert.equal(parsed[2].lineText, "Because you never listen.");
  });

  it("parses fenced JSON arrays from LLM exports including blockingState", () => {
    const raw = `\`\`\`json
[
  { "type": "stage_direction", "text": "(Lights up)" },
  {
    "character": "LIZ",
    "line": "Oh hi!",
    "blockingState": {
      "tokens": [{ "id": "10", "personId": 10, "label": "LIZ", "x": 45.25, "y": 60 }]
    }
  }
]
\`\`\``;
    const parsed = parseScriptText(raw);
    assert.equal(parsed.length, 2);
    assert.equal(parsed[0].lineType, "stage_direction");
    assert.equal(parsed[0].characterName, null);
    assert.equal(parsed[1].lineType, "dialogue");
    assert.equal(parsed[1].characterName, "LIZ");
    assert.equal(parsed[1].lineText, "Oh hi!");
    assert.ok(parsed[1].blockingState);
    assert.equal(parsed[1].blockingState.tokens.length, 1);
    assert.equal(parsed[1].blockingState.tokens[0].x, 45.3);
  });

  it("preserves an explicit empty blocking state from JSON input", () => {
    const parsed = parseScriptText(
      JSON.stringify([
        {
          character: "LIZ",
          line: "Everyone exits.",
          blockingState: {
            tokens: [],
          },
        },
      ])
    );

    assert.equal(parsed.length, 1);
    assert.deepEqual(parsed[0].blockingState, {
      tokens: [],
    });
  });

  it("returns empty array for blank input", () => {
    assert.deepEqual(parseScriptText("   \n\n  "), []);
  });
});

describe("blocking-script performance guardrails", () => {
  it("resolves sparse keyframes across 500 lines well within latency budget", () => {
    const defaultState: ScriptLineBlockingState = {
      tokens: [{ id: "1", personId: 1, label: "LIZ", x: 10, y: 50 }],
    };
    const bigLines = Array.from({ length: 500 }, (_, i) => ({
      blockingState:
        i % 25 === 0
          ? {
              tokens: [
                {
                  id: "1",
                  personId: 1,
                  label: "LIZ",
                  x: (i % 90) + 5,
                  y: 50,
                },
              ],
            }
          : null,
    }));

    const { result } = assertSoftLatencyBudget(
      "resolveBlockingAtLine (500 lines x 500 lookups)",
      50,
      () => {
        let lastResolved = resolveBlockingAtLine(bigLines, 0, defaultState);
        for (let idx = 0; idx < bigLines.length; idx += 1) {
          lastResolved = resolveBlockingAtLine(bigLines, idx, defaultState);
        }
        return lastResolved;
      }
    );

    assert.equal(result.keyframeLineIndex, 475);
  });

  it("parses a 500-line script well within latency budget", () => {
    const rawScript = Array.from({ length: 500 }, (_, i) =>
      i % 10 === 0
        ? `(Actor ${i} crosses downstage center)`
        : `CHARLIE ${i % 5}: This is dialogue line number ${i + 1} for rehearsal.`
    ).join("\n");

    const { result } = assertSoftLatencyBudget(
      "parseScriptText (500 lines)",
      75,
      () => parseScriptText(rawScript)
    );

    assert.equal(result.length, 500);
  });
});
