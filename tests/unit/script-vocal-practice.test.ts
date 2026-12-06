import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseMusicXml } from "../../app/lib/musicxml-sync.ts";
import {
  DEFAULT_VOCAL_PRACTICE_SPEED,
  MAX_VOCAL_PRACTICE_SPEED,
  MIN_VOCAL_PRACTICE_SPEED,
  VOCAL_PRACTICE_SPEED_PRESETS,
  applyMeasureLoop,
  clampPlaybackSpeed,
  clampPreRollSec,
  clearLoopBounds,
  computeScrubTarget,
  computeTimelinePercent,
  createInitialVocalPracticeState,
  evaluateLoopWrap,
  extractVocalPracticeTracks,
  formatPlaybackSpeed,
  formatPracticeTime,
  normalizeLoopBounds,
  resolveLoopBoundsFromMeasures,
  setLoopPointA,
  setLoopPointB,
  toggleLoopEnabled,
} from "../../app/lib/script-vocal-practice.ts";
import type { ScriptScene } from "../../src/types/script.ts";

const SAMPLE_MUSICXML = `<?xml version="1.0" encoding="UTF-8"?>
<score-partwise version="3.1">
  <work><work-title>Vocal Warmup Suite</work-title></work>
  <part-list><score-part id="P1"><part-name>Vocal</part-name></score-part></part-list>
  <part id="P1">
    <measure number="1">
      <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
      <direction><direction-type><rehearsal>A</rehearsal></direction-type><sound tempo="120"/></direction>
    </measure>
    <measure number="2"></measure>
    <measure number="3">
      <attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
      <direction><sound tempo="90"/></direction>
    </measure>
    <measure number="4"></measure>
  </part>
</score-partwise>`;

describe("Vocal Practice A-B loop bound normalization and clamping", () => {
  it("normalizes valid in-range A-B bounds cleanly", () => {
    const result = normalizeLoopBounds(12.5, 28.25, 120);
    assert.deepEqual(result.bounds, { startSec: 12.5, endSec: 28.25 });
    assert.equal(result.wasSwapped, false);
    assert.equal(result.wasClamped, false);
  });

  it("swaps A and B points gracefully when A > B", () => {
    const result = normalizeLoopBounds(45, 15, 120);
    assert.deepEqual(result.bounds, { startSec: 15, endSec: 45 });
    assert.equal(result.wasSwapped, true);
    assert.equal(result.wasClamped, false);
  });

  it("clamps negative and over-duration bounds within [0, duration]", () => {
    const result = normalizeLoopBounds(-10, 180, 90);
    assert.deepEqual(result.bounds, { startSec: 0, endSec: 90 });
    assert.equal(result.wasSwapped, false);
    assert.equal(result.wasClamped, true);
  });

  it("enforces minimum loop span when A and B are identical or too close", () => {
    const mid = normalizeLoopBounds(10, 10.1, 60, 0.5);
    assert.deepEqual(mid.bounds, { startSec: 10, endSec: 10.5 });
    assert.equal(mid.wasClamped, true);

    // Near end of track: pulls start back to preserve minimum span
    const nearEnd = normalizeLoopBounds(59.9, 60, 60, 0.5);
    assert.deepEqual(nearEnd.bounds, { startSec: 59.5, endSec: 60 });
    assert.equal(nearEnd.wasClamped, true);
  });

  it("handles zero-duration, negative-duration, and NaN inputs safely", () => {
    assert.equal(normalizeLoopBounds(5, 10, 0).bounds, null);
    assert.equal(normalizeLoopBounds(5, 10, -20).bounds, null);
    assert.equal(normalizeLoopBounds(Number.NaN, 10, 60).bounds, null);
    assert.equal(normalizeLoopBounds(5, Number.POSITIVE_INFINITY, 60).bounds, null);
  });
});

