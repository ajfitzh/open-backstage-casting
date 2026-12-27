"use client";

import React from "react";
import Link from "next/link";
import {
  ListChecks,
  Move,
  CalendarPlus,
  Sparkles,
  Search,
} from "lucide-react";
import { ROLE_THEMES, type JudgeRole } from "./AuditionsClient";

export interface AuditionDeckFilterBarProps {
  productionTitle: string;
  productionId: number;
  judgeName: string;
  judgeRole: JudgeRole;
  onJudgeRoleChange: (role: JudgeRole) => void;
  workspaceMode: "deck" | "dance";
  onWorkspaceModeChange: (mode: "deck" | "dance") => void;
  myScoredCount: number;
  totalPerformers: number;
  calledBackCount: number;
  sortedSlots: string[];
  selectedSlot: string;
  onSelectSlot: (slot: string) => void;
  slotCounts: Map<string, number>;
  searchQuery: string;
  onSearchQueryChange: (q: string) => void;
  statusFilter: "all" | "checked_in" | "unscored" | "called_back" | "has_video";
  onStatusFilterChange: (
    status: "all" | "checked_in" | "unscored" | "called_back" | "has_video"
  ) => void;
  maxHeight: number;
  onMaxHeightChange: (h: number) => void;
  rangeFilter: string;
  onRangeFilterChange: (r: string) => void;
  onOpenSlotBuilder: () => void;
}

