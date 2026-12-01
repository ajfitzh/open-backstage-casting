"use client";

import React from "react";
import type {
  ScriptCharacterLookupMap,
} from "@/src/types/script";

interface ScriptCharacterBadgesProps {
  characterIds: readonly string[];
  characterById: ScriptCharacterLookupMap;
}

export default function ScriptCharacterBadges({
  characterIds,
  characterById,
}: ScriptCharacterBadgesProps) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {characterIds.map((characterId) => {
        const character =
          characterById.get(characterId);

        const color =
          character?.badgeColor || "#71717a";

        const label =
          character?.scriptName ||
          characterId
            .replace(/-/g, " ")
            .toUpperCase();

        return (
          <span
            key={characterId}
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border border-white/10 bg-zinc-950/80 text-white"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{
                backgroundColor: color,
              }}
            />
            {label}
          </span>
        );
      })}
    </div>
  );
}
