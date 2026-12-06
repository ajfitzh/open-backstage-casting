import type { ScriptScene } from "../../src/types/script.ts";
import type {
  MusicXmlMeasureInfo,
  MusicXmlParsedScore,
} from "./musicxml-sync.ts";

export const VOCAL_PRACTICE_SPEED_PRESETS = [
  0.5,
  0.65,
  0.75,
  0.85,
  1.0,
  1.15,
  1.25,
] as const;

export type VocalPracticeSpeedPreset =
  (typeof VOCAL_PRACTICE_SPEED_PRESETS)[number];

export const MIN_VOCAL_PRACTICE_SPEED = 0.5;
export const MAX_VOCAL_PRACTICE_SPEED = 1.25;
export const DEFAULT_VOCAL_PRACTICE_SPEED = 1.0;
export const DEFAULT_MIN_LOOP_SPAN_SEC = 0.5;
export const DEFAULT_SCRUB_DELTA_SEC = 5;
export const MAX_PRE_ROLL_SEC = 10;

export interface VocalLoopBounds {
  startSec: number;
  endSec: number;
}

export interface NormalizedLoopBoundsResult {
  bounds: VocalLoopBounds | null;
  wasSwapped: boolean;
  wasClamped: boolean;
}

export interface MeasureLoopResolution {
  bounds: VocalLoopBounds;
  startMeasureNumber: number;
  endMeasureNumber: number;
  startMeasureLabel: string;
  endMeasureLabel: string;
  wasSwapped: boolean;
  wasClamped: boolean;
}

export interface LoopWrapParams {
  currentTimeSec: number;
  loopBounds: VocalLoopBounds | null;
  loopEnabled: boolean;
  loopCount: number;
  preRollSec?: number;
  durationSec?: number;
  epsilonSec?: number;
}

export interface LoopWrapEvaluation {
  shouldWrap: boolean;
  seekTargetSec: number | null;
  nextLoopCount: number;
}

export interface ScrubTargetOptions {
  loopEnabled?: boolean;
  loopBounds?: VocalLoopBounds | null;
}

export interface RehearsalAudioAssetInput {
  id: string | number;
  name?: string | null;
  link?: string | null;
  type?: string | null;
}

export interface VocalPracticeTrack {
  id: string;
  assetId: string | null;
  title: string;
  sceneId: string | null;
  sceneLabel: string | null;
  elementId: string | null;
  cueText: string | null;
  defaultBpm: number | null;
  originalKey: string | null;
  audioUrl: string | null;
  hasMusicXml: boolean;
}

export interface VocalPracticeState {
  enabled: boolean;
  selectedTrackId: string | null;
  playbackSpeed: number;
  pointASec: number | null;
  pointBSec: number | null;
  loopBounds: VocalLoopBounds | null;
  loopEnabled: boolean;
  loopCount: number;
  preRollSec: number;
  startMeasureNumber: number | null;
  endMeasureNumber: number | null;
}

export type MusicXmlLoopScore = Pick<
  MusicXmlParsedScore,
  "measures" | "totalDurationSec"
>;

