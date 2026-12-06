// app/lib/present-sync-helpers.ts
// Pure, zero-dependency state machine, reducer, and BroadcastChannel protocol
// for Milestone H2: Local-First Multi-Screen Live Presenter.

import type {
  PortableServicePack,
  PresentationSlideFrame,
} from "./worship-presenter-helpers.ts";

export type PresentBackgroundKind = "still" | "gradient" | "motion";

export interface PresentBackgroundPreset {
  id: string;
  label: string;
  kind: PresentBackgroundKind;
  cssBackground: string;
  accentColor: string;
}

export const PRESENT_BACKGROUND_PRESETS: PresentBackgroundPreset[] = [
  {
    id: "midnight-obsidian",
    label: "Midnight Obsidian",
    kind: "still",
    cssBackground: "#09090b",
    accentColor: "#818cf8",
  },
  {
    id: "indigo-aurora",
    label: "Indigo Aurora",
    kind: "gradient",
    cssBackground: "linear-gradient(135deg, #0f172a 0%, #1e1b4b 52%, #312e81 100%)",
    accentColor: "#a5b4fc",
  },
  {
    id: "warm-sanctuary",
    label: "Warm Sanctuary",
    kind: "gradient",
    cssBackground: "linear-gradient(135deg, #1c1917 0%, #451a03 55%, #78350f 100%)",
    accentColor: "#fbbf24",
  },
  {
    id: "forest-slate",
    label: "Forest Slate",
    kind: "still",
    cssBackground: "linear-gradient(160deg, #022c22 0%, #0f172a 100%)",
    accentColor: "#34d399",
  },
  {
    id: "celestial-motion",
    label: "Celestial Motion",
    kind: "motion",
    cssBackground:
      "radial-gradient(circle at 25% 25%, #3730a3 0%, #0f172a 55%, #020617 100%)",
    accentColor: "#c4b5fd",
  },
  {
    id: "pure-black",
    label: "Pure Black",
    kind: "still",
    cssBackground: "#000000",
    accentColor: "#e4e4e7",
  },
];

export interface PresentPanicState {
  clearText: boolean;
  blackScreen: boolean;
  logoScreen: boolean;
}

export type EffectiveOutputMode = "black" | "logo" | "clear" | "live";

export interface ParentAlertBanner {
  id: string;
  message: string;
  code?: string;
  createdAt: string;
  expiresAt: string | null;
}

export interface PresentVideoTransportState {
  playing: boolean;
  muted: boolean;
  volume: number; // 0..1
  seekToSec: number | null;
  seekNonce: number;
}

export interface PresentCountdownState {
  active: boolean;
  running: boolean;
  label: string;
  mode: "duration" | "target";
  remainingSec: number;
  targetEpochMs: number | null;
  startedAtMs: number | null;
}

export interface PresentLoopState {
  enabled: boolean;
  intervalSec: number;
}

export interface PresentLiveState {
  tenantSlug: string;
  serviceId: string;
  serviceTitle: string;
  activeFrameIndex: number;
  activeQueueItemId: string | null;
  backgroundId: string;
  motionBackgroundUrl: string | null;
  panic: PresentPanicState;
  alert: ParentAlertBanner | null;
  stageNote: string;
  videoTransport: PresentVideoTransportState;
  countdown: PresentCountdownState;
  autoLoop: PresentLoopState;
  /** Live typo overrides keyed by frameId (propagated instantly via BroadcastChannel). */
  liveTextOverrides: Record<string, string[]>;
  /** Stage Monitor semitone transposition keyed by queueItemId (-11..+11). */
  transposeByQueueItem: Record<string, number>;
  updatedAt: number;
}

export type PresentSenderRole = "operator" | "live" | "stage" | "lower-third";