describe("Vocal Practice MusicXML measure-to-loop-seconds resolution", () => {
  it("resolves inclusive measure bounds across tempo and time signature changes", () => {
    const parsed = parseMusicXml(SAMPLE_MUSICXML);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    // m1: 0..2s (4/4 @120), m2: 2..4s (4/4 @120), m3: 4..6s (3/4 @90), m4: 6..8s (3/4 @90)
    const res = resolveLoopBoundsFromMeasures(parsed.score, 2, 3);
    assert.ok(res);
    assert.deepEqual(res.bounds, { startSec: 2, endSec: 6 });
    assert.equal(res.startMeasureNumber, 2);
    assert.equal(res.endMeasureNumber, 3);
    assert.equal(res.wasSwapped, false);
    assert.equal(res.wasClamped, false);
  });

  it("handles swapped measure numbers and out-of-range measures gracefully", () => {
    const parsed = parseMusicXml(SAMPLE_MUSICXML);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const swapped = resolveLoopBoundsFromMeasures(parsed.score, 4, 2);
    assert.ok(swapped);
    assert.deepEqual(swapped.bounds, { startSec: 2, endSec: 8 });
    assert.equal(swapped.startMeasureNumber, 2);
    assert.equal(swapped.endMeasureNumber, 4);
    assert.equal(swapped.wasSwapped, true);

    const outOfRange = resolveLoopBoundsFromMeasures(parsed.score, -5, 99);
    assert.ok(outOfRange);
    assert.deepEqual(outOfRange.bounds, { startSec: 0, endSec: 8 });
    assert.equal(outOfRange.startMeasureNumber, 1);
    assert.equal(outOfRange.endMeasureNumber, 4);
    assert.equal(outOfRange.wasClamped, true);
  });

  it("clamps MusicXML measure loop bounds to a shorter audio track duration", () => {
    const parsed = parseMusicXml(SAMPLE_MUSICXML);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const clamped = resolveLoopBoundsFromMeasures(parsed.score, 2, 4, 5);
    assert.ok(clamped);
    assert.deepEqual(clamped.bounds, { startSec: 2, endSec: 5 });
    assert.equal(clamped.wasClamped, true);
  });

  it("returns null for empty, missing, or zero-duration MusicXML scores", () => {
    assert.equal(resolveLoopBoundsFromMeasures(null, 1, 4), null);
    assert.equal(resolveLoopBoundsFromMeasures(undefined, 1, 4), null);
    assert.equal(
      resolveLoopBoundsFromMeasures({ measures: [], totalDurationSec: 0 }, 1, 4),
      null
    );

    const parsed = parseMusicXml(SAMPLE_MUSICXML);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;
    assert.equal(resolveLoopBoundsFromMeasures(parsed.score, 1, 2, 0), null);
    assert.equal(
      resolveLoopBoundsFromMeasures(parsed.score, Number.NaN, 2),
      null
    );
  });
});

describe("Vocal Practice loop-wrap detection and iteration counting", () => {
  it("does not wrap before loopEnd or when loop is disabled", () => {
    const beforeEnd = evaluateLoopWrap({
      currentTimeSec: 19.5,
      loopBounds: { startSec: 10, endSec: 20 },
      loopEnabled: true,
      loopCount: 2,
    });
    assert.equal(beforeEnd.shouldWrap, false);
    assert.equal(beforeEnd.seekTargetSec, null);
    assert.equal(beforeEnd.nextLoopCount, 2);

    const disabled = evaluateLoopWrap({
      currentTimeSec: 25,
      loopBounds: { startSec: 10, endSec: 20 },
      loopEnabled: false,
      loopCount: 2,
    });
    assert.equal(disabled.shouldWrap, false);
    assert.equal(disabled.nextLoopCount, 2);
  });

  it("wraps to loopStart (with optional pre-roll) and increments iteration count", () => {
    const firstWrap = evaluateLoopWrap({
      currentTimeSec: 20,
      loopBounds: { startSec: 10, endSec: 20 },
      loopEnabled: true,
      loopCount: 0,
    });
    assert.equal(firstWrap.shouldWrap, true);
    assert.equal(firstWrap.seekTargetSec, 10);
    assert.equal(firstWrap.nextLoopCount, 1);

    const withPreRoll = evaluateLoopWrap({
      currentTimeSec: 20.15,
      loopBounds: { startSec: 10, endSec: 20 },
      loopEnabled: true,
      loopCount: firstWrap.nextLoopCount,
      preRollSec: 2,
    });
    assert.equal(withPreRoll.shouldWrap, true);
    assert.equal(withPreRoll.seekTargetSec, 8);
    assert.equal(withPreRoll.nextLoopCount, 2);

    // Pre-roll larger than loopStart clamps safely at 0
    const clampedPreRoll = evaluateLoopWrap({
      currentTimeSec: 5.2,
      loopBounds: { startSec: 1, endSec: 5 },
      loopEnabled: true,
      loopCount: 0,
      preRollSec: 3,
    });
    assert.equal(clampedPreRoll.shouldWrap, true);
    assert.equal(clampedPreRoll.seekTargetSec, 0);
    assert.equal(clampedPreRoll.nextLoopCount, 1);
  });

  it("does not wrap on zero-duration tracks or missing bounds", () => {
    const zeroDur = evaluateLoopWrap({
      currentTimeSec: 10,
      loopBounds: { startSec: 2, endSec: 8 },
      loopEnabled: true,
      loopCount: 0,
      durationSec: 0,
    });
    assert.equal(zeroDur.shouldWrap, false);
    assert.equal(zeroDur.seekTargetSec, null);

    const noBounds = evaluateLoopWrap({
      currentTimeSec: 10,
      loopBounds: null,
      loopEnabled: true,
      loopCount: 4,
    });
    assert.equal(noBounds.shouldWrap, false);
    assert.equal(noBounds.nextLoopCount, 4);
  });
});

