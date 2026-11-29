"use client";

import React, { useEffect, useRef, useState } from "react";
import { Users, UserRound } from "lucide-react";
import type {
  CharacterCastAttribution,
  CharacterCastAttributionMap,
} from "@/src/types/script";

interface CastAttributionPopoverProps {
  characterIds: string[];
  attributionMap: CharacterCastAttributionMap;
  children: React.ReactNode;
  className?: string;
}

function getInitials(name: string): string {
  const parts = (name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function CastAttributionPopover({
  characterIds,
  attributionMap,
  children,
  className = "",
}: CastAttributionPopoverProps) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isOpen = hovered || pinned;

  const entries: CharacterCastAttribution[] = characterIds.map((id) => {
    const existing = attributionMap[id];
    if (existing) return existing;
    return {
      characterId: id,
      scriptName: id.replace(/-/g, " ").toUpperCase(),
      badgeColor: "#71717a",
      actors: [],
    };
  });

  const isUnison = entries.length > 1;

  useEffect(() => {
    if (!pinned) return;

    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setPinned(false);
        setHovered(false);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPinned(false);
        setHovered(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [pinned]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const handleMouseEnter = () => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setHovered(true);
  };

  const handleMouseLeave = () => {
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(() => {
      setHovered(false);
    }, 120);
  };

  const handleClick = (e: React.MouseEvent) => {
    // Allow clicking inner buttons (like Tap-to-Reveal) without stealing their action
    const target = e.target as HTMLElement | null;
    if (target?.closest("[data-stop-popover='true']")) return;
    setPinned((prev) => !prev);
  };

  return (
    <div
      ref={containerRef}
      className={`relative ${className}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <div
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setPinned((prev) => !prev);
          }
        }}
        className="cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/60 rounded-xl"
      >
        {children}
      </div>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Cast attribution"
          data-testid="cast-attribution-popover"
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          className="absolute left-0 bottom-full mb-2 z-50 w-72 max-w-[calc(100vw-2rem)] rounded-2xl bg-zinc-900/98 border border-white/15 shadow-2xl backdrop-blur-xl p-3.5 text-left animate-in fade-in zoom-in-95 duration-150"
        >
          <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-white/10">
            <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-zinc-400">
              {isUnison ? <Users size={12} className="text-emerald-400" /> : <UserRound size={12} className="text-blue-400" />}
              {isUnison ? `Unison / Ensemble (${entries.length})` : "Cast Attribution"}
            </span>
            {pinned && (
              <button
                type="button"
                data-stop-popover="true"
                onClick={(e) => {
                  e.stopPropagation();
                  setPinned(false);
                  setHovered(false);
                }}
                className="text-[10px] font-bold text-zinc-500 hover:text-white px-1.5 py-0.5 rounded"
              >
                Close
              </button>
            )}
          </div>

          <div className="space-y-2.5 max-h-60 overflow-y-auto custom-scrollbar pr-0.5">
            {entries.map((entry) => (
              <div key={entry.characterId} className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 ring-2 ring-white/10"
                    style={{ backgroundColor: entry.badgeColor || "#71717a" }}
                  />
                  <span className="text-xs font-black tracking-wide text-white uppercase">
                    {entry.scriptName}
                  </span>
                </div>

                {entry.actors.length > 0 ? (
                  <div className="pl-4 space-y-1.5">
                    {entry.actors.map((actor, idx) => (
                      <div
                        key={`${entry.characterId}-${actor.personId ?? actor.actorName}-${idx}`}
                        className="flex items-center gap-2.5 bg-zinc-950/70 border border-white/5 rounded-xl px-2.5 py-1.5"
                      >
                        {actor.avatar ? (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img
                            src={actor.avatar}
                            alt={actor.actorName}
                            className="w-7 h-7 rounded-full object-cover object-top shrink-0 border border-white/10"
                          />
                        ) : (
                          <div
                            className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-black text-zinc-950 shrink-0"
                            style={{ backgroundColor: entry.badgeColor || "#e4e4e7" }}
                          >
                            {getInitials(actor.actorName)}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {actor.actorName}
                          </p>
                          {actor.roleName &&
                            actor.roleName.toLowerCase() !== entry.scriptName.toLowerCase() && (
                              <p className="text-[10px] text-zinc-400 truncate">
                                {actor.roleName}
                              </p>
                            )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="pl-4 text-[11px] font-semibold text-zinc-500 italic">
                    Unassigned / Open Role
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
