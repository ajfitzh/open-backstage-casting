// Original public-domain setting of Tony Lumpkin's song from She Stoops to Conquer.
// Act I lyric text (scripts/fixtures/she-stoops/act1.md) is underlaid word for word.
//
// Form: 4/4 in G, quarter = 120. Each script line is two bars. A quarter-note
// anacrusis (implicit m. 0, time 1/4, or beat 4 of the previous line's second bar)
// keeps unstressed openings off the downbeat. Stressed syllables of the anapest
// land on beats 1 and 3. The same verse melody repeats across all three stanzas;
// the refrain has its own tune. Explicit bars (no repeats) so cue mapping can
// lock each lyric line to a measure and beat.

export interface ThreeJollyScoreLine {
  cueLine: string;
  /** 1-based occurrence of this exact lyric, so the three identical refrains stay distinct. */
  lyricOccurrence: number;
  /** Measure where this line's first syllable starts. */
  measureNumber: number;
  /** 1-based beat inside that measure. */
  beat: number;
  durationSec: number;
}

export interface ThreeJollyMusicXmlScore {
  xml: string;
  lines: readonly ThreeJollyScoreLine[];
}

const DIVISIONS = 2;
const TEMPO = 120;

type Syllabic = "single" | "begin" | "middle" | "end";

interface Syllable {
  text: string;
  syllabic: Syllabic;
}

interface NoteEvent {
  pitch: string;
  eighths: number;
  text?: string;
  syllabic?: Syllabic;
}

interface BuiltLine {
  cueLine: string;
  pickup: NoteEvent[];
  bar1: NoteEvent[];
  bar2: NoteEvent[];
}

const MELODY_A = "D4/2 G4/2 B4/1 A4/1 C5/2 A4/1 B4/1 D5/6";
const MELODY_B = "D4/2 B4/2 D5/1 C5/1 A4/2 B4/1 G4/1 G4/2 E4/2 r/2";
const MELODY_C = "D4/1 E4/1 G4/2 B4/1 A4/1 C5/2 A4/1 B4/1 D5/6";
const MELODY_D = "D4/1 E4/1 B4/2 D5/1 C5/1 A4/2 B4/1 G4/1 G4/2 E4/2 r/2";
const MELODY_REFRAIN = "B4/2 D5/2 C5/1 B4/1 C5/2 D5/1 B4/1 G4/6";
const MELODY_REFRAIN_FINAL = "B4/2 D5/2 C5/1 B4/1 C5/2 D5/1 B4/1 G4/8";

/** Slash marks sung syllables. Removing slashes restores the act1.md line. */
const LINE_DEFS: readonly { lyric: string; melody: string }[] = [
  { lyric: "Let school/mas/ters puz/zle their brain,", melody: MELODY_A },
  { lyric: "With gram/mar, and non/sense, and learn/ing,", melody: MELODY_B },
  { lyric: "Good li/quor, I stout/ly main/tain,", melody: MELODY_A },
  { lyric: "Gives gen/ius a bet/ter dis/cern/ing.", melody: MELODY_B },
  { lyric: "Let them brag of their heath/en/ish gods,", melody: MELODY_C },
  { lyric: "Their Le/thes, their Styx/es, and Styg/ians,", melody: MELODY_B },
  { lyric: "Their quis, and their quaes, and their quods,", melody: MELODY_A },
  { lyric: "They're all but a par/cel of pi/geons.", melody: MELODY_B },
  { lyric: "To/rod/dle, to/rod/dle, to/roll.", melody: MELODY_REFRAIN },
  { lyric: "When meth/o/dist preach/ers come down,", melody: MELODY_A },
  { lyric: "A-/preach/ing that drink/ing is sin/ful,", melody: MELODY_B },
  { lyric: "I'll wa/ger the ras/cals a crown,", melody: MELODY_A },
  { lyric: "They al/ways preach best with a skin/ful.", melody: MELODY_B },
  { lyric: "But when you come down with your pence,", melody: MELODY_A },
  { lyric: "For a slice of their scur/vy re/li/gion,", melody: MELODY_D },
  { lyric: "I'll leave it to all men of sense,", melody: MELODY_A },
  { lyric: "But you, my good friend, are the pi/geon.", melody: MELODY_B },
  { lyric: "To/rod/dle, to/rod/dle, to/roll.", melody: MELODY_REFRAIN },
  { lyric: "Then come, put the jo/rum a/bout,", melody: MELODY_A },
  { lyric: "And let us be mer/ry and clev/er,", melody: MELODY_B },
  { lyric: "Our hearts and our li/quors are stout,", melody: MELODY_A },
  { lyric: "Here's the Three Pi/geons for ev/er.", melody: "D4/1 D4/1 B4/2 D5/1 C5/1 A4/1 G4/3 E4/4 r/2" },
  { lyric: "Let some cry up wood/cock or hare,", melody: "D4/1 D4/1 G4/2 B4/2 A4/2 C5/1 A4/1 D5/6" },
  { lyric: "Your bus/tards, your ducks, and your wid/geons;", melody: MELODY_B },
  { lyric: "But of all the gay birds in the air,", melody: MELODY_C },
  { lyric: "Here's a health to the Three Pi/geons.", melody: "D4/1 D4/1 B4/2 D5/1 C5/1 A4/4 G4/4 E4/2" },
  { lyric: "To/rod/dle, to/rod/dle, to/roll.", melody: MELODY_REFRAIN_FINAL },
];

