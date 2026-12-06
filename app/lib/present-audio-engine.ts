// app/lib/present-audio-engine.ts
// Lightweight Web Audio API cue player (pre-decoded AudioBuffers for ~5-15ms
// trigger latency, smooth fade-in / fade-out, stop-all, and master volume)
// plus pure unit-testable cue state reducer for Milestone H3.

export type AudioCueStatus =
  | "idle"
  | "decoding"
  | "ready"
  | "playing"
  | "fading_out"
  | "error";

export interface AudioCueTrack {
  id: string;
  label: string;
  url: string;
  loop?: boolean;
  volume: number; // 0..1
  fadeInMs: number;
  fadeOutMs: number;
  status: AudioCueStatus;
  durationSec?: number;
  error?: string;
}

export interface AudioCueDeckState {
  masterVolume: number; // 0..1
  cues: AudioCueTrack[];
}

export type AudioCueAction =
  | { type: "ADD_CUE"; cue: Omit<AudioCueTrack, "status"> & { status?: AudioCueStatus } }
  | { type: "REMOVE_CUE"; cueId: string }
  | { type: "SET_STATUS"; cueId: string; status: AudioCueStatus; durationSec?: number; error?: string }
  | { type: "SET_CUE_VOLUME"; cueId: string; volume: number }
  | { type: "SET_MASTER_VOLUME"; volume: number }
  | { type: "STOP_ALL" };

export function clampUnitVolume(v: number): number {
  if (!Number.isFinite(v)) return 1;
  return Math.max(0, Math.min(1, v));
}

export function createInitialAudioCueDeckState(): AudioCueDeckState {
  return {
    masterVolume: 0.85,
    cues: [],
  };
}

export function audioCueReducer(
  state: AudioCueDeckState,
  action: AudioCueAction
): AudioCueDeckState {
  switch (action.type) {
    case "ADD_CUE": {
      const nextCue: AudioCueTrack = {
        ...action.cue,
        volume: clampUnitVolume(action.cue.volume),
        fadeInMs: Math.max(0, Math.round(action.cue.fadeInMs)),
        fadeOutMs: Math.max(0, Math.round(action.cue.fadeOutMs)),
        status: action.cue.status ?? "idle",
      };
      const exists = state.cues.some((c) => c.id === nextCue.id);
      return {
        ...state,
        cues: exists
          ? state.cues.map((c) => (c.id === nextCue.id ? nextCue : c))
          : [...state.cues, nextCue],
      };
    }

    case "REMOVE_CUE":
      return {
        ...state,
        cues: state.cues.filter((c) => c.id !== action.cueId),
      };

    case "SET_STATUS":
      return {
        ...state,
        cues: state.cues.map((c) =>
          c.id === action.cueId
            ? {
                ...c,
                status: action.status,
                ...(typeof action.durationSec === "number" ? { durationSec: action.durationSec } : {}),
                ...(action.error !== undefined ? { error: action.error } : { error: undefined }),
              }
            : c
        ),
      };

    case "SET_CUE_VOLUME":
      return {
        ...state,
        cues: state.cues.map((c) =>
          c.id === action.cueId ? { ...c, volume: clampUnitVolume(action.volume) } : c
        ),
      };

    case "SET_MASTER_VOLUME":
      return {
        ...state,
        masterVolume: clampUnitVolume(action.volume),
      };

    case "STOP_ALL":
      return {
        ...state,
        cues: state.cues.map((c) =>
          c.status === "playing" || c.status === "fading_out"
            ? { ...c, status: "ready" }
            : c
        ),
      };
  }
}

// ---------------------------------------------------------------------------
// Browser Web Audio API Engine (Pre-Decoded AudioBuffer Playback)
// ---------------------------------------------------------------------------

interface ActiveVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
  stopTimer?: number;
}

export class PresentAudioCueEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private buffers = new Map<string, AudioBuffer>();
  private activeVoices = new Map<string, ActiveVoice>();
  private masterVolume = 0.85;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.masterVolume, this.ctx.currentTime);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public isDecoded(cueId: string): boolean {
    return this.buffers.has(cueId);
  }

  /**
   * Fetches and pre-decodes an audio cue into an AudioBuffer so subsequent
   * playCue() triggers fire in ~5-15ms with zero <audio> element startup lag.
   */
  public async preloadCue(
    cueId: string,
    url: string
  ): Promise<{ ok: true; durationSec: number } | { ok: false; error: string }> {
    const ctx = this.ensureContext();
    if (!ctx) return { ok: false, error: "Web Audio API unavailable in this browser." };

    try {
      const response = await fetch(url);
      if (!response.ok) {
        return { ok: false, error: `Failed to fetch audio (${response.status}).` };
      }
      const arrayBuffer = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      this.buffers.set(cueId, decoded);
      return { ok: true, durationSec: decoded.duration };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : "Audio decode failed.",
      };
    }
  }

  public playCue(
    cueId: string,
    options?: {
      volume?: number;
      fadeInMs?: number;
      loop?: boolean;
      onEnded?: () => void;
    }
  ): boolean {
    const ctx = this.ensureContext();
    const buffer = this.buffers.get(cueId);
    if (!ctx || !this.masterGain || !buffer) return false;

    // Stop any existing voice for this cue cleanly
    this.stopCue(cueId, 0);

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = Boolean(options?.loop);

    const gain = ctx.createGain();
    const targetVolume = clampUnitVolume(options?.volume ?? 1);
    const fadeInSec = Math.max(0, (options?.fadeInMs ?? 0) / 1000);
    const now = ctx.currentTime;

    if (fadeInSec > 0) {
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(targetVolume, now + fadeInSec);
    } else {
      gain.gain.setValueAtTime(targetVolume, now);
    }

    source.connect(gain);
    gain.connect(this.masterGain);

    source.onended = () => {
      const active = this.activeVoices.get(cueId);
      if (active?.source === source) {
        this.activeVoices.delete(cueId);
      }
      options?.onEnded?.();
    };

    source.start(now);
    this.activeVoices.set(cueId, { source, gain });
    return true;
  }

  public stopCue(cueId: string, fadeOutMs = 0): void {
    const active = this.activeVoices.get(cueId);
    if (!active || !this.ctx) return;

    if (active.stopTimer) {
      window.clearTimeout(active.stopTimer);
    }

    const now = this.ctx.currentTime;
    const fadeSec = Math.max(0, fadeOutMs / 1000);

    if (fadeSec > 0) {
      active.gain.gain.cancelScheduledValues(now);
      active.gain.gain.setValueAtTime(active.gain.gain.value, now);
      active.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      active.stopTimer = window.setTimeout(() => {
        try {
          active.source.stop();
        } catch {
          // Already stopped.
        }
        this.activeVoices.delete(cueId);
      }, fadeOutMs + 25);
    } else {
      try {
        active.source.stop();
      } catch {
        // Already stopped.
      }
      this.activeVoices.delete(cueId);
    }
  }

  public stopAll(fadeOutMs = 250): void {
    for (const cueId of Array.from(this.activeVoices.keys())) {
      this.stopCue(cueId, fadeOutMs);
    }
  }

  public setMasterVolume(volume: number): void {
    this.masterVolume = clampUnitVolume(volume);
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.02);
    }
  }

  public dispose(): void {
    this.stopAll(0);
    this.buffers.clear();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
