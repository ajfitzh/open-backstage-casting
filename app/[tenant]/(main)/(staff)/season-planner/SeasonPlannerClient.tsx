"use client";

import React from "react";
import { DragDropContext } from "@hello-pangea/dnd";
import { BookOpen, LayoutGrid } from "lucide-react";
import type {
  CatalogShow,
  PlannedProduction,
  SeasonOption,
} from "@/app/lib/season-planner-helpers";
import { useSeasonPlannerState } from "./useSeasonPlannerState";
import SeasonPlannerHeader from "./parts/SeasonPlannerHeader";
import SeasonBoard from "./parts/SeasonBoard";
import ShowBrowserSidebar from "./parts/ShowBrowserSidebar";
import SlotBrowserModal from "./parts/SlotBrowserModal";
import SlotPickerModal from "./parts/SlotPickerModal";
import NewSeasonModal from "./parts/NewSeasonModal";

interface SeasonPlannerClientProps {
  tenant: string;
  initialSeasons: SeasonOption[];
  catalog: CatalogShow[];
  initialProductions: PlannedProduction[];
  currentYear?: number;
}

export default function SeasonPlannerClient(props: SeasonPlannerClientProps) {
  const { catalog } = props;
  const state = useSeasonPlannerState(props);

  return (
    <div className="flex flex-col min-h-screen bg-zinc-950 text-zinc-100">
      <SeasonPlannerHeader
        seasons={state.seasons}
        selectedSeasonId={state.selectedSeasonId}
        onSelectSeasonId={state.setSelectedSeasonId}
        onOpenNewSeasonModal={() => state.setShowNewSeasonModal(true)}
        summary={state.summary}
        summaryExpandedMobile={state.summaryExpandedMobile}
        onToggleSummaryMobile={() =>
          state.setSummaryExpandedMobile((prev) => !prev)
        }
        errorBanner={state.errorBanner}
        onDismissError={() => state.setErrorBanner(null)}
        statusNotice={state.statusNotice}
        onDismissNotice={() => state.setStatusNotice(null)}
      />

      {/* Mobile 2-Tab Switcher (< lg) */}
      <div className="lg:hidden px-4 pt-3 pb-1 bg-zinc-950">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
          <button
            type="button"
            onClick={() => state.setActiveMobileTab("board")}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              state.activeMobileTab === "board"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Season Board
            <span
              className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] ${
                state.activeMobileTab === "board"
                  ? "bg-emerald-700/80 text-emerald-100"
                  : "bg-zinc-800 text-zinc-400"
              }`}
            >
              {state.seasonProductions.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => state.setActiveMobileTab("catalog")}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              state.activeMobileTab === "catalog"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Show Browser
            <span
              className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] ${
                state.activeMobileTab === "catalog"
                  ? "bg-emerald-700/80 text-emerald-100"
                  : "bg-zinc-800 text-zinc-400"
              }`}
            >
              {catalog.length}
            </span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace (Tabbed on < lg, Side-by-Side on lg:) */}
      <DragDropContext onDragEnd={state.handleDragEnd}>
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          <section
            className={`flex-1 p-4 lg:p-5 overflow-x-auto ${
              state.activeMobileTab === "board" ? "block" : "hidden lg:block"
            }`}
          >
            <SeasonBoard
              selectedSeason={state.selectedSeason}
              seasonProductions={state.seasonProductions}
              repeatWarningIds={state.repeatWarningIds}
              removingIds={state.removingIds}
              isDesktopDnd={state.isDesktopDnd}
              onOpenNewSeasonModal={() => state.setShowNewSeasonModal(true)}
              onOpenSlotBrowser={state.openSlotBrowser}
              onRemovePlanned={state.handleRemovePlanned}
            />
          </section>

          <ShowBrowserSidebar
            catalog={catalog}
            filteredCatalog={state.filteredCatalog}
            searchQuery={state.searchQuery}
            onSearchChange={state.setSearchQuery}
            activeFilter={state.activeFilter}
            onFilterChange={state.setActiveFilter}
            isDesktopDnd={state.isDesktopDnd}
            selectedSeasonId={state.selectedSeasonId}
            onAssignClick={(show) => state.setAssigningShow(show)}
            onError={(err) => state.setErrorBanner(err)}
            activeMobileTab={state.activeMobileTab}
          />
        </div>
      </DragDropContext>

      {state.slotBrowserTarget && (
        <SlotBrowserModal
          target={state.slotBrowserTarget}
          onClose={() => state.setSlotBrowserTarget(null)}
          filteredCatalog={state.filteredSlotBrowserCatalog}
          searchQuery={state.slotBrowserSearch}
          onSearchChange={state.setSlotBrowserSearch}
          activeFilter={state.slotBrowserFilter}
          onFilterChange={state.setSlotBrowserFilter}
          onSelectShow={state.handleAssignFromSlotBrowser}
        />
      )}

      {state.assigningShow && (
        <SlotPickerModal
          assigningShow={state.assigningShow}
          seasonProductions={state.seasonProductions}
          onClose={() => state.setAssigningShow(null)}
          onSelectSlot={state.handleAssignFromSlotPicker}
        />
      )}

      <NewSeasonModal
        isOpen={state.showNewSeasonModal}
        onClose={() => state.setShowNewSeasonModal(false)}
        onSubmit={state.handleCreateSeason}
        seasonName={state.newSeasonName}
        onSeasonNameChange={state.setNewSeasonName}
        seasonStart={state.newSeasonStart}
        onSeasonStartChange={state.setNewSeasonStart}
        seasonEnd={state.newSeasonEnd}
        onSeasonEndChange={state.setNewSeasonEnd}
        isCreating={state.creatingSeason}
      />
    </div>
  );
}
