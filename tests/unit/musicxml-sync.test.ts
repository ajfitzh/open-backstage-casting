import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_MUSICXML_TEMPO_BPM,
  applyMusicXmlTimingsToBeats,
  computeMeasureDurationSec,
  computeSyncedCueTimings,
  formatMeasureBeatBadge,
  measureBeatToSeconds,
  metronomeToQuarterBpm,
  parseMusicXml,
  rehearsalMarkToTimestamp,
  sanitizeMusicXmlSyncState,
  secondsToMeasureBeat,
} from "../../app/lib/musicxml-sync.ts";

describe("MusicXML parsing: measures, tempos, time signatures, and rehearsal marks", () => {
  it("parses the bundled christmas-time-sample.template.musicxml score accurately", () => {
    const samplePath = path.join(
      process.cwd(),
      "src/data/scripts/music/christmas-time-sample.template.musicxml"
    );
    const xml = fs.readFileSync(samplePath, "utf8");
    const result = parseMusicXml(xml);

    assert.equal(result.ok, true);
    if (!result.ok) return;

    assert.equal(result.score.title, "Winter Skating Theme (Public Domain Sample)");
    assert.equal(result.score.partName, "Melody");
    assert.equal(result.score.measures.length, 4);
    assert.equal(result.score.defaultTempoBpm, 120);
    // 4 bars of 4/4 at 120 BPM = 4 * 2.0s = 8.0s
    assert.equal(result.score.totalDurationSec, 8);
    assert.equal(result.score.measures[0].startSec, 0);
    assert.equal(result.score.measures[3].startSec, 6);
    assert.equal(result.score.measures[3].endSec, 8);
    assert.equal(result.score.warnings.length, 0);
  });

  it("handles mid-score tempo changes, time signature changes (4/4 -> 3/4 -> 6/8), dotted metronome, and rehearsal marks", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
    <score-partwise version="3.1">
      <work><work-title>Opening &amp; Finale</work-title></work>
      <part-list>
        <score-part id="P1"><part-name>Vocal</part-name></score-part>
        <score-part id="P2"><part-name>Piano</part-name></score-part>
      </part-list>
      <part id="P1">
        <measure number="1">
          <attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
          <direction><direction-type><rehearsal>A</rehearsal></direction-type><sound tempo="120"/></direction>
        </measure>
        <measure number="2">
          <attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>
          <direction><direction-type><rehearsal>Waltz</rehearsal></direction-type><sound tempo="90"/></direction>
        </measure>
        <measure number="3">
          <attributes><time><beats>6</beats><beat-type>8</beat-type></time></attributes>
          <direction>
            <direction-type>
              <rehearsal>Chorus &amp; Bridge</rehearsal>
              <metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>80</per-minute></metronome>
            </direction-type>
          </direction>
        </measure>
      </part>
      <part id="P2">
        <measure number="1"></measure>
        <measure number="2"></measure>
        <measure number="3"></measure>
      </part>
    </score-partwise>`;

    const result = parseMusicXml(xml);
    assert.equal(result.ok, true);
    if (!result.ok) return;

    // Multi-part score must only count measures once (from P1)
    assert.equal(result.score.measures.length, 3);
    assert.equal(result.score.title, "Opening & Finale");

    // Measure 1: 4/4 @ 120 BPM => 2.0s (0 -> 2.0)
    assert.equal(result.score.measures[0].durationSec, 2);
    assert.equal(result.score.measures[0].startSec, 0);

    // Measure 2: 3/4 @ 90 BPM => 3 * (60/90) = 2.0s (2.0 -> 4.0)
    assert.equal(result.score.measures[1].timeSignature.beats, 3);
    assert.equal(result.score.measures[1].tempoBpm, 90);
    assert.equal(result.score.measures[1].durationSec, 2);
    assert.equal(result.score.measures[1].startSec, 2);

    // Measure 3: 6/8 @ dotted-quarter=80 => 120 quarter-BPM => 3 quarter notes = 1.5s (4.0 -> 5.5)
    assert.equal(metronomeToQuarterBpm("quarter", 80, true), 120);
    assert.equal(result.score.measures[2].tempoBpm, 120);
    assert.equal(result.score.measures[2].durationSec, 1.5);
    assert.equal(result.score.totalDurationSec, 5.5);

    // Rehearsal marks & case-insensitive lookup
    assert.equal(result.score.rehearsalMarks.length, 3);
    assert.equal(rehearsalMarkToTimestamp(result.score, "waltz")?.startSec, 2);
    assert.equal(
      rehearsalMarkToTimestamp(result.score, "chorus & bridge")?.measureNumber,
      3
    );
    assert.equal(rehearsalMarkToTimestamp(result.score, "nonexistent"), null);
  });

  it("computes shortened pickup (anacrusis) measure duration from note divisions", () => {
    const xml = `<score-partwise>
      <part id="P1">
        <measure number="0" implicit="yes">
          <attributes><divisions>2</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
          <direction><sound tempo="120"/></direction>
          <note><duration>2</duration></note>
        </measure>
        <measure number="1">
          <note><duration>8</duration></note>
        </measure>
      </part>
    </score-partwise>`;

    const result = parseMusicXml(xml);
    assert.equal(result.ok, true);
    if (!result.ok) return;

    // Pickup has 1 quarter note (duration 2 / divisions 2) @ 120 BPM => 0.5s
    assert.equal(result.score.measures[0].isPickup, true);
    assert.equal(result.score.measures[0].number, 0);
    assert.equal(result.score.measures[0].durationSec, 0.5);
    assert.equal(result.score.measures[1].startSec, 0.5);
    assert.equal(result.score.measures[1].durationSec, 2);
    assert.equal(result.score.totalDurationSec, 2.5);
  });
});

describe("Measure/beat <-> timestamp conversion and cue alignment", () => {
  it("converts between measure/beat and seconds accurately and aligns blocking beat durations", () => {
    const xml = `<score-partwise>
      <part id="P1">
        <measure number="1">
          <attributes><time><beats>4</beats><beat-type>4</beat-type></time></attributes>
          <direction><direction-type><rehearsal>A</rehearsal></direction-type><sound tempo="120"/></direction>
        </measure>
        <measure number="2"></measure>
        <measure number="3">
          <direction><direction-type><rehearsal>B</rehearsal></direction-type></direction>
        </measure>
        <measure number="4"></measure>
      </part>
    </score-partwise>`;

    const parsed = parseMusicXml(xml);
    assert.equal(parsed.ok, true);
    if (!parsed.ok) return;

    // 4/4 @ 120 BPM => 0.5s per beat, 2.0s per measure
    assert.equal(measureBeatToSeconds(parsed.score, 1, 1), 0);
    assert.equal(measureBeatToSeconds(parsed.score, 1, 3), 1);
    assert.equal(measureBeatToSeconds(parsed.score, 3, 2), 4.5);
    assert.equal(measureBeatToSeconds(parsed.score, 99, 1), null);

    // Reverse lookup at t = 4.6s => measure 3, beat 2, active rehearsal mark "B"
    const pos = secondsToMeasureBeat(parsed.score, 4.6);
    assert.ok(pos !== null);
    assert.equal(pos.measureNumber, 3);
    assert.equal(pos.beat, 2);
    assert.equal(pos.activeRehearsalMark, "B");
    assert.equal(formatMeasureBeatBadge(pos), "m. 3 · b. 2");

    // Cue alignment: beat-1 at m.1 b.1 (0s), beat-2 at m.3 b.1 (4.0s)
    const mappings = [
      { beatId: "beat-1", measureNumber: 1, beat: 1 },
      { beatId: "beat-2", measureNumber: 3, beat: 1 },
    ];
    const timings = computeSyncedCueTimings(parsed.score, mappings);
    assert.equal(timings.length, 2);
    assert.equal(timings[0].timestampSec, 0);
    assert.equal(timings[0].durationSec, 4);
    assert.equal(timings[1].timestampSec, 4);
    assert.equal(timings[1].durationSec, 4);

    const updatedBeats = applyMusicXmlTimingsToBeats(
      [
        { id: "beat-1", label: "Intro", durationSec: 2 },
        { id: "beat-2", label: "Chorus", durationSec: 3 },
        { id: "beat-3", label: "Unmapped", durationSec: 5 },
      ],
      parsed.score,
      mappings
    );
    assert.equal(updatedBeats[0].durationSec, 4);
    assert.equal(updatedBeats[1].durationSec, 4);
    assert.equal(updatedBeats[2].durationSec, 5);
  });
});

describe("Malformed XML, missing tempo tags, and edge-case time signatures", () => {
  it("returns typed errors for empty, non-XML, unclosed root, mismatched measure tags, and empty scores", () => {
    const empty = parseMusicXml("   ");
    assert.equal(empty.ok, false);
    if (!empty.ok) assert.equal(empty.code, "EMPTY_INPUT");

    const garbage = parseMusicXml("not xml at all");
    assert.equal(garbage.ok, false);
    if (!garbage.ok) assert.equal(garbage.code, "MALFORMED_XML");

    const unclosedRoot = parseMusicXml("<score-partwise><part id='P1'><measure number='1'></measure></part>");
    assert.equal(unclosedRoot.ok, false);
    if (!unclosedRoot.ok) assert.equal(unclosedRoot.code, "MALFORMED_XML");

    const mismatchedMeasure = parseMusicXml(
      "<score-partwise><part id='P1'><measure number='1'><measure number='2'></measure></part></score-partwise>"
    );
    assert.equal(mismatchedMeasure.ok, false);
    if (!mismatchedMeasure.ok) assert.equal(mismatchedMeasure.code, "MALFORMED_XML");

    const noMeasures = parseMusicXml("<score-partwise><part id='P1'></part></score-partwise>");
    assert.equal(noMeasures.ok, false);
    if (!noMeasures.ok) assert.equal(noMeasures.code, "NO_MEASURES");
  });

  it("handles missing tempo/time tags and invalid/unusual time signatures gracefully with warnings", () => {
    const xml = `<score-partwise>
      <part id="P1">
        <measure number="1">
          <attributes><time><beats>0</beats><beat-type>3</beat-type></time></attributes>
        </measure>
        <measure number="2">
          <attributes><time symbol="cut"></time></attributes>
        </measure>
        <measure number="3">
          <attributes><time><beats>7</beats><beat-type>8</beat-type></time></attributes>
        </measure>
      </part>
    </score-partwise>`;

    const result = parseMusicXml(xml);
    assert.equal(result.ok, true);
    if (!result.ok) return;

    assert.equal(result.score.defaultTempoBpm, DEFAULT_MUSICXML_TEMPO_BPM);
    // Measure 1 invalid 0/3 fell back to 4/4
    assert.deepEqual(result.score.measures[0].timeSignature, { beats: 4, beatType: 4 });
    // Measure 2 cut time => 2/2 (4 quarter notes = 2.0s at 120 BPM)
    assert.deepEqual(result.score.measures[1].timeSignature, { beats: 2, beatType: 2 });
    assert.equal(result.score.measures[1].durationSec, 2);
    // Measure 3 odd meter 7/8 => 3.5 quarter notes = 1.75s at 120 BPM
    assert.deepEqual(result.score.measures[2].timeSignature, { beats: 7, beatType: 8 });
    assert.equal(result.score.measures[2].durationSec, 1.75);
    assert.equal(computeMeasureDurationSec({ beats: 5, beatType: 4 }, 120), 2.5);

    // Warnings recorded for invalid time signature and missing tempo
    assert.ok(result.score.warnings.some((w) => w.includes("invalid time signature")));
    assert.ok(result.score.warnings.some((w) => w.includes("No tempo marking found")));
  });

  it("sanitizes persisted MusicXmlSyncState safely and rejects invalid payloads", () => {
    assert.equal(sanitizeMusicXmlSyncState(null), undefined);
    assert.equal(sanitizeMusicXmlSyncState({ measures: [] }), undefined);

    const sanitized = sanitizeMusicXmlSyncState({
      title: "  Finale  ",
      defaultTempoBpm: 9999,
      measures: [
        {
          index: 0,
          number: 1,
          label: "1",
          isPickup: false,
          timeSignature: { beats: 4, beatType: 4 },
          tempoBpm: 120,
          beatUnit: "quarter",
          rehearsalMarks: ["A"],
          startSec: 0,
          durationSec: 2,
          endSec: 2,
        },
      ],
      rehearsalMarks: [{ label: "A", measureNumber: 1, measureIndex: 0, startSec: 0 }],
      mappings: [
        { beatId: "beat-1", measureNumber: 1, beat: 1, rehearsalMark: "A" },
        { beatId: "", measureNumber: 1, beat: 1 },
      ],
    });

    assert.ok(sanitized !== undefined);
    assert.equal(sanitized.title, "Finale");
    assert.equal(sanitized.defaultTempoBpm, 400);
    assert.equal(sanitized.mappings.length, 1);
    assert.equal(sanitized.totalDurationSec, 2);
  });
});
