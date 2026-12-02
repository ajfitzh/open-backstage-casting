"use client";

import { useMemo } from "react";
import type {
  ScriptCharacter,
} from "@/src/types/script";

interface ScriptCharacterMultiSelectProps {
  characters: readonly ScriptCharacter[];
  selectedCharacterIds: readonly string[];
  onChange: (
    characterIds: readonly string[]
  ) => void;
}

export default function ScriptCharacterMultiSelect({
  characters,
  selectedCharacterIds,
  onChange,
}: ScriptCharacterMultiSelectProps) {
  const selectedCharacters = useMemo(
    () => new Set(selectedCharacterIds),
    [selectedCharacterIds]
  );

  const toggleCharacter = (
    characterId: string
  ) => {
    onChange(
      selectedCharacterIds.includes(
        characterId
      )
        ? selectedCharacterIds.filter(
            (id) => id !== characterId
          )
        : [
            ...selectedCharacterIds,
            characterId,
          ]
    );
  };

  return (
    <fieldset className="space-y-2">
      <legend className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
        Characters — Optional
      </legend>

      <div className="flex flex-wrap gap-2">
        {characters.map((character) => {
          const selected =
            selectedCharacters.has(
              character.id
            );

          return (
            <button
              key={character.id}
              type="button"
              data-stop-popover="true"
              aria-pressed={selected}
              onClick={() =>
                toggleCharacter(
                  character.id
                )
              }
              className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                selected
                  ? "border-blue-400/50 bg-blue-500/20 text-blue-100"
                  : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-white"
              }`}
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  backgroundColor:
                    character.badgeColor,
                }}
              />

              {character.scriptName}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
