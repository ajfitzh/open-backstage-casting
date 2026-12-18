"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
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
import {
  resolveElementMemorization,
  type LineMasteryStatus,
  type MemorizationSessionState,
} from "@/app/lib/script-memorization";
import type { ColdReadPlaybackStatus } from "@/app/lib/script-coldread";
import { hapticLight } from "@/app/lib/haptics";
import ScriptMyLineCard from "./ScriptMyLineCard";

interface ScriptMyLinesViewProps {
  active: boolean;
  scenes: readonly ScriptScene[];
  characters: readonly ScriptCharacter[];
  assignedCharacterIds: readonly string[];
  selectedCharacterId: string;
  characterById: ScriptCharacterLookupMap;
  attributionMap: CharacterCastAttributionMap;
  onCharacterChange: (characterId: string) => void;
  memorizationState?: MemorizationSessionState;
  onToggleLinePeek?: (elementId: string) => void;
  onToggleWordPeek?: (elementId: string, wordIndex: number) => void;
  onSetLineMastery?: (elementId: string, status: LineMasteryStatus) => void;
  coldReadActiveElementId?: string | null;
  coldReadStatus?: ColdReadPlaybackStatus;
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
  memorizationState,
  onToggleLinePeek,
  onToggleWordPeek,
  onSetLineMastery,
  coldReadActiveElementId = null,
  coldReadStatus = "idle",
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

  const cardRefs = useRef(new Map<string, HTMLDivElement>());

  useEffect(() => {
    if (!active || !coldReadActiveElementId) return;
    cardRefs.current
      .get(coldReadActiveElementId)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [active, coldReadActiveElementId]);

  if (!active) return null;

  return (
    <>
      <section className="bg-white dark:bg-zinc-900 border border-amber-500/25 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserCheck
              size={16}
              className="text-amber-500 dark:text-amber-400"
            />

            <h2 className="text-xs font-black uppercase tracking-widest text-amber-700 dark:text-amber-300">
              Rehearsal Mode — Pick Your Character
            </h2>
          </div>

          <button
            type="button"
            onClick={toggleMemorizeAll}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
              memorizeMode
                ? "bg-amber-500 text-zinc-950 border-amber-400"
                : "bg-slate-100 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200 border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25"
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
                    ? "bg-slate-900 dark:bg-white text-white dark:text-zinc-950 border-slate-900 dark:border-white shadow-md"
                    : "bg-slate-100 dark:bg-zinc-950/80 text-slate-700 dark:text-zinc-300 border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/25"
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
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 text-[9px] font-black uppercase">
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
          <div className="bg-white/80 dark:bg-zinc-900/70 border border-dashed border-slate-200 dark:border-zinc-800 rounded-3xl p-10 text-center space-y-2">
            <p className="text-sm font-bold text-slate-700 dark:text-zinc-300">
              No spoken or sung lines for{" "}
              <span className="text-slate-900 dark:text-white">
                {selectedCharacter?.scriptName ||
                  "this character"}
              </span>{" "}
              in the selected scene filter.
            </p>

            <p className="text-xs text-slate-500 dark:text-zinc-500">
              Switch to All Scenes or select
              another character above.
            </p>
          </div>
        ) : (
          myLines.map((entry) => {
            const useSharedMemorization = Boolean(memorizationState?.enabled);
            const maskedLine =
              useSharedMemorization && memorizationState
                ? resolveElementMemorization(entry.element, memorizationState)
                : undefined;
            const isHidden = useSharedMemorization
              ? false
              : memorizeMode && !revealedIds[entry.element.id];

            const isColdReadActive =
              coldReadActiveElementId !== null &&
              coldReadActiveElementId === entry.element.id;
            const isColdReadActorTurn =
              isColdReadActive && coldReadStatus === "waiting_for_actor";
            const isColdReadSpeakingCue =
              isColdReadActive && coldReadStatus === "speaking_cue";

            return (
              <div
                key={entry.element.id}
                ref={(node) => {
                  if (node) {
                    cardRefs.current.set(entry.element.id, node);
                  } else {
                    cardRefs.current.delete(entry.element.id);
                  }
                }}
                className={`rounded-3xl scroll-mt-40 transition-[box-shadow] ${
                  isColdReadActorTurn
                    ? "ring-2 ring-amber-400 ring-offset-2 ring-offset-zinc-950"
                    : isColdReadSpeakingCue
                    ? "ring-2 ring-cyan-400 ring-offset-2 ring-offset-zinc-950"
                    : ""
                }`}
              >
                <ScriptMyLineCard
                  entry={entry}
                  characterById={
                    characterById
                  }
                  attributionMap={
                    attributionMap
                  }
                  accentColor={
                    selectedCharacter
                      ?.badgeColor ||
                    "#eab308"
                  }
                  isHidden={isHidden}
                  maskedLine={maskedLine}
                  mastery={
                    memorizationState?.masteryByLineId[entry.element.id] ??
                    "unmarked"
                  }
                  onToggleWordPeek={
                    onToggleWordPeek
                      ? (wordIndex) =>
                          onToggleWordPeek(entry.element.id, wordIndex)
                      : undefined
                  }
                  onSetMastery={
                    useSharedMemorization && onSetLineMastery
                      ? (status) =>
                          onSetLineMastery(entry.element.id, status)
                      : undefined
                  }
                  onToggleVisibility={() => {
                    if (useSharedMemorization && onToggleLinePeek) {
                      onToggleLinePeek(entry.element.id);
                      return;
                    }
                    if (!memorizeMode) {
                      enableMemorizeMode();
                      return;
                    }

                    toggleLineReveal(
                      entry.element.id
                    );
                  }}
                  onReveal={() => {
                    if (useSharedMemorization && onToggleLinePeek) {
                      onToggleLinePeek(entry.element.id);
                      return;
                    }
                    toggleLineReveal(
                      entry.element.id
                    );
                  }}
                />
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
