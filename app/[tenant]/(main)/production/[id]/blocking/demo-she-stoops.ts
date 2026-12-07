import type {
  BlockingBeat,
  BlockingCastMember,
  BlockingSceneItem,
  BlockingSetPiece,
  SceneScriptLineDto,
  ScriptBlockingToken,
  ScriptLineType,
  StagePercentPosition,
  StageZoneKey,
} from "./blocking-types";
import { getActorColor } from "./blocking-math.ts";
import {
  parseMusicXml,
  type MusicXmlSyncState,
} from "../../../../../lib/musicxml-sync.ts";

export const THREE_JOLLY_PIGEONS_MUSICXML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN"
  "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work>
    <work-title>The Three Jolly Pigeons (Toroddle, Toroddle, Toroll!)</work-title>
  </work>
  <identification>
    <creator type="composer">Traditional / She Stoops to Conquer</creator>
  </identification>
  <part-list>
    <score-part id="P1">
      <part-name>Tony Lumpkin</part-name>
    </score-part>
  </part-list>
  <part id="P1">
    <measure number="1">
      <attributes>
        <divisions>2</divisions>
        <key><fifths>1</fifths></key>
        <time><beats>4</beats><beat-type>4</beat-type></time>
        <clef><sign>G</sign><line>2</line></clef>
      </attributes>
      <direction placement="above">
        <direction-type>
          <metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome>
        </direction-type>
        <sound tempo="120"/>
      </direction>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>Let</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>school</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>middle</syllabic><text>mas</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>ters</text></lyric></note>
    </measure>
    <measure number="2">
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>puz</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>zle</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>their</text></lyric></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>brain,</text></lyric></note>
    </measure>
    <measure number="3">
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>With</text></lyric></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>gram</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>mar</text></lyric></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><text>and</text></lyric></note>
    </measure>
    <measure number="4">
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>4</duration><type>half</type><lyric number="1"><syllabic>begin</syllabic><text>non</text></lyric></note>
      <note><pitch><step>D</step><octave>4</octave></pitch><duration>4</duration><type>half</type><lyric number="1"><syllabic>end</syllabic><text>sense!</text></lyric></note>
    </measure>
    <measure number="5">
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>begin</syllabic><text>To</text></lyric></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>middle</syllabic><text>rod</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>dle,</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>begin</syllabic><text>to</text></lyric></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>middle</syllabic><text>rod</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>dle,</text></lyric></note>
    </measure>
    <measure number="6">
      <note><pitch><step>E</step><octave>5</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>to</text></lyric></note>
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>6</duration><type>half</type><dot/><lyric number="1"><syllabic>end</syllabic><text>roll!</text></lyric></note>
    </measure>
    <measure number="7">
      <note><pitch><step>D</step><octave>5</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>begin</syllabic><text>To</text></lyric></note>
      <note><pitch><step>C</step><octave>5</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>middle</syllabic><text>rod</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>dle,</text></lyric></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>begin</syllabic><text>to</text></lyric></note>
      <note><pitch><step>B</step><octave>4</octave></pitch><duration>1</duration><type>eighth</type><lyric number="1"><syllabic>middle</syllabic><text>rod</text></lyric></note>
      <note><pitch><step>A</step><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>end</syllabic><text>dle,</text></lyric></note>
    </measure>
    <measure number="8">
      <note><pitch><step>F</step><alter>1</alter><octave>4</octave></pitch><duration>2</duration><type>quarter</type><lyric number="1"><syllabic>begin</syllabic><text>to</text></lyric></note>
      <note><pitch><step>G</step><octave>4</octave></pitch><duration>6</duration><type>half</type><dot/><lyric number="1"><syllabic>end</syllabic><text>roll!</text></lyric></note>
    </measure>
  </part>
</score-partwise>`;

function buildDemoThreeJollyPigeonsSync(
  beatIds: readonly string[]
): MusicXmlSyncState | undefined {
  const parsed = parseMusicXml(THREE_JOLLY_PIGEONS_MUSICXML);
  if (!parsed.ok) return undefined;
  return {
    title: parsed.score.title,
    fileName: "three-jolly-pigeons.musicxml",
    defaultTempoBpm: parsed.score.defaultTempoBpm,
    measures: parsed.score.measures,
    rehearsalMarks: parsed.score.rehearsalMarks,
    totalDurationSec: parsed.score.totalDurationSec,
    mappings: beatIds.map((beatId, idx) => ({
      beatId,
      measureNumber: parsed.score.measures[idx]?.number ?? idx + 1,
      beat: 1,
    })),
  };
}

export interface BlockingDemoFixture {
  productionTitle: string;
  cast: BlockingCastMember[];
  scenes: BlockingSceneItem[];
  micAssignments: Record<string, number>;
}

const CAST_ID = {
  HARDCASTLE: 9001,
  MRS_HARDCASTLE: 9002,
  KATE: 9003,
  CONSTANCE: 9004,
  TONY: 9005,
  MARLOW: 9006,
  HASTINGS: 9007,
  DIGGORY: 9008,
  LANDLORD: 9009,
  SIR_CHARLES: 9010,
  FIRST_FELLOW: 9011,
  SECOND_FELLOW: 9012,
  THIRD_FELLOW: 9013,
  FOURTH_FELLOW: 9014,
} as const;

const DEMO_CAST: BlockingCastMember[] = [
  {
    personId: CAST_ID.HARDCASTLE,
    name: "Arthur Pendelton",
    roleName: "Mr. Hardcastle",
    allRoles: ["Mr. Hardcastle"],
    headshot: null,
    heightInches: 72, // 6'0"
    buildType: "broad",
    tShirtSize: "Adult XL",
  },
  {
    personId: CAST_ID.MRS_HARDCASTLE,
    name: "Beatrice Thornton",
    roleName: "Mrs. Hardcastle",
    allRoles: ["Mrs. Hardcastle"],
    headshot: null,
    heightInches: 65, // 5'5"
    buildType: "broad",
    tShirtSize: "Adult XL",
  },
  {
    personId: CAST_ID.KATE,
    name: "Clara Vance",
    roleName: "Kate Hardcastle",
    allRoles: ["Kate Hardcastle"],
    headshot: null,
    heightInches: 66, // 5'6"
    buildType: "slim",
    tShirtSize: "Adult S",
  },
  {
    personId: CAST_ID.CONSTANCE,
    name: "Eleanor Shaw",
    roleName: "Constance Neville",
    allRoles: ["Constance Neville"],
    headshot: null,
    heightInches: 62, // 5'2"
    buildType: "slim",
    tShirtSize: "Youth L",
  },
  {
    personId: CAST_ID.TONY,
    name: "Barnaby Croft",
    roleName: "Tony Lumpkin",
    allRoles: ["Tony Lumpkin"],
    headshot: null,
    heightInches: 67, // 5'7"
    buildType: "broad",
    tShirtSize: "Adult XL",
  },
  {
    personId: CAST_ID.MARLOW,
    name: "Julian Sterling",
    roleName: "Charles Marlow",
    allRoles: ["Charles Marlow"],
    headshot: null,
    heightInches: 73, // 6'1"
    buildType: "slim",
    tShirtSize: "Adult M",
  },
  {
    personId: CAST_ID.HASTINGS,
    name: "Henry Caldwell",
    roleName: "George Hastings",
    allRoles: ["George Hastings"],
    headshot: null,
    heightInches: 71, // 5'11"
    buildType: "average",
    tShirtSize: "Adult L",
  },
  {
    personId: CAST_ID.DIGGORY,
    name: "Tobias Finch",
    roleName: "Diggory",
    allRoles: ["Diggory"],
    headshot: null,
    heightInches: 68, // 5'8"
    buildType: "average",
    tShirtSize: "Adult M",
  },
  {
    personId: CAST_ID.LANDLORD,
    name: "Giles Bramwell",
    roleName: "Landlord",
    allRoles: ["Landlord"],
    headshot: null,
    heightInches: 70, // 5'10"
    buildType: "broad",
    tShirtSize: "Adult XXL",
  },
  {
    personId: CAST_ID.SIR_CHARLES,
    name: "Reginald Sterling",
    roleName: "Sir Charles Marlow",
    allRoles: ["Sir Charles Marlow"],
    headshot: null,
    heightInches: 72, // 6'0"
    buildType: "average",
    tShirtSize: "Adult L",
  },
  {
    personId: CAST_ID.FIRST_FELLOW,
    name: "Dick Muggins",
    roleName: "First Fellow",
    allRoles: ["First Fellow"],
    headshot: null,
    heightInches: 69,
    buildType: "average",
    tShirtSize: "Adult L",
  },
  {
    personId: CAST_ID.SECOND_FELLOW,
    name: "Jack Slang",
    roleName: "Second Fellow",
    allRoles: ["Second Fellow"],
    headshot: null,
    heightInches: 71,
    buildType: "broad",
    tShirtSize: "Adult XL",
  },
  {
    personId: CAST_ID.THIRD_FELLOW,
    name: "Aminadab",
    roleName: "Third Fellow",
    allRoles: ["Third Fellow"],
    headshot: null,
    heightInches: 64,
    buildType: "slim",
    tShirtSize: "Adult S",
  },
  {
    personId: CAST_ID.FOURTH_FELLOW,
    name: "Tom Twist",
    roleName: "Fourth Fellow",
    allRoles: ["Fourth Fellow"],
    headshot: null,
    heightInches: 68,
    buildType: "average",
    tShirtSize: "Adult M",
  },
];

const DEMO_MICS: Record<string, number> = {
  [String(CAST_ID.HARDCASTLE)]: 1,
  [String(CAST_ID.MRS_HARDCASTLE)]: 2,
  [String(CAST_ID.KATE)]: 3,
  [String(CAST_ID.CONSTANCE)]: 4,
  [String(CAST_ID.TONY)]: 5,
  [String(CAST_ID.MARLOW)]: 6,
  [String(CAST_ID.HASTINGS)]: 7,
  [String(CAST_ID.DIGGORY)]: 8,
  [String(CAST_ID.LANDLORD)]: 9,
  [String(CAST_ID.SIR_CHARLES)]: 10,
};

const CAST_BY_ID = new Map<string, BlockingCastMember>(
  DEMO_CAST.map((member) => [String(member.personId), member])
);

const DEMO_STAGE_CONFIG = {
  widthFt: 44,
  depthFt: 30,
  showGrid: true,
  showApron: true,
};

interface DemoLineSpec {
  lineType: ScriptLineType;
  characterName: string | null;
  lineText: string;
  beatIndex?: number;
}

function pos(
  x: number,
  y: number,
  facingDeg = 0,
  choreoMove?: StagePercentPosition["choreoMove"],
  choreoDirection?: StagePercentPosition["choreoDirection"],
  choreoRippleOffset?: StagePercentPosition["choreoRippleOffset"]
): StagePercentPosition {
  return {
    x,
    y,
    facingDeg,
    ...(choreoMove ? { choreoMove } : {}),
    ...(choreoDirection ? { choreoDirection } : {}),
    ...(choreoRippleOffset !== undefined ? { choreoRippleOffset } : {}),
  };
}

function positionsToTokens(
  positions: Record<string, StagePercentPosition>
): ScriptBlockingToken[] {
  return Object.entries(positions).map(([key, p]) => {
    const actor = CAST_BY_ID.get(key);
    const pid = actor?.personId ?? Number(key);
    return {
      id: key,
      personId: pid,
      label: actor?.roleName ?? `Actor #${key}`,
      x: p.x,
      y: p.y,
      facingDeg: p.facingDeg ?? 0,
      color: getActorColor(pid),
    };
  });
}

