"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DragDropContext,
  Draggable,
  Droppable,
  type DropResult,
} from "@hello-pangea/dnd";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  DollarSign,
  GripVertical,
  History,
  LayoutGrid,
  Loader2,
  MapPin,
  Mic2,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  assignShowToSeasonSlotAction,
  createPlanningSeasonAction,
  removePlannedShowAction,
} from "@/app/actions/season-planner";
import {
  SEASON_TERMS,
  SLOT_TRACKS,
  computeSeasonSummary,
  extractSeasonReferenceYear,
  makeSlotDroppableId,
  matchesCatalogFilter,
  parseSlotDroppableId,
  pickDefaultSeasonId,
  type CatalogFilterKey,
  type CatalogShow,
  type PlannedProduction,
  type SeasonOption,
  type SeasonTerm,
  type SlotTrack,
} from "@/app/lib/season-planner-helpers";

interface SeasonPlannerClientProps {
  tenant: string;
  initialSeasons: SeasonOption[];
  catalog: CatalogShow[];
  initialProductions: PlannedProduction[];
  currentYear?: number;
}

const FILTER_PILLS: { key: CatalogFilterKey; label: string }[] = [
  { key: "all", label: "All" },
  { key: "fits_90", label: "Fits 90+ Kids" },
  { key: "lite_kids", label: "Lite / KIDS" },
  { key: "never_produced", label: "Never Produced" },
  { key: "high_brand", label: "High Brand (4-5)" },
  { key: "vocal_easy", label: "Vocal <= 3" },
];

function hasValidScore(score: number | null | undefined): score is number {
  return typeof score === "number" && Number.isFinite(score) && score > 0;
}

function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) {
    return "Est. TBD";
  }
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatCastRange(
  minCast: number | null,
  maxCast: number | null,
  historical?: number | null
): string {
  if (minCast && maxCast) return `${minCast}–${maxCast} cast`;
  if (maxCast) return `Up to ${maxCast} cast`;
  if (minCast) return `${minCast}+ cast`;
  if (historical) return `~${historical} cast`;
  return "Cast TBD";
}

function statusBadgeClasses(status: string): string {
  const s = (status || "").toLowerCase();
  if (s === "active") {
    return "bg-emerald-500/15 text-emerald-300 border-emerald-500/30";
  }
  if (s === "upcoming") {
    return "bg-sky-500/15 text-sky-300 border-sky-500/30";
  }
  if (s === "planning") {
    return "bg-amber-500/15 text-amber-300 border-amber-500/30";
  }
  return "bg-zinc-800 text-zinc-400 border-zinc-700";
}

