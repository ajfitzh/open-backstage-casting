import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildScriptCharacterNameMap,
  coerceActiveTimelineIndex,
  findFirstEligibleTimelineIndex,
  findNextEligibleTimelineIndex,
  findPreviousEligibleTimelineIndex,
  flattenScriptTimeline,
  getScriptElementSpeechText,
  isElementForCharacter,
  isSpeakableScriptElement,
  resolveScriptElementVisibility,
} from "../../app/lib/script-rehearsal.ts";
import type {
  ScriptCharacter,
  ScriptElement,
  ScriptElementType,
  ScriptScene,
} from "../../src/types/script.ts";

const characters: ScriptCharacter[] = [
  {
    id: "charlie-brown",
    scriptName: "CHARLIE BROWN",
    badgeColor: "#eab308",
  },
  {
    id: "linus",
    scriptName: "LINUS",
    badgeColor: "#3b82f6",
  },
  {
    id: "ensemble",
    scriptName: "ENSEMBLE",
    badgeColor: "#10b981",
  },
];

const scenes: ScriptScene[] = [
  {
    id: "scene-1",
    act: 1,
    sceneNumber: 1,
    title: "Opening",
    elements: [
      {
        id: "e1",
        type: "stage_direction",
        text: "Lights rise on an empty stage.",
      },
      {
        id: "e2",
        type: "dialogue",
        characterIds: ["charlie-brown"],
        parenthetical: "quietly",
        text: "Is anybody here?",
      },
      {
        id: "e3",
        type: "dialogue",
        characterIds: ["linus"],
        text: "I am right behind you.",
      },
      {
        id: "e4",
        type: "lyric",
        characterIds: ["charlie-brown", "ensemble"],
        text: "♪ We are ready to begin.",
      },
      {
        id: "e5",
        type: "cue",
        text: "Sound cue one.",
      },
      {
        id: "e6",
        type: "song",
        text: "Contents",
        presentation: {
          tocNoise: true,
        },
      },
    ],
  },
  {
    id: "scene-2",
    act: 1,
    sceneNumber: 2,
    title: "Second Scene",
    elements: [
      {
        id: "e7",
        type: "vamp",
        text: "Vamp until the entrance is complete.",
      },
      {
        id: "e8",
        type: "underscore",
        text: "Underscore continues beneath the scene.",
      },
    ],
  },
];

describe("script rehearsal timeline", () => {
  it("flattens scenes and elements in authored order", () => {
    const timeline = flattenScriptTimeline(scenes);

    assert.equal(timeline.length, 8);
    assert.deepEqual(
      timeline.map((entry) => entry.element.id),
      ["e1", "e2", "e3", "e4", "e5", "e6", "e7", "e8"]
    );
    assert.equal(timeline[0].timelineIndex, 0);
    assert.equal(timeline[6].sceneId, "scene-2");
    assert.equal(timeline[6].sceneTitle, "Second Scene");
    assert.equal(timeline[6].elementIndex, 0);
  });

  it("filters the timeline to a selected scene", () => {
    const timeline = flattenScriptTimeline(scenes, "scene-2");

    assert.deepEqual(
      timeline.map((entry) => entry.element.id),
      ["e7", "e8"]
    );
    assert.deepEqual(
      timeline.map((entry) => entry.timelineIndex),
      [0, 1]
    );
  });

  it("returns an empty timeline for an unknown scene", () => {
    assert.deepEqual(flattenScriptTimeline(scenes, "missing-scene"), []);
  });
});

describe("script rehearsal character and visibility behavior", () => {
  const charlieLine = scenes[0].elements[1];
  const linusLine = scenes[0].elements[2];
  const unisonLyric = scenes[0].elements[3];
  const frontMatter = scenes[0].elements[5];

  it("matches single-character and multi-character performance blocks", () => {
    assert.equal(isElementForCharacter(charlieLine, "charlie-brown"), true);
    assert.equal(isElementForCharacter(linusLine, "charlie-brown"), false);
    assert.equal(isElementForCharacter(unisonLyric, "charlie-brown"), true);
    assert.equal(isElementForCharacter(unisonLyric, "ensemble"), true);
  });

  it("does not treat directions or cues as actor lines", () => {
    assert.equal(
      isElementForCharacter(scenes[0].elements[0], "charlie-brown"),
      false
    );
    assert.equal(
      isElementForCharacter(scenes[0].elements[4], "charlie-brown"),
      false
    );
  });

  it("resolves Read All, Dim My Character, and Hide My Character", () => {
    assert.equal(
      resolveScriptElementVisibility(
        charlieLine,
        "charlie-brown",
        "read_all",
        "show"
      ),
      "normal"
    );
    assert.equal(
      resolveScriptElementVisibility(
        charlieLine,
        "charlie-brown",
        "dim_my_character",
        "show"
      ),
      "dim"
    );
    assert.equal(
      resolveScriptElementVisibility(
        charlieLine,
        "charlie-brown",
        "hide_my_character",
        "show"
      ),
      "hidden"
    );
    assert.equal(
      resolveScriptElementVisibility(
        linusLine,
        "charlie-brown",
        "hide_my_character",
        "show"
      ),
      "normal"
    );
  });

  it("applies front-matter show, dim, and hide behavior", () => {
    assert.equal(
      resolveScriptElementVisibility(
        frontMatter,
        "charlie-brown",
        "read_all",
        "show"
      ),
      "normal"
    );
    assert.equal(
      resolveScriptElementVisibility(
        frontMatter,
        "charlie-brown",
        "read_all",
        "dim"
      ),
      "dim"
    );
    assert.equal(
      resolveScriptElementVisibility(
        frontMatter,
        "charlie-brown",
        "read_all",
        "hide"
      ),
      "hidden"
    );
  });
});

