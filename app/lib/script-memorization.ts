import type { ScriptElement, ScriptElementType } from "../../src/types/script.ts";

export type ConcealmentLevel =
  | "visible"
  | "first-letter"
  | "partial"
  | "blackout";

export type LineMasteryStatus = "unmarked" | "got_it" | "needs_work";

export interface MaskedWordToken {
  /** 0-based word index for word tokens, or -1 for whitespace separators. */
  index: number;
  kind: "word" | "whitespace";
  original: string;
  masked: string;
  isConcealed: boolean;
}

export interface MaskedLineResult {
  originalText: string;
  displayText: string;
  tokens: MaskedWordToken[];
  isTargetLine: boolean;
  isConcealed: boolean;
  concealedWordCount: number;
  totalWordCount: number;
}

export interface MemorizationSessionState {
  enabled: boolean;
  characterId: string;
  level: ConcealmentLevel;
  partialHidePercent: number;
  revealAll: boolean;
  peekedLineIds: Readonly<Record<string, boolean>>;
  peekedWordIndicesByLine: Readonly<
    Record<string, Readonly<Record<number, boolean>>>
  >;
  masteryByLineId: Readonly<Record<string, LineMasteryStatus>>;
}

export interface MemorizationProgressSummary {
  totalTargetLines: number;
  gotItCount: number;
  needsWorkCount: number;
  unmarkedCount: number;
  masteryPercent: number;
}

export interface MaskLineOptions {
  partialHidePercent?: number;
  peekedWordIndices?: Readonly<Record<number, boolean>>;
  lineSeed?: string;
}

export const CONCEALMENT_LEVEL_OPTIONS: ReadonlyArray<{
  id: ConcealmentLevel;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: "visible",
    label: "Visible",
    shortLabel: "Visible",
    description: "Show all lines normally.",
  },
  {
    id: "first-letter",
    label: "First Letter",
    shortLabel: "1st Letter",
    description: "Keep the first letter and punctuation of each word.",
  },
  {
    id: "partial",
    label: "Partial Hide",
    shortLabel: "Partial",
    description: "Conceal a configurable percentage of words.",
  },
  {
    id: "blackout",
    label: "Blackout",
    shortLabel: "Blackout",
    description: "Fully redact every word for off-book memorization.",
  },
];

export const DEFAULT_PARTIAL_HIDE_PERCENT = 50;

const CONCEALABLE_ELEMENT_TYPES: ReadonlySet<ScriptElementType> = new Set([
  "dialogue",
  "lyric",
]);

const UNICODE_ALNUM_REGEX = /[\p{L}\p{N}]/u;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * Creates a clean initial session state for Blackout / Peekaboo memorization mode.
 */
export function createInitialMemorizationState(
  characterId = ""
): MemorizationSessionState {
  return {
    enabled: false,
    characterId,
    level: "first-letter",
    partialHidePercent: DEFAULT_PARTIAL_HIDE_PERCENT,
    revealAll: false,
    peekedLineIds: {},
    peekedWordIndicesByLine: {},
    masteryByLineId: {},
  };
}

/**
 * Returns true only when an element is a dialogue/lyric line spoken or sung by the selected character.
 * Stage directions, musical cues, transitions, and other characters' cue lines are never concealed.
 */
export function shouldConcealScriptElement(
  element: Pick<ScriptElement, "type" | "characterIds">,
  selectedCharacterId: string | null | undefined
): boolean {
  if (!selectedCharacterId || !CONCEALABLE_ELEMENT_TYPES.has(element.type)) {
    return false;
  }
  return Boolean(element.characterIds?.includes(selectedCharacterId));
}

/**
 * Masks a single word token to first-letter mode, preserving leading/trailing punctuation,
 * internal apostrophes/hyphens (contractions), and Unicode/non-ASCII characters.
 */
export function maskWordFirstLetter(token: string): string {
  const chars = Array.from(token);
  let keptFirst = false;

  return chars
    .map((ch) => {
      if (UNICODE_ALNUM_REGEX.test(ch)) {
        if (!keptFirst) {
          keptFirst = true;
          return ch;
        }
        return "_";
      }
      return ch;
    })
    .join("");
}

/**
 * Masks a single word token to blackout redaction blocks while preserving punctuation.
 */
export function maskWordBlackout(token: string): string {
  return Array.from(token)
    .map((ch) => (UNICODE_ALNUM_REGEX.test(ch) ? "█" : ch))
    .join("");
}