export default function SeasonPlannerClient({
  tenant,
  initialSeasons,
  catalog,
  initialProductions,
  currentYear = 2026,
}: SeasonPlannerClientProps) {
  const [seasons, setSeasons] = useState<SeasonOption[]>(initialSeasons);
  const [selectedSeasonId, setSelectedSeasonId] = useState<number | null>(() =>
    pickDefaultSeasonId(initialSeasons)
  );
  const [productions, setProductions] =
    useState<PlannedProduction[]>(initialProductions);

  // Responsive & mobile UI state
  const [activeMobileTab, setActiveMobileTab] = useState<"board" | "catalog">(
    "board"
  );
  const [summaryExpandedMobile, setSummaryExpandedMobile] = useState(false);
  const [isDesktopDnd, setIsDesktopDnd] = useState(false);

  // Main Show Browser search & filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<CatalogFilterKey>("all");

  // Slide-over Show Browser triggered by tapping a Season Board slot
  const [slotBrowserTarget, setSlotBrowserTarget] = useState<{
    term: SeasonTerm;
    track: SlotTrack;
  } | null>(null);
  const [slotBrowserSearch, setSlotBrowserSearch] = useState("");
  const [slotBrowserFilter, setSlotBrowserFilter] =
    useState<CatalogFilterKey>("all");

  // Compact Slot Picker triggered by tapping "Assign" on a Show Browser card
  const [assigningShow, setAssigningShow] = useState<CatalogShow | null>(null);

  // New Planning Season modal state
  const [showNewSeasonModal, setShowNewSeasonModal] = useState(false);
  const [newSeasonName, setNewSeasonName] = useState("");
  const [newSeasonStart, setNewSeasonStart] = useState("");
  const [newSeasonEnd, setNewSeasonEnd] = useState("");
  const [creatingSeason, setCreatingSeason] = useState(false);

  // Feedback & busy state
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [removingIds, setRemovingIds] = useState<Record<number, boolean>>({});
  const tempIdCounterRef = useRef(-1);

  // Enable drag-and-drop only on desktop fine-pointer devices (>= lg)
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 1024px) and (pointer: fine)");
    const update = () => setIsDesktopDnd(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  const selectedSeason = useMemo(
    () => seasons.find((s) => s.id === selectedSeasonId) ?? null,
    [seasons, selectedSeasonId]
  );

  const seasonProductions = useMemo(() => {
    if (selectedSeasonId === null) return [];
    return productions.filter((p) => p.seasonId === selectedSeasonId);
  }, [productions, selectedSeasonId]);

  const referenceYear = useMemo(
    () => extractSeasonReferenceYear(selectedSeason, currentYear),
    [selectedSeason, currentYear]
  );

  const summary = useMemo(
    () => computeSeasonSummary(seasonProductions, referenceYear),
    [seasonProductions, referenceYear]
  );

  const repeatWarningIds = useMemo(
    () => new Set(summary.repeatWarnings.map((w) => w.productionId)),
    [summary.repeatWarnings]
  );

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((show) => {
      if (!matchesCatalogFilter(show, activeFilter)) return false;
      if (!q) return true;
      return (
        show.title.toLowerCase().includes(q) ||
        (show.licensor || "").toLowerCase().includes(q) ||
        show.contentTags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [catalog, searchQuery, activeFilter]);

  const filteredSlotBrowserCatalog = useMemo(() => {
    const q = slotBrowserSearch.trim().toLowerCase();
    return catalog.filter((show) => {
      if (!matchesCatalogFilter(show, slotBrowserFilter)) return false;
      if (!q) return true;
      return (
        show.title.toLowerCase().includes(q) ||
        (show.licensor || "").toLowerCase().includes(q) ||
        show.contentTags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [catalog, slotBrowserSearch, slotBrowserFilter]);

  const openSlotBrowser = (term: SeasonTerm, track: SlotTrack) => {
    if (selectedSeasonId === null) {
      setErrorBanner("Create or select a planning season before assigning shows.");
      return;
    }
    setSlotBrowserTarget({ term, track });
    setSlotBrowserSearch("");
    setSlotBrowserFilter(track === "Lite" ? "lite_kids" : "all");
  };

  const assignShowToSlot = async (
    show: CatalogShow,
    term: SeasonTerm,
    track: SlotTrack
  ) => {
    if (selectedSeasonId === null) {
      setErrorBanner("Create or select a planning season before assigning shows.");
      return;
    }

    setErrorBanner(null);
    setStatusNotice(null);

    const tempId = tempIdCounterRef.current--;
    const optimisticProduction: PlannedProduction = {
      id: tempId,
      title: show.title,
      seasonId: selectedSeasonId,
      seasonName: selectedSeason?.name ?? null,
      masterShowId: show.id,
      sessionLabel: term,
      term,
      track,
      type: track,
      status: "Planning",
      venueId: null,
      venueName: null,
      openingNight: null,
      closingNight: null,
      historicalCastSize: null,
      licensor: show.licensor,
      minimumCast: show.minimumCast,
      maximumCast: show.maximumCast,
      vocalDifficulty: show.vocalDifficulty,
      royaltyEstimate: show.royaltyEstimate,
      brandStrength: show.brandStrength,
      lastProducedYearBeforeThis: show.lastProducedYear,
    };

    setProductions((prev) => [optimisticProduction, ...prev]);

    const res = await assignShowToSeasonSlotAction(tenant, {
      seasonId: selectedSeasonId,
      masterShowId: show.id,
      term,
      track,
    });

    if (!res.ok) {
      setProductions((prev) => prev.filter((p) => p.id !== tempId));
      setErrorBanner(res.error);
      return;
    }

    setProductions((prev) =>
      prev.map((p) => (p.id === tempId ? res.production : p))
    );
    setStatusNotice(`Scheduled "${show.title}" into ${term} • ${track}.`);
  };

  const handleCreateSeason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSeasonName.trim() || creatingSeason) return;

    setCreatingSeason(true);
    setErrorBanner(null);

    const res = await createPlanningSeasonAction(tenant, {
      name: newSeasonName.trim(),
      startDate: newSeasonStart || null,
      endDate: newSeasonEnd || null,
    });

    setCreatingSeason(false);

    if (!res.ok) {
      setErrorBanner(res.error);
      return;
    }

    setSeasons((prev) => [res.season, ...prev]);
    setSelectedSeasonId(res.season.id);
    setNewSeasonName("");
    setNewSeasonStart("");
    setNewSeasonEnd("");
    setShowNewSeasonModal(false);
    setStatusNotice(`Created planning season "${res.season.name}".`);
  };

  const handleRemovePlanned = async (prod: PlannedProduction) => {
    if ((prod.status || "").toLowerCase() !== "planning") return;
    if (prod.id < 0) return;

    setErrorBanner(null);
    setRemovingIds((prev) => ({ ...prev, [prod.id]: true }));
    const previous = productions;
    setProductions((prev) => prev.filter((p) => p.id !== prod.id));

    const res = await removePlannedShowAction(tenant, prod.id);
    setRemovingIds((prev) => {
      const next = { ...prev };
      delete next[prod.id];
      return next;
    });

    if (!res.ok) {
      setProductions(previous);
      setErrorBanner(res.error);
      return;
    }

    setStatusNotice(`Removed "${prod.title}" from ${prod.term} ${prod.track}.`);
  };

  const handleDragEnd = async (result: DropResult) => {
    const { source, destination, draggableId } = result;
    if (!destination) return;
    if (source.droppableId === destination.droppableId) return;

    const targetSlot = parseSlotDroppableId(destination.droppableId);
    if (!targetSlot) return;

    if (!draggableId.startsWith("catalog:")) return;
    const masterShowId = Number(draggableId.replace("catalog:", ""));
    const show = catalog.find((c) => c.id === masterShowId);
    if (!show) return;

    await assignShowToSlot(show, targetSlot.term, targetSlot.track);
  };

  const handleAssignFromSlotBrowser = async (show: CatalogShow) => {
    if (!slotBrowserTarget) return;
    const { term, track } = slotBrowserTarget;
    setSlotBrowserTarget(null);
    await assignShowToSlot(show, term, track);
  };

  const handleAssignFromSlotPicker = async (
    term: SeasonTerm,
    track: SlotTrack
  ) => {
    if (!assigningShow) return;
    const show = assigningShow;
    setAssigningShow(null);
    setActiveMobileTab("board");
    await assignShowToSlot(show, term, track);
  };

  const renderSummaryCards = () => (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 lg:gap-3">
      <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2.5 lg:px-4 lg:py-3 flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
            Est. Total Royalties
          </p>
          <p className="text-base lg:text-lg font-bold text-white mt-0.5">
            {formatCurrency(summary.totalRoyalties)}
          </p>
        </div>
        <div className="h-8 w-8 lg:h-9 lg:w-9 rounded-lg bg-amber-500/15 border border-amber-500/25 flex items-center justify-center text-amber-400">
          <DollarSign className="w-4 h-4" />
        </div>
      </div>

      <div className="rounded-xl bg-zinc-900/90 border border-zinc-800 px-3.5 py-2.5 lg:px-4 lg:py-3 flex items-center justify-between">
        <div>
          <p className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
            Cast Capacity Range
          </p>
          <p className="text-base lg:text-lg font-bold text-white mt-0.5">
            {summary.maxCastTotal > 0
              ? `${summary.minCastTotal}–${summary.maxCastTotal} spots`
              : "No cast data yet"}
            <span className="ml-2 text-xs font-normal text-zinc-400">
              ({summary.showCount} {summary.showCount === 1 ? "show" : "shows"})
            </span>
          </p>
        </div>
        <div className="h-8 w-8 lg:h-9 lg:w-9 rounded-lg bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-sky-400">
          <Users className="w-4 h-4" />
        </div>
      </div>

      <div
        className={`rounded-xl border px-3.5 py-2.5 lg:px-4 lg:py-3 flex items-center justify-between ${
          summary.repeatWarnings.length > 0
            ? "bg-amber-950/35 border-amber-500/40"
            : "bg-zinc-900/90 border-zinc-800"
        }`}
      >
        <div className="min-w-0 pr-2">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-zinc-400">
            Repeat-Show Check (4 Yr)
          </p>
          {summary.repeatWarnings.length > 0 ? (
            <p
              className="text-xs font-medium text-amber-300 mt-1 truncate"
              title={summary.repeatWarnings
                .map((w) => `${w.title} (Last ${w.lastProducedYear})`)
                .join(", ")}
            >
              {summary.repeatWarnings.length} recent{" "}
              {summary.repeatWarnings.length === 1 ? "repeat" : "repeats"}:{" "}
              {summary.repeatWarnings
                .map((w) => `${w.title} (${w.lastProducedYear})`)
                .join(", ")}
            </p>
          ) : (
            <p className="text-sm font-semibold text-emerald-400 mt-0.5">
              No recent repeats
            </p>
          )}
        </div>
        <div
          className={`h-8 w-8 lg:h-9 lg:w-9 shrink-0 rounded-lg flex items-center justify-center border ${
            summary.repeatWarnings.length > 0
              ? "bg-amber-500/20 border-amber-500/40 text-amber-300"
              : "bg-emerald-500/15 border-emerald-500/25 text-emerald-400"
          }`}
        >
          <AlertTriangle className="w-4 h-4" />
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col min-h-screen bg-zinc-950 text-zinc-100">
      {/* Top Bar: Natural scroll on mobile (< lg), sticky on desktop (lg:) */}
      <header className="border-b border-zinc-800/90 bg-zinc-950/95 lg:backdrop-blur lg:sticky lg:top-0 lg:z-20 px-4 sm:px-5 py-3.5 lg:py-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 lg:h-10 lg:w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
              <LayoutGrid className="w-4 h-4 lg:w-5 lg:h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base lg:text-lg font-bold tracking-tight text-white truncate">
                Season Planner
              </h1>
              <p className="text-xs text-zinc-400 hidden sm:block">
                Tap any slot or drag shows from the master catalog into Fall, Winter, Spring, and Summer.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex-1 sm:flex-initial flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-lg px-2.5 py-1.5 min-w-0">
              <Calendar className="w-4 h-4 text-zinc-400 shrink-0" />
              <label htmlFor="season-selector" className="sr-only">
                Select Season
              </label>
              <select
                id="season-selector"
                value={selectedSeasonId ?? ""}
                onChange={(e) =>
                  setSelectedSeasonId(
                    e.target.value ? Number(e.target.value) : null
                  )
                }
                className="w-full bg-transparent text-sm font-medium text-zinc-100 focus:outline-none pr-1 truncate"
              >
                {seasons.length === 0 ? (
                  <option value="" className="bg-zinc-900 text-zinc-400">
                    No seasons yet
                  </option>
                ) : (
                  seasons.map((season) => (
                    <option
                      key={season.id}
                      value={season.id}
                      className="bg-zinc-900 text-zinc-100"
                    >
                      {season.name}
                      {season.status ? ` (${season.status})` : ""}
                    </option>
                  ))
                )}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowNewSeasonModal(true)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors shadow-sm shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>
        </div>

        {/* Mobile Collapsible Season Summary Row (< lg) */}
        <div className="mt-3 lg:hidden">
          <button
            type="button"
            onClick={() => setSummaryExpandedMobile((prev) => !prev)}
            className="w-full rounded-xl bg-zinc-900/90 border border-zinc-800 px-3 py-2 flex items-center justify-between gap-2 text-left"
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-w-0">
              <span className="font-semibold text-white">
                {formatCurrency(summary.totalRoyalties)}
              </span>
              <span className="text-zinc-500">•</span>
              <span className="text-zinc-300">
                {summary.maxCastTotal > 0
                  ? `${summary.minCastTotal}–${summary.maxCastTotal} cast`
                  : `${summary.showCount} ${summary.showCount === 1 ? "show" : "shows"}`}
              </span>
              {summary.repeatWarnings.length > 0 ? (
                <span className="inline-flex items-center gap-1 text-amber-300 font-medium">
                  <AlertTriangle className="w-3 h-3" />
                  {summary.repeatWarnings.length} repeat
                  {summary.repeatWarnings.length === 1 ? "" : "s"}
                </span>
              ) : (
                <span className="text-emerald-400 font-medium">0 repeats</span>
              )}
            </div>
            <span className="text-zinc-400 shrink-0">
              {summaryExpandedMobile ? (
                <ChevronUp className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-4 h-4" />
              )}
            </span>
          </button>

          {summaryExpandedMobile && (
            <div className="mt-2.5">{renderSummaryCards()}</div>
          )}
        </div>

        {/* Desktop Live Season Summary Strip (lg:) */}
        <div className="hidden lg:block mt-4">{renderSummaryCards()}</div>

        {(errorBanner || statusNotice) && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {errorBanner && (
              <div className="flex-1 flex items-center justify-between gap-2 rounded-lg bg-red-950/60 border border-red-500/40 px-3 py-2 text-xs text-red-200">
                <span>{errorBanner}</span>
                <button
                  type="button"
                  onClick={() => setErrorBanner(null)}
                  className="text-red-300 hover:text-white"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {statusNotice && !errorBanner && (
              <div className="flex-1 flex items-center justify-between gap-2 rounded-lg bg-emerald-950/50 border border-emerald-500/30 px-3 py-2 text-xs text-emerald-200">
                <span>{statusNotice}</span>
                <button
                  type="button"
                  onClick={() => setStatusNotice(null)}
                  className="text-emerald-300 hover:text-white"
                  aria-label="Dismiss notice"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {/* Mobile 2-Tab Switcher (< lg) */}
      <div className="lg:hidden px-4 pt-3 pb-1 bg-zinc-950">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-900 border border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveMobileTab("board")}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              activeMobileTab === "board"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Season Board
            <span
              className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] ${
                activeMobileTab === "board"
                  ? "bg-emerald-700/80 text-emerald-100"
                  : "bg-zinc-800 text-zinc-400"
              }`}
            >
              {seasonProductions.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveMobileTab("catalog")}
            className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-colors ${
              activeMobileTab === "catalog"
                ? "bg-emerald-600 text-white shadow-sm"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Show Browser
            <span
              className={`ml-0.5 px-1.5 py-0.5 rounded-full text-[10px] ${
                activeMobileTab === "catalog"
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
      <DragDropContext onDragEnd={handleDragEnd}>
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          {/* Left: 4-Term Season Board */}
          <section
            className={`flex-1 p-4 lg:p-5 overflow-x-auto ${
              activeMobileTab === "board" ? "block" : "hidden lg:block"
            }`}
          >
            {selectedSeason === null ? (
              <div className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 sm:p-10 text-center max-w-lg mx-auto mt-6 lg:mt-10">
                <Calendar className="w-8 h-8 text-zinc-500 mx-auto mb-3" />
                <h2 className="text-base font-semibold text-white">
                  No Planning Season Selected
                </h2>
                <p className="text-xs text-zinc-400 mt-1 mb-4">
                  Create a new planning season to start scheduling shows from the master catalog.
                </p>
                <button
                  type="button"
                  onClick={() => setShowNewSeasonModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  New Planning Season
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-4 min-w-0">
                {SEASON_TERMS.map((term) => (
                  <div
                    key={term}
                    className="rounded-2xl bg-zinc-900/70 border border-zinc-800/90 flex flex-col overflow-hidden"
                  >
                    <div className="px-4 py-3 border-b border-zinc-800/80 bg-zinc-900 flex items-center justify-between">
                      <h2 className="text-sm font-bold tracking-wide text-white uppercase">
                        {term}
                      </h2>
                      <span className="text-[11px] font-medium text-zinc-400">
                        {seasonProductions.filter((p) => p.term === term).length}{" "}
                        scheduled
                      </span>
                    </div>

                    <div className="p-3 space-y-3 flex-1">
                      {SLOT_TRACKS.map((track) => {
                        const droppableId = makeSlotDroppableId(term, track);
                        const slotShows = seasonProductions.filter(
                          (p) => p.term === term && p.track === track
                        );

                        return (
                          <div key={droppableId} className="space-y-1.5">
                            <div className="flex items-center justify-between px-1">
                              <div className="flex items-center gap-2">
                                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                                  {track}
                                </span>
                                <span className="text-[10px] text-zinc-500">
                                  {track === "Lite" ? "Ages 5–12" : "Ages 8–18"}
                                </span>
                              </div>
                              {slotShows.length > 0 && (
                                <button
                                  type="button"
                                  onClick={() => openSlotBrowser(term, track)}
                                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-emerald-400 hover:text-emerald-300"
                                >
                                  <Plus className="w-3 h-3" />
                                  Add
                                </button>
                              )}
                            </div>

                            <Droppable
                              droppableId={droppableId}
                              isDropDisabled={!isDesktopDnd}
                            >
                              {(provided, snapshot) => (
                                <div
                                  ref={provided.innerRef}
                                  {...provided.droppableProps}
                                  className={`min-h-[84px] rounded-xl border-2 border-dashed p-2 space-y-2 transition-colors ${
                                    snapshot.isDraggingOver
                                      ? "border-emerald-400 bg-emerald-500/10"
                                      : "border-zinc-700 bg-zinc-950/60"
                                  }`}
                                >
                                  {slotShows.length === 0 &&
                                    !snapshot.isDraggingOver && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          openSlotBrowser(term, track)
                                        }
                                        className="w-full min-h-[76px] rounded-lg flex flex-col items-center justify-center text-center px-3 py-2 text-zinc-400 hover:text-emerald-300 hover:bg-emerald-500/5 transition-colors group"
                                      >
                                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-300 group-hover:text-emerald-300">
                                          <Plus className="w-3.5 h-3.5 text-emerald-400" />
                                          Tap to assign {track}
                                        </span>
                                        <span className="text-[10px] text-zinc-500 mt-0.5">
                                          <span className="hidden lg:inline">
                                            Or drag a show here •{" "}
                                          </span>
                                          {term} slot
                                        </span>
                                      </button>
                                    )}

                                  {slotShows.map((prod) => {
                                    const isPlanning =
                                      (prod.status || "").toLowerCase() ===
                                      "planning";
                                    const isOptimistic = prod.id < 0;
                                    const isRepeat = repeatWarningIds.has(
                                      prod.id
                                    );
                                    const isRemoving = Boolean(
                                      removingIds[prod.id]
                                    );

                                    return (
                                      <div
                                        key={prod.id}
                                        className={`rounded-xl border p-3 bg-zinc-900 shadow-sm transition-opacity ${
                                          isRepeat
                                            ? "border-amber-500/50"
                                            : "border-zinc-800"
                                        } ${
                                          isOptimistic || isRemoving
                                            ? "opacity-70"
                                            : ""
                                        }`}
                                      >
                                        <div className="flex items-start justify-between gap-2">
                                          <div className="min-w-0">
                                            <h3 className="text-sm font-semibold text-white leading-snug">
                                              {prod.title}
                                            </h3>
                                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                              <span
                                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadgeClasses(
                                                  prod.status
                                                )}`}
                                              >
                                                {isOptimistic
                                                  ? "Saving..."
                                                  : prod.status}
                                              </span>
                                              {isRepeat &&
                                                prod.lastProducedYearBeforeThis && (
                                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                                    <AlertTriangle className="w-2.5 h-2.5" />
                                                    Last{" "}
                                                    {
                                                      prod.lastProducedYearBeforeThis
                                                    }
                                                  </span>
                                                )}
                                            </div>
                                          </div>

                                          {isPlanning && (
                                            <button
                                              type="button"
                                              disabled={
                                                isOptimistic || isRemoving
                                              }
                                              onClick={() =>
                                                handleRemovePlanned(prod)
                                              }
                                              title="Remove planning draft"
                                              className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-500/10 disabled:opacity-40 transition-colors shrink-0"
                                            >
                                              {isRemoving ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                              ) : (
                                                <Trash2 className="w-3.5 h-3.5" />
                                              )}
                                            </button>
                                          )}
                                        </div>

                                        <div className="mt-2.5 grid grid-cols-2 gap-1.5 text-[11px] text-zinc-400">
                                          <div className="flex items-center gap-1.5 truncate">
                                            <MapPin className="w-3 h-3 text-zinc-500 shrink-0" />
                                            <span className="truncate">
                                              {prod.venueName || "Venue TBD"}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-1.5 truncate">
                                            <Users className="w-3 h-3 text-zinc-500 shrink-0" />
                                            <span className="truncate">
                                              {formatCastRange(
                                                prod.minimumCast,
                                                prod.maximumCast,
                                                prod.historicalCastSize
                                              )}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <Mic2 className="w-3 h-3 text-zinc-500 shrink-0" />
                                            <span>
                                              {hasValidScore(
                                                prod.vocalDifficulty
                                              )
                                                ? `Vocal ${prod.vocalDifficulty}/5`
                                                : "Vocal Unrated"}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-1.5">
                                            <DollarSign className="w-3 h-3 text-zinc-500 shrink-0" />
                                            <span>
                                              {formatCurrency(
                                                prod.royaltyEstimate
                                              )}
                                            </span>
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  })}

                                  {provided.placeholder}
                                </div>
                              )}
                            </Droppable>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Right Sidebar (Desktop) / Show Browser Tab (Mobile) */}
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
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search title, licensor, tag..."
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 pl-9 pr-8 py-2 text-sm lg:text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/60"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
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
                      onClick={() => setActiveFilter(pill.key)}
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
                                      setErrorBanner(
                                        "Create or select a planning season before assigning shows."
                                      );
                                      return;
                                    }
                                    setAssigningShow(show);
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
        </div>
      </DragDropContext>

      {/* Slide-Over / Modal Show Browser (Triggered by Tapping Any Slot) */}
      {slotBrowserTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setSlotBrowserTarget(null)}
        >
          <div
            className="w-full sm:max-w-lg max-h-[88vh] rounded-t-2xl sm:rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-emerald-400">
                  Assign to Slot
                </p>
                <h3 className="text-sm font-bold text-white truncate">
                  {slotBrowserTarget.term} • {slotBrowserTarget.track}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSlotBrowserTarget(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
                aria-label="Close show browser"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 border-b border-zinc-800 space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={slotBrowserSearch}
                  onChange={(e) => setSlotBrowserSearch(e.target.value)}
                  placeholder="Search show to assign..."
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 pl-9 pr-8 py-2 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500/60"
                />
                {slotBrowserSearch && (
                  <button
                    type="button"
                    onClick={() => setSlotBrowserSearch("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {FILTER_PILLS.map((pill) => {
                  const active = slotBrowserFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setSlotBrowserFilter(pill.key)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                        active
                          ? "bg-emerald-500/20 border-emerald-500/50 text-emerald-200"
                          : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {filteredSlotBrowserCatalog.length === 0 ? (
                <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                  No shows match your filter.
                </div>
              ) : (
                filteredSlotBrowserCatalog.map((show) => (
                  <button
                    key={show.id}
                    type="button"
                    onClick={() => handleAssignFromSlotBrowser(show)}
                    className="w-full text-left rounded-xl border border-zinc-800 hover:border-emerald-500/50 bg-zinc-950 hover:bg-zinc-900/90 p-3 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white leading-snug">
                          {show.title}
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-0.5 truncate">
                          {show.licensor || "Licensor TBD"}
                        </p>
                      </div>
                      <span className="shrink-0 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-600/20 text-emerald-300 border border-emerald-500/30">
                        Select
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3 h-3 text-zinc-500" />
                        {formatCastRange(show.minimumCast, show.maximumCast)}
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
                      {show.royaltyEstimate !== null && (
                        <span>{formatCurrency(show.royaltyEstimate)}</span>
                      )}
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Compact 2-Tap Slot Picker Modal (Triggered by "Assign" on a Show Card) */}
      {assigningShow && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4"
          onClick={() => setAssigningShow(null)}
        >
          <div
            className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-emerald-400">
                  Pick a Season Slot
                </p>
                <h3 className="text-sm font-bold text-white truncate">
                  {assigningShow.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAssigningShow(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
                aria-label="Close slot picker"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3">
              {SEASON_TERMS.map((term) => (
                <div
                  key={term}
                  className="rounded-xl bg-zinc-950/80 border border-zinc-800 p-2.5"
                >
                  <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2 px-1">
                    {term}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {SLOT_TRACKS.map((track) => {
                      const existing = seasonProductions.filter(
                        (p) => p.term === term && p.track === track
                      );
                      return (
                        <button
                          key={track}
                          type="button"
                          onClick={() =>
                            handleAssignFromSlotPicker(term, track)
                          }
                          className="rounded-lg border border-zinc-800 hover:border-emerald-500/60 bg-zinc-900 hover:bg-emerald-500/10 px-3 py-2 text-left transition-colors"
                        >
                          <span className="block text-xs font-semibold text-white">
                            {track}
                          </span>
                          <span className="block text-[10px] text-zinc-400 truncate mt-0.5">
                            {existing.length > 0
                              ? `${existing.length} scheduled`
                              : "Open slot"}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Compact Modal: Create New Planning Season */}
      {showNewSeasonModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowNewSeasonModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-zinc-900 border border-zinc-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                New Planning Season
              </h3>
              <button
                type="button"
                onClick={() => setShowNewSeasonModal(false)}
                className="text-zinc-400 hover:text-white"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSeason} className="p-5 space-y-4">
              <div>
                <label
                  htmlFor="new-season-name"
                  className="block text-xs font-semibold text-zinc-300 mb-1.5"
                >
                  Season Name
                </label>
                <input
                  id="new-season-name"
                  type="text"
                  required
                  value={newSeasonName}
                  onChange={(e) => setNewSeasonName(e.target.value)}
                  placeholder="e.g. 2026–2027 Season"
                  className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="new-season-start"
                    className="block text-xs font-semibold text-zinc-300 mb-1.5"
                  >
                    Start Date (optional)
                  </label>
                  <input
                    id="new-season-start"
                    type="date"
                    value={newSeasonStart}
                    onChange={(e) => setNewSeasonStart(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
                <div>
                  <label
                    htmlFor="new-season-end"
                    className="block text-xs font-semibold text-zinc-300 mb-1.5"
                  >
                    End Date (optional)
                  </label>
                  <input
                    id="new-season-end"
                    type="date"
                    value={newSeasonEnd}
                    onChange={(e) => setNewSeasonEnd(e.target.value)}
                    className="w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewSeasonModal(false)}
                  className="px-3.5 py-2 rounded-lg text-xs font-semibold text-zinc-300 hover:bg-zinc-800 transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingSeason || !newSeasonName.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white transition-colors"
                >
                  {creatingSeason && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  Create Season
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
