"use client";

import React from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  RotateCcw,
} from "lucide-react";
import type {
  CharacterCastAttributionMap,
  ScriptCharacterLookupMap,
} from "@/src/types/script";
import type {
  MyLineEntry,
} from "@/app/lib/script-helpers";
import type {
  LineMasteryStatus,
  MaskedLineResult,
} from "@/app/lib/script-memorization";
import CastAttributionPopover from "./CastAttributionPopover";
import ScriptCharacterBadges from "./ScriptCharacterBadges";
import ScriptElementBlock from "./ScriptElementBlock";

interface ScriptMyLineCardProps {
  entry: MyLineEntry;
  characterById: ScriptCharacterLookupMap;
  attributionMap: CharacterCastAttributionMap;
  accentColor: string;
  isHidden: boolean;
  onToggleVisibility: () => void;
  onReveal: () => void;
  maskedLine?: MaskedLineResult;
  mastery?: LineMasteryStatus;
  onToggleWordPeek?: (wordIndex: number) => void;
  onSetMastery?: (status: LineMasteryStatus) => void;
}

export default function ScriptMyLineCard({
  entry,
  characterById,
  attributionMap,
  accentColor,
  isHidden,
  onToggleVisibility,
  onReveal,
  maskedLine,
  mastery = "unmarked",
  onToggleWordPeek,
  onSetMastery,
}: ScriptMyLineCardProps) {
  const characterIds =
    entry.element.characterIds || [];
  const showProgressiveMask = Boolean(maskedLine && maskedLine.isConcealed);

  return (
    <article
      data-testid={`my-line-card-${entry.element.id}`}
      className={`bg-white dark:bg-zinc-900 border rounded-3xl overflow-hidden shadow-xl ${
        mastery === "got_it"
          ? "border-emerald-500/40"
          : mastery === "needs_work"
          ? "border-amber-500/45"
          : "border-slate-200 dark:border-white/10"
      }`}
    >
      <div className="px-4 sm:px-5 py-2.5 bg-slate-50 dark:bg-zinc-950/80 border-b border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400">
          Act {entry.act}, Sc{" "}
          {entry.sceneNumber} —{" "}
          {entry.sceneTitle}
        </span>

        {entry.element.pageNumber !==
          undefined && (
          <span className="text-[10px] font-bold text-slate-500 dark:text-zinc-500">
            Page {entry.element.pageNumber}
          </span>
        )}
      </div>

      <div className="px-4 sm:px-5 py-3.5 bg-amber-500/8 border-b border-amber-500/20 space-y-1.5">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-600 dark:text-amber-400">
          Cue Line
        </p>

        {entry.cueElement ? (
          <ScriptElementBlock
            element={entry.cueElement}
            variant="cue_preview"
            characterById={characterById}
            attributionMap={attributionMap}
          />
        ) : (
          <p className="text-xs italic text-slate-500 dark:text-zinc-500">
            Top of scene — you have the
            opening line.
          </p>
        )}
      </div>

      <div
        className="p-4 sm:p-5 space-y-3"
        style={{
          borderLeft:
            `4px solid ${accentColor}`,
        }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CastAttributionPopover
            characterIds={characterIds}
            attributionMap={attributionMap}
          >
            <ScriptCharacterBadges
              characterIds={characterIds}
              characterById={characterById}
            />
          </CastAttributionPopover>

          <div className="flex flex-wrap items-center gap-1.5">
            {onSetMastery && (
              <>
                <button
                  type="button"
                  data-stop-popover="true"
                  aria-pressed={mastery === "got_it"}
                  onClick={() => onSetMastery("got_it")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                    mastery === "got_it"
                      ? "bg-emerald-500 text-zinc-950 border-emerald-400"
                      : "bg-slate-100 dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/10 hover:text-emerald-700 dark:hover:text-emerald-300"
                  }`}
                >
                  <CheckCircle2 size={12} />
                  <span>Got it</span>
                </button>
                <button
                  type="button"
                  data-stop-popover="true"
                  aria-pressed={mastery === "needs_work"}
                  onClick={() => onSetMastery("needs_work")}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-bold border transition-colors ${
                    mastery === "needs_work"
                      ? "bg-amber-500 text-zinc-950 border-amber-400"
                      : "bg-slate-100 dark:bg-zinc-950 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/10 hover:text-amber-700 dark:hover:text-amber-300"
                  }`}
                >
                  <RotateCcw size={12} />
                  <span>Needs work</span>
                </button>
              </>
            )}

            <button
              type="button"
              data-stop-popover="true"
              onClick={onToggleVisibility}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-zinc-950 hover:bg-slate-200 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-700 dark:text-zinc-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {isHidden || showProgressiveMask ? (
                <Eye size={12} />
              ) : (
                <EyeOff size={12} />
              )}

              {isHidden || showProgressiveMask
                ? "Tap to Reveal"
                : "Hide Line"}
            </button>
          </div>
        </div>

        {entry.element.parenthetical && (
          <p className="text-xs italic text-slate-600 dark:text-zinc-400">
            ({entry.element.parenthetical})
          </p>
        )}

        {showProgressiveMask && maskedLine ? (
          <div className="rounded-2xl bg-slate-50 dark:bg-zinc-950/90 border border-dashed border-amber-500/35 px-4 py-4">
            <p className="text-base sm:text-lg font-medium text-slate-900 dark:text-white leading-relaxed">
              {maskedLine.tokens.map((token, idx) =>
                token.kind === "whitespace" ? (
                  <React.Fragment key={`ws-${idx}`}>
                    {token.original}
                  </React.Fragment>
                ) : token.isConcealed ? (
                  <button
                    key={`w-${token.index}`}
                    type="button"
                    data-stop-popover="true"
                    onClick={() => onToggleWordPeek?.(token.index)}
                    className="inline rounded px-0.5 font-mono text-amber-700 dark:text-amber-200 bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 transition-colors cursor-pointer"
                    title="Tap to peek this word"
                  >
                    {token.masked}
                  </button>
                ) : (
                  <span key={`w-${token.index}`}>{token.masked}</span>
                )
              )}
            </p>
          </div>
        ) : isHidden ? (
          <button
            type="button"
            onClick={onReveal}
            className="w-full text-left rounded-2xl bg-slate-50 dark:bg-zinc-950/90 border border-dashed border-amber-500/35 px-4 py-4 hover:bg-slate-100 dark:hover:bg-zinc-950 transition-colors"
          >
            <p className="text-xs font-black uppercase tracking-widest text-amber-600 dark:text-amber-400 mb-1">
              Line Hidden — Tap to Reveal
            </p>

            <p
              aria-hidden="true"
              className="text-sm text-slate-400 dark:text-zinc-600 blur-sm select-none"
            >
              {entry.element.text}
            </p>
          </button>
        ) : (
          <CastAttributionPopover
            characterIds={characterIds}
            attributionMap={attributionMap}
          >
            <p className="text-base sm:text-lg font-medium text-slate-900 dark:text-white leading-relaxed">
              {entry.element.text}
            </p>
          </CastAttributionPopover>
        )}
      </div>
    </article>
  );
}