function buildSceneScriptLines(
  sceneId: number,
  beats: BlockingBeat[],
  specs: DemoLineSpec[]
): SceneScriptLineDto[] {
  return specs.map((spec, idx) => {
    const beat =
      spec.beatIndex !== undefined ? beats[spec.beatIndex] ?? null : null;
    return {
      id: sceneId * 100 + idx + 1,
      sceneId,
      sortOrder: idx + 1,
      lineType: spec.lineType,
      characterName: spec.characterName,
      lineText: spec.lineText,
      blockingState: beat
        ? {
            tokens: positionsToTokens(beat.positions),
            notes: beat.notes || undefined,
          }
        : null,
    };
  });
}

const WARM_PARLOR_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "#fbbf24",
  USC: "#f97316",
  USR: "#fbbf24",
  CSL: "#fbbf24",
  CS: "#fbbf24",
  CSR: "#fbbf24",
  DSL: "#fbbf24",
  DSC: "#fbbf24",
  DSR: "#fbbf24",
};

const TAVERN_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "off",
  USC: "#f97316",
  USR: "#f97316",
  CSL: "#f97316",
  CS: "#fbbf24",
  CSR: "#f97316",
  DSL: "off",
  DSC: "#f97316",
  DSR: "#f97316",
};

const TENSE_PARLOR_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "#f97316",
  USC: "#fbbf24",
  USR: "#3b82f6",
  CSL: "#f97316",
  CS: "#fbbf24",
  CSR: "#f97316",
  DSL: "#fbbf24",
  DSC: "#fbbf24",
  DSR: "#fbbf24",
};

const MOONLIT_GARDEN_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "#3b82f6",
  USC: "#3b82f6",
  USR: "#3b82f6",
  CSL: "#38bdf8",
  CS: "#38bdf8",
  CSR: "#38bdf8",
  DSL: "#3b82f6",
  DSC: "#38bdf8",
  DSR: "#3b82f6",
};

const GARDEN_LANTERN_RECONCILIATION_WASH: Partial<Record<StageZoneKey, string>> = {
  USL: "#3b82f6",
  USC: "#38bdf8",
  USR: "#3b82f6",
  CSL: "#fbbf24",
  CS: "#fbbf24",
  CSR: "#fbbf24",
  DSL: "#fbbf24",
  DSC: "#fbbf24",
  DSR: "#fbbf24",
};

