import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  PRESENT_BACKGROUND_PRESETS,
  createInitialPresentLiveState,
  findFrameIndexForSectionJump,
  formatParentAlertMessage,
  getJumpableSectionsForQueueItem,
  getPresentChannelName,
  isParentAlertActive,
  mapOperatorKeyToIntent,
  presentLiveReducer,
  resolveEffectiveOutputMode,
} from "../../app/lib/present-sync-helpers.ts";
import type { PresentationSlideFrame } from "../../app/lib/worship-presenter-helpers.ts";

function readSource(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

const sampleFrames: PresentationSlideFrame[] = [
  {
    frameId: "q_logo:0",
    queueItemId: "q_logo",
    kind: "blank_logo",
    itemTitle: "Welcome Hold",
    blockLabel: "Logo Hold",
    lines: [],
    slideIndex: 0,
    totalSlidesInItem: 1,
  },
  {
    frameId: "q_song1:0:v1:0",
    queueItemId: "q_song1",
    kind: "song",
    itemTitle: "Amazing Grace",
    blockId: "v1",
    blockLabel: "Verse 1",
    lines: ["Amazing grace how sweet the sound"],
    chordLines: ["A[G]mazing grace how [C]sweet the [G]sound"],
    footer: "Amazing Grace • John Newton • CCLI #22025",
    slideIndex: 0,
    totalSlidesInItem: 5,
  },
  {
    frameId: "q_song1:1:c1:0",
    queueItemId: "q_song1",
    kind: "song",
    itemTitle: "Amazing Grace",
    blockId: "c1",
    blockLabel: "Chorus",
    lines: ["My chains are gone, I've been set free"],
    slideIndex: 1,
    totalSlidesInItem: 5,
  },
  {
    frameId: "q_song1:2:v2:0",
    queueItemId: "q_song1",
    kind: "song",
    itemTitle: "Amazing Grace",
    blockId: "v2",
    blockLabel: "Verse 2",
    lines: ["'Twas grace that taught my heart to fear"],
    slideIndex: 2,
    totalSlidesInItem: 5,
  },
  {
    frameId: "q_song1:3:b1:0",
    queueItemId: "q_song1",
    kind: "song",
    itemTitle: "Amazing Grace",
    blockId: "b1",
    blockLabel: "Bridge",
    lines: ["The earth shall soon dissolve like snow"],
    slideIndex: 3,
    totalSlidesInItem: 5,
  },
  {
    frameId: "q_song1:4:t1:0",
    queueItemId: "q_song1",
    kind: "song",
    itemTitle: "Amazing Grace",
    blockId: "t1",
    blockLabel: "Tag",
    lines: ["Unending love, amazing grace"],
    slideIndex: 4,
    totalSlidesInItem: 5,
  },
];

describe("Milestone H2 — BroadcastChannel State Reducer & Spontaneous Section Jumping", () => {
  it("formats tenant+service BroadcastChannel names deterministically", () => {
    assert.equal(
      getPresentChannelName("QA ", "svc_sunday_1"),
      "staged-present:qa:svc_sunday_1"
    );
    assert.equal(getPresentChannelName("cytfred", ""), "staged-present:cytfred:default");
  });

  it("advances, steps back, and clamps frame indices across NEXT_SLIDE and PREV_SLIDE", () => {
    let state = createInitialPresentLiveState({
      tenantSlug: "qa",
      serviceId: "svc_1",
      serviceTitle: "Sunday Worship",
      frames: sampleFrames,
      nowMs: 1000,
    });

    // Cannot go below 0
    state = presentLiveReducer(state, { type: "PREV_SLIDE", frames: sampleFrames, nowMs: 1100 });
    assert.equal(state.activeFrameIndex, 0);

    // Advance into song
    state = presentLiveReducer(state, { type: "NEXT_SLIDE", frames: sampleFrames, nowMs: 1200 });
    assert.equal(state.activeFrameIndex, 1);
    assert.equal(state.activeQueueItemId, "q_song1");

    // Jump to end and clamp
    state = presentLiveReducer(state, {
      type: "GO_TO_FRAME",
      frameIndex: 99,
      frames: sampleFrames,
      nowMs: 1300,
    });
    assert.equal(state.activeFrameIndex, sampleFrames.length - 1);
  });

  it("supports spontaneous block jumping (V1, C, V2, B, T) within the active song", () => {
    let state = createInitialPresentLiveState({
      tenantSlug: "qa",
      serviceId: "svc_1",
      frames: sampleFrames,
      nowMs: 1000,
    });

    state = presentLiveReducer(state, {
      type: "GO_TO_QUEUE_ITEM",
      queueItemId: "q_song1",
      frames: sampleFrames,
      nowMs: 1100,
    });
    assert.equal(state.activeFrameIndex, 1);

    // Jump spontaneously to Bridge (B)
    state = presentLiveReducer(state, {
      type: "JUMP_TO_SECTION",
      sectionKey: "B",
      frames: sampleFrames,
      nowMs: 1200,
    });
    assert.equal(state.activeFrameIndex, 4);

    // Jump back to Chorus (C)
    state = presentLiveReducer(state, {
      type: "JUMP_TO_SECTION",
      sectionKey: "C",
      frames: sampleFrames,
      nowMs: 1300,
    });
    assert.equal(state.activeFrameIndex, 2);

    // Jump to Tag (T)
    state = presentLiveReducer(state, {
      type: "JUMP_TO_SECTION",
      sectionKey: "T",
      frames: sampleFrames,
      nowMs: 1400,
    });
    assert.equal(state.activeFrameIndex, 5);

    // Verify helper extracts jumpable buttons for active song
    const buttons = getJumpableSectionsForQueueItem(sampleFrames, "q_song1");
    assert.deepEqual(
      buttons.map((b) => b.code),
      ["V1", "C", "V2", "B", "T"]
    );
    assert.equal(findFrameIndexForSectionJump(sampleFrames, "q_song1", "V2"), 3);
  });

  it("applies remote BroadcastChannel state with last-write-wins timestamp guard", () => {
    const local = createInitialPresentLiveState({
      tenantSlug: "qa",
      serviceId: "svc_1",
      frames: sampleFrames,
      nowMs: 5000,
    });

    // Older remote update is ignored
    const stale = presentLiveReducer(local, {
      type: "APPLY_REMOTE_STATE",
      state: { ...local, activeFrameIndex: 3, updatedAt: 4000 },
    });
    assert.equal(stale.activeFrameIndex, 0);

    // Newer remote update is applied
    const fresh = presentLiveReducer(local, {
      type: "APPLY_REMOTE_STATE",
      state: {
        ...local,
        activeFrameIndex: 3,
        backgroundId: PRESENT_BACKGROUND_PRESETS[1].id,
        updatedAt: 6000,
      },
    });
    assert.equal(fresh.activeFrameIndex, 3);
    assert.equal(fresh.backgroundId, PRESENT_BACKGROUND_PRESETS[1].id);
  });
});

describe("Milestone H2 — Panic State Precedence & Alert Ticker Formatting", () => {
  it("enforces strict panic-state precedence: blackScreen > logoScreen > clearText > live", () => {
    assert.equal(
      resolveEffectiveOutputMode({ clearText: false, logoScreen: false, blackScreen: false }),
      "live"
    );
    assert.equal(
      resolveEffectiveOutputMode({ clearText: true, logoScreen: false, blackScreen: false }),
      "clear"
    );
    assert.equal(
      resolveEffectiveOutputMode({ clearText: true, logoScreen: true, blackScreen: false }),
      "logo"
    );
    assert.equal(
      resolveEffectiveOutputMode({ clearText: true, logoScreen: true, blackScreen: true }),
      "black"
    );
    assert.equal(
      resolveEffectiveOutputMode({ clearText: false, logoScreen: true, blackScreen: true }),
      "black"
    );
  });

  it("formats Nursery / Parent Alert messages and handles auto-clear expiry", () => {
    assert.equal(
      formatParentAlertMessage({ code: "14" }),
      "Parent #14 — please check the nursery"
    );
    assert.equal(
      formatParentAlertMessage({ code: "#27", message: "room B2 needs you" }),
      "Parent #27 — room B2 needs you"
    );
    assert.equal(
      formatParentAlertMessage({ message: "White Honda Odyssey lights are on" }),
      "White Honda Odyssey lights are on"
    );

    const base = createInitialPresentLiveState({
      tenantSlug: "qa",
      serviceId: "svc_1",
      nowMs: 10_000,
    });
    const withAlert = presentLiveReducer(base, {
      type: "SET_ALERT",
      code: "14",
      autoClearSeconds: 60,
      nowMs: 10_000,
    });

    assert.equal(withAlert.alert?.message, "Parent #14 — please check the nursery");
    assert.equal(isParentAlertActive(withAlert.alert, 30_000), true);
    assert.equal(isParentAlertActive(withAlert.alert, 70_001), false);

    const dismissed = presentLiveReducer(withAlert, { type: "DISMISS_ALERT", nowMs: 31_000 });
    assert.equal(dismissed.alert, null);
    assert.equal(isParentAlertActive(dismissed.alert, 31_000), false);
  });

  it("maps operator keyboard shortcuts cleanly without modifier collisions", () => {
    assert.deepEqual(mapOperatorKeyToIntent(" "), { type: "next" });
    assert.deepEqual(mapOperatorKeyToIntent("ArrowRight"), { type: "next" });
    assert.deepEqual(mapOperatorKeyToIntent("ArrowDown"), { type: "next" });
    assert.deepEqual(mapOperatorKeyToIntent("ArrowLeft"), { type: "prev" });
    assert.deepEqual(mapOperatorKeyToIntent("ArrowUp"), { type: "prev" });
    assert.deepEqual(mapOperatorKeyToIntent("c"), { type: "toggle_panic", flag: "clearText" });
    assert.deepEqual(mapOperatorKeyToIntent("b"), { type: "toggle_panic", flag: "blackScreen" });
    assert.deepEqual(mapOperatorKeyToIntent("l"), { type: "toggle_panic", flag: "logoScreen" });
    assert.deepEqual(mapOperatorKeyToIntent("1"), { type: "jump_section", sectionKey: "V1" });
    assert.deepEqual(mapOperatorKeyToIntent("C", { shiftKey: true }), {
      type: "jump_section",
      sectionKey: "C",
    });
    assert.deepEqual(mapOperatorKeyToIntent("B", { shiftKey: true }), {
      type: "jump_section",
      sectionKey: "B",
    });
    assert.equal(mapOperatorKeyToIntent("c", { metaKey: true }), null);
  });

  it("guards the Operator Console page with enforcePagePermission before data loading", () => {
    const src = readSource("../../app/[tenant]/(main)/(staff)/present/operator/page.tsx");
    const guardAt = src.indexOf("enforcePagePermission");
    const permAt = src.indexOf('"manage_casting"', guardAt);
    const loadAt = src.indexOf("getWorshipPresenterDashboardPg(tenant");
    assert.ok(guardAt >= 0);
    assert.ok(permAt > guardAt);
    assert.ok(loadAt > permAt);
  });
});
