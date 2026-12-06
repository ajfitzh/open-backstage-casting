"use client";

import React from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Music,
  RotateCcw,
} from "lucide-react";
import type {
  CharacterCastAttributionMap,
  ScriptCharacterLookupMap,
  ScriptElement,
} from "@/src/types/script";
import type {
  ResolvedElementVisibility,
} from "@/app/lib/script-rehearsal";
import type {
  LineMasteryStatus,
  MaskedLineResult,
} from "@/app/lib/script-memorization";
import CastAttributionPopover from "./CastAttributionPopover";
import MusicCuePlayer from "./MusicCuePlayer";
import ScriptCharacterBadges from "./ScriptCharacterBadges";

export type ScriptElementBlockVariant =
  | "full"
  | "cue_preview";

export interface ElementMemorizationProps {
  masked: MaskedLineResult;
  isLinePeeked: boolean;
  mastery: LineMasteryStatus;
  onToggleLinePeek: () => void;
  onToggleWordPeek: (wordIndex: number) => void;
  onSetMastery: (status: LineMasteryStatus) => void;
}

interface ScriptElementBlockProps {
  element: ScriptElement;
  variant: ScriptElementBlockVariant;
  characterById: ScriptCharacterLookupMap;
  attributionMap: CharacterCastAttributionMap;
  showSlug?: string;
  visibility?: ResolvedElementVisibility;
  hiddenCharacterLabel?: string;
  memorization?: ElementMemorizationProps;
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
  memorization,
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
    const showMemorizeControls = Boolean(
      memorization &&
        memorization.masked.isTargetLine &&
        visibility !== "hidden"
    );

    return (
      <CastAttributionPopover
        characterIds={characterIds}
        attributionMap={attributionMap}
      >
        <div
          data-testid={`script-line-${element.id}`}
          className={`rounded-2xl p-4 border transition-colors ${
            showMemorizeControls && memorization?.mastery === "got_it"
              ? "bg-emerald-950/20 border-emerald-500/35"
              : showMemorizeControls && memorization?.mastery === "needs_work"
              ? "bg-amber-950/25 border-amber-500/40"
              : element.type === "lyric"
              ? "bg-indigo-950/35 border-indigo-500/25 hover:border-indigo-400/50"
              : "bg-zinc-950/60 border-white/5 hover:border-white/20"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <ScriptCharacterBadges
              characterIds={characterIds}
              characterById={characterById}
            />

            <div className="flex flex-wrap items-center gap-1.5">
              {element.type === "lyric" && (
                <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-indigo-300">
                  <Music size={11} />
                  Lyric
                </span>
              )}

              {showMemorizeControls && memorization && (
                <>
                  <button
                    type="button"
                    data-stop-popover="true"
                    data-testid={`script-peek-line-${element.id}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      memorization.onToggleLinePeek();
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                      memorization.masked.isConcealed
                        ? "bg-amber-500/15 text-amber-200 border-amber-400/40 hover:bg-amber-500/25"
                        : "bg-zinc-900 text-zinc-300 border-white/10 hover:text-white"
                    }`}
                  >
                    {memorization.masked.isConcealed ? (
                      <Eye size={11} />
                    ) : (
                      <EyeOff size={11} />
                    )}
                    <span>
                      {memorization.masked.isConcealed ? "Peek" : "Hide"}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-stop-popover="true"
                    data-testid={`script-mastery-got-it-${element.id}`}
                    aria-pressed={memorization.mastery === "got_it"}
                    onClick={(e) => {
                      e.stopPropagation();
                      memorization.onSetMastery("got_it");
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                      memorization.mastery === "got_it"
                        ? "bg-emerald-500 text-zinc-950 border-emerald-400"
                        : "bg-zinc-900 text-zinc-400 border-white/10 hover:text-emerald-300"
                    }`}
                    title="Mark line as memorized (Got it)"
                  >
                    <CheckCircle2 size={11} />
                    <span>Got it</span>
                  </button>

                  <button
                    type="button"
                    data-stop-popover="true"
                    data-testid={`script-mastery-needs-work-${element.id}`}
                    aria-pressed={memorization.mastery === "needs_work"}
                    onClick={(e) => {
                      e.stopPropagation();
                      memorization.onSetMastery("needs_work");
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold border transition-colors ${
                      memorization.mastery === "needs_work"
                        ? "bg-amber-500 text-zinc-950 border-amber-400"
                        : "bg-zinc-900 text-zinc-400 border-white/10 hover:text-amber-300"
                    }`}
                    title="Flag line for extra practice (Needs work)"
                  >
                    <RotateCcw size={11} />
                    <span>Needs work</span>
                  </button>
                </>
              )}
            </div>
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
          ) : showMemorizeControls &&
            memorization &&
            memorization.masked.isConcealed ? (
            <p
              data-testid={`script-masked-line-${element.id}`}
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

              {memorization.masked.tokens.map((token, idx) =>
                token.kind === "whitespace" ? (
                  <React.Fragment key={`ws-${idx}`}>
                    {token.original}
                  </React.Fragment>
                ) : token.isConcealed ? (
                  <button
                    key={`w-${token.index}`}
                    type="button"
                    data-stop-popover="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      memorization.onToggleWordPeek(token.index);
                    }}
                    className="inline rounded px-0.5 font-mono text-amber-200 bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/30 transition-colors cursor-pointer"
                    title="Tap to peek this word"
                  >
                    {token.masked}
                  </button>
                ) : (
                  <span key={`w-${token.index}`}>{token.masked}</span>
                )
              )}
            </p>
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
      memorization={props.memorization}
    />
  );
}
