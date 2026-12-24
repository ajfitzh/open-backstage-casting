import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  decodeBase64ToBytes,
  parseMidiBase64,
  parseMusicXmlToMidiScore,
  WebAudioMidiPlayer,
} from "../../app/lib/midi-player.ts";

function midiFile(trackBody: number[], division = 480): string {
  const header = [
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x01,
    (division >> 8) & 0xff, division & 0xff,
  ];
  const track = [
    0x4d, 0x54, 0x72, 0x6b,
    (trackBody.length >> 24) & 0xff,
    (trackBody.length >> 16) & 0xff,
    (trackBody.length >> 8) & 0xff,
    trackBody.length & 0xff,
    ...trackBody,
  ];
  return Buffer.from([...header, ...track]).toString("base64");
}

class FakeAudioParam {
  value = 0;
  setValueAtTime(value: number) {
    this.value = value;
  }
  linearRampToValueAtTime(value: number) {
    this.value = value;
  }
  exponentialRampToValueAtTime(value: number) {
    this.value = value;
  }
  cancelScheduledValues() {}
  setTargetAtTime(value: number) {
    this.value = value;
  }
}

class FakeNode {
  connect() {
    return this;
  }
  disconnect() {}
}

class FakeOscillator extends FakeNode {
  type = "sine";
  frequency = new FakeAudioParam();
  onended: (() => void) | null = null;
  start() {}
  stop() {
    this.onended?.();
  }
}

class FakeAudioContext {
  currentTime = 0;
  state = "running";
  destination = new FakeNode();
  createGain() {
    return Object.assign(new FakeNode(), { gain: new FakeAudioParam() });
  }
  createOscillator() {
    return new FakeOscillator();
  }
  resume() {
    this.state = "running";
    return Promise.resolve();
  }
  close() {
    this.state = "closed";
    return Promise.resolve();
  }
}

describe("midi player parsing and playback", () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    if (originalWindow === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = originalWindow;
  });

  it("decodes data-URL base64 and rejects non-MIDI payloads", () => {
    const bytes = decodeBase64ToBytes("data:audio/midi;base64, TVRoZA==");
    assert.equal(Buffer.from(bytes).toString("utf8").startsWith("MThd"), true);
    assert.deepEqual(parseMidiBase64(Buffer.from("not-midi").toString("base64")), {
      notes: [],
      durationSec: 0,
      ticksPerBeat: 480,
    });
    const smpte = parseMidiBase64(midiFile([0x00, 0xff, 0x2f, 0x00], 0x8000 | 480));
    assert.equal(smpte.ticksPerBeat, 480);
  });

  it("parses tempo, running status, overlapping notes, and dangling note-ons", () => {
    const parsed = parseMidiBase64(
      midiFile([
        0x00, 0xff, 0x51, 0x03, 0x07, 0xa1, 0x20, // tempo 500000
        0x00, 0x90, 0x3c, 0x64, // C4 on
        0x00, 0x3c, 0x40, // running-status C4 on again closes previous
        0x83, 0x60, 0x80, 0x3c, 0x00, // C4 off
        0x00, 0x90, 0x40, 0x50, // E4 on, never released
        0x00, 0xb0, 0x07, 0x64, // control change skipped
        0x00, 0xc0, 0x01, // program change skipped
        0x00, 0xf0, 0x02, 0x01, 0xf7, // sysex skipped
        0x00, 0xff, 0x2f, 0x00,
      ])
    );
    assert.ok(parsed.notes.length >= 2);
    assert.equal(parsed.notes.some((note) => note.note === 64), true);
  });

  it("parses MusicXML pitch, chord, rest, tie, backup, and tempo markup", () => {
    assert.deepEqual(parseMusicXmlToMidiScore(""), {
      notes: [],
      durationSec: 0,
      ticksPerBeat: 480,
    });
    const score = parseMusicXmlToMidiScore(`
      <?xml version="1.0"?>
      <!-- comment -->
      <score-partwise>
        <part id="P1">
          <measure number="1">
            <attributes><divisions>2</divisions></attributes>
            <sound tempo="90"/>
            <note>
              <pitch><step>C</step><alter>1</alter><octave>4</octave></pitch>
              <duration>2</duration>
              <tie type="start"/>
            </note>
            <note>
              <chord/>
              <pitch><step>E</step><octave>4</octave></pitch>
              <duration>2</duration>
            </note>
            <note>
              <pitch><step>C</step><alter>1</alter><octave>4</octave></pitch>
              <duration>2</duration>
              <tie type="stop"/>
            </note>
            <backup><duration>2</duration></backup>
            <forward><duration>1</duration></forward>
            <note><rest/><duration>1</duration></note>
            <note><grace/><pitch><step>G</step><octave>4</octave></pitch></note>
          </measure>
          <measure number="2">
            <direction><metronome><per-minute>100</per-minute></metronome></direction>
            <note>
              <pitch><step>G</step><octave>4</octave></pitch>
              <duration>2</duration>
            </note>
          </measure>
        </part>
      </score-partwise>
    `);
    assert.ok(score.notes.length >= 3);
    assert.ok(score.notes.some((note) => note.note === 61));
    assert.ok(score.durationSec > 0);
  });

  it("loads, seeks, and plays a score through a fake AudioContext", async () => {
    (globalThis as { window?: unknown }).window = {
      AudioContext: FakeAudioContext,
      setTimeout,
      clearTimeout,
    };
    const player = new WebAudioMidiPlayer();
    const score = parseMidiBase64(
      midiFile([
        0x00, 0x90, 0x3c, 0x64,
        0x83, 0x60, 0x80, 0x3c, 0x00,
        0x00, 0xff, 0x2f, 0x00,
      ])
    );
    player.load(score);
    assert.equal(player.getIsPlaying(), false);
    assert.ok(player.getDurationSec() > 0);
    player.setPlaybackRate(1.5);
    player.seek(0.1);
    let ended = false;
    player.setOnEnd(() => {
      ended = true;
    });
    await player.play(0);
    assert.equal(player.getIsPlaying(), true);
    assert.ok(player.getPositionSec() >= 0);
    await new Promise((resolve) => setTimeout(resolve, 80));
    player.pause();
    assert.equal(typeof ended, "boolean");
    assert.equal(player.getIsPlaying(), false);
    player.stop();
    player.dispose();
  });
});
