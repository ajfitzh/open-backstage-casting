// app/lib/show-playback.ts
// Pure, deterministic continuous timeline / segment sequencer for SHOW-01, SHOW-02 & SHOW-03.
// Reuses ChoreoMoveId from the existing D4 choreography engine.

import type { ChoreoMoveId } from "./choreo-motion-helpers.ts";
export {
  computeStairDimensionsFt,
  feetCenterToNormalized,
  getSetPieceWingAnchorPercent,
  interpolateDirectionalRotationDeg,
  interpolateSetPieces,
  normalizedToFeetCenter,
} from "./set-piece-track.ts";

export type ShowActorRole = "cast" | "stage_crew";
export type PropTokenKind = "box" | "table" | "chair";
export type WingSide = "offstage_left" | "offstage_right";
export type CrewTransitionMode = "set_in" | "strike";

export interface StagePoint {
  /** Normalized stage X coordinate: 0 = stage left wing, 50 = center, 100 = stage right wing. */
  x: number;
  /** Normalized stage Y coordinate: 0 = upstage, 100 = downstage (audience edge). */
  y: number;
}

export const WING_COORDINATES: Readonly<Record<WingSide, StagePoint>> = {
  offstage_left: { x: 4, y: 50 },
  offstage_right: { x: 96, y: 50 },
};

export interface ShowActorDefinition {
  id: string;
  name: string;
  role: ShowActorRole;
  color: string;
  homePosition: StagePoint;
}

export interface ShowPropDefinition {
  id: string;
  label: string;
  kind: PropTokenKind;
  initialPosition: StagePoint;
  initialVisible: boolean;
}

export interface DialogueSegment {
  id: string;
  type: "dialogue";
  label: string;
  durationMs: number;
  lines: Array<{
    speaker: string;
    text: string;
    /** Optional explicit duration override in ms; otherwise evenly paced by reading length. */
    durationMs?: number;
  }>;
  actorTargets?: Record<string, StagePoint>;
}

export interface MusicalDanceSegment {
  id: string;
  type: "musical_dance";
  label: string;
  durationMs: number;
  bpm: number;
  moveId: ChoreoMoveId;
  actorTargets?: Record<string, StagePoint>;
}

export interface CrewTransitionMove {
  crewId: string;
  propId: string;
  mode: CrewTransitionMode;
  wing: WingSide;
  stagePosition: StagePoint;
}

export interface CrewTransitionSegment {
  id: string;
  type: "crew_transition";
  label: string;
  durationMs: number;
  moves: CrewTransitionMove[];
}

export interface CurtainCallSegment {
  id: string;
  type: "curtain_call";
  label: string;
  durationMs: number;
  castIds: string[];
  /** Portion of the segment (0..1) spent walking to downstage-center line before bowing. */
  walkRatio?: number;
  /** Downstage Y coordinate for the bow line (0..100). */
  lineY?: number;
}

export type ShowSegment =
  | DialogueSegment
  | MusicalDanceSegment
  | CrewTransitionSegment
  | CurtainCallSegment;

export interface ShowSequence {
  id: string;
  title: string;
  actors: ShowActorDefinition[];
  props: ShowPropDefinition[];
  segments: ShowSegment[];
}

export type ShowActorPose = "idle" | "speaking" | "bow" | ChoreoMoveId;

export interface ShowActorFrame {
  id: string;
  name: string;
  role: ShowActorRole;
  color: string;
  x: number;
  y: number;
  pose: ShowActorPose;
  carryingPropId: string | null;
}

export interface ShowPropFrame {
  id: string;
  label: string;
  kind: PropTokenKind;
  x: number;
  y: number;
  visible: boolean;
  carriedByCrewId: string | null;
}

export interface ShowPlaybackFrame {
  elapsedMs: number;
  totalDurationMs: number;
  progress: number;
  activeSegmentIndex: number;
  activeSegment: ShowSegment;
  segmentElapsedMs: number;
  segmentProgress: number;
  activeLineIndex: number | null;
  activeLine: { speaker: string; text: string } | null;
  activeDanceMoveId: ChoreoMoveId | null;
  activeBpm: number | null;
  danceBeat: number | null;
  actors: ShowActorFrame[];
  props: ShowPropFrame[];
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpPoint(a: StagePoint, b: StagePoint, t: number): StagePoint {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) };
}

export function getShowTotalDurationMs(sequence: ShowSequence): number {
  return sequence.segments.reduce((sum, seg) => sum + Math.max(0, seg.durationMs), 0);
}

