export interface MidiNoteEvent {
  note: number;
  velocity: number;
  startSec: number;
  durationSec: number;
  channel: number;
}

export interface ParsedMidiScore {
  notes: MidiNoteEvent[];
  durationSec: number;
  ticksPerBeat: number;
}

function readUint16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 8) | bytes[offset + 1];
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function readVarLen(bytes: Uint8Array, offset: number): { value: number; nextOffset: number } {
  let value = 0;
  let pos = offset;
  while (pos < bytes.length) {
    const b = bytes[pos++];
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) break;
  }
  return { value, nextOffset: pos };
}

export function decodeBase64ToBytes(base64: string): Uint8Array {
  const clean = (base64 || "").replace(/^data:[^;]+;base64,/, "").replace(/\s+/g, "");
  if (typeof atob === "function") {
    const binary = atob(clean);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(clean, "base64"));
}

/**
 * Parses a Standard MIDI File (Format 0 or 1) from base64 (as emitted by Verovio's `renderToMIDI()`)
 * into absolute-time note events suitable for Web Audio lookahead scheduling.
 */
export function parseMidiBase64(base64: string): ParsedMidiScore {
  const bytes = decodeBase64ToBytes(base64);
  if (bytes.length < 14) {
    return { notes: [], durationSec: 0, ticksPerBeat: 480 };
  }

  const headerTag = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (headerTag !== "MThd") {
    return { notes: [], durationSec: 0, ticksPerBeat: 480 };
  }

  const headerLen = readUint32BE(bytes, 4);
  const trackCount = readUint16BE(bytes, 10);
  const division = readUint16BE(bytes, 12);
  const ticksPerBeat = division & 0x8000 ? 480 : division || 480;

  interface RawTickEvent {
    tick: number;
    type: "tempo" | "noteOn" | "noteOff";
    tempoUs?: number;
    note?: number;
    velocity?: number;
    channel?: number;
  }

  const rawEvents: RawTickEvent[] = [];
  let offset = 8 + headerLen;

  for (let t = 0; t < trackCount && offset + 8 <= bytes.length; t++) {
    const tag = String.fromCharCode(
      bytes[offset],
      bytes[offset + 1],
      bytes[offset + 2],
      bytes[offset + 3]
    );
    const trackLen = readUint32BE(bytes, offset + 4);
    offset += 8;
    const trackEnd = Math.min(bytes.length, offset + trackLen);

    if (tag !== "MTrk") {
      offset = trackEnd;
      continue;
    }

    let pos = offset;
    let tick = 0;
    let runningStatus = 0;

    while (pos < trackEnd) {
      const delta = readVarLen(bytes, pos);
      tick += delta.value;
      pos = delta.nextOffset;
      if (pos >= trackEnd) break;

      let status = bytes[pos];
      if (status < 0x80) {
        status = runningStatus;
      } else {
        pos++;
        if (status < 0xf0) runningStatus = status;
      }

      if (status === 0xff) {
        // Meta event
        const metaType = bytes[pos++];
        const lenInfo = readVarLen(bytes, pos);
        pos = lenInfo.nextOffset;
        if (metaType === 0x51 && lenInfo.value === 3 && pos + 3 <= trackEnd) {
          const tempoUs = (bytes[pos] << 16) | (bytes[pos + 1] << 8) | bytes[pos + 2];
          rawEvents.push({ tick, type: "tempo", tempoUs });
        }
        pos += lenInfo.value;
      } else if (status === 0xf0 || status === 0xf7) {
        // SysEx
        const lenInfo = readVarLen(bytes, pos);
        pos = lenInfo.nextOffset + lenInfo.value;
      } else {
        const msgType = status & 0xf0;
        const channel = status & 0x0f;

        if (msgType === 0x80 || msgType === 0x90) {
          const note = bytes[pos++];
          const velocity = bytes[pos++];
          if (msgType === 0x90 && velocity > 0) {
            rawEvents.push({ tick, type: "noteOn", note, velocity, channel });
          } else {
            rawEvents.push({ tick, type: "noteOff", note, velocity: 0, channel });
          }
        } else if (msgType === 0xa0 || msgType === 0xb0 || msgType === 0xe0) {
          pos += 2;
        } else if (msgType === 0xc0 || msgType === 0xd0) {
          pos += 1;
        } else {
          break;
        }
      }
    }

    offset = trackEnd;
  }

  rawEvents.sort((a, b) => {
    if (a.tick !== b.tick) return a.tick - b.tick;
    if (a.type === "tempo" && b.type !== "tempo") return -1;
    if (b.type === "tempo" && a.type !== "tempo") return 1;
    if (a.type === "noteOff" && b.type === "noteOn") return -1;
    if (b.type === "noteOff" && a.type === "noteOn") return 1;
    return 0;
  });

  // Convert ticks to seconds using tempo map
  let currentTempoUs = 500_000; // 120 BPM default
  let lastTick = 0;
  let currentSec = 0;

  const activeNotes = new Map<string, { startSec: number; velocity: number; note: number; channel: number }>();
  const notes: MidiNoteEvent[] = [];

  for (const ev of rawEvents) {
    const dtTicks = ev.tick - lastTick;
    if (dtTicks > 0) {
      currentSec += (dtTicks / ticksPerBeat) * (currentTempoUs / 1_000_000);
      lastTick = ev.tick;
    }

    if (ev.type === "tempo" && ev.tempoUs) {
      currentTempoUs = ev.tempoUs;
    } else if (ev.type === "noteOn" && ev.note !== undefined) {
      const key = `${ev.channel ?? 0}:${ev.note}`;
      const existing = activeNotes.get(key);
      if (existing) {
        notes.push({
          note: existing.note,
          velocity: existing.velocity,
          startSec: existing.startSec,
          durationSec: Math.max(0.05, currentSec - existing.startSec),
          channel: existing.channel,
        });
      }
      activeNotes.set(key, {
        startSec: currentSec,
        velocity: ev.velocity ?? 90,
        note: ev.note,
        channel: ev.channel ?? 0,
      });
    } else if (ev.type === "noteOff" && ev.note !== undefined) {
      const key = `${ev.channel ?? 0}:${ev.note}`;
      const existing = activeNotes.get(key);
      if (existing) {
        notes.push({
          note: existing.note,
          velocity: existing.velocity,
          startSec: existing.startSec,
          durationSec: Math.max(0.05, currentSec - existing.startSec),
          channel: existing.channel,
        });
        activeNotes.delete(key);
      }
    }
  }

  // Close any dangling notes
  for (const existing of activeNotes.values()) {
    notes.push({
      note: existing.note,
      velocity: existing.velocity,
      startSec: existing.startSec,
      durationSec: 0.4,
      channel: existing.channel,
    });
  }

  notes.sort((a, b) => a.startSec - b.startSec);
  const durationSec = notes.reduce(
    (max, n) => Math.max(max, n.startSec + n.durationSec),
    0
  );

  return { notes, durationSec, ticksPerBeat };
}