describe("script rehearsal speech helpers", () => {
  it("builds a character-name lookup", () => {
    assert.deepEqual(buildScriptCharacterNameMap(characters), {
      "charlie-brown": "CHARLIE BROWN",
      linus: "LINUS",
      ensemble: "ENSEMBLE",
    });
  });

  it("formats dialogue with character and parenthetical context", () => {
    const names = buildScriptCharacterNameMap(characters);
    const spoken = getScriptElementSpeechText(scenes[0].elements[1], names);

    assert.equal(spoken, "CHARLIE BROWN. quietly. Is anybody here?");
  });

  it("formats multi-character lyrics and strips decorative music notes", () => {
    const names = buildScriptCharacterNameMap(characters);
    const spoken = getScriptElementSpeechText(scenes[0].elements[3], names);

    assert.equal(
      spoken,
      "CHARLIE BROWN and ENSEMBLE. We are ready to begin."
    );
  });

  it("reads directions and cues without adding a character", () => {
    assert.equal(
      getScriptElementSpeechText(scenes[0].elements[0]),
      "Lights rise on an empty stage."
    );
    assert.equal(
      getScriptElementSpeechText(scenes[0].elements[4]),
      "Sound cue one."
    );
  });

  it("recognizes every supported theatrical block type", () => {
    const types: ScriptElementType[] = [
      "dialogue",
      "lyric",
      "stage_direction",
      "musical_cue",
      "transition",
      "song",
      "cue",
      "vamp",
      "underscore",
    ];

    for (const type of types) {
      const element: ScriptElement = {
        id: `type-${type}`,
        type,
        text: `Example ${type}`,
      };
      assert.equal(isSpeakableScriptElement(element), true, type);
    }

    assert.equal(
      isSpeakableScriptElement({
        id: "blank",
        type: "dialogue",
        text: "   ",
      }),
      false
    );
  });
});

describe("script rehearsal navigation", () => {
  const timeline = flattenScriptTimeline(scenes);

  it("finds first, next, and previous eligible blocks", () => {
    assert.equal(findFirstEligibleTimelineIndex(timeline), 0);
    assert.equal(findNextEligibleTimelineIndex(timeline, 0), 1);
    assert.equal(findPreviousEligibleTimelineIndex(timeline, 2), 1);
  });

  it("returns null at timeline boundaries", () => {
    assert.equal(
      findPreviousEligibleTimelineIndex(timeline, 0),
      null
    );
    assert.equal(
      findNextEligibleTimelineIndex(timeline, timeline.length - 1),
      null
    );
  });

  it("skips the selected character without skipping directions or other actors", () => {
    const options = {
      selectedCharacterId: "charlie-brown",
      skipSelectedCharacter: true,
    };

    assert.equal(
      findNextEligibleTimelineIndex(timeline, 0, options),
      2
    );
    assert.equal(timeline[2].element.id, "e3");
  });

  it("skips hidden character lines during navigation", () => {
    const options = {
      selectedCharacterId: "charlie-brown",
      characterVisibilityMode: "hide_my_character" as const,
    };

    assert.equal(
      findNextEligibleTimelineIndex(timeline, 0, options),
      2
    );
  });

  it("skips hidden front matter", () => {
    const options = {
      frontMatterVisibilityMode: "hide" as const,
    };

    assert.equal(
      findNextEligibleTimelineIndex(timeline, 4, options),
      6
    );
  });

  it("coerces a newly hidden active item to another eligible block", () => {
    const options = {
      selectedCharacterId: "charlie-brown",
      characterVisibilityMode: "hide_my_character" as const,
    };

    assert.equal(coerceActiveTimelineIndex(timeline, 1, options), 2);
  });

  it("handles an empty timeline", () => {
    assert.equal(findFirstEligibleTimelineIndex([]), null);
    assert.equal(findNextEligibleTimelineIndex([], 0), null);
    assert.equal(findPreviousEligibleTimelineIndex([], 0), null);
    assert.equal(coerceActiveTimelineIndex([], 0), null);
  });
});