function resolveDialogueLineIndex(segment: DialogueSegment, segmentElapsedMs: number): number {
  if (segment.lines.length === 0) return -1;
  const totalWeight = segment.lines.reduce(
    (sum, line) => sum + (line.durationMs ?? Math.max(12, line.text.length)),
    0
  );
  if (totalWeight <= 0) return 0;

  let cursorMs = 0;
  for (let i = 0; i < segment.lines.length; i++) {
    const line = segment.lines[i];
    const weight = line.durationMs ?? Math.max(12, line.text.length);
    const sliceMs = (weight / totalWeight) * segment.durationMs;
    cursorMs += sliceMs;
    if (segmentElapsedMs < cursorMs || i === segment.lines.length - 1) {
      return i;
    }
  }
  return segment.lines.length - 1;
}

function computeCurtainCallLine(count: number, lineY: number): StagePoint[] {
  if (count <= 0) return [];
  if (count === 1) return [{ x: 50, y: lineY }];
  const startX = 24;
  const endX = 76;
  return Array.from({ length: count }, (_, idx) => ({
    x: lerp(startX, endX, idx / (count - 1)),
    y: lineY,
  }));
}

export function evaluateShowPlayback(
  sequence: ShowSequence,
  rawElapsedMs: number
): ShowPlaybackFrame {
  const totalDurationMs = getShowTotalDurationMs(sequence);
  const elapsedMs = clamp(Number.isFinite(rawElapsedMs) ? rawElapsedMs : 0, 0, totalDurationMs);

  const actorPositions = new Map<string, StagePoint>();
  const actorPoses = new Map<string, ShowActorPose>();
  const actorCarrying = new Map<string, string | null>();
  for (const actor of sequence.actors) {
    actorPositions.set(actor.id, { ...actor.homePosition });
    actorPoses.set(actor.id, "idle");
    actorCarrying.set(actor.id, null);
  }

  const propState = new Map<string, { x: number; y: number; visible: boolean; carriedBy: string | null }>();
  for (const prop of sequence.props) {
    propState.set(prop.id, {
      x: prop.initialPosition.x,
      y: prop.initialPosition.y,
      visible: prop.initialVisible,
      carriedBy: null,
    });
  }

  let activeSegmentIndex = 0;
  let segmentStartMs = 0;
  let segmentElapsedMs = 0;

  // Replay completed segments deterministically so scrubbing to any timestamp is exact.
  let cursorMs = 0;
  for (let i = 0; i < sequence.segments.length; i++) {
    const seg = sequence.segments[i];
    const segEndMs = cursorMs + Math.max(0, seg.durationMs);
    const isLast = i === sequence.segments.length - 1;

    if (elapsedMs >= segEndMs && !isLast) {
      // Apply completed segment end state.
      if (seg.type === "dialogue" || seg.type === "musical_dance") {
        if (seg.actorTargets) {
          for (const [actorId, target] of Object.entries(seg.actorTargets)) {
            actorPositions.set(actorId, { ...target });
          }
        }
      } else if (seg.type === "crew_transition") {
        for (const move of seg.moves) {
          const wingPt = WING_COORDINATES[move.wing];
          actorPositions.set(move.crewId, { ...wingPt });
          actorCarrying.set(move.crewId, null);
          if (move.mode === "set_in") {
            propState.set(move.propId, {
              x: move.stagePosition.x,
              y: move.stagePosition.y,
              visible: true,
              carriedBy: null,
            });
          } else {
            propState.set(move.propId, {
              x: wingPt.x,
              y: wingPt.y,
              visible: false,
              carriedBy: null,
            });
          }
        }
      } else if (seg.type === "curtain_call") {
        const linePositions = computeCurtainCallLine(seg.castIds.length, seg.lineY ?? 84);
        seg.castIds.forEach((castId, idx) => {
          actorPositions.set(castId, linePositions[idx]);
          actorPoses.set(castId, "bow");
        });
      }
      cursorMs = segEndMs;
      continue;
    }

    activeSegmentIndex = i;
    segmentStartMs = cursorMs;
    segmentElapsedMs = clamp(elapsedMs - segmentStartMs, 0, seg.durationMs);
    break;
  }

  const activeSegment = sequence.segments[activeSegmentIndex];
  const segmentProgress =
    activeSegment.durationMs > 0
      ? clamp(segmentElapsedMs / activeSegment.durationMs, 0, 1)
      : 1;

  let activeLineIndex: number | null = null;
  let activeLine: { speaker: string; text: string } | null = null;
  let activeDanceMoveId: ChoreoMoveId | null = null;
  let activeBpm: number | null = null;
  let danceBeat: number | null = null;

  if (activeSegment.type === "dialogue") {
    const idx = resolveDialogueLineIndex(activeSegment, segmentElapsedMs);
    if (idx >= 0) {
      activeLineIndex = idx;
      const line = activeSegment.lines[idx];
      activeLine = { speaker: line.speaker, text: line.text };
      for (const actor of sequence.actors) {
        if (actor.name.toLowerCase() === line.speaker.toLowerCase()) {
          actorPoses.set(actor.id, "speaking");
        }
      }
    }
    if (activeSegment.actorTargets) {
      for (const [actorId, target] of Object.entries(activeSegment.actorTargets)) {
        const start = actorPositions.get(actorId) ?? target;
        actorPositions.set(actorId, lerpPoint(start, target, segmentProgress));
      }
    }
  } else if (activeSegment.type === "musical_dance") {
    activeDanceMoveId = activeSegment.moveId;
    activeBpm = activeSegment.bpm;
    const beatsPerMs = activeSegment.bpm / 60000;
    danceBeat = Math.floor(segmentElapsedMs * beatsPerMs) % 4;
    for (const actor of sequence.actors) {
      if (actor.role === "cast") {
        actorPoses.set(actor.id, activeSegment.moveId);
      }
    }
    if (activeSegment.actorTargets) {
      for (const [actorId, target] of Object.entries(activeSegment.actorTargets)) {
        const start = actorPositions.get(actorId) ?? target;
        actorPositions.set(actorId, lerpPoint(start, target, segmentProgress));
      }
    }
  } else if (activeSegment.type === "crew_transition") {
    // First half (0 -> 0.5): crew walks wing <-> stage; second half (0.5 -> 1): crew returns to wing.
    for (const move of activeSegment.moves) {
      const wingPt = WING_COORDINATES[move.wing];
      const stagePt = move.stagePosition;

      if (move.mode === "set_in") {
        if (segmentProgress <= 0.5) {
          const leg = segmentProgress * 2;
          const crewPt = lerpPoint(wingPt, stagePt, leg);
          actorPositions.set(move.crewId, crewPt);
          actorCarrying.set(move.crewId, move.propId);
          propState.set(move.propId, {
            x: crewPt.x,
            y: crewPt.y,
            visible: true,
            carriedBy: move.crewId,
          });
        } else {
          const leg = (segmentProgress - 0.5) * 2;
          actorPositions.set(move.crewId, lerpPoint(stagePt, wingPt, leg));
          actorCarrying.set(move.crewId, null);
          propState.set(move.propId, {
            x: stagePt.x,
            y: stagePt.y,
            visible: true,
            carriedBy: null,
          });
        }
      } else {
        // strike: crew walks empty-handed to prop, picks it up at 0.5, carries back to wing
        if (segmentProgress <= 0.5) {
          const leg = segmentProgress * 2;
          actorPositions.set(move.crewId, lerpPoint(wingPt, stagePt, leg));
          actorCarrying.set(move.crewId, null);
          propState.set(move.propId, {
            x: stagePt.x,
            y: stagePt.y,
            visible: true,
            carriedBy: null,
          });
        } else {
          const leg = (segmentProgress - 0.5) * 2;
          const crewPt = lerpPoint(stagePt, wingPt, leg);
          actorPositions.set(move.crewId, crewPt);
          actorCarrying.set(move.crewId, move.propId);
          propState.set(move.propId, {
            x: crewPt.x,
            y: crewPt.y,
            visible: leg < 0.99,
            carriedBy: leg < 0.99 ? move.crewId : null,
          });
        }
      }
    }
  } else if (activeSegment.type === "curtain_call") {
    const walkRatio = clamp(activeSegment.walkRatio ?? 0.45, 0.1, 0.9);
    const walkT = clamp(segmentProgress / walkRatio, 0, 1);
    const linePositions = computeCurtainCallLine(
      activeSegment.castIds.length,
      activeSegment.lineY ?? 84
    );
    activeSegment.castIds.forEach((castId, idx) => {
      const start = actorPositions.get(castId) ?? linePositions[idx];
      actorPositions.set(castId, lerpPoint(start, linePositions[idx], walkT));
      actorPoses.set(castId, segmentProgress >= walkRatio ? "bow" : "idle");
    });
  }

  return {
    elapsedMs,
    totalDurationMs,
    progress: totalDurationMs > 0 ? clamp(elapsedMs / totalDurationMs, 0, 1) : 1,
    activeSegmentIndex,
    activeSegment,
    segmentElapsedMs,
    segmentProgress,
    activeLineIndex,
    activeLine,
    activeDanceMoveId,
    activeBpm,
    danceBeat,
    actors: sequence.actors.map((actor) => {
      const pt = actorPositions.get(actor.id) ?? actor.homePosition;
      return {
        id: actor.id,
        name: actor.name,
        role: actor.role,
        color: actor.color,
        x: pt.x,
        y: pt.y,
        pose: actorPoses.get(actor.id) ?? "idle",
        carryingPropId: actorCarrying.get(actor.id) ?? null,
      };
    }),
    props: sequence.props.map((prop) => {
      const st = propState.get(prop.id) ?? {
        x: prop.initialPosition.x,
        y: prop.initialPosition.y,
        visible: prop.initialVisible,
        carriedBy: null,
      };
      return {
        id: prop.id,
        label: prop.label,
        kind: prop.kind,
        x: st.x,
        y: st.y,
        visible: st.visible,
        carriedByCrewId: st.carriedBy,
      };
    }),
  };
}