function buildAct1Scene1(): BlockingSceneItem {
  const sceneId = 9101;
  const setPieces: BlockingSetPiece[] = [
    {
      id: "s1-hearth",
      label: "Parlor Hearth",
      shape: "rect",
      x: 50,
      y: 12,
      w: 22,
      h: 4,
      rotation: 0,
      color: "#78350f",
    },
    {
      id: "s1-settee",
      label: "Oak Settee",
      shape: "rect",
      x: 28,
      y: 46,
      w: 16,
      h: 7,
      rotation: 12,
      color: "#52525b",
    },
    {
      id: "s1-table",
      label: "Tea Table",
      shape: "circle",
      x: 70,
      y: 48,
      w: 9,
      h: 9,
      rotation: 0,
      color: "#78350f",
    },
    {
      id: "s1-chair-sr",
      label: "Armchair SR",
      shape: "block",
      x: 82,
      y: 52,
      w: 7,
      h: 7,
      rotation: -15,
      color: "#52525b",
    },
  ];

  const beats: BlockingBeat[] = [
    {
      id: "s1-b1",
      order: 1,
      label: "Beat 1: Town vs. Country Debate",
      durationSec: 6.5,
      pageRef: "3",
      cueLine: "I love everything that's old: old friends, old times, old manners...",
      notes: "Hardcastle holds CSL near the settee; Mrs. Hardcastle paces CSR defending London fashions.",
      lightingCue: "LX 101 — Morning Parlor",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(36, 62, 315),
        [String(CAST_ID.MRS_HARDCASTLE)]: pos(64, 60, 45),
      },
    },
    {
      id: "s1-b2",
      order: 2,
      label: "Beat 2: Tony's Boisterous Entrance",
      durationSec: 2.0,
      pageRef: "5",
      cueLine: "Mother, I say I won't be snubbed—I'm off to the Three Pigeons!",
      notes: "Tony bursts in from Stage Left wing, dashing full-stage toward Stage Right ahead of his mother.",
      lightingCue: "LX 101",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(26, 66, 290),
        [String(CAST_ID.MRS_HARDCASTLE)]: pos(68, 60, 65),
        [String(CAST_ID.TONY)]: pos(14, 58, 280),
      },
    },
    {
      id: "s1-b3",
      order: 3,
      label: "Beat 3: Kate Enters & News of Marlow",
      durationSec: 5.5,
      pageRef: "7",
      cueLine: "Young Marlow is the most modest man in the world.",
      notes: "Tony sprints across to SR wing with Mrs. Hardcastle chasing; Kate enters SR in fine dress to meet her father CS.",
      lightingCue: "LX 102 — Warm Parlor Build",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(40, 56, 305),
        [String(CAST_ID.KATE)]: pos(64, 58, 55),
        [String(CAST_ID.MRS_HARDCASTLE)]: pos(93, 44, 270),
        [String(CAST_ID.TONY)]: pos(90, 44, 270),
      },
    },
    {
      id: "s1-b4",
      order: 4,
      label: "Beat 4: The Plain-Dress Bargain",
      pageRef: "9",
      cueLine: "In the morning I dress to please myself; in the evening to please you.",
      notes: "Hardcastle crosses toward SL exit satisfied; Kate moves DSC open to the house.",
      lightingCue: "LX 102",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(16, 48, 285),
        [String(CAST_ID.KATE)]: pos(50, 72, 0),
      },
    },
    {
      id: "s1-b5",
      order: 5,
      label: "Beat 5: Kate & Constance Conspire",
      pageRef: "11",
      cueLine: "Among women of reputation he is the most bashful creature alive!",
      notes: "Constance enters SR and joins Kate DSC for an open 3/4 conspiratorial duet.",
      lightingCue: "LX 103 — Intimate DSC Pool",
      lightingZones: {
        ...WARM_PARLOR_WASH,
        USL: "off",
        USR: "off",
      },
      positions: {
        [String(CAST_ID.KATE)]: pos(42, 72, 320),
        [String(CAST_ID.CONSTANCE)]: pos(60, 70, 40),
      },
    },
  ];

  const scriptLines = buildSceneScriptLines(sceneId, beats, [
    {
      lineType: "dialogue",
      characterName: "MRS. HARDCASTLE",
      lineText: "I vow, Mr. Hardcastle, you're very particular. Is there a creature in the whole country but ourselves that does not take a trip to town now and then?",
      beatIndex: 0,
    },
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "I love everything that's old: old friends, old times, old manners, old books, old wine; and, I believe, Dorothy, you'll own I have been pretty fond of an old wife.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Enter TONY LUMPKIN briskly from Stage Left, crossing downstage center.)",
      beatIndex: 1,
    },
    {
      lineType: "dialogue",
      characterName: "TONY",
      lineText: "I can't stay, I tell you! The Three Pigeons expects me down every moment. There's some fun going forward.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Tony exits SL; Mrs. Hardcastle hurries off SR. Enter KATE HARDCASTLE SR.)",
      beatIndex: 2,
    },
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "You must know, Kate, I expect young Mr. Marlow here this very evening. I am told he is the most modest man in the world.",
    },
    {
      lineType: "dialogue",
      characterName: "KATE",
      lineText: "You know our agreement, sir: you allow me the morning to receive and pay visits, and in the evening I put on my housewife's dress to please you.",
      beatIndex: 3,
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Mr. Hardcastle exits SL. Enter CONSTANCE NEVILLE from Stage Right.)",
      beatIndex: 4,
    },
    {
      lineType: "dialogue",
      characterName: "CONSTANCE",
      lineText: "He is a man of an excellent understanding, yet among women of reputation and virtue he is the most bashful, reserved creature alive!",
    },
    {
      lineType: "dialogue",
      characterName: "KATE",
      lineText: "A reserved lover, it is said, always makes a suspicious husband—yet I am curious to see this singular gentleman.",
    },
  ]);

  return {
    id: sceneId,
    name: "Sc. 1: Hardcastle's Chamber",
    act: "Act I",
    type: "Scene",
    order: 1,
    pages: "3–12",
    shareWithCast: true,
    blockingData: {
      shareWithCast: true,
      stageConfig: DEMO_STAGE_CONFIG,
      setPieces,
      beats,
      micAssignments: DEMO_MICS,
    },
    scriptLines,
  };
}