describe("Vocal Practice speed presets, scrubbing, and state helpers", () => {
  it("clamps playback speed to [0.5x, 1.25x] and formats all presets accurately", () => {
    assert.deepEqual(
      [...VOCAL_PRACTICE_SPEED_PRESETS],
      [0.5, 0.65, 0.75, 0.85, 1.0, 1.15, 1.25]
    );
    assert.equal(clampPlaybackSpeed(0.1), MIN_VOCAL_PRACTICE_SPEED);
    assert.equal(clampPlaybackSpeed(2.5), MAX_VOCAL_PRACTICE_SPEED);
    assert.equal(clampPlaybackSpeed(Number.NaN), DEFAULT_VOCAL_PRACTICE_SPEED);
    assert.equal(formatPlaybackSpeed(0.5), "0.5x");
    assert.equal(formatPlaybackSpeed(0.65), "0.65x");
    assert.equal(formatPlaybackSpeed(1.0), "1.0x");
    assert.equal(formatPlaybackSpeed(1.25), "1.25x");
    assert.equal(clampPreRollSec(-2), 0);
    assert.equal(clampPreRollSec(50), 10);
  });

  it("clamps -5s / +5s scrub deltas to track duration or active A-B loop bounds", () => {
    // Track-wide scrubbing
    assert.equal(computeScrubTarget(3, -5, 60), 0);
    assert.equal(computeScrubTarget(58, 5, 60), 60);
    assert.equal(computeScrubTarget(20, 5, 60), 25);
    assert.equal(computeScrubTarget(10, 5, 0), 0);

    // Active A-B loop scrubbing stays inside loop bounds
    const loopBounds = { startSec: 12, endSec: 22 };
    assert.equal(
      computeScrubTarget(14, -5, 60, { loopEnabled: true, loopBounds }),
      12
    );
    assert.equal(
      computeScrubTarget(20, 5, 60, { loopEnabled: true, loopBounds }),
      22
    );
    // When loop is paused/disabled, scrubbing uses full track duration
    assert.equal(
      computeScrubTarget(14, -5, 60, { loopEnabled: false, loopBounds }),
      9
    );
  });

  it("manages A-B state transitions, measure loops, clearing, and formatting", () => {
    let state = createInitialVocalPracticeState("track-1");
    assert.equal(state.loopEnabled, false);
    assert.equal(toggleLoopEnabled(state).loopEnabled, false);

    // Setting B then A (swapped order) normalizes and activates loop
    state = setLoopPointB(state, 30, 120);
    assert.equal(state.pointBSec, 30);
    assert.equal(state.loopBounds, null);

    state = setLoopPointA(state, 45, 120);
    assert.deepEqual(state.loopBounds, { startSec: 30, endSec: 45 });
    assert.equal(state.loopEnabled, true);

    state = toggleLoopEnabled(state);
    assert.equal(state.loopEnabled, false);

    const parsed = parseMusicXml(SAMPLE_MUSICXML);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    const applied = applyMeasureLoop(state, parsed.score, 1, 2);
    assert.ok(applied.resolution);
    assert.deepEqual(applied.state.loopBounds, { startSec: 0, endSec: 4 });
    assert.equal(applied.state.startMeasureNumber, 1);
    assert.equal(applied.state.endMeasureNumber, 2);
    assert.equal(applied.state.loopEnabled, true);

    const cleared = clearLoopBounds(applied.state);
    assert.equal(cleared.loopBounds, null);
    assert.equal(cleared.pointASec, null);
    assert.equal(cleared.pointBSec, null);
    assert.equal(cleared.loopEnabled, false);
    assert.equal(cleared.loopCount, 0);

    assert.equal(formatPracticeTime(0), "0:00");
    assert.equal(formatPracticeTime(65.9), "1:05");
    assert.equal(formatPracticeTime(-4), "0:00");
    assert.equal(computeTimelinePercent(15, 60), 25);
    assert.equal(computeTimelinePercent(10, 0), 0);
  });

  it("extracts vocal practice tracks from script cues and optional audio assets", () => {
    const scenes: ScriptScene[] = [
      {
        id: "sc-1",
        act: 1,
        sceneNumber: 1,
        title: "Opening",
        elements: [
          {
            id: "el-1",
            type: "dialogue",
            text: "Hello!",
          },
          {
            id: "el-2",
            type: "musical_cue",
            text: "MUSIC CUE #1",
            musicAttachment: {
              assetId: "opening-number",
              title: "Opening Number",
              defaultBpm: 112,
              originalKey: "G Major",
              audioUrl: "https://cdn.example.com/opening.mp3",
            },
          },
        ],
      },
    ];

    const tracks = extractVocalPracticeTracks(scenes, [
      {
        id: 7,
        name: "Ensemble Rehearsal Mix",
        link: "https://cdn.example.com/ensemble.m4a",
        type: "Audio",
      },
      {
        id: 8,
        name: "Prop List PDF",
        link: "https://cdn.example.com/props.pdf",
        type: "Document",
      },
    ]);

    assert.equal(tracks.length, 2);
    assert.equal(tracks[0].assetId, "opening-number");
    assert.equal(tracks[0].audioUrl, "https://cdn.example.com/opening.mp3");
    assert.equal(tracks[0].hasMusicXml, true);
    assert.equal(tracks[1].title, "Ensemble Rehearsal Mix");
    assert.equal(tracks[1].hasMusicXml, false);

    // Gracefully returns empty array for scripts with no musical cues or audio
    assert.deepEqual(extractVocalPracticeTracks([]), []);
  });
});
