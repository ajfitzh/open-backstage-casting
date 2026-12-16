import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { BlockingCastMember } from "../../app/lib/db/blocking-repo.ts";
import {
  DEFAULT_STAGE_PRESET_ID,
  buildStageActorMarkers,
  computeFacingAngleDeg,
  getStagePresetById,
  interpolateBlockingFrame,
  resolveIncomingFacingHints,
  stagePresetToVenueProfile,
} from "../../app/[tenant]/(main)/production/[id]/blocking/blocking-math.ts";
import type { BlockingBeat } from "../../app/[tenant]/(main)/production/[id]/blocking/blocking-types.ts";
import {
  useBlockingDerivedSceneState,
  type UseBlockingDerivedSceneStateParams,
} from "../../app/[tenant]/(main)/production/[id]/blocking/hooks/useBlockingDerivedSceneState.ts";

const BEAT_DURATION_SEC = 4;

/**
 * Beat 1 is the boundary under test. `cross` and `exit` arrived on a
 * stage-right travel with no explicit facing. `held` has an explicit facing.
 * Beat 2 turns `cross` upstage and drops `exit`, so an unwired interpolator
 * starts both unmarked actors at 0° instead of their incoming heading.
 */
function makeBeat(
  id: string,
  order: number,
  positions: BlockingBeat["positions"]
): BlockingBeat {
  return {
    id,
    order,
    label: id,
    durationSec: BEAT_DURATION_SEC,
    positions,
  };
}

const beats: BlockingBeat[] = [
  makeBeat("arrive", 0, {
    cross: { x: 20, y: 50 },
    exit: { x: 15, y: 40 },
    held: { x: 10, y: 20 },
  }),
  makeBeat("boundary", 1, {
    cross: { x: 80, y: 50 },
    exit: { x: 75, y: 40 },
    held: { x: 10, y: 80, facingDeg: 45 },
  }),
  makeBeat("turn", 2, {
    cross: { x: 80, y: 10 },
    held: { x: 40, y: 80, facingDeg: 180 },
  }),
];

const incomingCross = computeFacingAngleDeg({ x: 0.2, z: 0.5 }, { x: 0.8, z: 0.5 });
const incomingExit = computeFacingAngleDeg({ x: 0.15, z: 0.4 }, { x: 0.75, z: 0.4 });

type PlaybackMode = "paused" | "playing" | "scrubbing";

function sceneParams(mode: PlaybackMode): UseBlockingDerivedSceneStateParams {
  const profile = stagePresetToVenueProfile(getStagePresetById(DEFAULT_STAGE_PRESET_ID));
  const { defaultLightingRig, ...stageProfileDraft } = profile;
  const sceneData = { setPieces: [], beats };
  return {
    activeScenes: [
      {
        id: 1,
        name: "Act 1",
        act: "I",
        type: "scene",
        order: 1,
        pages: "1",
        shareWithCast: false,
        blockingData: sceneData,
        scriptLines: [],
      },
    ],
    activeCast: [],
    castById: new Map<string, BlockingCastMember>(),
    selectedSceneId: 1,
    sceneDataMap: { 1: sceneData },
    scriptLinesMap: {},
    dirtySceneIds: {},
    beatIndex: 1,
    playheadSec: BEAT_DURATION_SEC,
    isPlaying: mode === "playing",
    isScrubbingTimeline: mode === "scrubbing",
    activeLineIndex: 0,
    stageProfileDraft,
    venueDefaultRig: defaultLightingRig,
    savedVenueProfile: null,
    initialVenueProfile: profile,
    sharedMicAssignments: {},
    castSearch: "",
    selectedPieceId: null,
    selectedActorId: null,
  };
}

