// Blocking beats for Tony's song. One beat per act1.md lyric line, locked to the
// quarter-note anacrusis of that line in three-jolly-pigeons-score.ts.
// Verse figures repeat with the melody; the refrain uses a chorus-line sway,
// and the last refrain ends on the jump-freeze.

import type { ChoreoDirection, ChoreoMoveId } from "./choreo-motion-helpers.ts";
import {
  THREE_JOLLY_PIGEONS_BEAT_IDS,
  THREE_JOLLY_PIGEONS_SCORE_LINES,
} from "../../src/data/scripts/music/three-jolly-pigeons-score.ts";

export {
  THREE_JOLLY_PIGEONS_BEAT_IDS,
  THREE_JOLLY_PIGEONS_MUSICXML,
  THREE_JOLLY_PIGEONS_SCORE_LINES,
} from "../../src/data/scripts/music/three-jolly-pigeons-score.ts";

export type ThreeJollyActorKey =
  | "TONY"
  | "FIRST_FELLOW"
  | "SECOND_FELLOW"
  | "THIRD_FELLOW"
  | "FOURTH_FELLOW";

export interface ThreeJollyActorPosition {
  x: number;
  y: number;
  facingDeg: number;
  choreoMove: ChoreoMoveId;
  choreoDirection: ChoreoDirection;
  choreoRippleOffset: 0;
}

export interface ThreeJollySongBeat {
  id: string;
  label: string;
  durationSec: number;
  cueLine: string;
  lyricOccurrence: number;
  notes: string;
  countNotes: string;
  measureNumber: number;
  beat: number;
  positions: Record<ThreeJollyActorKey, ThreeJollyActorPosition>;
}

type Placement = [number, number, number, ChoreoMoveId, ChoreoDirection];

function formation(
  tony: Placement,
  first: Placement,
  second: Placement,
  third: Placement,
  fourth: Placement
): Record<ThreeJollyActorKey, ThreeJollyActorPosition> {
  const actor = ([x, y, facingDeg, choreoMove, choreoDirection]: Placement): ThreeJollyActorPosition => ({
    x,
    y,
    facingDeg,
    choreoMove,
    choreoDirection,
    choreoRippleOffset: 0,
  });
  return {
    TONY: actor(tony),
    FIRST_FELLOW: actor(first),
    SECOND_FELLOW: actor(second),
    THIRD_FELLOW: actor(third),
    FOURTH_FELLOW: actor(fourth),
  };
}

const VERSE_FIGURES: readonly {
  label: string;
  notes: string;
  moveSummary: string;
  positions: Record<ThreeJollyActorKey, ThreeJollyActorPosition>;
}[] = [
  {
    label: "Tavern Semicircle — Step-Touch",
    notes: "Tony holds DSC; F1/F2 sit midstage and F3/F4 upstage in a tavern semicircle. All five step-touch.",
    moveSummary: "All five step-touch in a tavern semicircle.",
    positions: formation(
      [50, 76, 0, "step_touch", "right"],
      [22, 54, 340, "step_touch", "right"],
      [78, 54, 20, "step_touch", "left"],
      [28, 34, 345, "step_touch", "right"],
      [72, 34, 15, "step_touch", "left"]
    ),
  },
  {
    label: "Converge Tight V — Step-Touch",
    notes: "Fellows converge two steps toward Tony into a tight V. All five step-touch.",
    moveSummary: "Fellows converge into a tight V; all five step-touch.",
    positions: formation(
      [50, 76, 0, "step_touch", "right"],
      [36, 62, 345, "step_touch", "right"],
      [64, 62, 15, "step_touch", "left"],
      [30, 48, 350, "step_touch", "right"],
      [70, 48, 10, "step_touch", "left"]
    ),
  },
  {
    label: "Hold Tight V — Jazz Square",
    notes: "Hold the tight V facing downstage. All five jazz-square in unison.",
    moveSummary: "Unison jazz square in the tight V.",
    positions: formation(
      [50, 76, 0, "jazz_square", "right"],
      [36, 62, 0, "jazz_square", "right"],
      [64, 62, 0, "jazz_square", "right"],
      [30, 48, 0, "jazz_square", "right"],
      [70, 48, 0, "jazz_square", "right"]
    ),
  },
  {
    label: "Tony Pop Forward — Toast & Hold",
    notes: "Tony pops one step downstage and toasts (sway and clap). Fellows hold the V.",
    moveSummary: "Tony sway-and-clap toast; fellows idle in the V.",
    positions: formation(
      [50, 84, 0, "sway_clap", "right"],
      [36, 62, 0, "idle", "right"],
      [64, 62, 0, "idle", "left"],
      [30, 48, 0, "idle", "right"],
      [70, 48, 0, "idle", "left"]
    ),
  },
  {
    label: "Cross-Stage Swap — Pivot & Grapevine",
    notes: "Tony pivot-turns DSC. F1 and F3 grapevine SL to SR; F2 and F4 grapevine SR to SL, passing behind Tony.",
    moveSummary: "Tony pivot turn; fellows grapevine across.",
    positions: formation(
      [50, 82, 0, "pivot_turn", "right"],
      [64, 58, 90, "grapevine", "right"],
      [36, 58, 270, "grapevine", "left"],
      [74, 44, 90, "grapevine", "right"],
      [26, 44, 270, "grapevine", "left"]
    ),
  },
  {
    label: "Wide Opposite Crescent — Jump",
    notes: "Fellows land in a wide opposite-side crescent (F4/F2 SL, F1/F3 SR). All five jump.",
    moveSummary: "Ensemble jump in a wide crescent.",
    positions: formation(
      [50, 82, 0, "jump", "right"],
      [70, 66, 10, "jump", "right"],
      [30, 66, 350, "jump", "left"],
      [84, 52, 20, "jump", "right"],
      [16, 52, 340, "jump", "left"]
    ),
  },
  {
    label: "Downstage Chorus Line — Jazz Square",
    notes: "Fellows pull into a straight downstage line (F3 – F1 – Tony – F2 – F4). All five jazz-square.",
    moveSummary: "Downstage chorus line, unison jazz square.",
    positions: formation(
      [50, 82, 0, "jazz_square", "right"],
      [34, 82, 0, "jazz_square", "right"],
      [66, 82, 0, "jazz_square", "right"],
      [18, 82, 0, "jazz_square", "right"],
      [82, 82, 0, "jazz_square", "right"]
    ),
  },
  {
    label: "Full-Width Line — Punchline Jump",
    notes: "Hold the full-width downstage line (F3 – F1 – Tony – F2 – F4) and jump the punchline.",
    moveSummary: "Punchline jump on the full-width chorus line.",
    positions: formation(
      [50, 84, 0, "jump", "right"],
      [33, 84, 0, "jump", "right"],
      [67, 84, 0, "jump", "left"],
      [16, 84, 0, "jump", "right"],
      [84, 84, 0, "jump", "left"]
    ),
  },
];

