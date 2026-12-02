"use client";

import React from "react";
import {
  EyeOff,
  Music,
} from "lucide-react";
import type {
  CharacterCastAttributionMap,
  ScriptCharacterLookupMap,
  ScriptElement,
} from "@/src/types/script";
import type {
  ResolvedElementVisibility,
} from "@/app/lib/script-rehearsal";
import CastAttributionPopover from "./CastAttributionPopover";
import MusicCuePlayer from "./MusicCuePlayer";
import ScriptCharacterBadges from "./ScriptCharacterBadges";

export type ScriptElementBlockVariant =
  | "full"
  | "cue_preview";

interface ScriptElementBlockProps {
  element: ScriptElement;
  variant: ScriptElementBlockVariant;
  characterById: ScriptCharacterLookupMap;
  attributionMap: CharacterCastAttributionMap;
  showSlug?: string;
  visibility?: ResolvedElementVisibility;
  hiddenCharacterLabel?: string;
}

function CuePreview({
  element,
  characterById,
  attributionMap,
}: Pick<
  ScriptElementBlockProps,
  "element" | "characterById" | "attributionMap"
>) {
  const characterIds = element.characterIds || [];

  if (element.type === "musical_cue") {
    return (
      <div className="flex items-start gap-2 text-xs text-amber-200/90">
        <Music
          size={13}
          className="text-amber-400 shrink-0 mt-0.5"
        />
        <span className="font-bold uppercase tracking-wide">
          {element.text}
        </span>
      </div>
    );
  }

  if (
    element.type === "stage_direction" ||
    element.type === "transition"
  ) {
    return (
      <p className="text-xs italic text-zinc-300 leading-relaxed">
        {element.text}
      </p>
    );
  }

  const content = (
    <div className="space-y-1">
      {characterIds.length > 0 && (
        <ScriptCharacterBadges
          characterIds={characterIds}
          characterById={characterById}
        />
      )}

      {element.parenthetical && (
        <p className="text-[11px] italic text-zinc-400">
          ({element.parenthetical})
        </p>
      )}

      <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
        {element.text}
      </p>
    </div>
  );

  if (characterIds.length > 0) {
    return (
      <CastAttributionPopover
        characterIds={characterIds}
        attributionMap={attributionMap}
      >
        {content}
      </CastAttributionPopover>
    );
  }

  return content;
}

function FullElement({
  element,
  characterById,
  attributionMap,
  showSlug,
  visibility = "normal",
  hiddenCharacterLabel = "selected character",
}: Omit<ScriptElementBlockProps, "variant">) {
  if (element.type === "musical_cue") {
    return (
      <div>
        <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-200">
          <Music
            size={15}
            className="text-amber-400 shrink-0"
          />

          <span className="text-xs font-black italic uppercase tracking-wider">
            {element.text}
          </span>
        </div>

        {element.musicAttachment && showSlug && (
          <MusicCuePlayer
            showSlug={showSlug}
            attachment={element.musicAttachment}
          />
        )}
      </div>
    );
  }

  if (element.type === "song") {
    return (
      <div className="rounded-2xl border border-purple-500/30 bg-purple-950/30 px-4 py-3 text-center">
        <p className="text-sm font-black uppercase tracking-[0.16em] text-purple-200">
          <span
            aria-hidden="true"
            className="mr-1.5 text-purple-400"
          >
            ♪
          </span>
          {element.text}
        </p>
      </div>
    );
  }

  if (
    element.type === "cue" ||
    element.type === "vamp" ||
    element.type === "underscore"
  ) {
    return (
      <div className="flex items-start gap-2 rounded-2xl border border-cyan-500/20 bg-cyan-950/20 px-4 py-2.5">
        <Music
          size={13}
          className="mt-0.5 shrink-0 text-cyan-400"
        />

        <div className="space-y-0.5">
          <p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
            {element.type === "vamp"
              ? "Vamp"
              : element.type === "underscore"
              ? "Underscore"
              : "Cue"}
          </p>

          <p className="text-xs italic leading-relaxed text-cyan-100/90">
            {element.text}
          </p>
        </div>
      </div>
    );
  }

  if (element.type === "stage_direction") {
    return (
      <div className="pl-4 border-l-2 border-zinc-700 py-1">
        <p className="text-xs sm:text-sm italic text-zinc-400 leading-relaxed">
          {element.text}
        </p>
      </div>
    );
  }

  if (element.type === "transition") {
    return (
      <div className="text-right">
        <span className="text-xs font-black uppercase tracking-widest text-zinc-400">
          {element.text}
        </span>
      </div>
    );
  }

  if (
    element.type === "dialogue" ||
    element.type === "lyric"
  ) {
    const characterIds =
      element.characterIds || [];

    return (
      <CastAttributionPopover
        characterIds={characterIds}
        attributionMap={attributionMap}
      >
        <div
          data-testid={`script-line-${element.id}`}
          className={`rounded-2xl p-4 border transition-colors ${
            element.type === "lyric"
              ? "bg-indigo-950/35 border-indigo-500/25 hover:border-indigo-400/50"
              : "bg-zinc-950/60 border-white/5 hover:border-white/20"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <ScriptCharacterBadges
              characterIds={characterIds}
              characterById={characterById}
            />

            {element.type === "lyric" && (
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-indigo-300">
                <Music size={11} />
                Lyric
              </span>
            )}
          </div>

          {element.parenthetical &&
            visibility !== "hidden" && (
              <p className="text-xs italic text-zinc-400 mb-1">
                ({element.parenthetical})
              </p>
            )}

          {visibility === "hidden" ? (
            <div
              data-testid={`script-hidden-line-${element.id}`}
              className="flex items-center gap-2 rounded-xl border border-dashed border-amber-500/35 bg-amber-500/5 px-3 py-3 text-amber-200"
            >
              <EyeOff
                size={14}
                className="shrink-0 text-amber-400"
              />

              <p className="text-xs font-bold uppercase tracking-wider">
                Line hidden for {hiddenCharacterLabel}
              </p>
            </div>
          ) : (
            <p
              className={`text-sm sm:text-base leading-relaxed ${
                element.type === "lyric"
                  ? "italic text-indigo-100"
                  : "text-zinc-100"
              }`}
            >
              {element.type === "lyric" &&
                !/^[♪♫]/.test(
                  element.text.trim()
                ) && (
                  <span
                    aria-hidden="true"
                    className="mr-1 text-indigo-300"
                  >
                    ♪
                  </span>
                )}

              {element.text}
            </p>
          )}
        </div>
      </CastAttributionPopover>
    );
  }

  return null;
}

export default function ScriptElementBlock(
  props: ScriptElementBlockProps
) {
  if (props.variant === "cue_preview") {
    return (
      <CuePreview
        element={props.element}
        characterById={props.characterById}
        attributionMap={props.attributionMap}
      />
    );
  }

  return (
    <FullElement
      element={props.element}
      characterById={props.characterById}
      attributionMap={props.attributionMap}
      showSlug={props.showSlug}
      visibility={props.visibility}
      hiddenCharacterLabel={
        props.hiddenCharacterLabel
      }
    />
  );
}