export function AuditionDeckFilterBar({
  productionTitle,
  productionId,
  judgeName,
  judgeRole,
  onJudgeRoleChange,
  workspaceMode,
  onWorkspaceModeChange,
  myScoredCount,
  totalPerformers,
  calledBackCount,
  sortedSlots,
  selectedSlot,
  onSelectSlot,
  slotCounts,
  searchQuery,
  onSearchQueryChange,
  statusFilter,
  onStatusFilterChange,
  maxHeight,
  onMaxHeightChange,
  rangeFilter,
  onRangeFilterChange,
  onOpenSlotBuilder,
}: AuditionDeckFilterBarProps) {
  return (
    <header
      className={`px-4 py-3 md:px-6 md:py-4 border-b-2 bg-zinc-950 ${ROLE_THEMES[judgeRole].color} shrink-0 space-y-3`}
    >
      <div className="flex flex-col md:flex-row justify-between md:items-center gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-lg md:text-2xl font-black italic uppercase tracking-tight">
              Audition Deck
            </h1>
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-400 border border-blue-500/30">
              {productionTitle}
            </span>
            <span className="text-[10px] font-bold text-zinc-400">
              {myScoredCount}/{totalPerformers} Scored by You
            </span>
          </div>
          <div className="flex items-center gap-2 mt-1 flex-wrap">
            <span className="text-[10px] uppercase text-zinc-400 font-bold">
              {judgeName}
            </span>
            <span className="text-zinc-700">•</span>
            <select
              value={judgeRole}
              onChange={(e) => onJudgeRoleChange(e.target.value as JudgeRole)}
              aria-label="Judge Discipline"
              className="bg-zinc-900 border border-white/10 rounded px-2 py-0.5 text-[10px] font-black uppercase text-zinc-200 outline-none cursor-pointer"
            >
              <option value="Director">Director (Acting)</option>
              <option value="Music">Music Director (Vocal)</option>
              <option value="Choreographer">Choreographer (Dance)</option>
              <option value="Drop-In">Panel Judge</option>
              <option value="Admin">Producer / Admin</option>
            </select>
          </div>
        </div>

        {/* Mode Switcher + Callbacks Link */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onWorkspaceModeChange("deck")}
            className={`px-3.5 min-h-[40px] rounded-xl text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap border transition-colors ${
              workspaceMode === "deck"
                ? "bg-white text-black border-white"
                : "bg-zinc-900 text-zinc-300 border-white/10 hover:text-white"
            }`}
          >
            <ListChecks size={14} /> Panel Deck
          </button>
          <button
            type="button"
            onClick={() => onWorkspaceModeChange("dance")}
            className={`px-3.5 min-h-[40px] rounded-xl text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap border transition-colors ${
              workspaceMode === "dance"
                ? "bg-emerald-600 text-white border-emerald-400"
                : "bg-zinc-900 text-zinc-300 border-white/10 hover:text-white"
            }`}
          >
            <Move size={14} /> Dance Mode
          </button>
          <button
            type="button"
            onClick={onOpenSlotBuilder}
            className="px-3.5 min-h-[40px] rounded-xl text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-white/10 transition-colors"
            title="Bulk-generate standardized audition time slots"
          >
            <CalendarPlus size={14} /> + Slots
          </button>
          <Link
            href={`/production/${productionId}/callbacks`}
            className="px-3.5 min-h-[40px] rounded-xl text-[11px] font-bold uppercase tracking-wider flex items-center gap-1.5 whitespace-nowrap bg-purple-600/20 hover:bg-purple-600/30 text-purple-200 border border-purple-500/40 transition-colors"
          >
            <Sparkles size={14} /> Callbacks ({calledBackCount})
          </Link>
        </div>
      </div>

      {workspaceMode === "deck" && (
        <>
          {/* Standardized Slot Selector Pills */}
          {sortedSlots.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <button
                type="button"
                onClick={() => onSelectSlot("ALL")}
                className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase whitespace-nowrap transition-colors border ${
                  selectedSlot === "ALL"
                    ? "bg-blue-600 border-blue-400 text-white"
                    : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white"
                }`}
              >
                All Slots ({totalPerformers})
              </button>
              {sortedSlots.map((slot) => (
                <button
                  key={slot}
                  type="button"
                  onClick={() => onSelectSlot(slot)}
                  className={`px-3 py-1.5 rounded-full text-[10px] font-black uppercase whitespace-nowrap transition-colors border ${
                    selectedSlot === slot
                      ? "bg-blue-600 border-blue-400 text-white"
                      : "bg-zinc-900 border-white/10 text-zinc-400 hover:text-white"
                  }`}
                >
                  {slot} ({slotCounts.get(slot) || 0})
                </button>
              ))}
            </div>
          )}

          {/* Search & Filter Controls */}
          <div className="flex flex-col lg:flex-row gap-2">
            <div className="relative flex-1">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
              />
              <input
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                className="w-full bg-zinc-900 border border-white/10 rounded-xl py-2 pl-9 pr-3 text-xs focus:border-blue-500 outline-none text-white placeholder:text-zinc-500"
                placeholder="Search name, #number, song, or preferred role..."
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "checked_in", label: "Checked In" },
                  { id: "unscored", label: "Needs My Score" },
                  { id: "called_back", label: "Called Back" },
                  { id: "has_video", label: "Has Video" },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onStatusFilterChange(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase whitespace-nowrap border transition-colors ${
                    statusFilter === f.id
                      ? "bg-zinc-100 text-black border-white"
                      : "bg-zinc-900 text-zinc-400 border-white/10 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}

              <div className="flex items-center gap-2 bg-zinc-900 rounded-lg px-2.5 py-1.5 border border-white/10 shrink-0">
                <span className="text-[10px] text-zinc-500 font-bold uppercase">Max Ht</span>
                <input
                  type="range"
                  aria-label="Maximum height filter"
                  min="36"
                  max="84"
                  value={maxHeight}
                  onChange={(e) => onMaxHeightChange(parseInt(e.target.value, 10))}
                  className="w-20 accent-blue-500 h-1 bg-zinc-800 rounded-lg cursor-pointer"
                />
                <span className="text-[10px] text-zinc-300 font-mono w-7 text-right">
                  {maxHeight >= 84
                    ? "Any"
                    : `${Math.floor(maxHeight / 12)}'${maxHeight % 12}"`}
                </span>
              </div>

              <select
                value={rangeFilter}
                onChange={(e) => onRangeFilterChange(e.target.value)}
                aria-label="Filter by Vocal Range"
                className="bg-zinc-900 border border-white/10 rounded-lg px-2.5 py-1.5 text-zinc-300 text-[10px] outline-none uppercase font-bold cursor-pointer shrink-0"
              >
                <option value="all">Any Range</option>
                <option value="soprano">Soprano</option>
                <option value="mezzo">Mezzo</option>
                <option value="alto">Alto</option>
                <option value="tenor">Tenor</option>
                <option value="baritone">Baritone</option>
                <option value="bass">Bass</option>
              </select>
            </div>
          </div>
        </>
      )}
    </header>
  );
}
