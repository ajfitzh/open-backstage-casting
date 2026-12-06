import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PRESENTER_THEME,
  buildPortableServicePack,
  detectAndParseSongImport,
  expandServicePlanToFrames,
  expandSongArrangementToSlides,
  filterWorshipSongs,
  moveServiceItemById,
  normalizeWorshipPresenterState,
  parseChordProSong,
  parseOpenLyricsXml,
  parsePlainTextLyrics,
  reorderServiceItems,
  serializePortableServicePackJson,
  stripChordProChords,
  upsertServiceInState,
  upsertSongInState,
  type ServicePlan,
  type ServiceQueueItem,
  type WorshipSong,
} from "../../app/lib/worship-presenter-helpers.ts";

function readSource(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

describe("Milestone H1 — Worship Song Parsers (ChordPro, OpenLyrics, Plain Text)", () => {
  it("strips inline ChordPro chords cleanly while preserving spacing", () => {
    assert.equal(
      stripChordProChords("A[G]mazing [G7]grace how [Cadd9]sweet the [G]sound"),
      "Amazing grace how sweet the sound"
    );
    assert.equal(
      stripChordProChords("[F#m7/E]That saved a [Dsus4]wretch like [A]me"),
      "That saved a wretch like me"
    );
  });

  it("parses ChordPro metadata, labeled blocks, clean congregation lines, and stage chordLines", () => {
    const raw = `
{title: Amazing Grace}
{author: John Newton}
{copyright: Public Domain}
{ccli: 22025}
{key: G}
{tempo: 72}
{time: 3/4}

{start_of_verse: Verse 1}
A[G]mazing [G7]grace how [C]sweet the [G]sound
That saved a wretch like [D]me
{end_of_verse}

{start_of_chorus}
[G]My chains are [C]gone I've been set [G]free
{end_of_chorus}
`;

    const parsed = parseChordProSong(raw);
    assert.equal(parsed.title, "Amazing Grace");
    assert.equal(parsed.author, "John Newton");
    assert.equal(parsed.copyright, "Public Domain");
    assert.equal(parsed.ccliNumber, "22025");
    assert.equal(parsed.songKey, "G");
    assert.equal(parsed.tempoBpm, 72);
    assert.equal(parsed.timeSignature, "3/4");
    assert.equal(parsed.sourceFormat, "chordpro");
    assert.equal(parsed.blocks.length, 2);

    assert.equal(parsed.blocks[0].type, "Verse 1");
    assert.deepEqual(parsed.blocks[0].lines, [
      "Amazing grace how sweet the sound",
      "That saved a wretch like me",
    ]);
    assert.deepEqual(parsed.blocks[0].chordLines, [
      "A[G]mazing [G7]grace how [C]sweet the [G]sound",
      "That saved a wretch like [D]me",
    ]);

    assert.equal(parsed.blocks[1].type, "Chorus");
    assert.deepEqual(parsed.blocks[1].lines, ["My chains are gone I've been set free"]);
    assert.equal(parsed.defaultArrangement.length, 2);
  });

  it("parses OpenLyrics XML with verseOrder, entities, and inline <chord/> tags", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">
  <properties>
    <titles><title>Great Are You Lord</title></titles>
    <authors>
      <author>David Leonard</author>
      <author>Jason Ingram</author>
    </authors>
    <copyright>2012 Integrity&apos;s Alleluia! Music</copyright>
    <ccliNo>6460220</ccliNo>
    <key>A</key>
    <tempo>72</tempo>
    <verseOrder>v1 c1 v2 c1 b1 c1</verseOrder>
  </properties>
  <lyrics>
    <verse name="v1">
      <lines><chord name="D"/>You give life, You are <chord name="F#m"/>love<br/>You bring light to the <chord name="E"/>darkness</lines>
    </verse>
    <verse name="c1">
      <lines>It&apos;s Your breath in our lungs<br/>So we pour out our praise</lines>
    </verse>
    <verse name="v2">
      <lines>You give hope, You restore<br/>Every heart that is broken</lines>
    </verse>
    <verse name="b1">
      <lines>And all the earth will shout Your praise</lines>
    </verse>
  </lyrics>
</song>`;

    const parsed = parseOpenLyricsXml(xml);
    assert.equal(parsed.title, "Great Are You Lord");
    assert.equal(parsed.author, "David Leonard, Jason Ingram");
    assert.equal(parsed.copyright, "2012 Integrity's Alleluia! Music");
    assert.equal(parsed.ccliNumber, "6460220");
    assert.equal(parsed.songKey, "A");
    assert.equal(parsed.tempoBpm, 72);
    assert.equal(parsed.blocks.length, 4);

    // Chords stripped from congregation lines, converted to [Chord] in chordLines
    assert.deepEqual(parsed.blocks[0].lines, [
      "You give life, You are love",
      "You bring light to the darkness",
    ]);
    assert.deepEqual(parsed.blocks[0].chordLines, [
      "[D]You give life, You are [F#m]love",
      "You bring light to the [E]darkness",
    ]);

    // verseOrder expanded to 6 block references (v1 c1 v2 c1 b1 c1)
    assert.equal(parsed.defaultArrangement.length, 6);
    const chorusId = parsed.blocks[1].id;
    assert.equal(parsed.defaultArrangement[1], chorusId);
    assert.equal(parsed.defaultArrangement[3], chorusId);
    assert.equal(parsed.defaultArrangement[5], chorusId);
  });

  it("parses plain-text pasted lyrics by splitting blank lines into labeled blocks", () => {
    const plain = `
Holy, holy, holy! Lord God Almighty!
Early in the morning our song shall rise to Thee

Chorus:
Holy, holy, holy! Merciful and mighty!
God in three Persons, blessed Trinity!

[Bridge]
All Thy works shall praise Thy Name
`;

    const parsed = parsePlainTextLyrics(plain, "Holy, Holy, Holy");
    assert.equal(parsed.title, "Holy, Holy, Holy");
    assert.equal(parsed.sourceFormat, "plain");
    assert.equal(parsed.blocks.length, 3);
    assert.equal(parsed.blocks[0].label, "Verse 1");
    assert.equal(parsed.blocks[1].label, "Chorus");
    assert.equal(parsed.blocks[1].type, "Chorus");
    assert.equal(parsed.blocks[2].label, "Bridge");
    assert.equal(parsed.blocks[2].type, "Bridge");
  });

  it("auto-detects ChordPro, OpenLyrics XML, and plain text via detectAndParseSongImport", () => {
    assert.equal(
      detectAndParseSongImport("<song><lyrics><verse name='v1'><lines>Hi</lines></verse></lyrics></song>").sourceFormat,
      "openlyrics"
    );
    assert.equal(
      detectAndParseSongImport("{title: Test}\n[G]Sing praise").sourceFormat,
      "chordpro"
    );
    assert.equal(
      detectAndParseSongImport("Line one\nLine two\n\nLine three").sourceFormat,
      "plain"
    );
  });
});

describe("Milestone H1 — Arrangement Expansion, Queue Reordering & Portable Service Pack", () => {
  const sampleSong: WorshipSong = {
    id: "song_1",
    title: "Cornerstone",
    author: "Edward Mote, Jonas Myrin",
    copyright: "© 2011 Hillsong Music Publishing",
    ccliNumber: "6158927",
    songKey: "C",
    tempoBpm: 71,
    timeSignature: "4/4",
    tags: ["hymn", "opening"],
    blocks: [
      {
        id: "v1",
        type: "Verse 1",
        label: "Verse 1",
        lines: ["My hope is built on nothing less", "Than Jesus' blood and righteousness"],
        chordLines: ["[C]My hope is built on nothing less", "Than [F]Jesus' blood and [G]righteousness"],
      },
      {
        id: "c1",
        type: "Chorus",
        label: "Chorus",
        lines: ["Christ alone, Cornerstone", "Weak made strong in the Savior's love"],
      },
      {
        id: "v2",
        type: "Verse 2",
        label: "Verse 2",
        lines: ["When darkness seems to hide His face", "I rest on His unchanging grace"],
      },
    ],
    defaultArrangement: ["v1", "c1", "v2", "c1"],
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:00:00.000Z",
  };

  it("expands a song arrangement into ordered slide frames with copyright footer and optional chords", () => {
    const frames = expandSongArrangementToSlides(sampleSong, { includeChords: true });
    assert.equal(frames.length, 4);
    assert.deepEqual(
      frames.map((f) => f.blockLabel),
      ["Verse 1", "Chorus", "Verse 2", "Chorus"]
    );
    assert.equal(frames[0].totalSlidesInItem, 4);
    assert.equal(frames[0].slideIndex, 0);
    assert.match(frames[0].footer || "", /CCLI #6158927/);
    assert.deepEqual(frames[0].chordLines, [
      "[C]My hope is built on nothing less",
      "Than [F]Jesus' blood and [G]righteousness",
    ]);

    // Override arrangement order
    const overridden = expandSongArrangementToSlides(sampleSong, {
      arrangementOverride: ["c1", "v1"],
      includeChords: false,
    });
    assert.equal(overridden.length, 2);
    assert.deepEqual(
      overridden.map((f) => f.blockId),
      ["c1", "v1"]
    );
    assert.equal(overridden[1].chordLines, undefined);
  });

  it("reorders mixed service queue items immutably and expands them into a portable JSON Service Pack", () => {
    const initialItems: ServiceQueueItem[] = [
      { id: "q1", kind: "blank_logo", title: "Pre-Service Hold", logoLabel: "Welcome Logo" },
      { id: "q2", kind: "song", title: "Cornerstone", songId: "song_1" },
      {
        id: "q3",
        kind: "scripture",
        title: "Call to Worship",
        scriptureRef: "Psalm 23:1-3 (ESV)",
        bodyLines: ["The LORD is my shepherd; I shall not want."],
      },
      {
        id: "q4",
        kind: "announcement",
        title: "Youth Night",
        bodyLines: ["Wednesday at 6:30 PM in the Fellowship Hall"],
      },
      {
        id: "q5",
        kind: "slide_deck",
        title: "Sermon Slides",
        slides: [
          { id: "s1", title: "Point 1", bodyLines: ["Grace upon grace"] },
          { id: "s2", title: "Point 2", bodyLines: ["Walking in truth"] },
        ],
      },
    ];

    const reordered = reorderServiceItems(initialItems, 3, 1);
    assert.deepEqual(
      reordered.map((i) => i.id),
      ["q1", "q4", "q2", "q3", "q5"]
    );
    // Original array untouched
    assert.deepEqual(
      initialItems.map((i) => i.id),
      ["q1", "q2", "q3", "q4", "q5"]
    );

    const movedUp = moveServiceItemById(reordered, "q3", "up");
    assert.deepEqual(
      movedUp.map((i) => i.id),
      ["q1", "q4", "q3", "q2", "q5"]
    );

    const service: ServicePlan = {
      id: "svc_sunday",
      title: "Sunday Morning Worship",
      serviceDate: "2026-12-13",
      campusOrRoom: "Main Sanctuary",
      items: movedUp,
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    };

    const frames = expandServicePlanToFrames(service, { song_1: sampleSong });
    // 1 logo + 1 announcement + 1 scripture + 4 song frames + 2 slide_deck frames = 9
    assert.equal(frames.length, 9);
    assert.equal(frames[0].kind, "blank_logo");
    assert.equal(frames[1].kind, "announcement");
    assert.equal(frames[2].kind, "scripture");
    assert.equal(frames[2].footer, "Psalm 23:1-3 (ESV)");
    assert.equal(frames[3].kind, "song");
    assert.equal(frames[7].kind, "slide_deck");
    assert.equal(frames[8].blockLabel, "Point 2");

    const pack = buildPortableServicePack({
      tenantSlug: "qa",
      organizationName: "QA & Demo Theater",
      service,
      songs: [sampleSong],
      theme: DEFAULT_PRESENTER_THEME,
      exportedAt: "2026-12-06T16:00:00.000Z",
    });

    const json = serializePortableServicePackJson(pack);
    const roundTrip = JSON.parse(json);
    assert.equal(roundTrip.schemaVersion, 1);
    assert.equal(roundTrip.tenantSlug, "qa");
    assert.equal(roundTrip.frames.length, 9);
    assert.ok(roundTrip.songsById.song_1);
  });

  it("supports state normalization, song filtering, and pure upsert helpers", () => {
    let state = normalizeWorshipPresenterState(null);
    assert.equal(state.version, 1);
    assert.equal(state.songs.length, 0);

    state = upsertSongInState(state, sampleSong);
    assert.equal(state.songs.length, 1);
    assert.equal(filterWorshipSongs(state.songs, "6158927").length, 1);
    assert.equal(filterWorshipSongs(state.songs, "righteousness").length, 1);
    assert.equal(filterWorshipSongs(state.songs, "nonexistent").length, 0);

    const svc: ServicePlan = {
      id: "svc_1",
      title: "Easter Sunrise",
      serviceDate: "2027-03-28",
      items: [],
      createdAt: "2026-12-06T00:00:00.000Z",
      updatedAt: "2026-12-06T00:00:00.000Z",
    };
    state = upsertServiceInState(state, svc);
    assert.equal(state.services.length, 1);
  });
});

describe("Milestone H1 — Security & Permission Guard Ordering", () => {
  it("enforces enforcePagePermission before any DB reads on present/plan/page.tsx", () => {
    const pageSrc = readSource("../../app/[tenant]/(main)/(staff)/present/plan/page.tsx");
    const guardAt = pageSrc.indexOf("enforcePagePermission");
    const permAt = pageSrc.indexOf('"manage_casting"', guardAt);
    const loadAt = pageSrc.indexOf("getWorshipPresenterDashboardPg(tenant");
    assert.ok(guardAt >= 0, "present/plan/page.tsx must call enforcePagePermission");
    assert.ok(permAt > guardAt, "present/plan/page.tsx must check manage_casting");
    assert.ok(loadAt > permAt, "getWorshipPresenterDashboardPg must run after enforcePagePermission");
  });

  it("guards all server actions and API handlers with requirePermission", () => {
    const actionsSrc = readSource("../../app/actions/worship-presenter.ts");
    const apiSrc = readSource("../../app/api/worship-presenter/route.ts");

    assert.ok(actionsSrc.includes('"use server"'));
    assert.ok(actionsSrc.includes('requirePermission(parsed.data.tenant, "manage_casting")'));
    assert.ok(apiSrc.includes('requirePermission(tenant, "manage_casting")'));
    assert.ok(apiSrc.includes('requirePermission(parsed.data.tenant, "manage_casting")'));
  });
});
