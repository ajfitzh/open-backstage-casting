"use client";

import React from "react";
import {
  Eye,
  EyeOff,
} from "lucide-react";
import type {
  CharacterCastAttributionMap,
  ScriptCharacterLookupMap,
} from "@/src/types/script";
import type {
  MyLineEntry,
} from "@/app/lib/script-helpers";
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
}

export default function ScriptMyLineCard({
  entry,
  characterById,
  attributionMap,
  accentColor,
  isHidden,
  onToggleVisibility,
  onReveal,
}: ScriptMyLineCardProps) {
  const characterIds =
    entry.element.characterIds || [];

  return (
    <article
      data-testid={`my-line-card-${entry.element.id}`}
      className="bg-zinc-900 border border-white/10 rounded-3xl overflow-hidden shadow-xl"
    >
      <div className="px-4 sm:px-5 py-2.5 bg-zinc-950/80 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
        <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
          Act {entry.act}, Sc{" "}
          {entry.sceneNumber} —{" "}
          {entry.sceneTitle}
        </span>

        {entry.element.pageNumber !==
          undefined && (
          <span className="text-[10px] font-bold text-zinc-500">
            Page {entry.element.pageNumber}
          </span>
        )}
      </div>

      <div className="px-4 sm:px-5 py-3.5 bg-amber-500/8 border-b border-amber-500/20 space-y-1.5">
        <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">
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
          <p className="text-xs italic text-zinc-500">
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

          <button
            type="button"
            data-stop-popover="true"
            onClick={onToggleVisibility}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-[11px] font-bold text-zinc-300 hover:text-white transition-colors"
          >
            {isHidden ? (
              <Eye size={12} />
            ) : (
              <EyeOff size={12} />
            )}

            {isHidden
              ? "Tap to Reveal"
              : "Hide Line"}
          </button>
        </div>

        {entry.element.parenthetical && (
          <p className="text-xs italic text-zinc-400">
            ({entry.element.parenthetical})
          </p>
        )}

        {isHidden ? (
          <button
            type="button"
            onClick={onReveal}
            className="w-full text-left rounded-2xl bg-zinc-950/90 border border-dashed border-amber-500/35 px-4 py-4 hover:bg-zinc-950 transition-colors"
          >
            <p className="text-xs font-black uppercase tracking-widest text-amber-400 mb-1">
              Line Hidden — Tap to Reveal
            </p>

            <p
              aria-hidden="true"
              className="text-sm text-zinc-600 blur-sm select-none"
            >
              {entry.element.text}
            </p>
          </button>
        ) : (
          <CastAttributionPopover
            characterIds={characterIds}
            attributionMap={attributionMap}
          >
            <p className="text-base sm:text-lg font-medium text-white leading-relaxed">
              {entry.element.text}
            </p>
          </CastAttributionPopover>
        )}
      </div>
    </article>
  );
}