function midiNoteToFrequency(midiNote: number): number {
  return 440 * Math.pow(2, (midiNote - 69) / 12);
}

const STEP_TO_SEMITONE: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/**
 * Lightweight pure-JS MusicXML partwise parser that converts `<note>` pitch &
 * duration events directly into a `ParsedMidiScore` for `WebAudioMidiPlayer`
 * without requiring Verovio WASM initialization.
 */
export function parseMusicXmlToMidiScore(xmlText: string): ParsedMidiScore {
  const empty: ParsedMidiScore = { notes: [], durationSec: 0, ticksPerBeat: 480 };
  if (!xmlText || !xmlText.trim()) return empty;

  const stripped = xmlText
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\?[\s\S]*?\?>/g, "")
    .replace(/<!DOCTYPE[\s\S]*?>/gi, "");

  const notes: MidiNoteEvent[] = [];
  const partMatches = [...stripped.matchAll(/<part\b[^>]*>([\s\S]*?)<\/part>/gi)];
  const partsToParse = partMatches.length > 0 ? partMatches.map((m) => m[1]) : [stripped];

  partsToParse.forEach((partBody, partIdx) => {
    const channel = partIdx % 16;
    let divisions = 1;
    let tempoBpm = 120;
    let cursorSec = 0;
    let lastNoteStartSec = 0;

    // Track open tied notes by pitch so tie-stop extends previous note duration
    const openTies = new Map<number, MidiNoteEvent>();

    const measureMatches = [...partBody.matchAll(/<measure\b[^>]*>([\s\S]*?)<\/measure>/gi)];
    for (const measureMatch of measureMatches) {
      const measureBody = measureMatch[1];

      const divMatch = measureBody.match(/<divisions>\s*([\d.]+)\s*<\/divisions>/i);
      if (divMatch) {
        const parsedDiv = Number(divMatch[1]);
        if (Number.isFinite(parsedDiv) && parsedDiv > 0) {
          divisions = parsedDiv;
        }
      }

      const soundTempoMatch = measureBody.match(/<sound\b[^>]*\btempo=["']([\d.]+)["']/i);
      if (soundTempoMatch) {
        const parsedTempo = Number(soundTempoMatch[1]);
        if (Number.isFinite(parsedTempo) && parsedTempo >= 20 && parsedTempo <= 400) {
          tempoBpm = parsedTempo;
        }
      } else {
        const metronomeMatch = measureBody.match(
          /<per-minute>\s*([\d.]+)\s*<\/per-minute>/i
        );
        if (metronomeMatch) {
          const parsedTempo = Number(metronomeMatch[1]);
          if (Number.isFinite(parsedTempo) && parsedTempo >= 20 && parsedTempo <= 400) {
            tempoBpm = parsedTempo;
          }
        }
      }

      const secPerDivision = 60 / tempoBpm / divisions;

      // Walk sequential measure children (<note>, <backup>, <forward>, <sound>) in order
      const tokenRegex =
        /<(note|backup|forward)\b[^>]*>[\s\S]*?<\/\1>|<sound\b[^>]*\btempo=["']([\d.]+)["'][^>]*\/?>/gi;
      let tokenMatch: RegExpExecArray | null;
      while ((tokenMatch = tokenRegex.exec(measureBody)) !== null) {
        const rawToken = tokenMatch[0];
        const tag = tokenMatch[1]?.toLowerCase();

        if (!tag && tokenMatch[2]) {
          const t = Number(tokenMatch[2]);
          if (Number.isFinite(t) && t >= 20 && t <= 400) {
            tempoBpm = t;
          }
          continue;
        }

        const durMatch = rawToken.match(/<duration>\s*([\d.]+)\s*<\/duration>/i);
        const durDivs = durMatch ? Number(durMatch[1]) : 0;
        const durSec =
          Number.isFinite(durDivs) && durDivs > 0
            ? durDivs * (60 / tempoBpm / divisions)
            : 0;

        if (tag === "backup") {
          cursorSec = Math.max(0, cursorSec - durSec);
          continue;
        }
        if (tag === "forward") {
          cursorSec += durSec;
          continue;
        }

        // <note>
        if (/<grace\b/i.test(rawToken)) {
          continue;
        }
        const isChord = /<chord\b/i.test(rawToken);
        const isRest = /<rest\b/i.test(rawToken);
        const noteStartSec = isChord ? lastNoteStartSec : cursorSec;

        if (!isRest) {
          const stepMatch = rawToken.match(/<step>\s*([A-G])\s*<\/step>/i);
          const octMatch = rawToken.match(/<octave>\s*(-?\d+)\s*<\/octave>/i);
          if (stepMatch && octMatch) {
            const step = stepMatch[1].toUpperCase();
            const octave = Number(octMatch[1]);
            const alterMatch = rawToken.match(/<alter>\s*(-?[\d.]+)\s*<\/alter>/i);
            const alter = alterMatch ? Math.round(Number(alterMatch[1])) : 0;
            const semitone = STEP_TO_SEMITONE[step];
            if (semitone !== undefined && Number.isFinite(octave)) {
              const midiNote = Math.max(
                0,
                Math.min(127, (octave + 1) * 12 + semitone + alter)
              );
              const hasTieStart = /<tie\b[^>]*\btype=["']start["']/i.test(rawToken);
              const hasTieStop = /<tie\b[^>]*\btype=["']stop["']/i.test(rawToken);
              const resolvedDur = Math.max(0.05, durSec || secPerDivision);

              if (hasTieStop && openTies.has(midiNote)) {
                const prev = openTies.get(midiNote)!;
                prev.durationSec += resolvedDur;
                if (!hasTieStart) {
                  openTies.delete(midiNote);
                }
              } else {
                const ev: MidiNoteEvent = {
                  note: midiNote,
                  velocity: 92,
                  startSec: Math.round(noteStartSec * 10000) / 10000,
                  durationSec: Math.round(resolvedDur * 10000) / 10000,
                  channel,
                };
                notes.push(ev);
                if (hasTieStart) {
                  openTies.set(midiNote, ev);
                }
              }
            }
          }
        }

        if (!isChord) {
          lastNoteStartSec = noteStartSec;
          cursorSec += durSec;
        }
      }
    }
  });

  notes.sort((a, b) => a.startSec - b.startSec);
  const durationSec = Math.round(
    notes.reduce((max, n) => Math.max(max, n.startSec + n.durationSec), 0) * 1000
  ) / 1000;

  return { notes, durationSec, ticksPerBeat: 480 };
}

/**
 * Lightweight polyphonic Web Audio MIDI player with real-time `playbackRate`
 * support (no external SoundFont required).
 */
export class WebAudioMidiPlayer {
  private ctx: AudioContext | null = null;
  private score: ParsedMidiScore = { notes: [], durationSec: 0, ticksPerBeat: 480 };
  private playbackRate = 1;
  private isPlaying = false;
  private scorePosSec = 0;
  private nextNoteIndex = 0;
  private lastTickRealSec = 0;
  private timerId: ReturnType<typeof setInterval> | null = null;
  private activeOscs = new Set<OscillatorNode>();
  private onEndCallback: (() => void) | null = null;

  public load(score: ParsedMidiScore, preservePosition = false): void {
    const prevPos = preservePosition ? this.scorePosSec : 0;
    this.stopVoices();
    this.score = score;
    this.scorePosSec = Math.min(prevPos, score.durationSec);
    this.nextNoteIndex = this.findNoteIndexAt(this.scorePosSec);
  }

  public getIsPlaying(): boolean {
    return this.isPlaying;
  }

  public getDurationSec(): number {
    return this.score.durationSec;
  }

  public getPositionSec(): number {
    if (this.isPlaying && this.ctx) {
      const now = this.ctx.currentTime;
      return this.scorePosSec + (now - this.lastTickRealSec) * this.playbackRate;
    }
    return this.scorePosSec;
  }

  /**
   * Synchronously creates and resumes the Web Audio context inside a user
   * gesture (click/keydown) so Safari/Chrome never block playback.
   */
  public unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      void this.ctx.resume().catch(() => {});
    }
  }

  public seek(posSec: number): void {
    const clamped = Math.max(0, Math.min(posSec, this.score.durationSec));
    this.stopVoices();
    this.scorePosSec = clamped;
    this.nextNoteIndex = this.findNoteIndexAt(clamped);
    if (this.isPlaying && this.ctx) {
      this.lastTickRealSec = this.ctx.currentTime;
      this.scheduleWindow();
    }
  }

  public setOnEnd(cb: (() => void) | null): void {
    this.onEndCallback = cb;
  }

  public setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.25, Math.min(3, rate));
    if (this.isPlaying && this.ctx) {
      const now = this.ctx.currentTime;
      this.scorePosSec += (now - this.lastTickRealSec) * this.playbackRate;
      this.lastTickRealSec = now;
    }
    this.playbackRate = clamped;
  }

  public async play(startAtSec?: number): Promise<void> {
    if (this.score.notes.length === 0) return;

    this.unlock();
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") {
      await this.ctx.resume();
    }

    if (typeof startAtSec === "number" && Number.isFinite(startAtSec)) {
      this.stopVoices();
      this.scorePosSec = Math.max(0, Math.min(startAtSec, this.score.durationSec));
      this.nextNoteIndex = this.findNoteIndexAt(this.scorePosSec);
    } else if (this.scorePosSec >= this.score.durationSec - 0.02) {
      this.scorePosSec = 0;
      this.nextNoteIndex = 0;
    } else {
      this.nextNoteIndex = this.findNoteIndexAt(this.scorePosSec);
    }

    this.isPlaying = true;
    this.lastTickRealSec = this.ctx.currentTime;

    if (this.timerId) clearInterval(this.timerId);
    this.scheduleWindow();
    this.timerId = setInterval(() => this.scheduleWindow(), 35);
  }

  public pause(): void {
    if (!this.isPlaying) return;
    if (this.ctx) {
      const now = this.ctx.currentTime;
      this.scorePosSec += (now - this.lastTickRealSec) * this.playbackRate;
    }
    this.isPlaying = false;
    if (this.timerId) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
    this.stopVoices();
  }

  public stop(): void {
    this.pause();
    this.scorePosSec = 0;
    this.nextNoteIndex = 0;
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  private findNoteIndexAt(posSec: number): number {
    let idx = 0;
    while (idx < this.score.notes.length && this.score.notes[idx].startSec < posSec - 0.01) {
      idx++;
    }
    return idx;
  }

  private scheduleWindow(): void {
    if (!this.isPlaying || !this.ctx) return;

    const now = this.ctx.currentTime;
    const elapsedReal = now - this.lastTickRealSec;
    this.scorePosSec += elapsedReal * this.playbackRate;
    this.lastTickRealSec = now;

    const lookaheadRealSec = 0.14;
    const lookaheadScoreSec = this.scorePosSec + lookaheadRealSec * this.playbackRate;

    while (
      this.nextNoteIndex < this.score.notes.length &&
      this.score.notes[this.nextNoteIndex].startSec <= lookaheadScoreSec
    ) {
      const note = this.score.notes[this.nextNoteIndex++];
      const offsetScoreSec = Math.max(0, note.startSec - this.scorePosSec);
      const startAudioTime = now + offsetScoreSec / this.playbackRate;
      const durAudioSec = Math.max(0.06, note.durationSec / this.playbackRate);
      this.triggerPianoVoice(note.note, note.velocity, startAudioTime, durAudioSec);
    }

    if (this.scorePosSec >= this.score.durationSec + 0.15) {
      this.stop();
      this.onEndCallback?.();
    }
  }

  private triggerPianoVoice(
    midiNote: number,
    velocity: number,
    startTime: number,
    duration: number
  ): void {
    if (!this.ctx) return;

    const freq = midiNoteToFrequency(midiNote);
    const velGain = Math.min(0.22, Math.max(0.04, (velocity / 127) * 0.2));

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, startTime);
    masterGain.gain.linearRampToValueAtTime(velGain, startTime + 0.012);
    masterGain.gain.exponentialRampToValueAtTime(
      Math.max(0.001, velGain * 0.55),
      startTime + Math.min(duration, 0.35)
    );
    masterGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration + 0.08);
    masterGain.connect(this.ctx.destination);

    // Warm fundamental (triangle) + soft harmonic (sine 2x)
    const osc1 = this.ctx.createOscillator();
    osc1.type = "triangle";
    osc1.frequency.setValueAtTime(freq, startTime);
    osc1.connect(masterGain);

    const harmonicGain = this.ctx.createGain();
    harmonicGain.gain.setValueAtTime(0.22, startTime);
    harmonicGain.connect(masterGain);

    const osc2 = this.ctx.createOscillator();
    osc2.type = "sine";
    osc2.frequency.setValueAtTime(freq * 2, startTime);
    osc2.connect(harmonicGain);

    const stopAt = startTime + duration + 0.1;
    this.activeOscs.add(osc1);
    this.activeOscs.add(osc2);

    osc1.onended = () => {
      this.activeOscs.delete(osc1);
      masterGain.disconnect();
    };
    osc2.onended = () => {
      this.activeOscs.delete(osc2);
      harmonicGain.disconnect();
    };

    osc1.start(startTime);
    osc2.start(startTime);
    osc1.stop(stopAt);
    osc2.stop(stopAt);
  }

  private stopVoices(): void {
    for (const osc of this.activeOscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // Already stopped
      }
    }
    this.activeOscs.clear();
  }
}
