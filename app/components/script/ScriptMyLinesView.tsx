"use client";

import React, { useMemo, useState } from "react";
import {
  Eye,
  EyeOff,
  Sparkles,
  UserCheck,
} from "lucide-react";
import type {
  CharacterCastAttributionMap,
  ScriptCharacter,
  ScriptCharacterLookupMap,
  ScriptScene,
} from "@/src/types/script";
import { getMyLinesEntries } from "@/app/lib/script-helpers";
import { hapticLight } from "@/app/lib/haptics";
import CastAttributionPopover from "./CastAttributionPopover";
import ScriptCharacterBadges from "./ScriptCharacterBadges";
import ScriptElementBlock from "./ScriptElementBlock";

interface ScriptMyLinesViewProps {
  active: boolean;
  scenes: readonly ScriptScene[];
  characters: readonly ScriptCharacter[];
  assignedCharacterIds: readonly string[];
  selectedCharacterId: string;
  characterById: ScriptCharacterLookupMap;
  attributionMap: CharacterCastAttributionMap;
  onCharacterChange: (characterId: string) => void;
}

export default function ScriptMyLinesView({
  active,
  scenes,
  characters,
  assignedCharacterIds,
  selectedCharacterId,
  characterById,
  attributionMap,
  onCharacterChange,
}: ScriptMyLinesViewProps) {
  const [
    rehearsalState,
    setRehearsalState,
  ] = useState<{
    characterId: string;
    memorizeMode: boolean;
    revealedIds: Record<string, boolean>;
  }>({
    characterId: selectedCharacterId,
    memorizeMode: false,
    revealedIds: {},
  });

  let currentState = rehearsalState;

  // React supports adjusting local state during render when it is conditional
  // on a prop identity change. This preserves memorize mode while clearing
  // reveals whenever the selected character changes.
  if (
    rehearsalState.characterId !==
    selectedCharacterId
  ) {
    currentState = {
      characterId: selectedCharacterId,
      memorizeMode:
        rehearsalState.memorizeMode,
      revealedIds: {},
    };

    setRehearsalState(currentState);
  }

  const {
    memorizeMode,
    revealedIds,
  } = currentState;

  const toggleLineReveal = (
    elementId: string
  ) => {
    hapticLight();

    setRehearsalState((previous) => {
      const currentReveals =
        previous.characterId ===
        selectedCharacterId
          ? previous.revealedIds
          : {};

      return {
        characterId: selectedCharacterId,
        memorizeMode:
          previous.memorizeMode,
        revealedIds: {
          ...currentReveals,
          [elementId]:
            !currentReveals[elementId],
        },
      };
    });
  };

  const toggleMemorizeAll = () => {
    hapticLight();

    setRehearsalState((previous) => ({
      characterId: selectedCharacterId,
      memorizeMode:
        !previous.memorizeMode,
      revealedIds: {},
    }));
  };

  const enableMemorizeMode = () => {
    hapticLight();

    setRehearsalState({
      characterId: selectedCharacterId,
      memorizeMode: true,
      revealedIds: {},
    });
  };

  const myLines = useMemo(
    () =>
      selectedCharacterId
        ? getMyLinesEntries(
            [...scenes],
            selectedCharacterId
          )
        : [],
    [scenes, selectedCharacterId]
  );

  const selectedCharacter =
    selectedCharacterId
      ? characterById.get(
          selectedCharacterId
        ) || null
      : null;

  if (!active) return null;

  return (
    <>
      <section className="bg-zinc-900 border border-amber-500/25 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserCheck
              size={16}
              className="text-amber-400"
            />

            <h2 className="text-xs font-black uppercase tracking-widest text-amber-300">
              Rehearsal Mode — Pick Your Character
            </h2>
          </div>

          <button
            type="button"
            onClick={toggleMemorizeAll}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
              memorizeMode
                ? "bg-amber-500 text-zinc-950 border-amber-400"
                : "bg-zinc-950 text-zinc-200 border-white/10 hover:border-white/25"
            }`}
          >
            {memorizeMode ? (
              <Eye size={13} />
            ) : (
              <EyeOff size={13} />
            )}

            {memorizeMode
              ? "Show All Lines"
              : "Hide My Lines (Memorize)"}
          </button>
        </div>

        <div className="flex flex-wrap gap-2">
          {characters.map((character) => {
            const isSelected =
              character.id ===
              selectedCharacterId;

            const isMyAssigned =
              assignedCharacterIds.includes(
                character.id
              );

            return (
              <button
                key={character.id}
                type="button"
                onClick={() =>
                  onCharacterChange(
                    character.id
                  )
                }
                className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                  isSelected
                    ? "bg-white text-zinc-950 border-white shadow-md"
                    : "bg-zinc-950/80 text-zinc-300 border-white/10 hover:border-white/25"
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      character.badgeColor,
                  }}
                />

                <span>
                  {character.scriptName}
                </span>

                {isMyAssigned && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-black uppercase">
                    You
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <div className="space-y-4">
        {myLines.length === 0 ? (
          <div className="bg-zinc-900/70 border border-dashed border-zinc-800 rounded-3xl p-10 text-center space-y-2">
            <p className="text-sm font-bold text-zinc-300">
              No spoken or sung lines for{" "}
              <span className="text-white">
                {selectedCharacter?.scriptName ||
                  "this character"}
              </span>{" "}
              in the selected scene filter.
            </p>

            <p className="text-xs text-zinc-500">
              Switch to All Scenes or select
              another character above.
            </p>
          </div>
        ) : (
          myLines.map((entry) => {
            const isHidden =
              memorizeMode &&
              !revealedIds[entry.element.id];

            const characterIds =
              entry.element.characterIds || [];

            const accentColor =
              selectedCharacter?.badgeColor ||
              "#eab308";

            return (
              <article
                key={entry.element.id}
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
                      Page{" "}
                      {entry.element.pageNumber}
                    </span>
                  )}
                </div>

                <div className="px-4 sm:px-5 py-3.5 bg-amber-500/8 border-b border-amber-500/20 space-y-1.5">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">
                    Cue Line
                  </p>

                  {entry.cueElement ? (
                    <ScriptElementBlock
                      element={
                        entry.cueElement
                      }
                      variant="cue_preview"
                      characterById={
                        characterById
                      }
                      attributionMap={
                        attributionMap
                      }
                    />
                  ) : (
                    <p className="text-xs italic text-zinc-500">
                      Top of scene — you have
                      the opening line.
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
                      characterIds={
                        characterIds
                      }
                      attributionMap={
                        attributionMap
                      }
                    >
                      <ScriptCharacterBadges
                        characterIds={
                          characterIds
                        }
                        characterById={
                          characterById
                        }
                      />
                    </CastAttributionPopover>

                    <button
                      type="button"
                      data-stop-popover="true"
                      onClick={() => {
                        if (!memorizeMode) {
                          enableMemorizeMode();
                          return;
                        }

                        toggleLineReveal(
                          entry.element.id
                        );
                      }}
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
                      (
                      {
                        entry.element
                          .parenthetical
                      }
                      )
                    </p>
                  )}

                  {isHidden ? (
                    <button
                      type="button"
                      onClick={() =>
                        toggleLineReveal(
                          entry.element.id
                        )
                      }
                      className="w-full text-left rounded-2xl bg-zinc-950/90 border border-dashed border-amber-500/35 px-4 py-4 hover:bg-zinc-950 transition-colors"
                    >
                      <p className="text-xs font-black uppercase tracking-widest text-amber-400 mb-1">
                        Line Hidden — Tap to
                        Reveal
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
                      characterIds={
                        characterIds
                      }
                      attributionMap={
                        attributionMap
                      }
                    >
                      <p className="text-base sm:text-lg font-medium text-white leading-relaxed">
                        {entry.element.text}
                      </p>
                    </CastAttributionPopover>
                  )}
                </div>
              </article>
            );
          })
        )}
      </div>
    </>
  );
}