const AUDIO_FILE_EXTENSION_PATTERN =
  /\.(mp3|wav|m4a|ogg|aac|flac|opus|webm)(?:[?#].*)?$/i;
const AUDIO_ASSET_TYPE_PATTERN = /\b(audio|track|vocal|music|rehearsal)\b/i;

function roundMs(sec: number): number {
  return Math.round(sec * 1000) / 1000;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Clamps playback speed to the safe vocal practice range [0.5x, 1.25x].
 */
export function clampPlaybackSpeed(speed: number): number {
  if (!Number.isFinite(speed)) {
    return DEFAULT_VOCAL_PRACTICE_SPEED;
  }
  const clamped = clamp(
    speed,
    MIN_VOCAL_PRACTICE_SPEED,
    MAX_VOCAL_PRACTICE_SPEED
  );
  return Math.round(clamped * 100) / 100;
}

/**
 * Formats a playback speed value as a compact label (e.g. "0.75x", "1.0x").
 */
export function formatPlaybackSpeed(speed: number): string {
  const safe = clampPlaybackSpeed(speed);
  return Number.isInteger(safe) ? `${safe.toFixed(1)}x` : `${safe}x`;
}

/**
 * Clamps optional pre-roll / lead-in seconds to [0, MAX_PRE_ROLL_SEC].
 */
export function clampPreRollSec(preRollSec: number): number {
  if (!Number.isFinite(preRollSec) || preRollSec <= 0) {
    return 0;
  }
  return Math.round(clamp(preRollSec, 0, MAX_PRE_ROLL_SEC) * 100) / 100;
}

/**
 * Normalizes and clamps A-B loop bounds in seconds so that:
 *   0 <= startSec < endSec <= durationSec
 * Swapped A/B points are automatically ordered and a minimum loop span is enforced.
 */
export function normalizeLoopBounds(
  rawStartSec: number,
  rawEndSec: number,
  durationSec: number,
  minSpanSec = DEFAULT_MIN_LOOP_SPAN_SEC
): NormalizedLoopBoundsResult {
  if (
    !Number.isFinite(durationSec) ||
    durationSec <= 0 ||
    !Number.isFinite(rawStartSec) ||
    !Number.isFinite(rawEndSec)
  ) {
    return { bounds: null, wasSwapped: false, wasClamped: false };
  }

  const safeDuration = roundMs(durationSec);
  if (safeDuration <= 0) {
    return { bounds: null, wasSwapped: false, wasClamped: false };
  }

  const requestedMinSpan =
    Number.isFinite(minSpanSec) && minSpanSec > 0
      ? minSpanSec
      : DEFAULT_MIN_LOOP_SPAN_SEC;
  const effectiveMinSpan = Math.min(requestedMinSpan, safeDuration);

  const wasSwapped = rawStartSec > rawEndSec;
  let start = wasSwapped ? rawEndSec : rawStartSec;
  let end = wasSwapped ? rawStartSec : rawEndSec;
  let wasClamped = false;

  const clampedStart = clamp(start, 0, safeDuration);
  const clampedEnd = clamp(end, 0, safeDuration);
  if (clampedStart !== start || clampedEnd !== end) {
    wasClamped = true;
  }
  start = clampedStart;
  end = clampedEnd;

  if (end - start < effectiveMinSpan) {
    wasClamped = true;
    const expandedEnd = Math.min(safeDuration, start + effectiveMinSpan);
    if (expandedEnd - start >= effectiveMinSpan - 1e-6) {
      end = expandedEnd;
    } else {
      end = safeDuration;
      start = Math.max(0, safeDuration - effectiveMinSpan);
    }
  }

  const finalStart = roundMs(start);
  const finalEnd = roundMs(end);

  if (
    finalStart < 0 ||
    finalEnd > safeDuration ||
    finalStart >= finalEnd
  ) {
    return { bounds: null, wasSwapped, wasClamped: true };
  }

  return {
    bounds: {
      startSec: finalStart,
      endSec: finalEnd,
    },
    wasSwapped,
    wasClamped,
  };
}

function findOrClampMeasure(
  measures: readonly MusicXmlMeasureInfo[],
  targetNumber: number,
  edge: "start" | "end"
): { measure: MusicXmlMeasureInfo; clamped: boolean } {
  const truncated = Math.trunc(targetNumber);
  const exact = measures.find((m) => m.number === truncated);
  if (exact) {
    return { measure: exact, clamped: truncated !== targetNumber };
  }

  const first = measures[0];
  const last = measures[measures.length - 1];

  if (truncated <= first.number) {
    return { measure: first, clamped: true };
  }
  if (truncated >= last.number) {
    return { measure: last, clamped: true };
  }

  if (edge === "start") {
    const next = measures.find((m) => m.number >= truncated) ?? last;
    return { measure: next, clamped: true };
  }

  let prev = first;
  for (const m of measures) {
    if (m.number <= truncated) {
      prev = m;
    } else {
      break;
    }
  }
  return { measure: prev, clamped: true };
}

/**
 * Resolves inclusive A-B loop bounds in seconds from MusicXML measure numbers.
 * Measure A starts at startMeasure.startSec; Measure B ends at endMeasure.endSec.
 * Handles swapped measure numbers and out-of-range measures gracefully.
 */
export function resolveLoopBoundsFromMeasures(
  score: MusicXmlLoopScore | null | undefined,
  startMeasureNumber: number,
  endMeasureNumber: number,
  trackDurationSec?: number | null,
  minSpanSec = DEFAULT_MIN_LOOP_SPAN_SEC
): MeasureLoopResolution | null {
  if (
    !score ||
    !Array.isArray(score.measures) ||
    score.measures.length === 0 ||
    !Number.isFinite(startMeasureNumber) ||
    !Number.isFinite(endMeasureNumber)
  ) {
    return null;
  }

  const wasSwappedInput = startMeasureNumber > endMeasureNumber;
  const rawStartNum = wasSwappedInput ? endMeasureNumber : startMeasureNumber;
  const rawEndNum = wasSwappedInput ? startMeasureNumber : endMeasureNumber;

  const startLookup = findOrClampMeasure(score.measures, rawStartNum, "start");
  const endLookup = findOrClampMeasure(score.measures, rawEndNum, "end");

  let startMeasure = startLookup.measure;
  let endMeasure = endLookup.measure;
  let wasSwapped = wasSwappedInput;

  if (startMeasure.index > endMeasure.index) {
    const tmp = startMeasure;
    startMeasure = endMeasure;
    endMeasure = tmp;
    wasSwapped = true;
  }

  const effectiveDuration =
    trackDurationSec !== undefined && trackDurationSec !== null
      ? trackDurationSec
      : score.totalDurationSec;

  if (!Number.isFinite(effectiveDuration) || effectiveDuration <= 0) {
    return null;
  }

  const normalized = normalizeLoopBounds(
    startMeasure.startSec,
    endMeasure.endSec,
    effectiveDuration,
    minSpanSec
  );

  if (!normalized.bounds) {
    return null;
  }

  return {
    bounds: normalized.bounds,
    startMeasureNumber: startMeasure.number,
    endMeasureNumber: endMeasure.number,
    startMeasureLabel: startMeasure.label,
    endMeasureLabel: endMeasure.label,
    wasSwapped: wasSwapped || normalized.wasSwapped,
    wasClamped:
      startLookup.clamped || endLookup.clamped || normalized.wasClamped,
  };
}

/**
 * Evaluates whether playback has reached or passed `loopBounds.endSec` and should
 * wrap back to `loopBounds.startSec` (minus optional `preRollSec`).
 */
export function evaluateLoopWrap(params: LoopWrapParams): LoopWrapEvaluation {
  const safeCount =
    Number.isFinite(params.loopCount) && params.loopCount >= 0
      ? Math.floor(params.loopCount)
      : 0;

  if (
    !params.loopEnabled ||
    !params.loopBounds ||
    !Number.isFinite(params.currentTimeSec)
  ) {
    return {
      shouldWrap: false,
      seekTargetSec: null,
      nextLoopCount: safeCount,
    };
  }

  if (
    params.durationSec !== undefined &&
    (!Number.isFinite(params.durationSec) || params.durationSec <= 0)
  ) {
    return {
      shouldWrap: false,
      seekTargetSec: null,
      nextLoopCount: safeCount,
    };
  }

  const { startSec, endSec } = params.loopBounds;
  if (
    !Number.isFinite(startSec) ||
    !Number.isFinite(endSec) ||
    startSec < 0 ||
    startSec >= endSec
  ) {
    return {
      shouldWrap: false,
      seekTargetSec: null,
      nextLoopCount: safeCount,
    };
  }

  const epsilon =
    params.epsilonSec !== undefined &&
    Number.isFinite(params.epsilonSec) &&
    params.epsilonSec >= 0
      ? params.epsilonSec
      : 0;

  if (params.currentTimeSec + epsilon >= endSec) {
    const safePreRoll = clampPreRollSec(params.preRollSec ?? 0);
    const seekTargetSec = roundMs(Math.max(0, startSec - safePreRoll));
    return {
      shouldWrap: true,
      seekTargetSec,
      nextLoopCount: safeCount + 1,
    };
  }

  return {
    shouldWrap: false,
    seekTargetSec: null,
    nextLoopCount: safeCount,
  };
}

/**
 * Computes a clamped seek target for jump-back / skip-forward deltas (e.g. -5s / +5s).
 * Clamps within the active A-B loop when looping is active, or [0, durationSec] otherwise.
 */
export function computeScrubTarget(
  currentTimeSec: number,
  deltaSec: number,
  durationSec: number,
  options: ScrubTargetOptions = {}
): number {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return 0;
  }

  const safeCurrent = Number.isFinite(currentTimeSec) ? currentTimeSec : 0;
  const safeDelta = Number.isFinite(deltaSec) ? deltaSec : 0;
  const rawTarget = safeCurrent + safeDelta;

  if (
    options.loopEnabled &&
    options.loopBounds &&
    Number.isFinite(options.loopBounds.startSec) &&
    Number.isFinite(options.loopBounds.endSec) &&
    options.loopBounds.startSec < options.loopBounds.endSec
  ) {
    const minBound = clamp(options.loopBounds.startSec, 0, durationSec);
    const maxBound = clamp(options.loopBounds.endSec, minBound, durationSec);
    return roundMs(clamp(rawTarget, minBound, maxBound));
  }

  return roundMs(clamp(rawTarget, 0, durationSec));
}

/**
 * Converts a timestamp in seconds to a [0, 100] percentage for scrub bar rendering.
 */
export function computeTimelinePercent(
  timeSec: number,
  durationSec: number
): number {
  if (
    !Number.isFinite(durationSec) ||
    durationSec <= 0 ||
    !Number.isFinite(timeSec)
  ) {
    return 0;
  }
  const pct = clamp((timeSec / durationSec) * 100, 0, 100);
  return Math.round(pct * 100) / 100;
}

/**
 * Formats seconds as m:ss (e.g. "0:05", "2:14").
 */
export function formatPracticeTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const wholeSeconds = Math.floor(seconds);
  const mins = Math.floor(wholeSeconds / 60);
  const secs = wholeSeconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Extracts vocal practice tracks from script musical cues and optional production audio assets.
 */
export function extractVocalPracticeTracks(
  scenes: readonly ScriptScene[],
  extraAudioAssets: readonly RehearsalAudioAssetInput[] = []
): VocalPracticeTrack[] {
  const tracks: VocalPracticeTrack[] = [];
  const seenIds = new Set<string>();

  for (const scene of scenes) {
    const sceneLabel = `Act ${scene.act}, Sc ${scene.sceneNumber}`;
    for (const element of scene.elements) {
      const attachment = element.musicAttachment;
      if (!attachment) continue;

      const id = `${scene.id}::${element.id}::${attachment.assetId}`;
      if (seenIds.has(id)) continue;
      seenIds.add(id);

      const cleanAudioUrl =
        typeof attachment.audioUrl === "string" &&
        attachment.audioUrl.trim().length > 0
          ? attachment.audioUrl.trim()
          : null;

      tracks.push({
        id,
        assetId: attachment.assetId || null,
        title: attachment.title || element.text || "Musical Cue",
        sceneId: scene.id,
        sceneLabel,
        elementId: element.id,
        cueText: element.text || null,
        defaultBpm: Number.isFinite(attachment.defaultBpm)
          ? attachment.defaultBpm
          : null,
        originalKey: attachment.originalKey ?? null,
        audioUrl: cleanAudioUrl,
        hasMusicXml: Boolean(attachment.assetId),
      });
    }
  }

  for (const asset of extraAudioAssets) {
    const url = typeof asset.link === "string" ? asset.link.trim() : "";
    if (!url || !/^https?:\/\//i.test(url)) continue;

    const isAudioUrl = AUDIO_FILE_EXTENSION_PATTERN.test(url);
    const isAudioType =
      typeof asset.type === "string" && AUDIO_ASSET_TYPE_PATTERN.test(asset.type);
    if (!isAudioUrl && !isAudioType) continue;

    const id = `asset::${String(asset.id)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    tracks.push({
      id,
      assetId: null,
      title:
        typeof asset.name === "string" && asset.name.trim().length > 0
          ? asset.name.trim()
          : "Rehearsal Track",
      sceneId: null,
      sceneLabel: "Rehearsal Audio",
      elementId: null,
      cueText: null,
      defaultBpm: null,
      originalKey: null,
      audioUrl: url,
      hasMusicXml: false,
    });
  }

  return tracks;
}

/**
 * Creates the initial Vocal Practice session state.
 */
export function createInitialVocalPracticeState(
  defaultTrackId: string | null = null
): VocalPracticeState {
  return {
    enabled: false,
    selectedTrackId: defaultTrackId,
    playbackSpeed: DEFAULT_VOCAL_PRACTICE_SPEED,
    pointASec: null,
    pointBSec: null,
    loopBounds: null,
    loopEnabled: false,
    loopCount: 0,
    preRollSec: 0,
    startMeasureNumber: null,
    endMeasureNumber: null,
  };
}

/**
 * Sets loop point A to `timeSec`. If point B is already set, normalizes the A-B bounds
 * and activates the loop.
 */
export function setLoopPointA(
  state: VocalPracticeState,
  timeSec: number,
  durationSec: number,
  minSpanSec = DEFAULT_MIN_LOOP_SPAN_SEC
): VocalPracticeState {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || !Number.isFinite(timeSec)) {
    return state;
  }

  const clampedA = roundMs(clamp(timeSec, 0, durationSec));
  if (state.pointBSec === null) {
    return {
      ...state,
      pointASec: clampedA,
      startMeasureNumber: null,
      endMeasureNumber: null,
    };
  }

  const normalized = normalizeLoopBounds(
    clampedA,
    state.pointBSec,
    durationSec,
    minSpanSec
  );
  if (!normalized.bounds) {
    return state;
  }

  return {
    ...state,
    pointASec: normalized.bounds.startSec,
    pointBSec: normalized.bounds.endSec,
    loopBounds: normalized.bounds,
    loopEnabled: true,
    loopCount: 0,
    startMeasureNumber: null,
    endMeasureNumber: null,
  };
}

/**
 * Sets loop point B to `timeSec`. If point A is already set, normalizes the A-B bounds
 * and activates the loop.
 */
export function setLoopPointB(
  state: VocalPracticeState,
  timeSec: number,
  durationSec: number,
  minSpanSec = DEFAULT_MIN_LOOP_SPAN_SEC
): VocalPracticeState {
  if (!Number.isFinite(durationSec) || durationSec <= 0 || !Number.isFinite(timeSec)) {
    return state;
  }

  const clampedB = roundMs(clamp(timeSec, 0, durationSec));
  if (state.pointASec === null) {
    return {
      ...state,
      pointBSec: clampedB,
      startMeasureNumber: null,
      endMeasureNumber: null,
    };
  }

  const normalized = normalizeLoopBounds(
    state.pointASec,
    clampedB,
    durationSec,
    minSpanSec
  );
  if (!normalized.bounds) {
    return state;
  }

  return {
    ...state,
    pointASec: normalized.bounds.startSec,
    pointBSec: normalized.bounds.endSec,
    loopBounds: normalized.bounds,
    loopEnabled: true,
    loopCount: 0,
    startMeasureNumber: null,
    endMeasureNumber: null,
  };
}

/**
 * Applies a measure-based A-B loop from a parsed MusicXML score onto the practice state.
 */
export function applyMeasureLoop(
  state: VocalPracticeState,
  score: MusicXmlLoopScore | null | undefined,
  startMeasureNumber: number,
  endMeasureNumber: number,
  trackDurationSec?: number | null,
  minSpanSec = DEFAULT_MIN_LOOP_SPAN_SEC
): { state: VocalPracticeState; resolution: MeasureLoopResolution | null } {
  const resolution = resolveLoopBoundsFromMeasures(
    score,
    startMeasureNumber,
    endMeasureNumber,
    trackDurationSec,
    minSpanSec
  );

  if (!resolution) {
    return { state, resolution: null };
  }

  return {
    resolution,
    state: {
      ...state,
      pointASec: resolution.bounds.startSec,
      pointBSec: resolution.bounds.endSec,
      loopBounds: resolution.bounds,
      loopEnabled: true,
      loopCount: 0,
      startMeasureNumber: resolution.startMeasureNumber,
      endMeasureNumber: resolution.endMeasureNumber,
    },
  };
}

/**
 * Clears A-B loop points, measure bounds, loop enabled flag, and loop count.
 */
export function clearLoopBounds(
  state: VocalPracticeState
): VocalPracticeState {
  return {
    ...state,
    pointASec: null,
    pointBSec: null,
    loopBounds: null,
    loopEnabled: false,
    loopCount: 0,
    startMeasureNumber: null,
    endMeasureNumber: null,
  };
}

/**
 * Toggles looping on/off when valid loop bounds exist.
 */
export function toggleLoopEnabled(
  state: VocalPracticeState
): VocalPracticeState {
  if (!state.loopBounds) {
    return {
      ...state,
      loopEnabled: false,
    };
  }
  return {
    ...state,
    loopEnabled: !state.loopEnabled,
  };
}