function renderDerived(
  mode: PlaybackMode
): ReturnType<typeof useBlockingDerivedSceneState> {
  const box: {
    current: ReturnType<typeof useBlockingDerivedSceneState> | null;
  } = { current: null };

  function PlaybackFacingProbe() {
    box.current = useBlockingDerivedSceneState(sceneParams(mode));
    return createElement("div");
  }

  renderToStaticMarkup(createElement(PlaybackFacingProbe));
  const snapshot = box.current;
  if (!snapshot) {
    throw new Error("derived scene state hook did not render");
  }
  return snapshot;
}

function markerFacing(
  state: ReturnType<typeof useBlockingDerivedSceneState>,
  personId: string
): number {
  const markers = buildStageActorMarkers({
    activePositions: state.displayPositions,
    previousPositions: state.isContinuousTimelineActive ? null : state.previousPositions,
    castById: new Map(),
    effectiveMicAssignments: {},
    highlightedSet: new Set<string>(),
    selectedActorId: null,
    canEdit: true,
    facingAngles: state.interpolatedBeatFrame?.facingAngles ?? null,
    actorOpacities: state.actorOpacities,
    actorMovements: state.activeActorMovements,
  });
  const marker = markers.find((entry) => entry.personId === personId);
  assert.ok(marker, `missing stage marker for ${personId}`);
  return marker.facingDeg;
}

describe("incoming travel facing during blocking playback", () => {
  it("keeps the paused heading at the first frame of the next beat transition", () => {
    assert.equal(incomingCross, 270);
    assert.notEqual(incomingExit, 0);

    const paused = renderDerived("paused");
    assert.equal(paused.isContinuousTimelineActive, false);
    assert.equal(paused.interpolatedBeatFrame, null);
    assert.equal(paused.safeBeatIndex, 1);
    assert.equal(paused.timelineSample.beatIndex, 1);
    assert.equal(paused.timelineSample.progress, 0);
    assert.equal(markerFacing(paused, "cross"), incomingCross);
    assert.equal(markerFacing(paused, "exit"), incomingExit);
    assert.equal(markerFacing(paused, "held"), 45);

    const unwired = interpolateBlockingFrame(beats[1], beats[2], 0);
    assert.equal(unwired.facingAngles.cross, 0);
    assert.equal(unwired.facingAngles.exit, 0);
    assert.equal(unwired.facingAngles.held, 45);

    const hints = resolveIncomingFacingHints(beats, 1);
    const wired = interpolateBlockingFrame(beats[1], beats[2], 0, hints);
    assert.equal(wired.facingAngles.cross, incomingCross);
    assert.equal(wired.facingAngles.exit, incomingExit);

    for (const mode of ["playing", "scrubbing"] as const) {
      const moving = renderDerived(mode);
      assert.equal(moving.isContinuousTimelineActive, true, mode);
      assert.equal(moving.timelineSample.beatIndex, 1, mode);
      assert.equal(moving.timelineSample.nextBeatIndex, 2, mode);
      assert.equal(moving.timelineSample.progress, 0, mode);

      const frame = moving.interpolatedBeatFrame;
      assert.ok(frame, mode);
      assert.equal(frame.facingAngles.cross, incomingCross, mode);
      assert.equal(frame.positions.cross.facingDeg, incomingCross, mode);
      assert.equal(frame.actors.cross.facingDeg, incomingCross, mode);
      assert.equal(frame.facingAngles.exit, incomingExit, mode);
      assert.equal(frame.actors.exit.opacity, 1, mode);
      assert.equal(frame.facingAngles.held, 45, mode);
      assert.notEqual(frame.facingAngles.cross, unwired.facingAngles.cross, mode);
      assert.deepEqual(frame.facingAngles, wired.facingAngles, mode);

      assert.equal(markerFacing(moving, "cross"), markerFacing(paused, "cross"), mode);
      assert.equal(markerFacing(moving, "exit"), markerFacing(paused, "exit"), mode);
      assert.equal(markerFacing(moving, "held"), markerFacing(paused, "held"), mode);
    }
  });
});
