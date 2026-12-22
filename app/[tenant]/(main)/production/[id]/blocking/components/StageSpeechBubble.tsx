"use client";

import React from "react";
import { tokenizeLineWords } from "@/app/lib/dialogue-clock";

export interface StageSpeechBubbleProps {
  characterName: string;
  lineText: string;
  /** Optional active word index from the Task 3 dialogue clock. */
  activeWordIndex?: number;
  /** Normalized stage position (0..100). */
  x?: number;
  y?: number;
  /** Optional max words before truncating cleanly. */
  maxWords?: number;
}

/**
 * Lightweight floating speech bubble rendered above/beside the active speaking
 * actor on the stage view. Works silently (muted) during dialogue playback.
 */
export function StageSpeechBubble({
  characterName,
  lineText,
  activeWordIndex,
  x,
  y,
  maxWords = 18,
}: StageSpeechBubbleProps) {
  const words = tokenizeLineWords(lineText);
  if (!characterName || words.length === 0) return null;

  const isTruncated = words.length > maxWords;
  const visibleWords = isTruncated ? words.slice(0, maxWords) : words;

  const positionStyle =
    typeof x === "number" && typeof y === "number"
      ? { left: `${x}%`, top: `${Math.max(8, y - 6)}%` }
      : undefined;

  return (
    <div
      role="status"
      aria-live="polite"
      style={positionStyle}
      className="pointer-events-none absolute -translate-x-1/2 -translate-y-full z-30 max-w-[240px] rounded-xl border border-amber-400/50 bg-zinc-950/92 px-2.5 py-1.5 text-left shadow-xl backdrop-blur"
    >
      <div className="text-[10px] font-black uppercase tracking-wider text-amber-300 truncate">
        {characterName}
      </div>
      <p className="mt-0.5 text-[11px] leading-snug text-zinc-100">
        {visibleWords.map((word, idx) => (
          <React.Fragment key={`${idx}-${word}`}>
            <span
              className={
                activeWordIndex === idx
                  ? "rounded bg-amber-400/30 px-0.5 text-amber-100 font-semibold"
                  : undefined
              }
            >
              {word}
            </span>
            {idx < visibleWords.length - 1 ? " " : ""}
          </React.Fragment>
        ))}
        {isTruncated ? "…" : ""}
      </p>
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-full -translate-x-1/2 border-x-[6px] border-t-[6px] border-x-transparent border-t-amber-400/60"
      />
    </div>
  );
}