function buildAct1Scene2(): BlockingSceneItem {
  const sceneId = 9102;
  const setPieces: BlockingSetPiece[] = [
    {
      id: "s2-bar",
      label: "Tavern Bar",
      shape: "rect",
      x: 50,
      y: 18,
      w: 30,
      h: 6,
      rotation: 0,
      color: "#78350f",
    },
    {
      id: "s2-table",
      label: "Alehouse Table",
      shape: "rect",
      x: 42,
      y: 54,
      w: 20,
      h: 9,
      rotation: 0,
      color: "#78350f",
    },
    {
      id: "s2-stool-1",
      label: "Stool SL",
      shape: "circle",
      x: 28,
      y: 56,
      w: 5,
      h: 5,
      rotation: 0,
      color: "#52525b",
    },
    {
      id: "s2-stool-2",
      label: "Stool SR",
      shape: "circle",
      x: 56,
      y: 56,
      w: 5,
      h: 5,
      rotation: 0,
      color: "#52525b",
    },
    {
      id: "s2-barrel",
      label: "Ale Cask",
      shape: "circle",
      x: 80,
      y: 26,
      w: 8,
      h: 8,
      rotation: 0,
      color: "#991b1b",
    },
  ];

  const beats: BlockingBeat[] = [
    {
      id: "a1s2-m1",
      order: 1,
      label: "M1: Tavern Semicircle — Step-Touch",
      durationSec: 2.0,
      bpm: 120,
      countNotes: "M1 (120 BPM, 4/4): 1-4 Step-Touch in Tavern Semicircle (Tony DSC, Fellows MSL/MSR/USL/USR).",
      pageRef: "14",
      cueLine: "Let schoolmasters puzzle their brain,",
      notes: "Tony moves to DSC; F1/F2 at MSL/MSR and F3/F4 at USL/USR in a tavern semicircle. All 5 Step-Touch.",
      lightingCue: "LX 201 — Three Pigeons Amber",
      soundCueNumber: "SQ-1",
      soundCueTitle: "The Three Jolly Pigeons (Toroddle, Toroddle, Toroll!)",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(50, 76, 0, "step_touch", "right", 0),
        [String(CAST_ID.FIRST_FELLOW)]: pos(22, 54, 340, "step_touch", "right", 0),
        [String(CAST_ID.SECOND_FELLOW)]: pos(78, 54, 20, "step_touch", "left", 0),
        [String(CAST_ID.THIRD_FELLOW)]: pos(28, 34, 345, "step_touch", "right", 0),
        [String(CAST_ID.FOURTH_FELLOW)]: pos(72, 34, 15, "step_touch", "left", 0),
      },
    },
    {
      id: "a1s2-m2",
      order: 2,
      label: "M2: Converge Tight V — Step-Touch",
      durationSec: 2.0,
      bpm: 120,
      countNotes: "M2 (120 BPM, 4/4): 1-4 Fellows converge 2 steps inward toward Tony into tight V-formation, Step-Touch.",
      pageRef: "14",
      cueLine: "With grammar, and nonsense, and learning,",
      notes: "Fellows converge inward 2 steps toward Tony into a tight V-formation. All 5 Step-Touch.",
      lightingCue: "LX 201 — Three Pigeons Amber",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(50, 76, 0, "step_touch", "right", 0),
        [String(CAST_ID.FIRST_FELLOW)]: pos(36, 62, 345, "step_touch", "right", 0),
        [String(CAST_ID.SECOND_FELLOW)]: pos(64, 62, 15, "step_touch", "left", 0),
        [String(CAST_ID.THIRD_FELLOW)]: pos(30, 48, 350, "step_touch", "right", 0),
        [String(CAST_ID.FOURTH_FELLOW)]: pos(70, 48, 10, "step_touch", "left", 0),
      },
    },
    {
      id: "a1s2-m3",
      order: 3,
      label: "M3: Hold Tight V — Jazz Square",
      durationSec: 2.0,
      bpm: 120,
      countNotes: "M3 (120 BPM, 4/4): 1-4 Unison Jazz Square facing downstage in tight V-formation.",
      pageRef: "14",
      cueLine: "Good liquor, I stoutly maintain,",
      notes: "Hold tight V-formation facing downstage. All 5 perform Jazz Square in unison.",
      lightingCue: "LX 201 — Three Pigeons Amber",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(50, 76, 0, "jazz_square", "right", 0),
        [String(CAST_ID.FIRST_FELLOW)]: pos(36, 62, 0, "jazz_square", "right", 0),
        [String(CAST_ID.SECOND_FELLOW)]: pos(64, 62, 0, "jazz_square", "right", 0),
        [String(CAST_ID.THIRD_FELLOW)]: pos(30, 48, 0, "jazz_square", "right", 0),
        [String(CAST_ID.FOURTH_FELLOW)]: pos(70, 48, 0, "jazz_square", "right", 0),
      },
    },
    {
      id: "a1s2-m4",
      order: 4,
      label: "M4: Tony Pop Forward — Toast & Hold",
      durationSec: 2.0,
      bpm: 120,
      countNotes: "M4 (120 BPM, 4/4): Beat 1 Tony pops 1 step forward; 1-2 Arm Raise / Toast (Sway & Clap), 3-4 Hold.",
      pageRef: "14",
      cueLine: "Gives genius a better discerning.",
      notes: "Tony pops 1 step forward DSC on beat 1 with Arm Raise / Toast (counts 1-2) into Hold (3-4); Fellows hold V.",
      lightingCue: "LX 201 — Three Pigeons Amber",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(50, 84, 0, "sway_clap", "right", 0),
        [String(CAST_ID.FIRST_FELLOW)]: pos(36, 62, 0, "idle", "right", 0),
        [String(CAST_ID.SECOND_FELLOW)]: pos(64, 62, 0, "idle", "left", 0),
        [String(CAST_ID.THIRD_FELLOW)]: pos(30, 48, 0, "idle", "right", 0),
        [String(CAST_ID.FOURTH_FELLOW)]: pos(70, 48, 0, "idle", "left", 0),
      },
    },
    {
      id: "a1s2-m5",
      order: 5,
      label: "M5: Cross-Stage Swap — Pivot & Grapevine",
      durationSec: 2.0,
      bpm: 120,
      countNotes: "M5 (120 BPM, 4/4): Tony Pivot Turn DSC; F1 & F3 cross SL→SR, F2 & F4 cross SR→SL behind Tony (Grapevine).",
      pageRef: "14",
      cueLine: "Let them brag of their heathenish gods,",
      notes: "Cross-Stage Swap passing behind Tony: F1 & F3 cross to SR, F2 & F4 cross to SL (Grapevine/Chassé); Tony Pivot Turn DSC.",
      lightingCue: "LX 201 — Three Pigeons Amber",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(50, 82, 0, "pivot_turn", "right", 0),
        [String(CAST_ID.FIRST_FELLOW)]: pos(64, 58, 90, "grapevine", "right", 0),
        [String(CAST_ID.SECOND_FELLOW)]: pos(36, 58, 270, "grapevine", "left", 0),
        [String(CAST_ID.THIRD_FELLOW)]: pos(74, 44, 90, "grapevine", "right", 0),
        [String(CAST_ID.FOURTH_FELLOW)]: pos(26, 44, 270, "grapevine", "left", 0),
      },
    },
    {
      id: "a1s2-m6",
      order: 6,
      label: "M6: Wide Opposite Crescent — Jump & Hold",
      durationSec: 2.0,
      bpm: 120,
      countNotes: "M6 (120 BPM, 4/4): Land in wide opposite-side crescent; Beat 2 Ensemble Jump, 3-4 Hold.",
      pageRef: "14",
      cueLine: "Their Lethes, their Styxes, and Stygians,",
      notes: "Fellows land on opposite sides in a wide crescent (F4/F2 SL, F1/F3 SR); all 5 Jump on beat 2 + Hold (3-4).",
      lightingCue: "LX 201 — Three Pigeons Amber",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(50, 82, 0, "jump", "right", 0),
        [String(CAST_ID.FIRST_FELLOW)]: pos(70, 66, 10, "jump", "right", 0),
        [String(CAST_ID.SECOND_FELLOW)]: pos(30, 66, 350, "jump", "left", 0),
        [String(CAST_ID.THIRD_FELLOW)]: pos(84, 52, 20, "jump", "right", 0),
        [String(CAST_ID.FOURTH_FELLOW)]: pos(16, 52, 340, "jump", "left", 0),
      },
    },
    {
      id: "a1s2-m7",
      order: 7,
      label: "M7: Downstage Chorus Line — Jazz Square",
      durationSec: 2.0,
      bpm: 120,
      countNotes: "M7 (120 BPM, 4/4): Straight Downstage Chorus Line (F3–F1–Tony–F2–F4), unison Jazz Square.",
      pageRef: "14",
      cueLine: "Their quis, and their quaes, and their quods,",
      notes: "Fellows pull forward into a straight Downstage Chorus Line (F3 – F1 – Tony – F2 – F4). All 5 Jazz Square in unison.",
      lightingCue: "LX 201 — Three Pigeons Amber",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.THIRD_FELLOW)]: pos(18, 82, 0, "jazz_square", "right", 0),
        [String(CAST_ID.FIRST_FELLOW)]: pos(34, 82, 0, "jazz_square", "right", 0),
        [String(CAST_ID.TONY)]: pos(50, 82, 0, "jazz_square", "right", 0),
        [String(CAST_ID.SECOND_FELLOW)]: pos(66, 82, 0, "jazz_square", "right", 0),
        [String(CAST_ID.FOURTH_FELLOW)]: pos(82, 82, 0, "jazz_square", "right", 0),
      },
    },
    {
      id: "a1s2-m8",
      order: 8,
      label: "M8: Full-Width Line — Jump to Final Freeze",
      durationSec: 2.0,
      bpm: 120,
      countNotes: "M8 (120 BPM, 4/4): Hold full-width Downstage Line — Beat 2 Jump into Final Freeze / Hold!",
      pageRef: "14",
      cueLine: "Toroddle, toroddle, toroll.",
      notes: "Hold full-width Downstage Chorus Line (F3 – F1 – Tony – F2 – F4). Ensemble Jump on beat 2 into Final Freeze / Hold.",
      lightingCue: "LX 201 — Three Pigeons Amber",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.THIRD_FELLOW)]: pos(16, 84, 0, "jump", "right", 0),
        [String(CAST_ID.FIRST_FELLOW)]: pos(33, 84, 0, "jump", "right", 0),
        [String(CAST_ID.TONY)]: pos(50, 84, 0, "jump", "right", 0),
        [String(CAST_ID.SECOND_FELLOW)]: pos(67, 84, 0, "jump", "left", 0),
        [String(CAST_ID.FOURTH_FELLOW)]: pos(84, 84, 0, "jump", "left", 0),
      },
    },
    {
      id: "s2-b2",
      order: 9,
      label: "Beat 9: Lost Travelers Enter SR",
      durationSec: 5.0,
      pageRef: "15",
      cueLine: "Pray, honest friend, can you direct us to Mr. Hardcastle's house?",
      notes: "Fellows slip off SL; Marlow and Hastings enter SR wing travel-weary while Landlord steps out to greet them.",
      lightingCue: "LX 201",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(36, 62, 290),
        [String(CAST_ID.LANDLORD)]: pos(58, 42, 315),
        [String(CAST_ID.MARLOW)]: pos(78, 56, 70),
        [String(CAST_ID.HASTINGS)]: pos(88, 64, 65),
      },
    },
    {
      id: "s2-b3",
      order: 10,
      label: "Beat 10: Tony Springs the Inn Prank",
      durationSec: 6.0,
      pageRef: "17",
      cueLine: "A long, dark, boggy, dirty, dangerous way—but there's a very good inn a mile ahead!",
      notes: "Tony swaggers CS between the travelers and the bar, spinning his tale of 'The Buck's Head' inn.",
      lightingCue: "LX 202 — Center Table Focus",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(48, 66, 305),
        [String(CAST_ID.LANDLORD)]: pos(32, 30, 330),
        [String(CAST_ID.MARLOW)]: pos(68, 62, 55),
        [String(CAST_ID.HASTINGS)]: pos(78, 70, 45),
      },
    },
    {
      id: "s2-b4",
      order: 11,
      label: "Beat 11: Describing the 'Innkeeper'",
      durationSec: 2.2,
      pageRef: "19",
      cueLine: "You'll know it by a pair of stag's horns over the gate—and the landlord wants to be thought a gentleman!",
      notes: "Tony leans DSC gesturing grandly; Marlow & Hastings confer eagerly before departing.",
      lightingCue: "LX 202",
      lightingZones: TAVERN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(44, 74, 325),
        [String(CAST_ID.LANDLORD)]: pos(46, 28, 0),
        [String(CAST_ID.MARLOW)]: pos(64, 72, 50),
        [String(CAST_ID.HASTINGS)]: pos(74, 66, 60),
      },
    },
    {
      id: "s2-b5",
      order: 12,
      label: "Beat 12: Travelers Depart & Tony's Triumph",
      pageRef: "21",
      cueLine: "Father-in-law has been calling me whelp and hound this half year—now I'll be even with him!",
      notes: "Marlow & Hastings exit briskly SR; Tony laughs open to the audience as Landlord shakes his head.",
      lightingCue: "LX 203 — Tag Blackout",
      lightingZones: {
        ...TAVERN_WASH,
        CSR: "off",
        DSR: "off",
      },
      positions: {
        [String(CAST_ID.TONY)]: pos(50, 70, 0),
        [String(CAST_ID.LANDLORD)]: pos(36, 46, 315),
        [String(CAST_ID.MARLOW)]: pos(94, 58, 270),
      },
    },
  ];

  const scriptLines = buildSceneScriptLines(sceneId, beats, [
    {
      lineType: "lyric",
      characterName: "TONY",
      lineText: "♪ Let schoolmasters puzzle their brain,",
      beatIndex: 0,
    },
    {
      lineType: "lyric",
      characterName: "TONY",
      lineText: "♪ With grammar, and nonsense, and learning,",
      beatIndex: 1,
    },
    {
      lineType: "lyric",
      characterName: "TONY",
      lineText: "♪ Good liquor, I stoutly maintain,",
      beatIndex: 2,
    },
    {
      lineType: "lyric",
      characterName: "TONY",
      lineText: "♪ Gives genius a better discerning.",
      beatIndex: 3,
    },
    {
      lineType: "lyric",
      characterName: "TONY",
      lineText: "♪ Let them brag of their heathenish gods,",
      beatIndex: 4,
    },
    {
      lineType: "lyric",
      characterName: "TONY",
      lineText: "♪ Their Lethes, their Styxes, and Stygians,",
      beatIndex: 5,
    },
    {
      lineType: "lyric",
      characterName: "TONY",
      lineText: "♪ Their quis, and their quaes, and their quods,",
      beatIndex: 6,
    },
    {
      lineType: "lyric",
      characterName: "TONY",
      lineText: "♪ Toroddle, toroddle, toroll.",
      beatIndex: 7,
    },
    {
      lineType: "dialogue",
      characterName: "LANDLORD",
      lineText: "There be two gentlemen in a post-chaise at the door. They have lost their way upo' the forest, and they are talking something about Mr. Hardcastle.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Enter MARLOW and HASTINGS from Stage Right, brushing road dust from their coats.)",
      beatIndex: 8,
    },
    {
      lineType: "dialogue",
      characterName: "MARLOW",
      lineText: "Pray, honest friend, how far is it to the house of one Mr. Hardcastle?",
    },
    {
      lineType: "dialogue",
      characterName: "TONY",
      lineText: "Hardcastle's? It's a long, dark, boggy, dirty, dangerous way! You can never reach it tonight—you had best put up at the Buck's Head inn just a mile down the lane.",
      beatIndex: 9,
    },
    {
      lineType: "dialogue",
      characterName: "HASTINGS",
      lineText: "A good inn will suit us admirably after this wretched road. Is the house easy to find?",
    },
    {
      lineType: "dialogue",
      characterName: "TONY",
      lineText: "You can't miss it—an old-fashioned house with a pair of stag's horns over the gate, and a conceited old fellow for a landlord who tries to pass himself off as a gentleman!",
      beatIndex: 10,
    },
    {
      lineType: "dialogue",
      characterName: "MARLOW",
      lineText: "Come, Hastings, let us press on while there is still light enough to see the road.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Marlow and Hastings exit briskly Stage Right. Tony bursts out laughing center stage.)",
      beatIndex: 11,
    },
    {
      lineType: "dialogue",
      characterName: "TONY",
      lineText: "Father-in-law has been calling me whelp and hound this half year! Now if they don't lead him a merry dance at his own fireside, my name isn't Tony Lumpkin!",
    },
  ]);

  const musicXmlSync = buildDemoThreeJollyPigeonsSync([
    "a1s2-m1",
    "a1s2-m2",
    "a1s2-m3",
    "a1s2-m4",
    "a1s2-m5",
    "a1s2-m6",
    "a1s2-m7",
    "a1s2-m8",
  ]);

  return {
    id: sceneId,
    name: "Sc. 2: The Three Pigeons Alehouse",
    act: "Act I",
    type: "Musical Number",
    order: 2,
    pages: "13–22",
    shareWithCast: true,
    blockingData: {
      shareWithCast: true,
      stageConfig: DEMO_STAGE_CONFIG,
      setPieces,
      beats,
      micAssignments: DEMO_MICS,
      ...(musicXmlSync ? { musicXmlSync } : {}),
    },
    scriptLines,
  };
}

