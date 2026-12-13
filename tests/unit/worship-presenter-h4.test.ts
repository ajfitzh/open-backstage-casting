import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeCountdownRemainingSec,
  createInitialPresentLiveState,
  formatCountdownClock,
  getEffectiveTransposeSemitones,
  getNextAutoAdvanceFrameIndex,
  parseTargetClockTimeToEpochMs,
  presentLiveReducer,
  resolveLiveFrameLines,
} from "../../app/lib/present-sync-helpers.ts";
import {
  expandServicePlanToFrames,
  transposeChordLines,
  transposeChordProText,
  transposeSingleChord,
  type PresentationSlideFrame,
  type ServicePlan,
} from "../../app/lib/worship-presenter-helpers.ts";

function readSource(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

describe("Milestone H4 — Video Transport & Looping Motion Backgrounds", () => {
  it("expands video queue items cleanly and updates video transport reducer state", () => {
    const service: ServicePlan = {
      id: "svc_vid",
      title: "Baptism Sunday",
      serviceDate: "2026-12-20",
      items: [
        {
          id: "vid_1",
          kind: "video",
          title: "Baptism Testimony",
          videoUrl: "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/testimony.mp4",
          videoLoop: false,
          videoMuted: false,
        },
      ],
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    };

    const frames = expandServicePlanToFrames(service, {});
    assert.equal(frames.length, 1);
    assert.equal(frames[0].kind, "video");
    assert.equal(
      frames[0].videoUrl,
      "https://cyt-fredericksburg.nyc3.digitaloceanspaces.com/testimony.mp4"
    );

    let state = createInitialPresentLiveState({
      tenantSlug: "qa",
      serviceId: "svc_vid",
      frames,
      nowMs: 1000,
    });

    state = presentLiveReducer(state, { type: "VIDEO_PLAY", nowMs: 1100 });
    assert.equal(state.videoTransport.playing, true);

    state = presentLiveReducer(state, { type: "VIDEO_SET_MUTE", muted: true, nowMs: 1200 });
    assert.equal(state.videoTransport.muted, true);

    state = presentLiveReducer(state, { type: "VIDEO_SET_VOLUME", volume: 0.6, nowMs: 1300 });
    assert.equal(state.videoTransport.volume, 0.6);

    state = presentLiveReducer(state, { type: "VIDEO_SEEK", seconds: 0, nowMs: 1400 });
    assert.equal(state.videoTransport.seekToSec, 0);
    assert.equal(state.videoTransport.seekNonce, 1);

    state = presentLiveReducer(state, { type: "VIDEO_PAUSE", nowMs: 1500 });
    assert.equal(state.videoTransport.playing, false);

    state = presentLiveReducer(state, {
      type: "SET_MOTION_BACKGROUND",
      url: "https://cdn.example.com/clouds.webm",
      nowMs: 1600,
    });
    assert.equal(state.motionBackgroundUrl, "https://cdn.example.com/clouds.webm");
  });

  it("allows video/mp4 and video/webm in the protected private DO Spaces upload route", () => {
    const src = readSource("../../app/api/worship-presenter/slides/upload/route.ts");
    assert.ok(src.includes('"video/mp4": "mp4"'));
    assert.ok(src.includes('"video/webm": "webm"'));
    assert.ok(src.includes('requirePermission(tenant, "manage_casting")'));
    assert.ok(src.includes('ACL: "private"'));
    assert.ok(!src.includes("public-read"));
  });
});

describe("Milestone H4 — Pre-Service Countdown & Auto-Advancing Announcement Loops", () => {
  it("formats countdown clocks, handles pause/resume/expiry, and parses target clock times", () => {
    assert.equal(formatCountdownClock(300), "05:00");
    assert.equal(formatCountdownClock(42), "00:42");
    assert.equal(formatCountdownClock(3725), "1:02:05");
    assert.equal(formatCountdownClock(-10), "00:00");

    let state = createInitialPresentLiveState({
      tenantSlug: "qa",
      serviceId: "svc_1",
      nowMs: 10_000,
    });

    state = presentLiveReducer(state, {
      type: "START_COUNTDOWN_DURATION",
      durationSec: 300,
      label: "Service Begins In",
      nowMs: 10_000,
    });
    assert.equal(state.countdown.active, true);
    assert.equal(computeCountdownRemainingSec(state.countdown, 70_000), 240);

    // Pause after 60s -> freezes at 240s
    state = presentLiveReducer(state, { type: "PAUSE_COUNTDOWN", nowMs: 70_000 });
    assert.equal(state.countdown.running, false);
    assert.equal(computeCountdownRemainingSec(state.countdown, 200_000), 240);

    // Resume and let it expire cleanly to 0
    state = presentLiveReducer(state, { type: "RESUME_COUNTDOWN", nowMs: 200_000 });
    assert.equal(computeCountdownRemainingSec(state.countdown, 500_000), 0);

    // Hide countdown
    state = presentLiveReducer(state, { type: "HIDE_COUNTDOWN", nowMs: 501_000 });
    assert.equal(state.countdown.active, false);

    // Parse target clock time ("10:30 AM") relative to 10:00 AM
    const tenAm = new Date(2026, 11, 6, 10, 0, 0, 0).getTime();
    const targetMs = parseTargetClockTimeToEpochMs("10:30 AM", tenAm);
    assert.ok(targetMs);
    assert.equal((targetMs - tenAm) / 1000, 1800);
  });

  it("wraps auto-advance loop cleanly across announcements and slide decks, and stops on songs", () => {
    const frames: PresentationSlideFrame[] = [
      {
        frameId: "a1:0",
        queueItemId: "a1",
        kind: "announcement",
        itemTitle: "Welcome",
        lines: ["Welcome to Worship"],
        slideIndex: 0,
        totalSlidesInItem: 1,
      },
      {
        frameId: "d1:0",
        queueItemId: "d1",
        kind: "slide_deck",
        itemTitle: "Events",
        lines: ["Youth Night"],
        slideIndex: 0,
        totalSlidesInItem: 2,
      },
      {
        frameId: "d1:1",
        queueItemId: "d1",
        kind: "slide_deck",
        itemTitle: "Events",
        lines: ["Potluck Sunday"],
        slideIndex: 1,
        totalSlidesInItem: 2,
      },
      {
        frameId: "s1:0",
        queueItemId: "s1",
        kind: "song",
        itemTitle: "Amazing Grace",
        lines: ["Amazing grace"],
        slideIndex: 0,
        totalSlidesInItem: 1,
      },
    ];

    assert.equal(getNextAutoAdvanceFrameIndex(frames, 0), 1);
    assert.equal(getNextAutoAdvanceFrameIndex(frames, 1), 2);
    // Wraps from last loopable slide back to index 0 (never advances into the song)
    assert.equal(getNextAutoAdvanceFrameIndex(frames, 2), 0);
    // Non-loopable song returns -1
    assert.equal(getNextAutoAdvanceFrameIndex(frames, 3), -1);
  });
});

describe("Milestone H4 — Live Typo Fix & Stage Chord Transposition", () => {
  it("patches live slide lines immediately via reducer without mutating base frame", () => {
    const frame: PresentationSlideFrame = {
      frameId: "q1:0:v1:0",
      queueItemId: "q1",
      kind: "song",
      itemTitle: "Amazing Grace",
      lines: ["Amzing grace how sweet the sound"],
      slideIndex: 0,
      totalSlidesInItem: 1,
    };

    let state = createInitialPresentLiveState({
      tenantSlug: "qa",
      serviceId: "svc_1",
      frames: [frame],
      nowMs: 1000,
    });

    assert.deepEqual(resolveLiveFrameLines(frame, state.liveTextOverrides), [
      "Amzing grace how sweet the sound",
    ]);

    state = presentLiveReducer(state, {
      type: "PATCH_LIVE_FRAME_LINES",
      frameId: frame.frameId,
      lines: ["Amazing grace how sweet the sound"],
      nowMs: 1500,
    });

    assert.deepEqual(resolveLiveFrameLines(frame, state.liveTextOverrides), [
      "Amazing grace how sweet the sound",
    ]);
    // Base frame remains immutable
    assert.equal(frame.lines[0], "Amzing grace how sweet the sound");
  });

  it("transposes ChordPro roots, qualities, sharps, flats, slash bass notes, and octave wrap-around accurately", () => {
    assert.equal(transposeSingleChord("G/B", 2), "A/C#");
    assert.equal(transposeSingleChord("Cadd9", 2), "Dadd9");
    assert.equal(transposeSingleChord("F#m7", 1), "Gm7");
    assert.equal(transposeSingleChord("Bb", 2), "C");
    assert.equal(transposeSingleChord("B", 1), "C");
    assert.equal(transposeSingleChord("C", -1), "B");
    assert.equal(transposeSingleChord("Eb/G", -2), "Db/F");

    const line = "A[G]mazing [G/B]grace how [Cadd9]sweet the [F#m7]sound";
    assert.equal(
      transposeChordProText(line, 2),
      "A[A]mazing [A/C#]grace how [Dadd9]sweet the [G#m7]sound"
    );
    // 12 semitones returns exact original
    assert.equal(transposeChordProText(line, 12), line);
    assert.deepEqual(transposeChordLines([line], 0), [line]);

    // Reducer per-song transpose state
    let state = createInitialPresentLiveState({
      tenantSlug: "qa",
      serviceId: "svc_1",
      nowMs: 1000,
    });
    state = presentLiveReducer(state, {
      type: "SET_SONG_TRANSPOSE",
      queueItemId: "q_song1",
      delta: 1,
      nowMs: 1100,
    });
    state = presentLiveReducer(state, {
      type: "SET_SONG_TRANSPOSE",
      queueItemId: "q_song1",
      delta: 1,
      nowMs: 1200,
    });
    assert.equal(getEffectiveTransposeSemitones(state, "q_song1"), 2);

    state = presentLiveReducer(state, {
      type: "SET_SONG_TRANSPOSE",
      queueItemId: "q_song1",
      reset: true,
      nowMs: 1300,
    });
    assert.equal(getEffectiveTransposeSemitones(state, "q_song1"), 0);
  });
});