function parseLyric(lyric: string): Syllable[] {
  return lyric
    .trim()
    .split(/\s+/)
    .flatMap((word) => {
      const parts = word.split("/");
      if (parts.length === 1) return [{ text: parts[0], syllabic: "single" as const }];
      return parts.map((text, index) => ({
        text,
        syllabic: (index === 0 ? "begin" : index === parts.length - 1 ? "end" : "middle") as Syllabic,
      }));
    });
}

function parseMelody(melody: string): Array<{ pitch: string; eighths: number }> {
  return melody
    .trim()
    .split(/\s+/)
    .map((token) => {
      const [pitch, eighthsText] = token.split("/");
      const eighths = Number(eighthsText);
      if (!pitch || !Number.isInteger(eighths) || eighths <= 0) {
        throw new Error(`Bad melody token "${token}"`);
      }
      return { pitch, eighths };
    });
}

function joinSyllables(events: readonly NoteEvent[]): string {
  const words: string[] = [];
  let current = "";
  for (const event of events) {
    if (!event.text) continue;
    const syllabic = event.syllabic ?? "single";
    if (syllabic === "single") {
      words.push(event.text);
      continue;
    }
    if (syllabic === "begin") {
      current = event.text;
      continue;
    }
    current += event.text;
    if (syllabic === "end") {
      words.push(current);
      current = "";
    }
  }
  if (current) words.push(current);
  return words.join(" ");
}