function buildAct2(): BlockingSceneItem {
  const sceneId = 9201;
  const setPieces: BlockingSetPiece[] = [
    {
      id: "a2-mantel",
      label: "Manor Mantelpiece",
      shape: "rect",
      x: 50,
      y: 12,
      w: 24,
      h: 4,
      rotation: 0,
      color: "#78350f",
    },
    {
      id: "a2-table",
      label: "Supper Table",
      shape: "rect",
      x: 34,
      y: 44,
      w: 18,
      h: 9,
      rotation: 0,
      color: "#78350f",
    },
    {
      id: "a2-armchair",
      label: "Wingback Chair",
      shape: "block",
      x: 74,
      y: 52,
      w: 8,
      h: 8,
      rotation: -20,
      color: "#991b1b",
    },
    {
      id: "a2-sideboard",
      label: "Sideboard",
      shape: "rect",
      x: 82,
      y: 22,
      w: 14,
      h: 5,
      rotation: 0,
      color: "#334155",
    },
  ];

  const beats: BlockingBeat[] = [
    {
      id: "a2-b1",
      order: 1,
      label: "Beat 1: Drilling Diggory",
      pageRef: "23",
      cueLine: "You must not be so talkative, Diggory—and never laugh at my story of Old Grouse in the gun-room!",
      notes: "Hardcastle paces CS inspecting Diggory standing rigidly at attention CSL.",
      lightingCue: "LX 301 — Candlelit Parlor",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(54, 62, 60),
        [String(CAST_ID.DIGGORY)]: pos(32, 60, 290),
      },
    },
    {
      id: "a2-b2",
      order: 2,
      label: "Beat 2: Marlow & Hastings Arrive at 'The Inn'",
      pageRef: "27",
      cueLine: "Gentlemen, once more you are heartily welcome to Liberty Hall!",
      notes: "Diggory scurries off USL; Marlow & Hastings enter SR tossing cloaks aside while Hardcastle bows warmly.",
      lightingCue: "LX 301",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(38, 60, 300),
        [String(CAST_ID.MARLOW)]: pos(68, 60, 65),
        [String(CAST_ID.HASTINGS)]: pos(80, 66, 55),
        [String(CAST_ID.DIGGORY)]: pos(10, 34, 90),
      },
    },
    {
      id: "a2-b3",
      order: 3,
      label: "Beat 3: Ordering Punch from the 'Landlord'",
      pageRef: "31",
      cueLine: "We'll have a glass of punch, my good man—and bring us the bill of fare!",
      notes: "Marlow sprawls toward CSR armchair barking tavern orders; Hardcastle bristles CSL in disbelief.",
      lightingCue: "LX 302 — Full Parlor Bright",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(30, 66, 310),
        [String(CAST_ID.MARLOW)]: pos(68, 68, 45),
        [String(CAST_ID.HASTINGS)]: pos(54, 56, 20),
      },
    },
    {
      id: "a2-b4",
      order: 4,
      label: "Beat 4: Constance Reveals the Prank to Hastings",
      pageRef: "36",
      cueLine: "This is no inn, George—this is Mr. Hardcastle's own house!",
      notes: "Hardcastle exits USL; Constance enters SR and pulls Hastings CSR to whisper the truth while Marlow inspects DSL.",
      lightingCue: "LX 303 — Split Focus",
      lightingZones: TENSE_PARLOR_WASH,
      positions: {
        [String(CAST_ID.MARLOW)]: pos(24, 74, 0),
        [String(CAST_ID.HASTINGS)]: pos(56, 62, 305),
        [String(CAST_ID.CONSTANCE)]: pos(72, 64, 55),
      },
    },
    {
      id: "a2-b5",
      order: 5,
      label: "Beat 5: Marlow's Bashful Interview with Kate",
      pageRef: "41",
      cueLine: "The—the—the—observing, madam, that in this age of—of—hypocrisy...",
      notes: "Hastings & Constance drift USR; Kate enters SL in fine dress while Marlow freezes CSR, unable to look her in the eye.",
      lightingCue: "LX 304 — Parlor Comedy Beat",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.KATE)]: pos(36, 70, 320),
        [String(CAST_ID.MARLOW)]: pos(62, 72, 20),
        [String(CAST_ID.HASTINGS)]: pos(74, 34, 35),
        [String(CAST_ID.CONSTANCE)]: pos(84, 36, 55),
      },
    },
  ];

  const scriptLines = buildSceneScriptLines(sceneId, beats, [
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "Well, I hope you are perfect in the table exercise I have been teaching you these three days. You must not be so talkative, Diggory!",
      beatIndex: 0,
    },
    {
      lineType: "dialogue",
      characterName: "DIGGORY",
      lineText: "Ecod, your worship, I can never help laughing at your story of Old Grouse in the gun-room!",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Diggory exits USL. Enter MARLOW and HASTINGS SR, treating the parlor as a public inn.)",
      beatIndex: 1,
    },
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "Gentlemen, once more you are heartily welcome. Which is Mr. Marlow? Sir, you are heartily welcome!",
    },
    {
      lineType: "dialogue",
      characterName: "MARLOW",
      lineText: "We have been told you keep a tolerable house, my good man. Let us have a glass of punch and see your bill of fare.",
      beatIndex: 2,
    },
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "(Aside) This is the most impudent fellow I ever met with—yet for his father's sake I will bear it.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Hardcastle exits USL. Enter CONSTANCE SR, pulling HASTINGS aside.)",
      beatIndex: 3,
    },
    {
      lineType: "dialogue",
      characterName: "CONSTANCE",
      lineText: "Hush! This is no inn—it is Mr. Hardcastle's own house! Tony has played a trick upon you both.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Enter KATE HARDCASTLE SL in full evening dress. Marlow instantly loses his nerve.)",
      beatIndex: 4,
    },
    {
      lineType: "dialogue",
      characterName: "MARLOW",
      lineText: "The—the—the—observing, madam, that in this age of—of—hypocrisy... I—I—believe I must beg leave to retire!",
    },
  ]);

  return {
    id: sceneId,
    name: "Hardcastle's Parlor",
    act: "Act II",
    type: "Scene",
    order: 3,
    pages: "23–45",
    shareWithCast: true,
    blockingData: {
      shareWithCast: true,
      stageConfig: DEMO_STAGE_CONFIG,
      setPieces,
      beats,
      micAssignments: DEMO_MICS,
    },
    scriptLines,
  };
}

