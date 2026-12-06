import type {
  ScriptElement,
  ScriptScene,
} from "../../src/types/script.ts";
import {
  flattenScriptTimeline,
  getTimelineEntryKey,
  isCharacterPerformanceElement,
  isElementForCharacter,
  isFrontMatterElement,
  isSpeakableScriptElement,
} from "./script-rehearsal.ts";

export type ColdReadRole = "cue" | "actor" | "stage_direction";

export type ColdReadScopeMode = "full_scene" | "cue_only";

export type ColdReadAdvanceMode = "auto_timer" | "manual";

export type ColdReadPlaybackStatus =
  | "idle"
  | "speaking_cue"
  | "waiting_for_actor"
  | "paused"
  | "completed";

export interface ColdReadVoiceDescriptor {
  readonly voiceURI: string;
  readonly name: string;
  readonly lang: string;
  readonly default?: boolean;
  readonly localService?: boolean;
}

export interface ColdReadQueueItem {
  queueIndex: number;
  timelineIndex: number;
  timelineKey: string;
  sceneId: string;
  sceneTitle: string;
  act: number;
  sceneNumber: number;
  elementId: string;
  element: ScriptElement;
  role: ColdReadRole;
  primaryCharacterId: string | null;
  characterIds: string[];
  isUnison: boolean;
  speechText: string;
  wordCount: number;
  estimatedPauseMs: number;
}

export interface ColdReadPauseEstimateOptions {
  pacingMultiplier?: number;
  wordsPerMinute?: number;
  baseBufferMs?: number;
  minPauseMs?: number;
  maxPauseMs?: number;
}

export interface ColdReadBuildQueueOptions {
  selectedCharacterId: string;
  scopeMode?: ColdReadScopeMode;
  includeStageDirections?: boolean;
  includeFrontMatter?: boolean;
  pacingMultiplier?: number;
  wordsPerMinute?: number;
  baseBufferMs?: number;
  minPauseMs?: number;
  maxPauseMs?: number;
}

export interface ColdReadSessionState {
  enabled: boolean;
  status: ColdReadPlaybackStatus;
  currentQueueIndex: number;
  scopeMode: ColdReadScopeMode;
  advanceMode: ColdReadAdvanceMode;
  includeStageDirections: boolean;
  speechRate: number;
  pacingMultiplier: number;
  actorRemainingMs: number;
  actorTotalMs: number;
  completedTurns: number;
}

export const COLDREAD_SPEECH_RATE_PRESETS = [
  0.75, 0.9, 1.0, 1.15, 1.25, 1.5,
] as const;

export const COLDREAD_PACING_PRESETS: ReadonlyArray<{
  value: number;
  label: string;
}> = [
  { value: 0.75, label: "Brisk (0.75x)" },
  { value: 1.0, label: "Natural (1.0x)" },
  { value: 1.25, label: "Deliberate (1.25x)" },
  { value: 1.5, label: "Study (1.5x)" },
];

export const DEFAULT_COLDREAD_WPM = 150;
export const DEFAULT_COLDREAD_BASE_BUFFER_MS = 900;
export const DEFAULT_COLDREAD_MIN_PAUSE_MS = 1500;
export const DEFAULT_COLDREAD_MAX_PAUSE_MS = 30000;
export const DEFAULT_COLDREAD_SPEECH_RATE = 1.0;
export const DEFAULT_COLDREAD_PACING_MULTIPLIER = 1.0;

const MIN_SPEECH_RATE = 0.5;
const MAX_SPEECH_RATE = 2.0;
const MIN_PACING_MULTIPLIER = 0.5;
const MAX_PACING_MULTIPLIER = 2.5;
const WORD_CHAR_REGEX = /[\p{L}\p{N}]/u;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function clampSpeechRate(rate: number): number {
  if (!Number.isFinite(rate)) return DEFAULT_COLDREAD_SPEECH_RATE;
  return Math.round(clamp(rate, MIN_SPEECH_RATE, MAX_SPEECH_RATE) * 100) / 100;
}

