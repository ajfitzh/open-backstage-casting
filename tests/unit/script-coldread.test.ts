import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  advanceColdRead,
  assignVoicesToCharacters,
  buildColdReadQueue,
  clampPacingMultiplier,
  clampSpeechRate,
  computeCharacterPitch,
  countSpokenWords,
  createInitialColdReadState,
  estimateActorPauseMs,
  handleColdReadSpaceAction,
  jumpToColdReadTimelineKey,
  pauseColdRead,
  replayCurrentOrPreviousCue,
  restartColdRead,
  resumeColdRead,
  skipColdReadNext,
  skipColdReadPrevious,
  startColdRead,
  tickActorCountdown,
  toggleColdReadPlayPause,
  type ColdReadVoiceDescriptor,
} from "../../app/lib/script-coldread.ts";
import type { ScriptScene } from "../../src/types/script.ts";

const sampleScenes: ScriptScene[] = [
  {
    id: "scene-1",
    act: 1,
    sceneNumber: 1,
    title: "The Wall",
    elements: [
      {
        id: "fm-1",
        type: "song",
        text: "Table of Contents",
        presentation: { tocNoise: true },
      },
      {
        id: "sd-1",
        type: "stage_direction",
        text: "Lights rise on the brick wall.",
      },
      {
        id: "c-1",
        type: "dialogue",
        characterIds: ["lucy"],
        text: "You are standing in my spot again.",
      },
      {
        id: "c-2",
        type: "dialogue",
        characterIds: ["linus"],
        text: "Charlie Brown, did you bring the kite?",
      },
      {
        id: "a-1",
        type: "dialogue",
        characterIds: ["charlie-brown"],
        text: "Yes, I brought it, though the wind feels ominous today.",
      },
      {
        id: "a-2",
        type: "dialogue",
        characterIds: ["charlie-brown"],
        text: "Wait, is that the kite-eating tree?",
      },
      {
        id: "sd-2",
        type: "stage_direction",
        text: "A gust of wind rattles the branches.",
      },
      {
        id: "c-3",
        type: "dialogue",
        characterIds: ["lucy"],
        text: "Hold onto the string!",
      },
      {
        id: "u-1",
        type: "lyric",
        characterIds: ["charlie-brown", "linus", "lucy"],
        text: "♪ Up goes the kite into the autumn sky!",
      },
      {
        id: "blank-1",
        type: "dialogue",
        characterIds: ["linus"],
        text: "   ",
      },
    ],
  },
];

const sampleVoices: ColdReadVoiceDescriptor[] = [
  { voiceURI: "v-en-2", name: "Samantha", lang: "en-US" },
  { voiceURI: "v-en-1", name: "Alex", lang: "en-US" },
  { voiceURI: "v-en-3", name: "Daniel", lang: "en-GB" },
  { voiceURI: "v-fr-1", name: "Thomas", lang: "fr-FR" },
];

describe("ColdRead queue generation and filtering", () => {
  it("builds a full-scene queue distinguishing cues and actor lines while skipping stage directions and front matter by default", () => {
    const queue = buildColdReadQueue(sampleScenes, {
      selectedCharacterId: "charlie-brown",
      scopeMode: "full_scene",
      includeStageDirections: false,
    });

    assert.deepEqual(
      queue.map((item) => ({ id: item.elementId, role: item.role })),
      [
        { id: "c-1", role: "cue" },
        { id: "c-2", role: "cue" },
        { id: "a-1", role: "actor" },
        { id: "a-2", role: "actor" },
        { id: "c-3", role: "cue" },
        { id: "u-1", role: "actor" },
      ]
    );

    assert.equal(queue[0].estimatedPauseMs, 0);
    assert.ok(queue[2].estimatedPauseMs >= 1500);
    assert.equal(queue[5].isUnison, true);
    assert.equal(queue[5].speechText, "Up goes the kite into the autumn sky!");
  });

  it("includes stage directions when includeStageDirections is enabled", () => {
    const queue = buildColdReadQueue(sampleScenes, {
      selectedCharacterId: "charlie-brown",
      scopeMode: "full_scene",
      includeStageDirections: true,
    });

    assert.deepEqual(
      queue.map((item) => ({ id: item.elementId, role: item.role })),
      [
        { id: "sd-1", role: "stage_direction" },
        { id: "c-1", role: "cue" },
        { id: "c-2", role: "cue" },
        { id: "a-1", role: "actor" },
        { id: "a-2", role: "actor" },
        { id: "sd-2", role: "stage_direction" },
        { id: "c-3", role: "cue" },
        { id: "u-1", role: "actor" },
      ]
    );
  });

  it("builds a cue-only queue keeping only the immediately preceding cue before actor lines and preserving back-to-back actor lines", () => {
    const queue = buildColdReadQueue(sampleScenes, {
      selectedCharacterId: "charlie-brown",
      scopeMode: "cue_only",
      includeStageDirections: false,
    });

    assert.deepEqual(
      queue.map((item) => ({
        queueIndex: item.queueIndex,
        id: item.elementId,
        role: item.role,
      })),
      [
        { queueIndex: 0, id: "c-2", role: "cue" },
        { queueIndex: 1, id: "a-1", role: "actor" },
        { queueIndex: 2, id: "a-2", role: "actor" },
        { queueIndex: 3, id: "c-3", role: "cue" },
        { queueIndex: 4, id: "u-1", role: "actor" },
      ]
    );
  });

  it("treats multi-character unison lines as cues when the selected character is not one of the speakers", () => {
    const queue = buildColdReadQueue(sampleScenes, {
      selectedCharacterId: "snoopy",
      scopeMode: "full_scene",
    });

    const unisonItem = queue.find((item) => item.elementId === "u-1");
    assert.ok(unisonItem);
    assert.equal(unisonItem.role, "cue");
    assert.equal(unisonItem.isUnison, true);
    assert.equal(unisonItem.estimatedPauseMs, 0);
  });

  it("returns an empty queue for empty scenes or when cue-only has no lines for the selected actor", () => {
    assert.deepEqual(
      buildColdReadQueue([], { selectedCharacterId: "charlie-brown" }),
      []
    );
    assert.deepEqual(
      buildColdReadQueue(sampleScenes, {
        selectedCharacterId: "snoopy",
        scopeMode: "cue_only",
      }),
      []
    );
  });
});