function deterministicHashPercent(seed: string, wordIndex: number): number {
  let hash = 2166136261 ^ wordIndex;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0x5bd1e995);
  hash ^= hash >>> 15;
  return (hash >>> 0) % 100;
}

/**
 * Deterministically selects whether a word at `wordIndex` is hidden in `partial` mode.
 */
export function shouldHideWordInPartialMode(
  wordIndex: number,
  totalWords: number,
  hidePercent: number,
  lineSeed = ""
): boolean {
  if (totalWords <= 0) return false;
  const pct = clamp(
    Number.isFinite(hidePercent) ? hidePercent : DEFAULT_PARTIAL_HIDE_PERCENT,
    0,
    100
  );
  if (pct <= 0) return false;
  if (pct >= 100) return true;

  const bucket = deterministicHashPercent(lineSeed || "line", wordIndex);
  return bucket < pct;
}

/**
 * Masks a single line of dialogue/lyric text according to the active concealment level
 * and any temporarily peeked word indices.
 */
export function maskLineText(
  text: string,
  level: ConcealmentLevel,
  options: MaskLineOptions = {}
): MaskedLineResult {
  if (!text) {
    return {
      originalText: "",
      displayText: "",
      tokens: [],
      isTargetLine: true,
      isConcealed: false,
      concealedWordCount: 0,
      totalWordCount: 0,
    };
  }

  const hidePercent = clamp(
    Number.isFinite(options.partialHidePercent)
      ? (options.partialHidePercent as number)
      : DEFAULT_PARTIAL_HIDE_PERCENT,
    0,
    100
  );
  const peekedWords = options.peekedWordIndices ?? {};
  const seed = options.lineSeed ?? text;

  const rawParts = text.split(/(\s+)/);
  const wordPartsCount = rawParts.filter(
    (part) => part.length > 0 && !/^\s+$/.test(part)
  ).length;

  const tokens: MaskedWordToken[] = [];
  let wordIndex = 0;
  let concealedWordCount = 0;

  for (const part of rawParts) {
    if (part.length === 0) continue;
    if (/^\s+$/.test(part)) {
      tokens.push({
        index: -1,
        kind: "whitespace",
        original: part,
        masked: part,
        isConcealed: false,
      });
      continue;
    }

    const currentIdx = wordIndex;
    wordIndex += 1;

    const hasAlnum = UNICODE_ALNUM_REGEX.test(part);
    const isPeeked = Boolean(peekedWords[currentIdx]);

    let masked = part;
    let isConcealed = false;

    if (hasAlnum && !isPeeked && level !== "visible") {
      if (level === "first-letter") {
        masked = maskWordFirstLetter(part);
        isConcealed = masked !== part;
      } else if (level === "blackout") {
        masked = maskWordBlackout(part);
        isConcealed = masked !== part;
      } else if (level === "partial") {
        if (shouldHideWordInPartialMode(currentIdx, wordPartsCount, hidePercent, seed)) {
          masked = maskWordBlackout(part);
          isConcealed = masked !== part;
        }
      }
    }

    if (isConcealed) {
      concealedWordCount += 1;
    }

    tokens.push({
      index: currentIdx,
      kind: "word",
      original: part,
      masked,
      isConcealed,
    });
  }

  // Guarantee at least one concealed word in partial mode when hidePercent > 0 and words exist
  if (
    level === "partial" &&
    hidePercent > 0 &&
    concealedWordCount === 0 &&
    wordPartsCount > 0
  ) {
    const candidate = tokens.find(
      (t) =>
        t.kind === "word" &&
        UNICODE_ALNUM_REGEX.test(t.original) &&
        !peekedWords[t.index]
    );
    if (candidate) {
      candidate.masked = maskWordBlackout(candidate.original);
      candidate.isConcealed = candidate.masked !== candidate.original;
      if (candidate.isConcealed) {
        concealedWordCount = 1;
      }
    }
  }

  const displayText = tokens.map((t) => t.masked).join("");

  return {
    originalText: text,
    displayText,
    tokens,
    isTargetLine: true,
    isConcealed: concealedWordCount > 0,
    concealedWordCount,
    totalWordCount: wordPartsCount,
  };
}

/**
 * Resolves the effective masked rendering for a script element under the current memorization session.
 */