export function clampPacingMultiplier(multiplier: number): number {
  if (!Number.isFinite(multiplier)) return DEFAULT_COLDREAD_PACING_MULTIPLIER;
  return (
    Math.round(
      clamp(multiplier, MIN_PACING_MULTIPLIER, MAX_PACING_MULTIPLIER) * 100
    ) / 100
  );
}

/**
 * Cleans script element text for natural TTS delivery in scene-partner mode
 * (strips decorative music notes and excess whitespace).
 */
export function getColdReadSpeechText(element: ScriptElement): string {
  if (!isSpeakableScriptElement(element)) return "";

  const cleaned = element.text
    .trim()
    .replace(/^[♪♫]+\s*/, "")
    .replace(/\s+/g, " ")
    .trim();

  return cleaned;
}

/**
 * Counts spoken words in a script line, ignoring pure punctuation or decorative
 * music symbols.
 */
export function countSpokenWords(text: string): number {
  if (typeof text !== "string") return 0;

  const normalized = text
    .trim()
    .replace(/^[♪♫]+\s*/, "")
    .trim();

  if (!normalized) return 0;

  let count = 0;
  for (const token of normalized.split(/\s+/)) {
    if (WORD_CHAR_REGEX.test(token)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Estimates a realistic pause duration (in ms) for an actor to speak their own
 * line aloud, based on word count, speaking pace (WPM), a reaction/breath buffer,
 * and a user-configurable pacing multiplier.
 */
export function estimateActorPauseMs(
  text: string,
  options: ColdReadPauseEstimateOptions = {}
): number {
  const wpm =
    typeof options.wordsPerMinute === "number" &&
    Number.isFinite(options.wordsPerMinute) &&
    options.wordsPerMinute > 0
      ? options.wordsPerMinute
      : DEFAULT_COLDREAD_WPM;

  const baseBufferMs =
    typeof options.baseBufferMs === "number" &&
    Number.isFinite(options.baseBufferMs) &&
    options.baseBufferMs >= 0
      ? options.baseBufferMs
      : DEFAULT_COLDREAD_BASE_BUFFER_MS;

  const minPauseMs =
    typeof options.minPauseMs === "number" &&
    Number.isFinite(options.minPauseMs) &&
    options.minPauseMs >= 0
      ? options.minPauseMs
      : DEFAULT_COLDREAD_MIN_PAUSE_MS;

  const maxPauseMs =
    typeof options.maxPauseMs === "number" &&
    Number.isFinite(options.maxPauseMs) &&
    options.maxPauseMs >= minPauseMs
      ? options.maxPauseMs
      : Math.max(minPauseMs, DEFAULT_COLDREAD_MAX_PAUSE_MS);

  const pacingMultiplier = clampPacingMultiplier(
    options.pacingMultiplier ?? DEFAULT_COLDREAD_PACING_MULTIPLIER
  );

  const words = countSpokenWords(text);
  if (words === 0) {
    return Math.round(minPauseMs / 100) * 100;
  }

  const speakingMs = (words / wpm) * 60_000;
  const rawMs = (baseBufferMs + speakingMs) * pacingMultiplier;
  const clamped = clamp(rawMs, minPauseMs, maxPauseMs);

  return Math.round(clamped / 100) * 100;
}

/**
 * Classifies a script element as an actor turn, a cue spoken by another
 * character, or a stage direction / non-character cue.
 */
export function classifyColdReadRole(
  element: ScriptElement,
  selectedCharacterId: string
): ColdReadRole {
  if (isCharacterPerformanceElement(element)) {
    if (
      selectedCharacterId &&
      isElementForCharacter(element, selectedCharacterId)
    ) {
      return "actor";
    }
    return "cue";
  }
  return "stage_direction";
}

/**
 * Builds a playable ColdRead rehearsal queue from the active scenes.
 *
 * - Distinguishes cue lines (TTS), the selected actor's lines (auto-paused,
 *   including multi-character unison lines), and stage directions (toggleable).
 * - Supports "full_scene" (entire filtered script) and "cue_only" (each actor
 *   line plus its immediately preceding cue line).
 */
export function buildColdReadQueue(
  scenes: readonly ScriptScene[],
  options: ColdReadBuildQueueOptions
): ColdReadQueueItem[] {
  const {
    selectedCharacterId,
    scopeMode = "full_scene",
    includeStageDirections = false,
    includeFrontMatter = false,
    pacingMultiplier = DEFAULT_COLDREAD_PACING_MULTIPLIER,
    wordsPerMinute,
    baseBufferMs,
    minPauseMs,
    maxPauseMs,
  } = options;

  const timeline = flattenScriptTimeline(scenes);
  const candidates: ColdReadQueueItem[] = [];

  for (const entry of timeline) {
    const { element } = entry;
    if (!isSpeakableScriptElement(element)) continue;
    if (!includeFrontMatter && isFrontMatterElement(element)) continue;

    const role = classifyColdReadRole(element, selectedCharacterId);
    if (role === "stage_direction" && !includeStageDirections) {
      continue;
    }

    const speechText = getColdReadSpeechText(element);
    if (!speechText) continue;

    const characterIds = (element.characterIds ?? []).filter(
      (id) => typeof id === "string" && id.trim().length > 0
    );
    const isUnison = characterIds.length > 1;
    const primaryCharacterId =
      role === "actor"
        ? selectedCharacterId || characterIds[0] || null
        : characterIds[0] ?? null;

    const wordCount = countSpokenWords(speechText);
    const estimatedPauseMs =
      role === "actor"
        ? estimateActorPauseMs(speechText, {
            pacingMultiplier,
            wordsPerMinute,
            baseBufferMs,
            minPauseMs,
            maxPauseMs,
          })
        : 0;

    candidates.push({
      queueIndex: candidates.length,
      timelineIndex: entry.timelineIndex,
      timelineKey: getTimelineEntryKey(entry.sceneId, element.id),
      sceneId: entry.sceneId,
      sceneTitle: entry.sceneTitle,
      act: entry.act,
      sceneNumber: entry.sceneNumber,
      elementId: element.id,
      element,
      role,
      primaryCharacterId,
      characterIds,
      isUnison,
      speechText,
      wordCount,
      estimatedPauseMs,
    });
  }

  if (scopeMode === "cue_only" && selectedCharacterId) {
    const keepIndices = new Set<number>();

    for (let i = 0; i < candidates.length; i += 1) {
      if (candidates[i].role === "actor") {
        if (i > 0 && candidates[i - 1].role !== "actor") {
          keepIndices.add(i - 1);
        }
        keepIndices.add(i);
      }
    }

    const filtered: ColdReadQueueItem[] = [];
    for (let i = 0; i < candidates.length; i += 1) {
      if (!keepIndices.has(i)) continue;
      filtered.push({
        ...candidates[i],
        queueIndex: filtered.length,
      });
    }
    return filtered;
  }

  return candidates;
}

/**
 * Deterministically assigns available browser SpeechSynthesis voices to
 * characters so distinct scene partners receive distinct voices whenever the
 * available voice pool allows.
 */
export function assignVoicesToCharacters<
  TVoice extends ColdReadVoiceDescriptor
>(
  characterIds: readonly string[],
  voices: readonly TVoice[],
  preferredLangPrefix = "en"
): Record<string, TVoice | null> {
  const result: Record<string, TVoice | null> = {};
  const uniqueCharIds: string[] = [];
  const seen = new Set<string>();

  for (const rawId of characterIds) {
    const id = rawId.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    uniqueCharIds.push(id);
  }

  if (uniqueCharIds.length === 0) {
    return result;
  }

  if (voices.length === 0) {
    for (const id of uniqueCharIds) {
      result[id] = null;
    }
    return result;
  }

  const normalizedPrefix = preferredLangPrefix.trim().toLowerCase();
  const preferredPool = normalizedPrefix
    ? voices.filter((v) =>
        (v.lang || "").toLowerCase().startsWith(normalizedPrefix)
      )
    : [];

  const activePool = (preferredPool.length > 0 ? preferredPool : voices)
    .slice()
    .sort((a, b) => {
      const nameCmp = a.name.localeCompare(b.name);
      if (nameCmp !== 0) return nameCmp;
      return a.voiceURI.localeCompare(b.voiceURI);
    });

  for (let i = 0; i < uniqueCharIds.length; i += 1) {
    result[uniqueCharIds[i]] = activePool[i % activePool.length] ?? null;
  }

  return result;
}

/**
 * Computes a subtle deterministic pitch offset (0.92–1.10) per character ID so
 * characters remain audibly distinguishable even when only a single browser
 * TTS voice is installed.
 */
export function computeCharacterPitch(characterId: string | null): number {
  if (!characterId) return 1.0;

  let hash = 2166136261;
  for (let i = 0; i < characterId.length; i += 1) {
    hash ^= characterId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const pitchSteps = [0.92, 0.96, 1.0, 1.04, 1.08, 1.1];
  return pitchSteps[Math.abs(hash) % pitchSteps.length];
}

/**
 * Creates a clean initial ColdRead session state.
 */
export function createInitialColdReadState(
  overrides: Partial<ColdReadSessionState> = {}
): ColdReadSessionState {
  return {
    enabled: false,
    status: "idle",
    currentQueueIndex: 0,
    scopeMode: "full_scene",
    advanceMode: "auto_timer",
    includeStageDirections: false,
    speechRate: DEFAULT_COLDREAD_SPEECH_RATE,
    pacingMultiplier: DEFAULT_COLDREAD_PACING_MULTIPLIER,
    actorRemainingMs: 0,
    actorTotalMs: 0,
    completedTurns: 0,
    ...overrides,
  };
}

function enterQueueItemState(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[],
  index: number,
  completedTurns: number
): ColdReadSessionState {
  if (queue.length === 0 || index < 0 || index >= queue.length) {
    return {
      ...state,
      status: "completed",
      currentQueueIndex: queue.length === 0 ? -1 : queue.length - 1,
      actorRemainingMs: 0,
      actorTotalMs: 0,
      completedTurns,
    };
  }

  const item = queue[index];
  if (item.role === "actor") {
    return {
      ...state,
      status: "waiting_for_actor",
      currentQueueIndex: index,
      actorRemainingMs: item.estimatedPauseMs,
      actorTotalMs: item.estimatedPauseMs,
      completedTurns,
    };
  }

  return {
    ...state,
    status: "speaking_cue",
    currentQueueIndex: index,
    actorRemainingMs: 0,
    actorTotalMs: 0,
    completedTurns,
  };
}

/**
 * Starts ColdRead playback from startIndex (or current position if valid).
 */
export function startColdRead(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[],
  startIndex?: number
): ColdReadSessionState {
  if (queue.length === 0) {
    return {
      ...state,
      status: "completed",
      currentQueueIndex: -1,
      actorRemainingMs: 0,
      actorTotalMs: 0,
    };
  }

  const resolvedIndex =
    typeof startIndex === "number"
      ? clamp(Math.floor(startIndex), 0, queue.length - 1)
      : state.status === "completed" ||
        state.currentQueueIndex < 0 ||
        state.currentQueueIndex >= queue.length
      ? 0
      : state.currentQueueIndex;

  const resetTurns =
    state.status === "completed" && startIndex === undefined
      ? 0
      : state.completedTurns;

  return enterQueueItemState(state, queue, resolvedIndex, resetTurns);
}

/**
 * Pauses active ColdRead playback while preserving the current line and any
 * remaining actor countdown time.
 */
export function pauseColdRead(
  state: ColdReadSessionState
): ColdReadSessionState {
  if (
    state.status !== "speaking_cue" &&
    state.status !== "waiting_for_actor"
  ) {
    return state;
  }

  return {
    ...state,
    status: "paused",
  };
}

/**
 * Resumes paused ColdRead playback, or starts from the beginning if idle/completed.
 */
export function resumeColdRead(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[]
): ColdReadSessionState {
  if (queue.length === 0) {
    return {
      ...state,
      status: "completed",
      currentQueueIndex: -1,
      actorRemainingMs: 0,
      actorTotalMs: 0,
    };
  }

  if (state.status === "paused") {
    const clampedIndex = clamp(
      Math.max(0, state.currentQueueIndex),
      0,
      queue.length - 1
    );
    const item = queue[clampedIndex];
    if (item.role === "actor") {
      const remaining =
        state.actorRemainingMs > 0
          ? state.actorRemainingMs
          : item.estimatedPauseMs;
      const total =
        state.actorTotalMs > 0 ? state.actorTotalMs : item.estimatedPauseMs;
      return {
        ...state,
        status: "waiting_for_actor",
        currentQueueIndex: clampedIndex,
        actorRemainingMs: remaining,
        actorTotalMs: total,
      };
    }

    return {
      ...state,
      status: "speaking_cue",
      currentQueueIndex: clampedIndex,
      actorRemainingMs: 0,
      actorTotalMs: 0,
    };
  }

  return startColdRead(state, queue);
}

/**
 * Toggles between playing and paused states.
 */
export function toggleColdReadPlayPause(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[]
): ColdReadSessionState {
  if (
    state.status === "speaking_cue" ||
    state.status === "waiting_for_actor"
  ) {
    return pauseColdRead(state);
  }
  return resumeColdRead(state, queue);
}

/**
 * Advances to the next item in the rehearsal queue. Marks the session completed
 * once the final item finishes.
 */
export function advanceColdRead(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[]
): ColdReadSessionState {
  if (queue.length === 0) {
    return {
      ...state,
      status: "completed",
      currentQueueIndex: -1,
      actorRemainingMs: 0,
      actorTotalMs: 0,
    };
  }

  const currentItem = queue[state.currentQueueIndex];
  const nextTurns =
    currentItem?.role === "actor"
      ? state.completedTurns + 1
      : state.completedTurns;

  return enterQueueItemState(
    state,
    queue,
    state.currentQueueIndex + 1,
    nextTurns
  );
}

/**
 * Spacebar shortcut handler: advances immediately when waiting on the actor's
 * turn ("I'm Done / Next"), otherwise toggles play/pause.
 */
export function handleColdReadSpaceAction(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[]
): ColdReadSessionState {
  if (state.status === "waiting_for_actor") {
    return advanceColdRead(state, queue);
  }
  return toggleColdReadPlayPause(state, queue);
}

/**
 * Moves to the previous item in the queue, preserving active vs paused state.
 */
export function skipColdReadPrevious(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[]
): ColdReadSessionState {
  if (queue.length === 0) {
    return {
      ...state,
      status: "completed",
      currentQueueIndex: -1,
      actorRemainingMs: 0,
      actorTotalMs: 0,
    };
  }

  const prevIndex = clamp(state.currentQueueIndex - 1, 0, queue.length - 1);
  if (state.status === "paused" || state.status === "idle") {
    const item = queue[prevIndex];
    return {
      ...state,
      currentQueueIndex: prevIndex,
      actorRemainingMs: item.role === "actor" ? item.estimatedPauseMs : 0,
      actorTotalMs: item.role === "actor" ? item.estimatedPauseMs : 0,
    };
  }

  return enterQueueItemState(state, queue, prevIndex, state.completedTurns);
}

/**
 * Moves to the next item in the queue, preserving paused/idle state or playing
 * immediately if active.
 */
export function skipColdReadNext(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[]
): ColdReadSessionState {
  if (queue.length === 0) {
    return {
      ...state,
      status: "completed",
      currentQueueIndex: -1,
      actorRemainingMs: 0,
      actorTotalMs: 0,
    };
  }

  const nextIndex = state.currentQueueIndex + 1;
  if (nextIndex >= queue.length) {
    return {
      ...state,
      status: "completed",
      currentQueueIndex: queue.length - 1,
      actorRemainingMs: 0,
      actorTotalMs: 0,
    };
  }

  if (state.status === "paused" || state.status === "idle") {
    const item = queue[nextIndex];
    return {
      ...state,
      currentQueueIndex: nextIndex,
      actorRemainingMs: item.role === "actor" ? item.estimatedPauseMs : 0,
      actorTotalMs: item.role === "actor" ? item.estimatedPauseMs : 0,
    };
  }

  return enterQueueItemState(state, queue, nextIndex, state.completedTurns);
}

/**
 * Restarts ColdRead from the beginning of the queue.
 */
export function restartColdRead(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[]
): ColdReadSessionState {
  if (queue.length === 0) {
    return {
      ...state,
      status: "completed",
      currentQueueIndex: -1,
      actorRemainingMs: 0,
      actorTotalMs: 0,
      completedTurns: 0,
    };
  }

  return enterQueueItemState(state, queue, 0, 0);
}

/**
 * Replays the current cue line, or (when paused/waiting on an actor's line)
 * jumps back to the most recent preceding cue line and speaks it again.
 */
export function replayCurrentOrPreviousCue(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[]
): ColdReadSessionState {
  if (queue.length === 0) {
    return state;
  }

  const clampedIndex = clamp(
    Math.max(0, state.currentQueueIndex),
    0,
    queue.length - 1
  );

  const currentItem = queue[clampedIndex];
  if (currentItem.role !== "actor") {
    return enterQueueItemState(
      state,
      queue,
      clampedIndex,
      state.completedTurns
    );
  }

  for (let i = clampedIndex - 1; i >= 0; i -= 1) {
    if (queue[i].role !== "actor") {
      return enterQueueItemState(state, queue, i, state.completedTurns);
    }
  }

  return state;
}

/**
 * Advances the auto-timer countdown on an actor's line by `deltaMs`.
 * Automatically transitions to the next queue item when remaining time reaches 0.
 */
export function tickActorCountdown(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[],
  deltaMs: number
): ColdReadSessionState {
  if (
    state.status !== "waiting_for_actor" ||
    state.advanceMode !== "auto_timer" ||
    !Number.isFinite(deltaMs) ||
    deltaMs <= 0
  ) {
    return state;
  }

  const nextRemaining = Math.max(0, state.actorRemainingMs - deltaMs);
  if (nextRemaining <= 0) {
    return advanceColdRead(state, queue);
  }

  return {
    ...state,
    actorRemainingMs: nextRemaining,
  };
}

/**
 * Jumps directly to a queue item matching a given timelineKey, if present.
 */
export function jumpToColdReadTimelineKey(
  state: ColdReadSessionState,
  queue: readonly ColdReadQueueItem[],
  timelineKey: string
): ColdReadSessionState {
  const index = queue.findIndex((item) => item.timelineKey === timelineKey);
  if (index < 0) return state;

  if (
    state.status === "speaking_cue" ||
    state.status === "waiting_for_actor"
  ) {
    return enterQueueItemState(state, queue, index, state.completedTurns);
  }

  const item = queue[index];
  return {
    ...state,
    currentQueueIndex: index,
    status: state.status === "completed" ? "paused" : state.status,
    actorRemainingMs: item.role === "actor" ? item.estimatedPauseMs : 0,
    actorTotalMs: item.role === "actor" ? item.estimatedPauseMs : 0,
  };
}