describe("ColdRead actor pause duration calculation", () => {
  it("counts spoken words while ignoring decorative music notes and punctuation-only tokens", () => {
    assert.equal(countSpokenWords("♪ We are ready — now!"), 4);
    assert.equal(countSpokenWords("   ...   "), 0);
    assert.equal(countSpokenWords(""), 0);
  });

  it("scales estimated pause duration with word count and pacing multiplier", () => {
    const shortLineMs = estimateActorPauseMs("Yes.", { pacingMultiplier: 1.0 });
    const mediumLineMs = estimateActorPauseMs(
      "I think we should rehearse this scene one more time before opening night.",
      { pacingMultiplier: 1.0 }
    );
    const slowerLineMs = estimateActorPauseMs(
      "I think we should rehearse this scene one more time before opening night.",
      { pacingMultiplier: 1.5 }
    );

    assert.equal(shortLineMs, 1500); // clamped to minPauseMs
    assert.ok(mediumLineMs > shortLineMs);
    assert.ok(slowerLineMs > mediumLineMs);
  });

  it("clamps very long monologues to maxPauseMs and speech/pacing controls safely", () => {
    const hugeMonologue = Array.from({ length: 400 }, () => "word").join(" ");
    assert.equal(estimateActorPauseMs(hugeMonologue), 30000);

    assert.equal(clampSpeechRate(0.1), 0.5);
    assert.equal(clampSpeechRate(3.0), 2.0);
    assert.equal(clampSpeechRate(Number.NaN), 1.0);
    assert.equal(clampPacingMultiplier(0.2), 0.5);
    assert.equal(clampPacingMultiplier(5.0), 2.5);
  });
});

describe("ColdRead voice-to-character assignment", () => {
  it("deterministically assigns distinct preferred-language voices across characters", () => {
    const mapA = assignVoicesToCharacters(
      ["lucy", "linus", "charlie-brown"],
      sampleVoices,
      "en"
    );
    const mapB = assignVoicesToCharacters(
      ["lucy", "linus", "charlie-brown"],
      [...sampleVoices].reverse(),
      "en"
    );

    assert.deepEqual(mapA, mapB);
    assert.equal(mapA.lucy?.name, "Alex");
    assert.equal(mapA.linus?.name, "Daniel");
    assert.equal(mapA["charlie-brown"]?.name, "Samantha");
  });

  it("wraps deterministically when there are more characters than voices and falls back cleanly when no voices exist", () => {
    const singleVoiceMap = assignVoicesToCharacters(
      ["lucy", "linus"],
      [sampleVoices[3]],
      "en"
    );
    assert.equal(singleVoiceMap.lucy?.name, "Thomas");
    assert.equal(singleVoiceMap.linus?.name, "Thomas");

    const emptyMap = assignVoicesToCharacters(["lucy", "linus"], []);
    assert.deepEqual(emptyMap, { lucy: null, linus: null });

    const pitch = computeCharacterPitch("lucy");
    assert.ok(pitch >= 0.92 && pitch <= 1.1);
    assert.equal(computeCharacterPitch("lucy"), pitch);
    assert.equal(computeCharacterPitch(null), 1.0);
  });
});