export type PresentChannelMessage =
  | {
      type: "STATE_SYNC";
      sender: PresentSenderRole;
      state: PresentLiveState;
    }
  | {
      type: "PACK_SYNC";
      sender: PresentSenderRole;
      pack: PortableServicePack;
    }
  | {
      type: "REQUEST_SYNC";
      sender: PresentSenderRole;
    };

export type PresentLiveAction =
  | {
      type: "HYDRATE_SERVICE";
      serviceId: string;
      serviceTitle: string;
      frames: PresentationSlideFrame[];
      nowMs?: number;
    }
  | { type: "NEXT_SLIDE"; frames: PresentationSlideFrame[]; nowMs?: number }
  | { type: "PREV_SLIDE"; frames: PresentationSlideFrame[]; nowMs?: number }
  | {
      type: "GO_TO_FRAME";
      frameIndex: number;
      frames: PresentationSlideFrame[];
      nowMs?: number;
    }
  | {
      type: "GO_TO_QUEUE_ITEM";
      queueItemId: string;
      frames: PresentationSlideFrame[];
      nowMs?: number;
    }
  | {
      type: "JUMP_TO_SECTION";
      sectionKey: string;
      frames: PresentationSlideFrame[];
      nowMs?: number;
    }
  | {
      type: "TOGGLE_PANIC";
      flag: keyof PresentPanicState;
      nowMs?: number;
    }
  | {
      type: "SET_PANIC";
      panic: Partial<PresentPanicState>;
      nowMs?: number;
    }
  | { type: "CLEAR_ALL_PANIC"; nowMs?: number }
  | { type: "SET_BACKGROUND"; backgroundId: string; nowMs?: number }
  | { type: "SET_MOTION_BACKGROUND"; url: string | null; nowMs?: number }
  | {
      type: "SET_ALERT";
      code?: string;
      message?: string;
      autoClearSeconds?: number | null;
      nowMs?: number;
    }
  | { type: "DISMISS_ALERT"; nowMs?: number }
  | { type: "SET_STAGE_NOTE"; note: string; nowMs?: number }
  | { type: "VIDEO_PLAY"; nowMs?: number }
  | { type: "VIDEO_PAUSE"; nowMs?: number }
  | { type: "VIDEO_SEEK"; seconds: number; nowMs?: number }
  | { type: "VIDEO_SET_MUTE"; muted: boolean; nowMs?: number }
  | { type: "VIDEO_SET_VOLUME"; volume: number; nowMs?: number }
  | {
      type: "START_COUNTDOWN_DURATION";
      durationSec: number;
      label?: string;
      nowMs?: number;
    }
  | {
      type: "START_COUNTDOWN_TARGET";
      targetEpochMs: number;
      label?: string;
      nowMs?: number;
    }
  | { type: "PAUSE_COUNTDOWN"; nowMs?: number }
  | { type: "RESUME_COUNTDOWN"; nowMs?: number }
  | { type: "RESET_COUNTDOWN"; durationSec?: number; nowMs?: number }
  | { type: "HIDE_COUNTDOWN"; nowMs?: number }
  | { type: "SET_AUTO_LOOP"; enabled: boolean; intervalSec?: number; nowMs?: number }
  | {
      type: "PATCH_LIVE_FRAME_LINES";
      frameId: string;
      lines: string[];
      nowMs?: number;
    }
  | { type: "CLEAR_LIVE_FRAME_OVERRIDE"; frameId: string; nowMs?: number }
  | {
      type: "SET_SONG_TRANSPOSE";
      queueItemId: string;
      delta?: number;
      semitones?: number;
      reset?: boolean;
      nowMs?: number;
    }
  | { type: "APPLY_REMOTE_STATE"; state: PresentLiveState };

export const DEFAULT_PANIC_STATE: PresentPanicState = {
  clearText: false,
  blackScreen: false,
  logoScreen: false,
};

export const DEFAULT_VIDEO_TRANSPORT_STATE: PresentVideoTransportState = {
  playing: false,
  muted: false,
  volume: 1,
  seekToSec: null,
  seekNonce: 0,
};