const REFRAIN_SWAY = {
  label: "Refrain — Chorus Sway",
  notes: "Refrain: the five hold a downstage chorus line and sway-clap the toroddle.",
  moveSummary: "Chorus-line sway and clap on the refrain.",
  positions: formation(
    [50, 80, 0, "sway_clap", "right"],
    [34, 80, 0, "sway_clap", "right"],
    [66, 80, 0, "sway_clap", "left"],
    [18, 80, 0, "sway_clap", "right"],
    [82, 80, 0, "sway_clap", "left"]
  ),
};

const REFRAIN_FREEZE = {
  label: "Final Refrain — Jump to Freeze",
  notes: "Final refrain: full-width downstage line (F3 – F1 – Tony – F2 – F4). Ensemble jump into the freeze on toroll.",
  moveSummary: "Final jump into a freeze on the full-width line.",
  positions: formation(
    [50, 84, 0, "jump", "right"],
    [33, 84, 0, "jump", "right"],
    [67, 84, 0, "jump", "left"],
    [16, 84, 0, "jump", "right"],
    [84, 84, 0, "jump", "left"]
  ),
};

function countNotes(index: number, moveSummary: string): string {
  const lineNumber = index + 1;
  const endBar = 2 * lineNumber;
  if (index === 0) {
    return `M1 (120 BPM, 4/4): quarter-note pickup in m. 0, then mm. 1–2. ${moveSummary}`;
  }
  if (index === THREE_JOLLY_PIGEONS_SCORE_LINES.length - 1) {
    return `M${lineNumber} (120 BPM, 4/4): anacrusis on m. ${2 * index} beat 4, then mm. ${2 * index + 1}–${endBar} (final hold). ${moveSummary}`;
  }
  return `M${lineNumber} (120 BPM, 4/4): anacrusis on m. ${2 * index} beat 4, then mm. ${2 * index + 1}–${endBar}. ${moveSummary}`;
}

export const THREE_JOLLY_PIGEONS_SONG_BEATS: readonly ThreeJollySongBeat[] =
  THREE_JOLLY_PIGEONS_SCORE_LINES.map((line, index) => {
    const slot = index % 9;
    const stanza = Math.floor(index / 9) + 1;
    const isFinal = index === THREE_JOLLY_PIGEONS_SCORE_LINES.length - 1;
    const figure = slot === 8 ? (isFinal ? REFRAIN_FREEZE : REFRAIN_SWAY) : VERSE_FIGURES[slot];
    const stanzaPrefix = stanza > 1 && slot < 8 ? `S${stanza} ` : "";
    const reprise = stanza > 1 && slot < 8 ? `Stanza ${stanza} reprises the verse figure. ` : "";
    return {
      id: THREE_JOLLY_PIGEONS_BEAT_IDS[index],
      label: `M${index + 1}: ${stanzaPrefix}${figure.label}`,
      durationSec: line.durationSec,
      cueLine: line.cueLine,
      lyricOccurrence: line.lyricOccurrence,
      notes: `${reprise}${figure.notes}`,
      countNotes: countNotes(index, figure.moveSummary),
      measureNumber: line.measureNumber,
      beat: line.beat,
      positions: figure.positions,
    };
  });