describe("ColdRead state transitions", () => {
  const queue = buildColdReadQueue(sampleScenes, {
    selectedCharacterId: "charlie-brown",
    scopeMode: "cue_only",
    includeStageDirections: false,
  });
  // queue: [0: c-2 (cue), 1: a-1 (actor), 2: a-2 (actor), 3: c-3 (cue), 4: u-1 (actor)]

  it("transitions through start -> speaking_cue -> waiting_for_actor -> back-to-back actor -> cue -> completed", () => {
    let state = createInitialColdReadState({ enabled: true });
    state = startColdRead(state, queue);
    assert.equal(state.status, "speaking_cue");
    assert.equal(state.currentQueueIndex, 0);

    // Cue finishes -> enters first actor turn
    state = advanceColdRead(state, queue);
    assert.equal(state.status, "waiting_for_actor");
    assert.equal(state.currentQueueIndex, 1);
    assert.equal(state.actorRemainingMs, queue[1].estimatedPauseMs);

    // Spacebar advances immediately on actor turn -> enters second back-to-back actor turn
    state = handleColdReadSpaceAction(state, queue);
    assert.equal(state.status, "waiting_for_actor");
    assert.equal(state.currentQueueIndex, 2);
    assert.equal(state.completedTurns, 1);

    // Next actor turn finishes -> enters next cue
    state = advanceColdRead(state, queue);
    assert.equal(state.status, "speaking_cue");
    assert.equal(state.currentQueueIndex, 3);
    assert.equal(state.completedTurns, 2);

    // Cue finishes -> unison actor turn
    state = advanceColdRead(state, queue);
    assert.equal(state.status, "waiting_for_actor");
    assert.equal(state.currentQueueIndex, 4);

    // Final turn finishes -> completed
    state = advanceColdRead(state, queue);
    assert.equal(state.status, "completed");
    assert.equal(state.completedTurns, 3);
  });

  it("preserves remaining actor countdown across pause and resume and auto-advances when countdown hits zero", () => {
    let state = createInitialColdReadState({
      enabled: true,
      advanceMode: "auto_timer",
    });
    state = startColdRead(state, queue, 1);
    const initialMs = state.actorRemainingMs;
    assert.equal(state.status, "waiting_for_actor");

    state = tickActorCountdown(state, queue, 500);
    assert.equal(state.actorRemainingMs, initialMs - 500);

    // Pause preserves remaining time
    state = pauseColdRead(state);
    assert.equal(state.status, "paused");
    assert.equal(state.actorRemainingMs, initialMs - 500);

    // Ticking while paused does nothing
    assert.deepEqual(tickActorCountdown(state, queue, 500), state);

    // Resume keeps remaining time
    state = resumeColdRead(state, queue);
    assert.equal(state.status, "waiting_for_actor");
    assert.equal(state.actorRemainingMs, initialMs - 500);

    // Remaining time expires -> auto-advances to queue index 2
    state = tickActorCountdown(state, queue, initialMs);
    assert.equal(state.currentQueueIndex, 2);
    assert.equal(state.status, "waiting_for_actor");
    assert.equal(state.completedTurns, 1);
  });

  it("does not auto-advance on countdown ticks in manual mode", () => {
    let state = createInitialColdReadState({
      enabled: true,
      advanceMode: "manual",
    });
    state = startColdRead(state, queue, 1);
    const ticked = tickActorCountdown(state, queue, 60_000);
    assert.deepEqual(ticked, state);
  });

  it("replays the preceding cue when on an actor turn (including the second of back-to-back actor lines)", () => {
    let state = createInitialColdReadState({ enabled: true });
    state = startColdRead(state, queue, 2); // a-2 (second back-to-back actor line)
    assert.equal(state.status, "waiting_for_actor");

    const replayed = replayCurrentOrPreviousCue(state, queue);
    assert.equal(replayed.status, "speaking_cue");
    assert.equal(replayed.currentQueueIndex, 0); // jumps back past a-1 to c-2
  });

  it("supports toggle play/pause, skip prev/next, restart, jumpToTimelineKey, and empty-queue safety", () => {
    let state = createInitialColdReadState({ enabled: true });
    state = toggleColdReadPlayPause(state, queue);
    assert.equal(state.status, "speaking_cue");

    state = toggleColdReadPlayPause(state, queue);
    assert.equal(state.status, "paused");

    state = skipColdReadNext(state, queue);
    assert.equal(state.currentQueueIndex, 1);
    assert.equal(state.status, "paused");

    state = skipColdReadPrevious(state, queue);
    assert.equal(state.currentQueueIndex, 0);
    assert.equal(state.status, "paused");

    state = jumpToColdReadTimelineKey(state, queue, "scene-1:c-3");
    assert.equal(state.currentQueueIndex, 3);

    state = restartColdRead(state, queue);
    assert.equal(state.currentQueueIndex, 0);
    assert.equal(state.status, "speaking_cue");
    assert.equal(state.completedTurns, 0);

    // Empty queue handling
    const emptyStarted = startColdRead(createInitialColdReadState(), []);
    assert.equal(emptyStarted.status, "completed");
    assert.equal(emptyStarted.currentQueueIndex, -1);
  });
});