export const DEFAULT_COUNTDOWN_STATE: PresentCountdownState = {
  active: false,
  running: false,
  label: "Service Begins In",
  mode: "duration",
  remainingSec: 300,
  targetEpochMs: null,
  startedAtMs: null,
};

export const DEFAULT_LOOP_STATE: PresentLoopState = {
  enabled: false,
  intervalSec: 8,
};

// ---------------------------------------------------------------------------
// Channel & Background Helpers
// ---------------------------------------------------------------------------

export function getPresentChannelName(tenantSlug: string, serviceId: string): string {
  const cleanTenant = tenantSlug.trim().toLowerCase() || "default";
  const cleanService = serviceId.trim() || "default";
  return `staged-present:${cleanTenant}:${cleanService}`;
}

export function getBackgroundPresetById(id: string): PresentBackgroundPreset {
  return (
    PRESENT_BACKGROUND_PRESETS.find((preset) => preset.id === id) ||
    PRESENT_BACKGROUND_PRESETS[0]
  );
}

/**
 * Resolves the active output mode using strict panic-state precedence:
 * blackScreen > logoScreen > clearText > live.
 */
export function resolveEffectiveOutputMode(
  panic: PresentPanicState
): EffectiveOutputMode {
  if (panic.blackScreen) return "black";
  if (panic.logoScreen) return "logo";
  if (panic.clearText) return "clear";
  return "live";
}

// ---------------------------------------------------------------------------
// Nursery / Parent Alert Helpers
// ---------------------------------------------------------------------------