function buildAct3(): BlockingSceneItem {
  const sceneId = 9301;
  const setPieces: BlockingSetPiece[] = [
    {
      id: "a3-screen",
      label: "Folding Screen",
      shape: "rect",
      x: 20,
      y: 26,
      w: 16,
      h: 3.5,
      rotation: 22,
      color: "#334155",
    },
    {
      id: "a3-settee",
      label: "Drawing Room Settee",
      shape: "rect",
      x: 34,
      y: 52,
      w: 16,
      h: 7,
      rotation: 8,
      color: "#52525b",
    },
    {
      id: "a3-tea",
      label: "Console Table",
      shape: "rect",
      x: 72,
      y: 44,
      w: 14,
      h: 6,
      rotation: -10,
      color: "#78350f",
    },
    {
      id: "a3-hearth",
      label: "Parlor Hearth",
      shape: "rect",
      x: 52,
      y: 12,
      w: 22,
      h: 4,
      rotation: 0,
      color: "#78350f",
    },
  ];

  const beats: BlockingBeat[] = [
    {
      id: "a3-b1",
      order: 1,
      label: "Beat 1: Kate Vows to Stoop to Conquer",
      pageRef: "46",
      cueLine: "If he be so modest with ladies, I shall test him in my plain housewife's gown!",
      notes: "Hardcastle & Kate disagree over Marlow's character at CS; Kate turns brightly toward the audience.",
      lightingCue: "LX 401 — Afternoon Gold",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(38, 62, 315),
        [String(CAST_ID.KATE)]: pos(60, 64, 40),
      },
    },
    {
      id: "a3-b2",
      order: 2,
      label: "Beat 2: Tony Passes the Jewel Casket",
      pageRef: "50",
      cueLine: "Here are cousin Constance's jewels—take 'em before mother locks 'em up again!",
      notes: "Hardcastle & Kate exit SL; Tony sneaks CS handing the casket to Hastings while Mrs. Hardcastle passes USR.",
      lightingCue: "LX 402 — Casket Caper",
      lightingZones: TENSE_PARLOR_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(42, 64, 305),
        [String(CAST_ID.HASTINGS)]: pos(62, 64, 55),
        [String(CAST_ID.MRS_HARDCASTLE)]: pos(86, 26, 95),
      },
    },
    {
      id: "a3-b3",
      order: 3,
      label: "Beat 3: Kate Enters as the 'Barmaid'",
      pageRef: "54",
      cueLine: "Did you call, sir? Did your honour call?",
      notes: "Tony & Hastings clear SR; Kate enters SL in plain country dress as Marlow strolls down from USR.",
      lightingCue: "LX 403 — Warm Center Spot",
      lightingZones: {
        ...WARM_PARLOR_WASH,
        USL: "off",
        USR: "off",
      },
      positions: {
        [String(CAST_ID.KATE)]: pos(32, 66, 300),
        [String(CAST_ID.MARLOW)]: pos(66, 56, 65),
      },
    },
    {
      id: "a3-b4",
      order: 4,
      label: "Beat 4: Marlow's Bold Flirtation",
      pageRef: "57",
      cueLine: "No, child, I did not call—unless my eyes were calling for so pretty a barmaid!",
      notes: "Marlow crosses boldly into CS taking Kate's hand; Kate dances neatly around him maintaining open sightlines.",
      lightingCue: "LX 403",
      lightingZones: {
        ...WARM_PARLOR_WASH,
        USL: "off",
        USR: "off",
      },
      positions: {
        [String(CAST_ID.KATE)]: pos(44, 70, 315),
        [String(CAST_ID.MARLOW)]: pos(57, 68, 50),
      },
    },
    {
      id: "a3-b5",
      order: 5,
      label: "Beat 5: Caught by Mr. Hardcastle!",
      pageRef: "60",
      cueLine: "So, madam! So, sir! A very modest gentleman indeed!",
      notes: "Mr. Hardcastle steps out from SL behind the folding screen; Marlow jumps back SR while Kate smiles DSC.",
      lightingCue: "LX 404 — Full Parlor Reveal",
      lightingZones: WARM_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(22, 54, 300),
        [String(CAST_ID.KATE)]: pos(46, 72, 345),
        [String(CAST_ID.MARLOW)]: pos(74, 68, 35),
      },
    },
  ];

  const scriptLines = buildSceneScriptLines(sceneId, beats, [
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "He is the most impudent, forward young fellow I ever saw—not a grain of modesty in him!",
      beatIndex: 0,
    },
    {
      lineType: "dialogue",
      characterName: "KATE",
      lineText: "Give me an hour in my plain housewife's gown, sir, and I warrant I shall discover both sides of Mr. Marlow's character.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Enter TONY and HASTINGS stealthily; Tony slips Constance's jewel casket into Hastings's hands.)",
      beatIndex: 1,
    },
    {
      lineType: "dialogue",
      characterName: "TONY",
      lineText: "There they are—all Cousin Constance's diamonds! Keep 'em close, for mother guards 'em like a dragon.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Enter KATE SL in her plain apron and cap. MARLOW enters USR, mistaking her for the inn's barmaid.)",
      beatIndex: 2,
    },
    {
      lineType: "dialogue",
      characterName: "KATE",
      lineText: "Did you call, sir? Did your honour call?",
    },
    {
      lineType: "dialogue",
      characterName: "MARLOW",
      lineText: "No, child, I did not call—though upon my soul, my dear, you are far too charming to wait behind a bar!",
      beatIndex: 3,
    },
    {
      lineType: "dialogue",
      characterName: "KATE",
      lineText: "Pray keep your distance, sir—I am only the poor barmaid, and I have heard fine gentlemen make fine speeches before.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Enter MR. HARDCASTLE from SL, catching Marlow holding Kate's hand.)",
      beatIndex: 4,
    },
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "So! This is your bashful, modest young gentleman! Wait till Sir Charles hears of this!",
    },
  ]);

  return {
    id: sceneId,
    name: "Hardcastle's House (Barmaid Stratagem)",
    act: "Act III",
    type: "Scene",
    order: 4,
    pages: "46–61",
    shareWithCast: true,
    blockingData: {
      shareWithCast: true,
      stageConfig: DEMO_STAGE_CONFIG,
      setPieces,
      beats,
      micAssignments: DEMO_MICS,
    },
    scriptLines,
  };
}