/**
 * Seeded 75-second end-to-end demo sequence (SHOW-03):
 * Dialogue → Song & Dance → Crew brings boxes on → Dialogue → Crew clears boxes off → Curtain Call Bows
 */
export const DEMO_PLAY_THE_PLAY_SEQUENCE: ShowSequence = {
  id: "demo-play-the-play",
  title: "Play the Play — Full Show Demo",
  actors: [
    { id: "cast-aria", name: "Aria", role: "cast", color: "#38bdf8", homePosition: { x: 36, y: 52 } },
    { id: "cast-leo", name: "Leo", role: "cast", color: "#a78bfa", homePosition: { x: 50, y: 48 } },
    { id: "cast-maya", name: "Maya", role: "cast", color: "#34d399", homePosition: { x: 64, y: 52 } },
    { id: "crew-1", name: "Crew A", role: "stage_crew", color: "#f59e0b", homePosition: { x: 4, y: 50 } },
    { id: "crew-2", name: "Crew B", role: "stage_crew", color: "#fb923c", homePosition: { x: 96, y: 50 } },
  ],
  props: [
    { id: "prop-crate-1", label: "Box Stack", kind: "box", initialPosition: { x: 4, y: 50 }, initialVisible: false },
    { id: "prop-table-1", label: "Café Table", kind: "table", initialPosition: { x: 96, y: 50 }, initialVisible: false },
  ],
  segments: [
    {
      id: "seg-1-opening-dialogue",
      type: "dialogue",
      label: "Opening Dialogue",
      durationMs: 12000,
      lines: [
        { speaker: "Aria", text: "Wait—did the stage lights just cue early?" },
        { speaker: "Leo", text: "Right on time! Hit the mark downstage center." },
        { speaker: "Maya", text: "Everyone ready? Music starts in three, two, one!" },
      ],
      actorTargets: {
        "cast-aria": { x: 32, y: 56 },
        "cast-leo": { x: 50, y: 56 },
        "cast-maya": { x: 68, y: 56 },
      },
    },
    {
      id: "seg-2-song-and-dance",
      type: "musical_dance",
      label: "Song & Dance (Jazz Square)",
      durationMs: 18000,
      bpm: 112,
      moveId: "jazz_square",
      actorTargets: {
        "cast-aria": { x: 30, y: 60 },
        "cast-leo": { x: 50, y: 58 },
        "cast-maya": { x: 70, y: 60 },
      },
    },
    {
      id: "seg-3-crew-set-in",
      type: "crew_transition",
      label: "Crew Brings Boxes On",
      durationMs: 10000,
      moves: [
        {
          crewId: "crew-1",
          propId: "prop-crate-1",
          mode: "set_in",
          wing: "offstage_left",
          stagePosition: { x: 28, y: 40 },
        },
        {
          crewId: "crew-2",
          propId: "prop-table-1",
          mode: "set_in",
          wing: "offstage_right",
          stagePosition: { x: 72, y: 40 },
        },
      ],
    },
    {
      id: "seg-4-scene-dialogue",
      type: "dialogue",
      label: "Mid-Show Dialogue",
      durationMs: 12000,
      lines: [
        { speaker: "Leo", text: "Look at that set change—right in the pocket." },
        { speaker: "Aria", text: "Now clear the deck before our final number!" },
      ],
      actorTargets: {
        "cast-aria": { x: 38, y: 52 },
        "cast-leo": { x: 52, y: 48 },
        "cast-maya": { x: 64, y: 52 },
      },
    },
    {
      id: "seg-5-crew-strike",
      type: "crew_transition",
      label: "Crew Clears Boxes Off",
      durationMs: 10000,
      moves: [
        {
          crewId: "crew-1",
          propId: "prop-crate-1",
          mode: "strike",
          wing: "offstage_left",
          stagePosition: { x: 28, y: 40 },
        },
        {
          crewId: "crew-2",
          propId: "prop-table-1",
          mode: "strike",
          wing: "offstage_right",
          stagePosition: { x: 72, y: 40 },
        },
      ],
    },
    {
      id: "seg-6-curtain-call",
      type: "curtain_call",
      label: "Curtain Call & Bows",
      durationMs: 13000,
      castIds: ["cast-aria", "cast-leo", "cast-maya"],
      walkRatio: 0.45,
      lineY: 84,
    },
  ],
};