function buildEvents(lyric: string, melody: string): NoteEvent[] {
  const syllables = parseLyric(lyric);
  const tokens = parseMelody(melody);
  const events: NoteEvent[] = [];
  let syllableIndex = 0;
  for (const token of tokens) {
    if (token.pitch === "r") {
      events.push({ pitch: "rest", eighths: token.eighths });
      continue;
    }
    const syllable = syllables[syllableIndex];
    if (!syllable) throw new Error(`Extra note in "${lyric}"`);
    events.push({
      pitch: token.pitch,
      eighths: token.eighths,
      text: syllable.text,
      syllabic: syllable.syllabic,
    });
    syllableIndex += 1;
  }
  if (syllableIndex !== syllables.length) {
    throw new Error(
      `Syllable mismatch in "${lyric}": ${syllableIndex} notes for ${syllables.length} syllables`
    );
  }
  const joined = joinSyllables(events);
  const expected = lyric.replace(/\//g, "");
  if (joined !== expected) {
    throw new Error(`Joined lyric "${joined}" !== "${expected}"`);
  }
  return events;
}

function takeEvents(events: readonly NoteEvent[], eighths: number, cursor: { index: number }, label: string): NoteEvent[] {
  const taken: NoteEvent[] = [];
  let sum = 0;
  while (sum < eighths) {
    const event = events[cursor.index];
    if (!event) throw new Error(`${label}: ran out of notes before ${eighths} eighths`);
    if (sum + event.eighths > eighths) {
      throw new Error(
        `${label}: ${event.eighths}-eighth note crosses the ${eighths}-eighth boundary at ${sum}`
      );
    }
    taken.push(event);
    sum += event.eighths;
    cursor.index += 1;
  }
  return taken;
}

function buildLines(): BuiltLine[] {
  return LINE_DEFS.map((def, index) => {
    const events = buildEvents(def.lyric, def.melody);
    const isFinal = index === LINE_DEFS.length - 1;
    const cursor = { index: 0 };
    const label = `line ${index + 1}`;
    const pickup = takeEvents(events, 2, cursor, `${label} pickup`);
    const bar1 = takeEvents(events, 8, cursor, `${label} bar 1`);
    const bar2 = takeEvents(events, isFinal ? 8 : 6, cursor, `${label} bar 2`);
    if (cursor.index !== events.length) {
      throw new Error(`${label}: ${events.length - cursor.index} notes left over`);
    }
    return {
      cueLine: def.lyric.replace(/\//g, ""),
      pickup,
      bar1,
      bar2,
    };
  });
}

function escapeXml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function durationType(eighths: number): { type: string; dotted: boolean } {
  switch (eighths) {
    case 1:
      return { type: "eighth", dotted: false };
    case 2:
      return { type: "quarter", dotted: false };
    case 3:
      return { type: "quarter", dotted: true };
    case 4:
      return { type: "half", dotted: false };
    case 6:
      return { type: "half", dotted: true };
    case 8:
      return { type: "whole", dotted: false };
    default:
      throw new Error(`Unsupported duration ${eighths} eighths`);
  }
}

function renderPitch(pitch: string): string {
  if (pitch === "rest") return "<rest/>";
  const match = /^([A-G])(#?)(\d)$/.exec(pitch);
  if (!match) throw new Error(`Bad pitch "${pitch}"`);
  const alter = match[2] === "#" ? "<alter>1</alter>" : "";
  return `<pitch><step>${match[1]}</step>${alter}<octave>${match[3]}</octave></pitch>`;
}

function renderNote(event: NoteEvent): string {
  const { type, dotted } = durationType(event.eighths);
  const lyric = event.text
    ? `<lyric number="1"><syllabic>${event.syllabic ?? "single"}</syllabic><text>${escapeXml(event.text)}</text></lyric>`
    : "";
  return `      <note>${renderPitch(event.pitch)}<duration>${event.eighths}</duration><type>${type}</type>${dotted ? "<dot/>" : ""}${lyric}</note>`;
}

function renderMeasure(number: number, events: readonly NoteEvent[], header: "pickup" | "common" | "none"): string {
  const implicit = header === "pickup" ? ' implicit="yes"' : "";
  const attributes =
    header === "pickup"
      ? `      <attributes>
        <divisions>${DIVISIONS}</divisions>
        <key><fifths>1</fifths></key>
        <time><beats>1</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction placement="above">
        <direction-type>
          <metronome><beat-unit>quarter</beat-unit><per-minute>${TEMPO}</per-minute></metronome>
        </direction-type>
        <sound tempo="${TEMPO}"/>
      </direction>
`
      : header === "common"
        ? `      <attributes>
        <time><beats>4</beats><beat-type>4</beat-type></time>
      </attributes>
`
        : "";
  const notes = events.map((event) => renderNote(event)).join("\n");
  return `    <measure number="${number}"${implicit}>
${attributes}${notes}
    </measure>`;
}

function assembleScore(lines: readonly BuiltLine[]): string {
  const measures: string[] = [renderMeasure(0, lines[0].pickup, "pickup")];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const next = lines[index + 1];
    const bar2 = next ? [...line.bar2, ...next.pickup] : line.bar2;
    const expected = 8;
    const sum = bar2.reduce((total, event) => total + event.eighths, 0);
    if (sum !== expected) {
      throw new Error(`Line ${index + 1} second bar sums to ${sum} eighths, expected ${expected}`);
    }
    const bar1Sum = line.bar1.reduce((total, event) => total + event.eighths, 0);
    if (bar1Sum !== 8) {
      throw new Error(`Line ${index + 1} first bar sums to ${bar1Sum} eighths, expected 8`);
    }
    measures.push(renderMeasure(2 * index + 1, line.bar1, index === 0 ? "common" : "none"));
    measures.push(renderMeasure(2 * index + 2, bar2, "none"));
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN"
  "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work>
    <work-title>The Three Jolly Pigeons (Toroddle, Toroddle, Toroll!)</work-title>
  </work>
  <identification>
    <creator type="composer">Traditional / She Stoops to Conquer</creator>
  </identification>
  <!-- Original traditional-style setting. Quarter-note pickup, two 4/4 bars per script line, verse melody repeated across three stanzas. Not a copyrighted tune. -->
  <part-list>
    <score-part id="P1">
      <part-name>Tony Lumpkin</part-name>
    </score-part>
  </part-list>
  <part id="P1">
${measures.join("\n")}
  </part>
</score-partwise>
`;
}

function scoreLinesFrom(lines: readonly BuiltLine[]): ThreeJollyScoreLine[] {
  const seen = new Map<string, number>();
  return lines.map((line, index) => {
    const lyricOccurrence = (seen.get(line.cueLine) ?? 0) + 1;
    seen.set(line.cueLine, lyricOccurrence);
    return {
      cueLine: line.cueLine,
      lyricOccurrence,
      measureNumber: index === 0 ? 0 : 2 * index,
      beat: index === 0 ? 1 : 4,
      durationSec: index === lines.length - 1 ? 4.5 : 4,
    };
  });
}

const BUILT_LINES = buildLines();

export const THREE_JOLLY_PIGEONS_SCORE_LINES: readonly ThreeJollyScoreLine[] = scoreLinesFrom(BUILT_LINES);

export const THREE_JOLLY_PIGEONS_MUSICXML: string = assembleScore(BUILT_LINES);

export const THREE_JOLLY_PIGEONS_BEAT_IDS: readonly string[] = THREE_JOLLY_PIGEONS_SCORE_LINES.map(
  (_, index) => `a1s2-m${index + 1}`
);