function buildAct4(): BlockingSceneItem {
  const sceneId = 9401;
  const setPieces: BlockingSetPiece[] = [
    {
      id: "a4-desk",
      label: "Library Desk",
      shape: "rect",
      x: 50,
      y: 22,
      w: 18,
      h: 7,
      rotation: 0,
      color: "#78350f",
    },
    {
      id: "a4-settee",
      label: "Parlor Settee",
      shape: "rect",
      x: 26,
      y: 54,
      w: 15,
      h: 7,
      rotation: 10,
      color: "#52525b",
    },
    {
      id: "a4-jewel-table",
      label: "Casket Stand",
      shape: "circle",
      x: 74,
      y: 52,
      w: 7,
      h: 7,
      rotation: 0,
      color: "#991b1b",
    },
    {
      id: "a4-screen",
      label: "Draped Flat",
      shape: "rect",
      x: 82,
      y: 20,
      w: 18,
      h: 3.5,
      rotation: -18,
      color: "#334155",
    },
  ];

  const beats: BlockingBeat[] = [
    {
      id: "a4-b1",
      order: 1,
      label: "Beat 1: The Casket Mix-Up",
      pageRef: "62",
      cueLine: "For greater security, I sent the casket straight to the landlady!",
      notes: "Marlow tells Hastings proudly at CS; Hastings recoils in horror realizing Mrs. Hardcastle has the jewels again.",
      lightingCue: "LX 501 — Dusk Amber",
      lightingZones: TENSE_PARLOR_WASH,
      positions: {
        [String(CAST_ID.MARLOW)]: pos(42, 64, 305),
        [String(CAST_ID.HASTINGS)]: pos(62, 64, 55),
      },
    },
    {
      id: "a4-b2",
      order: 2,
      label: "Beat 2: Hardcastle Explodes & Orders Marlow Out",
      pageRef: "67",
      cueLine: "This is no inn, sir—this is my house, and I desire you will leave it immediately!",
      notes: "Hastings bolts SR; Hardcastle charges in SL confronting Marlow at CS in full comedic eruption.",
      lightingCue: "LX 502 — High Tension Amber",
      lightingZones: TENSE_PARLOR_WASH,
      positions: {
        [String(CAST_ID.HARDCASTLE)]: pos(36, 62, 295),
        [String(CAST_ID.MARLOW)]: pos(62, 66, 65),
        [String(CAST_ID.HASTINGS)]: pos(94, 52, 270),
      },
    },
    {
      id: "a4-b3",
      order: 3,
      label: "Beat 3: Kate Confirms the Truth",
      pageRef: "71",
      cueLine: "Indeed, sir, this is Mr. Hardcastle's house—and I am his poor relation.",
      notes: "Hardcastle storms out USL; Kate crosses SL to CS softening Marlow's mortification as he bows humbly.",
      lightingCue: "LX 503 — Soft Center Pool",
      lightingZones: {
        ...TENSE_PARLOR_WASH,
        USL: "off",
        USR: "#3b82f6",
      },
      positions: {
        [String(CAST_ID.KATE)]: pos(40, 68, 315),
        [String(CAST_ID.MARLOW)]: pos(58, 70, 50),
      },
    },
    {
      id: "a4-b4",
      order: 4,
      label: "Beat 4: Mrs. Hardcastle Intercepts the Letter",
      pageRef: "75",
      cueLine: "A plot to elope! I shall drive Constance to Aunt Pedigree's this very night!",
      notes: "Marlow exits SR; Mrs. Hardcastle waves the stolen letter CS while Tony ducks CSL and Constance holds CSR.",
      lightingCue: "LX 504 — Dramatic Parlor",
      lightingZones: TENSE_PARLOR_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(28, 66, 305),
        [String(CAST_ID.MRS_HARDCASTLE)]: pos(50, 60, 0),
        [String(CAST_ID.CONSTANCE)]: pos(72, 66, 50),
      },
    },
    {
      id: "a4-b5",
      order: 5,
      label: "Beat 5: Tony's Midnight Rescue Plan",
      pageRef: "79",
      cueLine: "Meet me at the bottom of the garden in two hours—I'll drive mother round the horse-pond!",
      notes: "Mrs. Hardcastle sweeps out USR; Hastings darts in SR as Tony huddles DSC with the lovers.",
      lightingCue: "LX 505 — Twilight Blue Shift",
      lightingZones: {
        USL: "#3b82f6",
        USC: "#3b82f6",
        USR: "#3b82f6",
        CSL: "#fbbf24",
        CS: "#fbbf24",
        CSR: "#fbbf24",
        DSL: "#fbbf24",
        DSC: "#fbbf24",
        DSR: "#fbbf24",
      },
      positions: {
        [String(CAST_ID.TONY)]: pos(38, 74, 315),
        [String(CAST_ID.CONSTANCE)]: pos(54, 72, 20),
        [String(CAST_ID.HASTINGS)]: pos(70, 74, 55),
      },
    },
  ];

  const scriptLines = buildSceneScriptLines(sceneId, beats, [
    {
      lineType: "dialogue",
      characterName: "MARLOW",
      lineText: "To make sure the jewels were quite safe, I gave the casket directly to the landlady for keeping.",
      beatIndex: 0,
    },
    {
      lineType: "dialogue",
      characterName: "HASTINGS",
      lineText: "To the landlady! Undone, undone! That is Mrs. Hardcastle herself!",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Hastings hurries off SR. Enter MR. HARDCASTLE furious from SL.)",
      beatIndex: 1,
    },
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "Your servants are drunk, sir, and your assurance is beyond bearing! This is my own house, and I desire you will leave it!",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Hardcastle exits USL. Enter KATE SL in plain dress to calm the bewildered Marlow.)",
      beatIndex: 2,
    },
    {
      lineType: "dialogue",
      characterName: "KATE",
      lineText: "Indeed, sir, this is Mr. Hardcastle's manor—and I am merely his poor relation who oversees the house.",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Marlow exits SR in shame. Enter MRS. HARDCASTLE CS waving Hastings's intercepted letter, with TONY and CONSTANCE.)",
      beatIndex: 3,
    },
    {
      lineType: "dialogue",
      characterName: "MRS. HARDCASTLE",
      lineText: "Oh, the treachery! Horses at once! I shall whisk Miss Neville to Aunt Pedigree's before midnight!",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Mrs. Hardcastle sweeps out USR. HASTINGS slips back in SR as TONY grins mischievously.)",
      beatIndex: 4,
    },
    {
      lineType: "dialogue",
      characterName: "TONY",
      lineText: "Never fear, cousin! Meet us at the bottom of the garden at midnight—I'll jolt mother round the horse-pond till she swears we're forty miles from home!",
    },
  ]);

  return {
    id: sceneId,
    name: "Hardcastle's House (Casket & Awakening)",
    act: "Act IV",
    type: "Scene",
    order: 5,
    pages: "62–80",
    shareWithCast: true,
    blockingData: {
      shareWithCast: true,
      stageConfig: DEMO_STAGE_CONFIG,
      setPieces,
      beats,
      micAssignments: DEMO_MICS,
    },
    scriptLines,
  };
}

