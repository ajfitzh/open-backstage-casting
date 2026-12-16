"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { DropResult } from "@hello-pangea/dnd";
import {
  assignShowToSeasonSlotAction,
  createPlanningSeasonAction,
  removePlannedShowAction,
} from "@/app/actions/season-planner";
import {
  computeSeasonSummary,
  extractSeasonReferenceYear,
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

export interface UseSeasonPlannerStateProps {
  tenant: string;
  initialSeasons: SeasonOption[];
  catalog: CatalogShow[];
  initialProductions: PlannedProduction[];
  currentYear?: number;
}

export function useSeasonPlannerState({
  tenant,
  initialSeasons,
  catalog,
  initialProductions,
  currentYear = 2026,
}: UseSeasonPlannerStateProps) {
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

  return {
    seasons,
    selectedSeasonId,
    setSelectedSeasonId,
    selectedSeason,
    seasonProductions,
    summary,
    repeatWarningIds,
    activeMobileTab,
    setActiveMobileTab,
    summaryExpandedMobile,
    setSummaryExpandedMobile,
    isDesktopDnd,
    searchQuery,
    setSearchQuery,
    activeFilter,
    setActiveFilter,
    filteredCatalog,
    slotBrowserTarget,
    setSlotBrowserTarget,
    slotBrowserSearch,
    setSlotBrowserSearch,
    slotBrowserFilter,
    setSlotBrowserFilter,
    filteredSlotBrowserCatalog,
    assigningShow,
    setAssigningShow,
    showNewSeasonModal,
    setShowNewSeasonModal,
    newSeasonName,
    setNewSeasonName,
    newSeasonStart,
    setNewSeasonStart,
    newSeasonEnd,
    setNewSeasonEnd,
    creatingSeason,
    errorBanner,
    setErrorBanner,
    statusNotice,
    setStatusNotice,
    removingIds,
    openSlotBrowser,
    assignShowToSlot,
    handleCreateSeason,
    handleRemovePlanned,
    handleDragEnd,
    handleAssignFromSlotBrowser,
    handleAssignFromSlotPicker,
  };
}

export type SeasonPlannerState = ReturnType<typeof useSeasonPlannerState>;