export function resolveElementMemorization(
  element: Pick<ScriptElement, "id" | "type" | "text" | "characterIds">,
  state: MemorizationSessionState
): MaskedLineResult {
  const isTargetLine = shouldConcealScriptElement(element, state.characterId);
  if (!isTargetLine) {
    const unmasked = maskLineText(element.text, "visible");
    return {
      ...unmasked,
      isTargetLine: false,
      isConcealed: false,
    };
  }

  if (
    !state.enabled ||
    state.level === "visible" ||
    state.revealAll ||
    state.peekedLineIds[element.id]
  ) {
    return maskLineText(element.text, "visible");
  }

  return maskLineText(element.text, state.level, {
    partialHidePercent: state.partialHidePercent,
    peekedWordIndices: state.peekedWordIndicesByLine[element.id],
    lineSeed: element.id,
  });
}

export function toggleLinePeek(
  state: MemorizationSessionState,
  elementId: string
): MemorizationSessionState {
  const nextPeeked = !state.peekedLineIds[elementId];
  const nextPeekedMap: Record<string, boolean> = { ...state.peekedLineIds };
  if (nextPeeked) {
    nextPeekedMap[elementId] = true;
  } else {
    delete nextPeekedMap[elementId];
  }
  return {
    ...state,
    revealAll: nextPeeked ? state.revealAll : false,
    peekedLineIds: nextPeekedMap,
  };
}

export function toggleWordPeek(
  state: MemorizationSessionState,
  elementId: string,
  wordIndex: number
): MemorizationSessionState {
  if (wordIndex < 0) return state;
  const currentForLine = state.peekedWordIndicesByLine[elementId] ?? {};
  const nextForLine: Record<number, boolean> = { ...currentForLine };
  if (nextForLine[wordIndex]) {
    delete nextForLine[wordIndex];
  } else {
    nextForLine[wordIndex] = true;
  }
  return {
    ...state,
    peekedWordIndicesByLine: {
      ...state.peekedWordIndicesByLine,
      [elementId]: nextForLine,
    },
  };
}

export function toggleRevealAll(
  state: MemorizationSessionState
): MemorizationSessionState {
  const nextRevealAll = !state.revealAll;
  return {
    ...state,
    revealAll: nextRevealAll,
    peekedLineIds: {},
    peekedWordIndicesByLine: {},
  };
}

export function setConcealmentLevel(
  state: MemorizationSessionState,
  level: ConcealmentLevel
): MemorizationSessionState {
  return {
    ...state,
    enabled: level === "visible" ? state.enabled : true,
    level,
    revealAll: false,
    peekedLineIds: {},
    peekedWordIndicesByLine: {},
  };
}

export function setMemorizationCharacter(
  state: MemorizationSessionState,
  characterId: string
): MemorizationSessionState {
  if (state.characterId === characterId) return state;
  return {
    ...state,
    characterId,
    revealAll: false,
    peekedLineIds: {},
    peekedWordIndicesByLine: {},
  };
}

export function setLineMastery(
  state: MemorizationSessionState,
  elementId: string,
  status: LineMasteryStatus
): MemorizationSessionState {
  const current = state.masteryByLineId[elementId] ?? "unmarked";
  const nextStatus: LineMasteryStatus = current === status ? "unmarked" : status;
  const nextMap: Record<string, LineMasteryStatus> = {
    ...state.masteryByLineId,
  };
  if (nextStatus === "unmarked") {
    delete nextMap[elementId];
  } else {
    nextMap[elementId] = nextStatus;
  }
  return {
    ...state,
    masteryByLineId: nextMap,
  };
}

export function summarizeMemorizationProgress(
  targetElementIds: readonly string[],
  masteryByLineId: Readonly<Record<string, LineMasteryStatus>>
): MemorizationProgressSummary {
  const totalTargetLines = targetElementIds.length;
  let gotItCount = 0;
  let needsWorkCount = 0;

  for (const id of targetElementIds) {
    const status = masteryByLineId[id];
    if (status === "got_it") gotItCount += 1;
    else if (status === "needs_work") needsWorkCount += 1;
  }

  const unmarkedCount = Math.max(0, totalTargetLines - gotItCount - needsWorkCount);
  const masteryPercent =
    totalTargetLines > 0
      ? Math.round((gotItCount / totalTargetLines) * 100)
      : 0;

  return {
    totalTargetLines,
    gotItCount,
    needsWorkCount,
    unmarkedCount,
    masteryPercent,
  };
}
