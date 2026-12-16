"use client";

import React from "react";
import { Draggable, Droppable } from "@hello-pangea/dnd";
import {
  CalendarPlus,
  GripVertical,
  History,
  Mic2,
  Search,
  Sparkles,
  Star,
  Users,
  X,
} from "lucide-react";
import type { CatalogFilterKey, CatalogShow } from "@/app/lib/season-planner-helpers";
import {
  FILTER_PILLS,
  formatCastRange,
  formatCurrency,
  hasValidScore,
} from "./plannerUtils";

interface ShowBrowserSidebarProps {
  catalog: CatalogShow[];
  filteredCatalog: CatalogShow[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeFilter: CatalogFilterKey;
  onFilterChange: (f: CatalogFilterKey) => void;
  isDesktopDnd: boolean;
  selectedSeasonId: number | null;
  onAssignClick: (show: CatalogShow) => void;
  onError: (msg: string) => void;
  activeMobileTab: "board" | "catalog";
}

export default function ShowBrowserSidebar({
  catalog,
  filteredCatalog,
  searchQuery,
  onSearchChange,
  activeFilter,
  onFilterChange,
  isDesktopDnd,
  selectedSeasonId,
  onAssignClick,
  onError,
  activeMobileTab,
}: ShowBrowserSidebarProps) {
  return (
    <aside
      className={`w-full lg:w-[360px] xl:w-[380px] 2xl:w-[400px] shrink-0 lg:border-l border-zinc-800/90 bg-zinc-900/60 flex-col ${
        activeMobileTab === "catalog" ? "flex" : "hidden lg:flex"
      }`}
    >
      <div className="p-4 border-b border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-white">Show Browser</h2>
            <p className="text-[11px] text-zinc-400">
              {filteredCatalog.length} of {catalog.length} master shows
            </p>
          </div>
          <span className="hidden lg:inline text-[10px] uppercase tracking-wider font-semibold text-zinc-500">
            Drag or tap Assign
          </span>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search title, licensor, tag..."
            className="w-full rounded-lg bg-zinc-950 border border-zinc-800 pl-9 pr-8 py-2 text-sm lg:text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/60"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {FILTER_PILLS.map((pill) => {
            const active = activeFilter === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => onFilterChange(pill.key)}
                className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                  active
                    ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                    : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      <Droppable droppableId="catalog" isDropDisabled={true}>
        {(provided) => (
          <div
            ref={provided.innerRef}
            {...provided.droppableProps}
            className="flex-1 lg:overflow-y-auto p-3 space-y-2.5 lg:max-h-[calc(100vh-220px)]"
          >
            {filteredCatalog.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                No catalog shows match your filters.
              </div>
            ) : (
              filteredCatalog.map((show, index) => (
                <Draggable
                  key={show.id}
                  draggableId={`catalog:${show.id}`}
                  index={index}
                  isDragDisabled={!isDesktopDnd}
                >
                  {(dragProvided, dragSnapshot) => (
                    <div
                      ref={dragProvided.innerRef}
                      {...dragProvided.draggableProps}
                      {...(isDesktopDnd ? dragProvided.dragHandleProps : {})}
                      className={`rounded-xl border p-3 bg-zinc-950 transition-shadow ${
                        isDesktopDnd
                          ? "select-none cursor-grab active:cursor-grabbing"
                          : ""
                      } ${
                        dragSnapshot.isDragging
                          ? "border-emerald-400 shadow-lg shadow-emerald-950/60 ring-1 ring-emerald-400/50"
                          : "border-zinc-800 hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-white leading-snug">
                            {show.title}
                          </h3>
                          <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
                            {show.licensor || "Licensor TBD"}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (selectedSeasonId === null) {
                                onError(
                                  "Create or select a planning season before assigning shows."
                                );
                                return;
                              }
                              onAssignClick(show);
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-300 border border-emerald-500/30 transition-colors"
                          >
                            <CalendarPlus className="w-3 h-3" />
                            Assign
                          </button>
                          {isDesktopDnd && (
                            <GripVertical className="hidden lg:block w-4 h-4 text-zinc-600 shrink-0" />
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                        <span className="inline-flex items-center gap-1">
                          <Users className="w-3 h-3 text-zinc-500" />
                          {formatCastRange(
                            show.minimumCast,
                            show.maximumCast
                          )}
                        </span>
                        {hasValidScore(show.vocalDifficulty) && (
                          <span className="inline-flex items-center gap-1">
                            <Mic2 className="w-3 h-3 text-zinc-500" />
                            Vocal {show.vocalDifficulty}/5
                          </span>
                        )}
                        {hasValidScore(show.brandStrength) && (
                          <span className="inline-flex items-center gap-1">
                            <Star className="w-3 h-3 text-amber-400/80" />
                            Brand {show.brandStrength}/5
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        {show.timesProduced > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-900 border border-zinc-700 text-zinc-300">
                            <History className="w-2.5 h-2.5 text-sky-400" />
                            Produced {show.timesProduced}x
                            {show.lastProducedYear
                              ? ` • Last ${show.lastProducedYear}`
                              : ""}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                            <Sparkles className="w-2.5 h-2.5" />
                            New to CYT
                          </span>
                        )}

                        {show.royaltyEstimate !== null && (
                          <span className="text-[11px] font-medium text-zinc-400">
                            {formatCurrency(show.royaltyEstimate)}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </Draggable>
              ))
            )}
            {provided.placeholder}
          </div>
        )}
      </Droppable>
    </aside>
  );
}
