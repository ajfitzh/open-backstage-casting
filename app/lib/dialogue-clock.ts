// app/lib/dialogue-clock.ts
// Pure helpers for Task 3: dialogue word playhead (~2.5 words/sec with ~0.5s
// sentence pauses on . / ? / !) and word-anchored cue trigger evaluation.

export const DEFAULT_WORDS_PER_SEC = 2.5;
export const DEFAULT_PUNCTUATION_PAUSE_SEC = 0.5;

export interface CueTriggerAnchor {
  lineId?: string;
  wordIndex?: number;
  timingMode?: "word" | "beat" | "transition";
}

export function tokenizeLineWords(lineText: string): string[] {
  return lineText
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
}

/**
 * Returns the cumulative start timestamp (in seconds) for each word in `words`,
 * adding `punctuationPauseSec` after tokens ending in `.`, `?`, or `!`.
 */
export function buildWordTimingsSec(
  words: string[],
  wordsPerSec = DEFAULT_WORDS_PER_SEC,
  punctuationPauseSec = DEFAULT_PUNCTUATION_PAUSE_SEC
): { startsSec: number[]; totalDurationSec: number } {
  const safeRate = wordsPerSec > 0 ? wordsPerSec : DEFAULT_WORDS_PER_SEC;
  const wordStep = 1 / safeRate;
  const startsSec: number[] = [];
  let cursor = 0;

  for (const word of words) {
    startsSec.push(cursor);
    cursor += wordStep;
    if (/[.!?]["')\]]*$/.test(word)) {
      cursor += punctuationPauseSec;
    }
  }

  return { startsSec, totalDurationSec: cursor };
}

/** Returns the active word index for `elapsedSec` along the dialogue clock. */
export function estimateWordPlayheadIndex(
  lineText: string,
  elapsedSec: number,
  wordsPerSec = DEFAULT_WORDS_PER_SEC,
  punctuationPauseSec = DEFAULT_PUNCTUATION_PAUSE_SEC
): number {
  const words = tokenizeLineWords(lineText);
  if (words.length === 0) return 0;
  if (elapsedSec <= 0) return 0;

  const { startsSec } = buildWordTimingsSec(words, wordsPerSec, punctuationPauseSec);
  let active = 0;
  for (let i = 0; i < startsSec.length; i++) {
    if (elapsedSec >= startsSec[i]) active = i;
    else break;
  }
  return active;
}

/** Maps a character offset (e.g., from SpeechSynthesisUtterance.onboundary) to a word index. */
export function charIndexToWordIndex(lineText: string, charIndex: number): number {
  if (!lineText || charIndex <= 0) return 0;
  const prefix = lineText.slice(0, charIndex).trim();
  if (!prefix) return 0;
  return prefix.split(/\s+/).filter(Boolean).length;
}

/**
 * Determines whether a beat with an optional `triggerAnchor` should fire
 * at the current `(lineId, wordIndex)`. Beats without a word anchor fall back
 * to standard beat-duration playback (return `true`).
 */
export function shouldTriggerAnchoredCue(
  anchor: CueTriggerAnchor | undefined,
  currentLineId: string | null,
  currentWordIndex: number
): boolean {
  if (!anchor || anchor.timingMode !== "word") return true;
  if (!anchor.lineId) return true;
  if (currentLineId !== anchor.lineId) return false;
  return currentWordIndex >= (anchor.wordIndex ?? 0);
}