function buildAct5(): BlockingSceneItem {
  const sceneId = 9501;
  const setPieces: BlockingSetPiece[] = [
    {
      id: "a5-hedge-sl",
      label: "Garden Hedge SL",
      shape: "rect",
      x: 20,
      y: 26,
      w: 18,
      h: 4.5,
      rotation: 12,
      color: "#14532d",
    },
    {
      id: "a5-hedge-sr",
      label: "Garden Hedge SR",
      shape: "rect",
      x: 80,
      y: 26,
      w: 18,
      h: 4.5,
      rotation: -12,
      color: "#14532d",
    },
    {
      id: "a5-arbor",
      label: "Garden Arbor",
      shape: "rect",
      x: 50,
      y: 12,
      w: 20,
      h: 4,
      rotation: 0,
      color: "#14532d",
    },
    {
      id: "a5-bench",
      label: "Stone Bench",
      shape: "rect",
      x: 50,
      y: 50,
      w: 15,
      h: 6,
      rotation: 0,
      color: "#52525b",
    },
    {
      id: "a5-pond-wall",
      label: "Horse-Pond Wall",
      shape: "circle",
      x: 16,
      y: 72,
      w: 10,
      h: 10,
      rotation: 0,
      color: "#1e3a5f",
    },
  ];

  const beats: BlockingBeat[] = [
    {
      id: "a5-b1",
      order: 1,
      label: "Beat 1: Crackskull Common & The Horse-Pond",
      pageRef: "81",
      cueLine: "We are on Crackskull Common, forty miles from home—and yonder comes a highwayman!",
      notes: "Under cool moonlight, Tony leads muddy, shivering Mrs. Hardcastle in circles behind her own garden bench.",
      lightingCue: "LX 601 — Midnight Moonlight",
      soundCueNumber: "SQ-4",
      soundCueTitle: "Night Crickets & Distant Owl",
      lightingZones: MOONLIT_GARDEN_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(36, 66, 305),
        [String(CAST_ID.MRS_HARDCASTLE)]: pos(56, 64, 65),
      },
    },
    {
      id: "a5-b2",
      order: 2,
      label: "Beat 2: The 'Highwayman' is Mr. Hardcastle!",
      pageRef: "85",
      cueLine: "Bless my soul, Dorothy—you are within forty yards of your own back door!",
      notes: "Mr. Hardcastle enters SR with a lantern; Mrs. Hardcastle cowers behind the stone bench before realizing Tony's prank.",
      lightingCue: "LX 602 — Lantern Entrance SR",
      lightingZones: {
        ...MOONLIT_GARDEN_WASH,
        CSR: "#fbbf24",
        DSR: "#fbbf24",
      },
      positions: {
        [String(CAST_ID.TONY)]: pos(26, 56, 315),
        [String(CAST_ID.MRS_HARDCASTLE)]: pos(48, 62, 290),
        [String(CAST_ID.HARDCASTLE)]: pos(72, 64, 70),
      },
    },
    {
      id: "a5-b3",
      order: 3,
      label: "Beat 3: Sir Charles & The Garden Confession",
      pageRef: "89",
      cueLine: "Your merit has conquered my pride—I will gladly share my fortune with you!",
      notes: "Sir Charles Marlow & Mr. Hardcastle hide behind the upstage hedges as Marlow confesses true love to Kate at CS.",
      lightingCue: "LX 603 — Moonlight & Hedge Shadow",
      lightingZones: MOONLIT_GARDEN_WASH,
      positions: {
        [String(CAST_ID.SIR_CHARLES)]: pos(22, 34, 315),
        [String(CAST_ID.HARDCASTLE)]: pos(78, 34, 45),
        [String(CAST_ID.KATE)]: pos(42, 68, 310),
        [String(CAST_ID.MARLOW)]: pos(60, 68, 55),
      },
    },
    {
      id: "a5-b4",
      order: 4,
      label: "Beat 4: The Grand Unmasking",
      pageRef: "93",
      cueLine: "Behold the barmaid, Charles—none other than Miss Kate Hardcastle!",
      notes: "Sir Charles and Mr. Hardcastle step forward into warm lantern glow; Marlow drops to one knee in joyful astonishment.",
      lightingCue: "LX 604 — Warm Lantern Reveal",
      lightingZones: GARDEN_LANTERN_RECONCILIATION_WASH,
      positions: {
        [String(CAST_ID.SIR_CHARLES)]: pos(28, 54, 315),
        [String(CAST_ID.KATE)]: pos(42, 70, 325),
        [String(CAST_ID.MARLOW)]: pos(56, 70, 40),
        [String(CAST_ID.HARDCASTLE)]: pos(72, 54, 45),
      },
    },
    {
      id: "a5-b5",
      order: 5,
      label: "Beat 5: Final Reconciliation & Company Tableau",
      pageRef: "97",
      cueLine: "I am of age, and I refuse Miss Neville—so let the mistakes of a night end in joy!",
      notes: "Tony frees Constance to wed Hastings; Mrs. Hardcastle relents as the full company opens downstage for the finale.",
      lightingCue: "LX 605 — Finale Warm Glow",
      soundCueNumber: "SQ-5",
      soundCueTitle: "Finale Harpsichord Flourish",
      lightingZones: GARDEN_LANTERN_RECONCILIATION_WASH,
      positions: {
        [String(CAST_ID.TONY)]: pos(18, 72, 340),
        [String(CAST_ID.MRS_HARDCASTLE)]: pos(30, 60, 350),
        [String(CAST_ID.HARDCASTLE)]: pos(40, 64, 355),
        [String(CAST_ID.KATE)]: pos(50, 74, 0),
        [String(CAST_ID.MARLOW)]: pos(60, 74, 0),
        [String(CAST_ID.SIR_CHARLES)]: pos(70, 60, 10),
        [String(CAST_ID.CONSTANCE)]: pos(78, 72, 20),
        [String(CAST_ID.HASTINGS)]: pos(88, 74, 25),
      },
    },
  ];

  const scriptLines = buildSceneScriptLines(sceneId, beats, [
    {
      lineType: "dialogue",
      characterName: "TONY",
      lineText: "We are landed on Crackskull Common, forty miles from home—and Heaven help us, yonder stalks a highwayman!",
      beatIndex: 0,
    },
    {
      lineType: "dialogue",
      characterName: "MRS. HARDCASTLE",
      lineText: "Oh, take my purse, good Mr. Highwayman, only spare my life and my poor dear boy!",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Enter MR. HARDCASTLE SR raising a lantern toward the stone bench.)",
      beatIndex: 1,
    },
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "Bless my soul, Dorothy—this is no Crackskull Common! You are within forty yards of your own back door!",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(SIR CHARLES MARLOW and MR. HARDCASTLE listen from behind the hedges as MARLOW addresses KATE.)",
      beatIndex: 2,
    },
    {
      lineType: "dialogue",
      characterName: "MARLOW",
      lineText: "Your virtues have conquered every foolish scruple of rank. Though you have neither fortune nor title, my heart is wholly yours!",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Sir Charles and Mr. Hardcastle step forward into the warm lantern light.)",
      beatIndex: 3,
    },
    {
      lineType: "dialogue",
      characterName: "SIR CHARLES",
      lineText: "Well done, Charles! Behold the humble barmaid—none other than Miss Kate Hardcastle herself!",
    },
    {
      lineType: "stage_direction",
      characterName: null,
      lineText: "(Enter TONY, CONSTANCE, HASTINGS, and MRS. HARDCASTLE for the final reconciliation tableau.)",
      beatIndex: 4,
    },
    {
      lineType: "dialogue",
      characterName: "MR. HARDCASTLE",
      lineText: "Then take her hand, my boy—and let all the mistakes of a night end in laughter and good fellowship!",
    },
  ]);

  return {
    id: sceneId,
    name: "Hardcastle's Garden (Midnight)",
    act: "Act V",
    type: "Scene",
    order: 6,
    pages: "81–98",
    shareWithCast: true,
    blockingData: {
      shareWithCast: true,
      stageConfig: DEMO_STAGE_CONFIG,
      setPieces,
      beats,
      micAssignments: DEMO_MICS,
    },
    scriptLines,
  };
}

export function createSheStoopsDemoFixture(): BlockingDemoFixture {
  const scenes: BlockingSceneItem[] = [
    buildAct1Scene1(),
    buildAct1Scene2(),
    buildAct2(),
    buildAct3(),
    buildAct4(),
    buildAct5(),
  ];

  return {
    productionTitle: "She Stoops to Conquer (Demo)",
    cast: DEMO_CAST.map((member) => ({
      ...member,
      allRoles: [...member.allRoles],
    })),
    scenes,
    micAssignments: { ...DEMO_MICS },
  };
}