export function formatParentAlertMessage(input: {
  code?: string;
  message?: string;
}): string {
  const rawCode = (input.code || "").trim().replace(/^#/, "");
  const rawMsg = (input.message || "").trim();

  if (rawCode && rawMsg) {
    return `Parent #${rawCode} — ${rawMsg}`;
  }
  if (rawCode) {
    return `Parent #${rawCode} — please check the nursery`;
  }
  return rawMsg;
}

export function isParentAlertActive(
  alert: ParentAlertBanner | null,
  nowMs: number = Date.now()
): boolean {
  if (!alert || !alert.message.trim()) return false;
  if (!alert.expiresAt) return true;
  const expiresMs = Date.parse(alert.expiresAt);
  if (!Number.isFinite(expiresMs)) return true;
  return nowMs < expiresMs;
}

// ---------------------------------------------------------------------------
// Spontaneous Section Jumping Helpers
// ---------------------------------------------------------------------------

const SECTION_SHORTCUT_ALIASES: Record<string, RegExp> = {
  V1: /^verse\s*1\b/i,
  V2: /^verse\s*2\b/i,
  V3: /^verse\s*3\b/i,
  V4: /^verse\s*4\b/i,
  C: /^chorus\b/i,
  PC: /^pre[-\s]?chorus\b/i,
  B: /^bridge\b/i,
  T: /^tag\b/i,
  I: /^intro\b/i,
  O: /^outro\b|^ending\b/i,
};

export function getSectionShortCode(blockLabel: string | undefined): string {
  const label = (blockLabel || "").trim();
  if (!label) return "";
  for (const [code, regex] of Object.entries(SECTION_SHORTCUT_ALIASES)) {
    if (regex.test(label)) return code;
  }
  return label.slice(0, 4).toUpperCase();
}

export function findFrameIndexForSectionJump(
  frames: PresentationSlideFrame[],
  activeQueueItemId: string | null,
  sectionKey: string
): number {
  const normalizedKey = sectionKey.trim().toUpperCase();
  if (!normalizedKey || frames.length === 0) return -1;

  const matcher =
    SECTION_SHORTCUT_ALIASES[normalizedKey] ||
    new RegExp(`^${sectionKey.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");

  // Prefer matching within the currently active song/queue item first
  if (activeQueueItemId) {
    const inActive = frames.findIndex(
      (f) =>
        f.queueItemId === activeQueueItemId &&
        Boolean(f.blockLabel && matcher.test(f.blockLabel))
    );
    if (inActive >= 0) return inActive;
  }

  // Fallback: match across all frames in the service
  return frames.findIndex((f) => Boolean(f.blockLabel && matcher.test(f.blockLabel)));
}

export interface SpontaneousSectionButton {
  code: string;
  label: string;
  frameIndex: number;
}

/**
 * Extracts unique jumpable section buttons (e.g. V1, C, V2, B, T) for the
 * currently active queue item so an operator can spontaneously repeat a Chorus
 * or jump to a Bridge mid-song.
 */
export function getJumpableSectionsForQueueItem(
  frames: PresentationSlideFrame[],
  queueItemId: string | null
): SpontaneousSectionButton[] {
  if (!queueItemId) return [];
  const seen = new Set<string>();
  const buttons: SpontaneousSectionButton[] = [];

  frames.forEach((frame, index) => {
    if (frame.queueItemId !== queueItemId || !frame.blockLabel) return;
    // Strip slide chunk suffixes like "Verse 1 (1/2)"
    const baseLabel = frame.blockLabel.replace(/\s*\(\d+\/\d+\)$/, "").trim();
    const dedupeKey = baseLabel.toLowerCase();
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    buttons.push({
      code: getSectionShortCode(baseLabel),
      label: baseLabel,
      frameIndex: index,
    });
  });

  return buttons;
}

// ---------------------------------------------------------------------------
// Milestone H4: Countdown, Auto-Loop, Live Override & Transpose Helpers
// ---------------------------------------------------------------------------

export function computeCountdownRemainingSec(
  countdown: PresentCountdownState,
  nowMs: number = Date.now()
): number {
  if (!countdown.active) return 0;
  if (countdown.mode === "target" && countdown.targetEpochMs !== null) {
    if (!countdown.running) {
      return Math.max(0, Math.ceil(countdown.remainingSec));
    }
    return Math.max(0, Math.ceil((countdown.targetEpochMs - nowMs) / 1000));
  }
  if (!countdown.running || countdown.startedAtMs === null) {
    return Math.max(0, Math.ceil(countdown.remainingSec));
  }
  const elapsedSec = Math.max(0, (nowMs - countdown.startedAtMs) / 1000);
  return Math.max(0, Math.ceil(countdown.remainingSec - elapsedSec));
}

export function formatCountdownClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Parses a clock string like "10:30 AM", "10:30", or "18:45" into an epoch
 * timestamp for today (or tomorrow if that time has already passed).
 */
export function parseTargetClockTimeToEpochMs(
  timeStr: string,
  nowMs: number = Date.now()
): number | null {
  const match = timeStr
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;

  let hours = Number.parseInt(match[1], 10);
  const minutes = Number.parseInt(match[2], 10);
  const meridiem = match[3]?.toUpperCase();

  if (minutes < 0 || minutes > 59) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === "PM" && hours !== 12) hours += 12;
    if (meridiem === "AM" && hours === 12) hours = 0;
  } else if (hours < 0 || hours > 23) {
    return null;
  }

  const target = new Date(nowMs);
  target.setHours(hours, minutes, 0, 0);
  if (target.getTime() <= nowMs) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

/**
 * Computes the next frame index when Auto-Advance Loop is active for
 * `announcement` or `slide_deck` items, wrapping cleanly back to the first
 * frame of that loopable block. Returns -1 if the active frame is not loopable.
 */
export function getNextAutoAdvanceFrameIndex(
  frames: PresentationSlideFrame[],
  activeFrameIndex: number
): number {
  const current = frames[activeFrameIndex];
  if (!current || (current.kind !== "announcement" && current.kind !== "slide_deck")) {
    return -1;
  }

  // Collect contiguous loopable frames (either same slide_deck or consecutive announcements/slide_decks)
  let start = activeFrameIndex;
  while (
    start > 0 &&
    (frames[start - 1].kind === "announcement" || frames[start - 1].kind === "slide_deck")
  ) {
    start -= 1;
  }
  let end = activeFrameIndex;
  while (
    end < frames.length - 1 &&
    (frames[end + 1].kind === "announcement" || frames[end + 1].kind === "slide_deck")
  ) {
    end += 1;
  }

  if (start === end) return start;
  return activeFrameIndex >= end ? start : activeFrameIndex + 1;
}

export function resolveLiveFrameLines(
  frame: PresentationSlideFrame | null,
  overrides: Record<string, string[]> | undefined
): string[] {
  if (!frame) return [];
  const patched = overrides?.[frame.frameId];
  return patched ? patched : frame.lines;
}

export function getEffectiveTransposeSemitones(
  state: PresentLiveState,
  queueItemId?: string | null
): number {
  const id = queueItemId ?? state.activeQueueItemId;
  if (!id) return 0;
  return state.transposeByQueueItem?.[id] ?? 0;
}

// ---------------------------------------------------------------------------
// State Factory & Pure Reducer
// ---------------------------------------------------------------------------

export function createInitialPresentLiveState(params: {
  tenantSlug: string;
  serviceId?: string;
  serviceTitle?: string;
  frames?: PresentationSlideFrame[];
  backgroundId?: string;
  nowMs?: number;
}): PresentLiveState {
  const firstFrame = params.frames?.[0] ?? null;
  return {
    tenantSlug: params.tenantSlug.trim().toLowerCase(),
    serviceId: params.serviceId || "",
    serviceTitle: params.serviceTitle || "",
    activeFrameIndex: 0,
    activeQueueItemId: firstFrame?.queueItemId ?? null,
    backgroundId: params.backgroundId || PRESENT_BACKGROUND_PRESETS[0].id,
    motionBackgroundUrl: null,
    panic: { ...DEFAULT_PANIC_STATE },
    alert: null,
    stageNote: "",
    videoTransport: { ...DEFAULT_VIDEO_TRANSPORT_STATE },
    countdown: { ...DEFAULT_COUNTDOWN_STATE },
    autoLoop: { ...DEFAULT_LOOP_STATE },
    liveTextOverrides: {},
    transposeByQueueItem: {},
    updatedAt: params.nowMs ?? Date.now(),
  };
}

function clampFrameIndex(index: number, total: number): number {
  if (total <= 0) return 0;
  return Math.max(0, Math.min(total - 1, index));
}

export function presentLiveReducer(
  state: PresentLiveState,
  action: PresentLiveAction
): PresentLiveState {
  const ts = "nowMs" in action && typeof action.nowMs === "number" ? action.nowMs : Date.now();

  switch (action.type) {
    case "HYDRATE_SERVICE": {
      const sameService = state.serviceId === action.serviceId;
      const nextIndex = sameService
        ? clampFrameIndex(state.activeFrameIndex, action.frames.length)
        : 0;
      return {
        ...state,
        serviceId: action.serviceId,
        serviceTitle: action.serviceTitle,
        activeFrameIndex: nextIndex,
        activeQueueItemId: action.frames[nextIndex]?.queueItemId ?? null,
        updatedAt: ts,
      };
    }

    case "NEXT_SLIDE": {
      if (action.frames.length === 0) return state;
      const nextIndex = clampFrameIndex(state.activeFrameIndex + 1, action.frames.length);
      return {
        ...state,
        activeFrameIndex: nextIndex,
        activeQueueItemId: action.frames[nextIndex]?.queueItemId ?? state.activeQueueItemId,
        updatedAt: ts,
      };
    }

    case "PREV_SLIDE": {
      if (action.frames.length === 0) return state;
      const nextIndex = clampFrameIndex(state.activeFrameIndex - 1, action.frames.length);
      return {
        ...state,
        activeFrameIndex: nextIndex,
        activeQueueItemId: action.frames[nextIndex]?.queueItemId ?? state.activeQueueItemId,
        updatedAt: ts,
      };
    }

    case "GO_TO_FRAME": {
      if (action.frames.length === 0) return state;
      const nextIndex = clampFrameIndex(action.frameIndex, action.frames.length);
      return {
        ...state,
        activeFrameIndex: nextIndex,
        activeQueueItemId: action.frames[nextIndex]?.queueItemId ?? state.activeQueueItemId,
        updatedAt: ts,
      };
    }

    case "GO_TO_QUEUE_ITEM": {
      const idx = action.frames.findIndex((f) => f.queueItemId === action.queueItemId);
      if (idx < 0) return state;
      return {
        ...state,
        activeFrameIndex: idx,
        activeQueueItemId: action.queueItemId,
        updatedAt: ts,
      };
    }

    case "JUMP_TO_SECTION": {
      const idx = findFrameIndexForSectionJump(
        action.frames,
        state.activeQueueItemId,
        action.sectionKey
      );
      if (idx < 0) return state;
      return {
        ...state,
        activeFrameIndex: idx,
        activeQueueItemId: action.frames[idx]?.queueItemId ?? state.activeQueueItemId,
        updatedAt: ts,
      };
    }

    case "TOGGLE_PANIC": {
      return {
        ...state,
        panic: {
          ...state.panic,
          [action.flag]: !state.panic[action.flag],
        },
        updatedAt: ts,
      };
    }

    case "SET_PANIC": {
      return {
        ...state,
        panic: {
          ...state.panic,
          ...action.panic,
        },
        updatedAt: ts,
      };
    }

    case "CLEAR_ALL_PANIC": {
      return {
        ...state,
        panic: { ...DEFAULT_PANIC_STATE },
        updatedAt: ts,
      };
    }

    case "SET_BACKGROUND": {
      const preset = getBackgroundPresetById(action.backgroundId);
      return {
        ...state,
        backgroundId: preset.id,
        updatedAt: ts,
      };
    }

    case "SET_ALERT": {
      const formatted = formatParentAlertMessage({
        code: action.code,
        message: action.message,
      });
      if (!formatted) return state;
      const autoClearMs =
        typeof action.autoClearSeconds === "number" && action.autoClearSeconds > 0
          ? ts + action.autoClearSeconds * 1000
          : null;
      return {
        ...state,
        alert: {
          id: `alert_${ts.toString(36)}`,
          message: formatted,
          ...(action.code?.trim() ? { code: action.code.trim().replace(/^#/, "") } : {}),
          createdAt: new Date(ts).toISOString(),
          expiresAt: autoClearMs ? new Date(autoClearMs).toISOString() : null,
        },
        updatedAt: ts,
      };
    }

    case "DISMISS_ALERT": {
      return {
        ...state,
        alert: null,
        updatedAt: ts,
      };
    }

    case "SET_STAGE_NOTE": {
      return {
        ...state,
        stageNote: action.note.slice(0, 300),
        updatedAt: ts,
      };
    }

    case "SET_MOTION_BACKGROUND": {
      const cleanUrl = action.url && action.url.trim() ? action.url.trim() : null;
      return {
        ...state,
        motionBackgroundUrl: cleanUrl,
        updatedAt: ts,
      };
    }

    case "VIDEO_PLAY": {
      return {
        ...state,
        videoTransport: {
          ...state.videoTransport,
          playing: true,
        },
        updatedAt: ts,
      };
    }

    case "VIDEO_PAUSE": {
      return {
        ...state,
        videoTransport: {
          ...state.videoTransport,
          playing: false,
        },
        updatedAt: ts,
      };
    }

    case "VIDEO_SEEK": {
      return {
        ...state,
        videoTransport: {
          ...state.videoTransport,
          seekToSec: Math.max(0, action.seconds),
          seekNonce: state.videoTransport.seekNonce + 1,
        },
        updatedAt: ts,
      };
    }

    case "VIDEO_SET_MUTE": {
      return {
        ...state,
        videoTransport: {
          ...state.videoTransport,
          muted: action.muted,
        },
        updatedAt: ts,
      };
    }

    case "VIDEO_SET_VOLUME": {
      const clamped = Number.isFinite(action.volume)
        ? Math.max(0, Math.min(1, action.volume))
        : 1;
      return {
        ...state,
        videoTransport: {
          ...state.videoTransport,
          volume: clamped,
        },
        updatedAt: ts,
      };
    }

    case "START_COUNTDOWN_DURATION": {
      const sec = Math.max(1, Math.round(action.durationSec));
      return {
        ...state,
        countdown: {
          active: true,
          running: true,
          label: (action.label ?? state.countdown.label).trim() || "Service Begins In",
          mode: "duration",
          remainingSec: sec,
          targetEpochMs: null,
          startedAtMs: ts,
        },
        updatedAt: ts,
      };
    }

    case "START_COUNTDOWN_TARGET": {
      const remaining = Math.max(0, Math.ceil((action.targetEpochMs - ts) / 1000));
      return {
        ...state,
        countdown: {
          active: true,
          running: true,
          label: (action.label ?? state.countdown.label).trim() || "Service Begins In",
          mode: "target",
          remainingSec: remaining,
          targetEpochMs: action.targetEpochMs,
          startedAtMs: ts,
        },
        updatedAt: ts,
      };
    }

    case "PAUSE_COUNTDOWN": {
      if (!state.countdown.active || !state.countdown.running) return state;
      const remaining = computeCountdownRemainingSec(state.countdown, ts);
      return {
        ...state,
        countdown: {
          ...state.countdown,
          running: false,
          remainingSec: remaining,
          startedAtMs: null,
        },
        updatedAt: ts,
      };
    }

    case "RESUME_COUNTDOWN": {
      if (!state.countdown.active || state.countdown.running) return state;
      return {
        ...state,
        countdown: {
          ...state.countdown,
          running: true,
          startedAtMs: ts,
          ...(state.countdown.mode === "target"
            ? { targetEpochMs: ts + state.countdown.remainingSec * 1000 }
            : {}),
        },
        updatedAt: ts,
      };
    }

    case "RESET_COUNTDOWN": {
      const sec =
        typeof action.durationSec === "number" && action.durationSec > 0
          ? Math.round(action.durationSec)
          : state.countdown.remainingSec || 300;
      return {
        ...state,
        countdown: {
          ...state.countdown,
          active: true,
          running: false,
          mode: "duration",
          remainingSec: sec,
          targetEpochMs: null,
          startedAtMs: null,
        },
        updatedAt: ts,
      };
    }

    case "HIDE_COUNTDOWN": {
      return {
        ...state,
        countdown: {
          ...state.countdown,
          active: false,
          running: false,
          startedAtMs: null,
        },
        updatedAt: ts,
      };
    }

    case "SET_AUTO_LOOP": {
      const interval =
        typeof action.intervalSec === "number" && action.intervalSec >= 2
          ? Math.round(action.intervalSec)
          : state.autoLoop.intervalSec;
      return {
        ...state,
        autoLoop: {
          enabled: action.enabled,
          intervalSec: interval,
        },
        updatedAt: ts,
      };
    }

    case "PATCH_LIVE_FRAME_LINES": {
      const cleanLines = action.lines.map((l) => l.trimEnd());
      return {
        ...state,
        liveTextOverrides: {
          ...state.liveTextOverrides,
          [action.frameId]: cleanLines,
        },
        updatedAt: ts,
      };
    }

    case "CLEAR_LIVE_FRAME_OVERRIDE": {
      const next = { ...state.liveTextOverrides };
      delete next[action.frameId];
      return {
        ...state,
        liveTextOverrides: next,
        updatedAt: ts,
      };
    }

    case "SET_SONG_TRANSPOSE": {
      const current = state.transposeByQueueItem[action.queueItemId] ?? 0;
      let nextVal = current;
      if (action.reset) {
        nextVal = 0;
      } else if (typeof action.semitones === "number") {
        nextVal = Math.max(-11, Math.min(11, Math.round(action.semitones)));
      } else if (typeof action.delta === "number") {
        const raw = current + Math.round(action.delta);
        nextVal = ((raw % 12) + 12) % 12;
        if (nextVal > 6) nextVal -= 12;
      }
      return {
        ...state,
        transposeByQueueItem: {
          ...state.transposeByQueueItem,
          [action.queueItemId]: nextVal,
        },
        updatedAt: ts,
      };
    }

    case "APPLY_REMOTE_STATE": {
      if (action.state.updatedAt < state.updatedAt) {
        return state;
      }
      return {
        ...action.state,
        motionBackgroundUrl: action.state.motionBackgroundUrl ?? null,
        panic: {
          clearText: Boolean(action.state.panic?.clearText),
          blackScreen: Boolean(action.state.panic?.blackScreen),
          logoScreen: Boolean(action.state.panic?.logoScreen),
        },
        videoTransport: {
          ...DEFAULT_VIDEO_TRANSPORT_STATE,
          ...(action.state.videoTransport || {}),
        },
        countdown: {
          ...DEFAULT_COUNTDOWN_STATE,
          ...(action.state.countdown || {}),
        },
        autoLoop: {
          ...DEFAULT_LOOP_STATE,
          ...(action.state.autoLoop || {}),
        },
        liveTextOverrides: action.state.liveTextOverrides || {},
        transposeByQueueItem: action.state.transposeByQueueItem || {},
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Keyboard Shortcut Mapper for Operator Console
// ---------------------------------------------------------------------------

export type OperatorKeyboardIntent =
  | { type: "next" }
  | { type: "prev" }
  | { type: "toggle_panic"; flag: keyof PresentPanicState }
  | { type: "jump_section"; sectionKey: string };

export function mapOperatorKeyToIntent(
  key: string,
  modifiers?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }
): OperatorKeyboardIntent | null {
  if (modifiers?.ctrlKey || modifiers?.metaKey || modifiers?.altKey) {
    return null;
  }

  if (key === "ArrowRight" || key === "ArrowDown" || key === " " || key === "Spacebar") {
    return { type: "next" };
  }
  if (key === "ArrowLeft" || key === "ArrowUp") {
    return { type: "prev" };
  }

  // Shift + letter jumps directly to song sections (Shift+C = Chorus, Shift+B = Bridge, Shift+T = Tag, Shift+P = Pre-Chorus)
  if (modifiers?.shiftKey) {
    const upper = key.toUpperCase();
    if (upper === "C") return { type: "jump_section", sectionKey: "C" };
    if (upper === "B") return { type: "jump_section", sectionKey: "B" };
    if (upper === "T") return { type: "jump_section", sectionKey: "T" };
    if (upper === "P") return { type: "jump_section", sectionKey: "PC" };
    return null;
  }

  // Number keys 1-4 jump directly to Verse 1-4
  if (key === "1") return { type: "jump_section", sectionKey: "V1" };
  if (key === "2") return { type: "jump_section", sectionKey: "V2" };
  if (key === "3") return { type: "jump_section", sectionKey: "V3" };
  if (key === "4") return { type: "jump_section", sectionKey: "V4" };

  // Bare panic hotkeys: C = clear text, B = black screen, L = logo screen, T = tag
  const lower = key.toLowerCase();
  if (lower === "c") return { type: "toggle_panic", flag: "clearText" };
  if (lower === "b") return { type: "toggle_panic", flag: "blackScreen" };
  if (lower === "l") return { type: "toggle_panic", flag: "logoScreen" };
  if (lower === "t") return { type: "jump_section", sectionKey: "T" };

  return null;
}
