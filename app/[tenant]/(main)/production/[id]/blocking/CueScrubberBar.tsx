"use client";

import React, { useEffect, useRef } from "react";
import {
  ChevronLeft,
  ChevronRight,
  FastForward,
  RotateCcw,
  Loader2,
  Check,
} from "lucide-react";
import {
  findNextKeyframeIndex,
  type SceneScriptLineDto,
} from "@/app/lib/blocking-script";
import { hapticLight } from "@/app/lib/haptics";

interface CueScrubberBarProps {
  lines: SceneScriptLineDto[];
  activeLineIndex: number;
  isKeyframeOnThisLine: boolean;
  canEdit: boolean;
  savingKeyframe: boolean;
  onSelectLine: (index: number) => void;
  onClearKeyframe: () => void;
}

export default function CueScrubberBar({
  lines,
  activeLineIndex,
  isKeyframeOnThisLine,
  canEdit,
  savingKeyframe,
  onSelectLine,
  onClearKeyframe,
}: CueScrubberBarProps) {
  const stripRef = useRef<HTMLDivElement | null>(null);
  const pillRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeLine = lines[activeLineIndex] ?? null;
  const nextMoveIndex = findNextKeyframeIndex(lines, activeLineIndex);

  const handleSelectWithHaptic = (idx: number) => {
    if (lines[idx]?.blockingState !== null && lines[idx]?.blockingState !== undefined) {
      hapticLight();
    }
    onSelectLine(idx);
  };

  useEffect(() => {
    const container = stripRef.current;
    const el = pillRefs.current[activeLineIndex];
    if (!container || !el || container.clientWidth === 0) return;
    // Scroll ONLY the horizontal strip container — never call scrollIntoView(),
    // which hijacks the outer page scroll on iOS Safari and pulls users off the 3D stage.
    const targetLeft =
      el.offsetLeft - container.clientWidth / 2 + el.clientWidth / 2;
    container.scrollTo({
      left: Math.max(0, targetLeft),
      behavior: "smooth",
    });
  }, [activeLineIndex]);

  if (!activeLine) return null;

  return (
    <div className="space-y-2 w-full max-w-full">
      {/* Active Line Banner */}
      <div
        className={`rounded-xl border px-3 py-2.5 transition ${
          isKeyframeOnThisLine
            ? "bg-amber-500/10 border-amber-500/40"
            : "bg-zinc-900/90 border-zinc-800"
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300 tabular-nums">
                #{activeLineIndex + 1} / {lines.length}
              </span>
              {activeLine.characterName && (
                <span className="text-xs font-extrabold uppercase tracking-wide text-amber-300">
                  {activeLine.characterName}:
                </span>
              )}
              {isKeyframeOnThisLine && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-amber-500 text-zinc-950">
                  MOVE
                </span>
              )}
              {savingKeyframe ? (
                <span className="inline-flex items-center gap-1 text-[10px] text-zinc-400">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  Saving…
                </span>
              ) : isKeyframeOnThisLine ? (
                <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400">
                  <Check className="w-3 h-3" />
                  Keyframe
                </span>
              ) : null}
            </div>

            <p
              className={`mt-1 text-sm leading-snug break-words ${
                activeLine.lineType === "stage_direction"
                  ? "italic text-zinc-300"
                  : activeLine.lineType === "lyric"
                  ? "text-indigo-200 font-medium"
                  : "text-white font-medium"
              }`}
            >
              {activeLine.lineType === "dialogue"
                ? `"${activeLine.lineText}"`
                : activeLine.lineText}
            </p>
          </div>

          {canEdit && isKeyframeOnThisLine && (
            <button
              type="button"
              onClick={onClearKeyframe}
              disabled={savingKeyframe}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-zinc-950/90 hover:bg-red-500/15 text-zinc-300 hover:text-red-300 border border-zinc-700 hover:border-red-500/40 transition shrink-0"
              title="Clear blocking keyframe on this line and inherit the previous position"
            >
              <RotateCcw className="w-3 h-3" />
              <span className="hidden sm:inline">Clear Move on This Line</span>
              <span className="sm:hidden">Clear Move</span>
            </button>
          )}
        </div>
      </div>

      {/* Controls Row: Prev / Next / Jump to Next Move */}
      <div className="flex items-center justify-between gap-2 select-none [-webkit-touch-callout:none]">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleSelectWithHaptic(Math.max(0, activeLineIndex - 1))}
            disabled={activeLineIndex <= 0}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-zinc-800 disabled:opacity-35 transition select-none touch-manipulation [-webkit-touch-callout:none]"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Prev</span>
          </button>
          <button
            type="button"
            onClick={() =>
              handleSelectWithHaptic(Math.min(lines.length - 1, activeLineIndex + 1))
            }
            disabled={activeLineIndex >= lines.length - 1}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 text-zinc-100 border border-zinc-800 disabled:opacity-35 transition select-none touch-manipulation [-webkit-touch-callout:none]"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            if (nextMoveIndex !== null) {
              handleSelectWithHaptic(nextMoveIndex);
            }
          }}
          disabled={nextMoveIndex === null}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/35 disabled:opacity-35 transition select-none touch-manipulation [-webkit-touch-callout:none]"
          title={
            nextMoveIndex !== null
              ? `Jump to line #${nextMoveIndex + 1}`
              : "No more stage moves ahead in this scene"
          }
        >
          <FastForward className="w-3.5 h-3.5" />
          <span>Jump to Next Move</span>
        </button>
      </div>

      {/* Horizontal iOS-style swipe/scroll cue scrubber */}
      <div
        ref={stripRef}
        className="flex items-center gap-1.5 overflow-x-auto snap-x snap-mandatory pb-1.5 -mx-1 px-1 select-none [-webkit-touch-callout:none]"
        style={{ WebkitOverflowScrolling: "touch" }}
        aria-label="Script Cue Scrubber"
      >
        {lines.map((line, idx) => {
          const isActive = idx === activeLineIndex;
          const hasMove = line.blockingState !== null;
          const shortSnippet =
            line.lineText.length > 26
              ? `${line.lineText.slice(0, 26)}…`
              : line.lineText;

          return (
            <button
              key={line.id}
              ref={(el) => {
                pillRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => handleSelectWithHaptic(idx)}
              className={`snap-center shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] border transition max-w-[230px] select-none touch-manipulation [-webkit-touch-callout:none] ${
                isActive
                  ? "bg-amber-500 text-zinc-950 border-amber-400 font-bold shadow-sm"
                  : hasMove
                  ? "bg-zinc-900 text-zinc-100 border-amber-500/45 hover:bg-zinc-800"
                  : "bg-zinc-900/70 text-zinc-400 border-zinc-800 hover:bg-zinc-800 hover:text-zinc-200"
              }`}
            >
              {hasMove && (
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isActive ? "bg-zinc-950" : "bg-amber-400"
                  }`}
                />
              )}
              <span
                className={`font-mono text-[10px] shrink-0 ${
                  isActive ? "text-zinc-900" : "text-zinc-500"
                }`}
              >
                #{idx + 1}
              </span>
              {line.characterName && (
                <span className="font-bold uppercase shrink-0">
                  {line.characterName.slice(0, 12)}
                </span>
              )}
              <span className="truncate opacity-85">
                {line.characterName ? `• "${shortSnippet}"` : shortSnippet}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
