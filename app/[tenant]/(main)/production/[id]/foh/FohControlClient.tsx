"use client";

import React, { useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Megaphone,
  Plus,
  RotateCcw,
  Save,
  Search,
  Ticket,
  Trash2,
  Tv,
  Users,
  XCircle,
} from "lucide-react";
import CameraQrScanner from "@/app/components/production/CameraQrScanner";
import {
  checkInPatronTicketAction,
  saveFohLobbyConfigAction,
  undoPatronTicketCheckInAction,
} from "@/app/actions/foh-lobby";
import type {
  FohCheckInDashboardBundle,
  FohCheckInResult,
} from "@/app/lib/db/foh-lobby-repo";
import {
  buildLobbyDisplayPublicPath,
  computeHouseAttendanceRollup,
  computeLobbyDisplayState,
  computePartyCheckInCounts,
  isInactiveTicketStatus,
  matchPatronTickets,
  type FohLobbyConfig,
  type LobbyStatusOverride,
  type PatronTicketRecord,
} from "@/app/lib/foh-lobby-helpers";

interface FohControlClientProps {
  initialDashboard: FohCheckInDashboardBundle;
}

type PatronFilterMode = "all" | "waiting" | "checked_in";

const STATUS_OVERRIDE_OPTIONS: Array<{ value: LobbyStatusOverride; label: string }> = [
  { value: "auto", label: "Auto (Scheduled Showtime)" },
  { value: "doors-open", label: "Doors Open" },
  { value: "curtain-countdown", label: "Curtain Countdown" },
  { value: "act-in-progress", label: "Act in Progress" },
  { value: "intermission", label: "Intermission" },
  { value: "post-show", label: "Post-Show" },
];

export default function FohControlClient({ initialDashboard }: FohControlClientProps) {
  const [tickets, setTickets] = useState<PatronTicketRecord[]>(initialDashboard.tickets);
  const [selectedPerformanceId, setSelectedPerformanceId] = useState<number | null>(
    initialDashboard.defaultPerformanceId
  );
  const [scanInput, setScanInput] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [filterMode, setFilterMode] = useState<PatronFilterMode>("all");
  const [showCameraScanner, setShowCameraScanner] = useState<boolean>(false);
  const [scanBanner, setScanBanner] = useState<FohCheckInResult | null>(null);
  const [lobbyConfig, setLobbyConfig] = useState<FohLobbyConfig>(
    initialDashboard.lobbyConfig
  );
  const [newAnnouncement, setNewAnnouncement] = useState<string>("");
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);
  const [configFeedback, setConfigFeedback] = useState<string | null>(null);
  const [isPendingCheckIn, startCheckInTransition] = useTransition();
  const [isPendingConfig, startConfigTransition] = useTransition();

  const activePerformance = useMemo(
    () =>
      initialDashboard.performances.find((p) => p.id === selectedPerformanceId) ??
      initialDashboard.performances[0] ??
      null,
    [initialDashboard.performances, selectedPerformanceId]
  );

  const performanceTickets = useMemo(() => {
    if (!activePerformance) return tickets;
    return tickets.filter((t) => t.performanceId === activePerformance.id);
  }, [tickets, activePerformance]);

  const attendance = useMemo(
    () =>
      computeHouseAttendanceRollup({
        totalCapacity: activePerformance?.totalInventory ?? 0,
        tickets: performanceTickets,
      }),
    [activePerformance, performanceTickets]
  );

  const filteredTickets = useMemo(() => {
    const matched = matchPatronTickets(performanceTickets, searchQuery);
    if (filterMode === "waiting") {
      return matched.filter(
        (t) => t.status !== "checked_in" && !isInactiveTicketStatus(t.status)
      );
    }
    if (filterMode === "checked_in") {
      return matched.filter((t) => t.status === "checked_in");
    }
    return matched;
  }, [performanceTickets, searchQuery, filterMode]);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const lobbyPreviewState = useMemo(
    () =>
      computeLobbyDisplayState({
        performanceDate: activePerformance?.performanceDate ?? null,
        doorsOpenAt: activePerformance?.doorsOpenAt ?? null,
        nowMs,
        statusOverride: lobbyConfig.statusOverride,
        intermissionMinutes: lobbyConfig.intermissionMinutes,
        intermissionEndsAt: lobbyConfig.intermissionEndsAt,
      }),
    [activePerformance, lobbyConfig, nowMs]
  );

  const lobbyPublicPath = useMemo(
    () =>
      buildLobbyDisplayPublicPath(
        initialDashboard.productionId,
        activePerformance?.id ?? null
      ),
    [initialDashboard.productionId, activePerformance]
  );

  const applyAdmittedTicket = (updated: PatronTicketRecord) => {
    setTickets((prev) =>
      prev.map((t) => (t.id === updated.id ? { ...t, ...updated } : t))
    );
  };

  const handleCodeCheckIn = (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) return;

    startCheckInTransition(async () => {
      const result = await checkInPatronTicketAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        performanceId: activePerformance?.id ?? null,
        codeOrQr: trimmed,
      });
      setScanBanner(result);
      if (result.outcome === "admitted") {
        applyAdmittedTicket(result.ticket);
        setScanInput("");
      }
    });
  };

  const handleTicketButtonCheckIn = (ticket: PatronTicketRecord) => {
    startCheckInTransition(async () => {
      const result = await checkInPatronTicketAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        performanceId: activePerformance?.id ?? null,
        ticketId: ticket.id,
      });
      setScanBanner(result);
      if (result.outcome === "admitted") {
        applyAdmittedTicket(result.ticket);
      }
    });
  };

  const handleUndoCheckIn = (ticket: PatronTicketRecord) => {
    startCheckInTransition(async () => {
      const res = await undoPatronTicketCheckInAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        ticketId: ticket.id,
      });
      if (res.success) {
        setTickets((prev) =>
          prev.map((t) =>
            t.id === ticket.id
              ? { ...t, status: "valid", checkedInAt: null, checkedInBy: null }
              : t
          )
        );
        setScanBanner(null);
      }
    });
  };

  const handleSaveConfig = (overrideConfig?: FohLobbyConfig) => {
    const toSave = overrideConfig ?? {
      ...lobbyConfig,
      activePerformanceId: activePerformance?.id ?? lobbyConfig.activePerformanceId,
    };
    setConfigFeedback(null);
    startConfigTransition(async () => {
      const res = await saveFohLobbyConfigAction({
        tenant: initialDashboard.tenantSlug,
        productionId: initialDashboard.productionId,
        config: toSave,
      });
      if (res.success && res.config) {
        setLobbyConfig(res.config);
        setConfigFeedback("Lobby TV settings saved and pushed live.");
      } else {
        setConfigFeedback(res.error || "Failed to save lobby settings.");
      }
    });
  };

  const handleQuickIntermission = () => {
    const endsAt = new Date(
      Date.now() + lobbyConfig.intermissionMinutes * 60 * 1000
    ).toISOString();
    const next: FohLobbyConfig = {
      ...lobbyConfig,
      activePerformanceId: activePerformance?.id ?? lobbyConfig.activePerformanceId,
      statusOverride: "intermission",
      intermissionEndsAt: endsAt,
    };
    setLobbyConfig(next);
    handleSaveConfig(next);
  };

  const handleResumeAutoStatus = () => {
    const next: FohLobbyConfig = {
      ...lobbyConfig,
      activePerformanceId: activePerformance?.id ?? lobbyConfig.activePerformanceId,
      statusOverride: "auto",
      intermissionEndsAt: null,
    };
    setLobbyConfig(next);
    handleSaveConfig(next);
  };

  const handleAddAnnouncement = () => {
    const clean = newAnnouncement.trim();
    if (!clean) return;
    setLobbyConfig((prev) => ({
      ...prev,
      announcements: [...prev.announcements, clean].slice(0, 12),
    }));
    setNewAnnouncement("");
  };

  const handleRemoveAnnouncement = (index: number) => {
    setLobbyConfig((prev) => ({
      ...prev,
      announcements: prev.announcements.filter((_, idx) => idx !== index),
    }));
  };

  const handleCopyLobbyUrl = async () => {
    try {
      const fullUrl =
        typeof window !== "undefined"
          ? new URL(lobbyPublicPath, window.location.origin).toString()
          : lobbyPublicPath;
      await navigator.clipboard.writeText(fullUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      setCopiedUrl(false);
    }
  };

  return (
    <main className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 lg:p-8 space-y-6">
      {/* Header */}
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-zinc-800 pb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-amber-400">
            Front of House · Milestone F3
          </p>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight mt-1">
            {initialDashboard.productionTitle} — Patron Check-In &amp; Lobby TV
          </h1>
          {initialDashboard.venueName && (
            <p className="text-sm text-zinc-400 mt-1">{initialDashboard.venueName}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {initialDashboard.performances.length > 0 && (
            <select
              aria-label="Active performance"
              value={activePerformance?.id ?? ""}
              onChange={(e) => setSelectedPerformanceId(Number(e.target.value) || null)}
              className="bg-zinc-900 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm font-semibold text-white"
            >
              {initialDashboard.performances.map((perf) => (
                <option key={perf.id} value={perf.id}>
                  {perf.label}
                  {perf.performanceDate ? ` — ${perf.performanceDate}` : ""}
                </option>
              ))}
            </select>
          )}

          <button
            type="button"
            onClick={handleCopyLobbyUrl}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-sm font-bold text-zinc-200"
          >
            {copiedUrl ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
            {copiedUrl ? "Copied TV URL" : "Copy Lobby TV URL"}
          </button>

          <a
            href={lobbyPublicPath}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-black"
          >
            <Tv className="w-4 h-4" />
            Open Lobby TV
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </header>

      {/* House Attendance & Capacity Rollup */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-bold uppercase tracking-wider">
            <span>Checked In</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          </div>
          <p className="text-3xl font-black text-emerald-400 mt-2 tabular-nums">
            {attendance.checkedInCount}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {attendance.checkInRatePercent}% of expected patrons
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-bold uppercase tracking-wider">
            <span>Expected</span>
            <Ticket className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-3xl font-black text-white mt-2 tabular-nums">
            {attendance.expectedCount}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {attendance.remainingToArriveCount} still to arrive
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-bold uppercase tracking-wider">
            <span>House Capacity</span>
            <Users className="w-4 h-4 text-sky-400" />
          </div>
          <div className="flex items-baseline gap-2 mt-2">
            <p className="text-3xl font-black text-white tabular-nums">
              {attendance.capacity}
            </p>
            {attendance.isSoldOut && (
              <span className="text-[11px] font-black uppercase px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40">
                Sold Out
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-400 mt-1">
            {attendance.occupancyRatePercent}% booked · {attendance.unsoldSeats} open
          </p>
        </div>

        <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-4">
          <div className="flex items-center justify-between text-zinc-400 text-xs font-bold uppercase tracking-wider">
            <span>Lobby TV Status</span>
            <Clock className="w-4 h-4 text-fuchsia-400" />
          </div>
          <p className="text-lg font-black text-white mt-2 truncate">
            {lobbyPreviewState.phaseLabel}
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            {lobbyPreviewState.isOverridden ? "Manual override active" : "Automatic schedule"}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Patron Check-In Console */}
        <section className="xl:col-span-7 space-y-4">
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <Ticket className="w-5 h-5 text-amber-400" />
                Door Scanner &amp; Quick Code Entry
              </h2>
              <button
                type="button"
                onClick={() => setShowCameraScanner(true)}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-100"
              >
                <Camera className="w-4 h-4 text-amber-400" />
                Camera QR Scan
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleCodeCheckIn(scanInput);
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                placeholder="Scan QR or enter ticket code (e.g. OBT-A1B2-C3D4)"
                className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-4 py-2.5 text-sm font-mono text-white placeholder:text-zinc-500"
              />
              <button
                type="submit"
                disabled={isPendingCheckIn || !scanInput.trim()}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-zinc-950 font-black text-sm"
              >
                Check In
              </button>
            </form>

            {scanBanner && (
              <div
                role="status"
                className={`rounded-xl p-4 border flex items-start gap-3 ${
                  scanBanner.outcome === "admitted"
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-200"
                    : scanBanner.outcome === "duplicate_scan"
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-200"
                      : "bg-rose-500/15 border-rose-500/40 text-rose-200"
                }`}
              >
                {scanBanner.outcome === "admitted" ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : scanBanner.outcome === "duplicate_scan" ? (
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div className="text-sm space-y-1">
                  <p className="font-bold">{scanBanner.message}</p>
                  {"party" in scanBanner && (
                    <p className="text-xs opacity-90">
                      Party progress: {scanBanner.party.checkedInCount} /{" "}
                      {scanBanner.party.totalInParty} checked in
                      {scanBanner.party.seats.length > 0
                        ? ` · Seats: ${scanBanner.party.seats.join(", ")}`
                        : ""}
                    </p>
                  )}
                  {scanBanner.outcome === "duplicate_scan" &&
                    scanBanner.ticket.checkedInAt && (
                      <p className="text-xs opacity-90">
                        Previously checked in at{" "}
                        {new Date(scanBanner.ticket.checkedInAt).toLocaleTimeString()}
                        {scanBanner.ticket.checkedInBy
                          ? ` by ${scanBanner.ticket.checkedInBy}`
                          : ""}
                      </p>
                    )}
                </div>
              </div>
            )}
          </div>

          {/* Patron Roster Search & Check-In List */}
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search patron by name, email, seat, or ticket code..."
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder:text-zinc-500"
                />
              </div>

              <div className="flex items-center gap-1 bg-zinc-950 border border-zinc-800 rounded-xl p-1">
                {(["all", "waiting", "checked_in"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setFilterMode(mode)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold capitalize ${
                      filterMode === mode
                        ? "bg-amber-500 text-zinc-950"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {mode === "checked_in" ? "Checked In" : mode}
                  </button>
                ))}
              </div>
            </div>

            {filteredTickets.length === 0 ? (
              <div className="py-10 text-center text-zinc-500 text-sm">
                No patron tickets match your current filter.
              </div>
            ) : (
              <div className="divide-y divide-zinc-800 max-h-[520px] overflow-y-auto">
                {filteredTickets.map((ticket) => {
                  const party = computePartyCheckInCounts(
                    performanceTickets,
                    ticket.orderId
                  );
                  const isCheckedIn = ticket.status === "checked_in";
                  const isVoid = isInactiveTicketStatus(ticket.status);

                  return (
                    <div
                      key={ticket.id}
                      className="py-3 flex items-center justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="font-bold text-sm text-white truncate">
                            {ticket.holderName}
                          </p>
                          <span className="font-mono text-xs px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                            {ticket.code}
                          </span>
                          {ticket.seatLabel && (
                            <span className="text-xs px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-semibold">
                              {ticket.seatLabel}
                            </span>
                          )}
                          {party.totalInParty > 1 && (
                            <span className="text-xs text-zinc-400">
                              Party {party.checkedInCount}/{party.totalInParty}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 mt-0.5 truncate">
                          {ticket.buyerEmail || ticket.buyerName}
                          {isCheckedIn && ticket.checkedInAt
                            ? ` · Checked in ${new Date(ticket.checkedInAt).toLocaleTimeString()}`
                            : ""}
                        </p>
                      </div>

                      <div className="shrink-0">
                        {isVoid ? (
                          <span className="text-xs font-bold uppercase text-rose-400">
                            {ticket.status}
                          </span>
                        ) : isCheckedIn ? (
                          <button
                            type="button"
                            disabled={isPendingCheckIn}
                            onClick={() => handleUndoCheckIn(ticket)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-200"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Undo
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isPendingCheckIn}
                            onClick={() => handleTicketButtonCheckIn(ticket)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-xs font-black"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Check In
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Right: Lobby TV Display Control */}
        <section className="xl:col-span-5 space-y-4">
          <div className="bg-zinc-900/80 border border-zinc-800 rounded-2xl p-5 space-y-5">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-black text-white flex items-center gap-2">
                <Tv className="w-5 h-5 text-amber-400" />
                Lobby TV Display Control
              </h2>
              <button
                type="button"
                disabled={isPendingConfig}
                onClick={() => handleSaveConfig()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-zinc-950 text-xs font-black"
              >
                <Save className="w-3.5 h-3.5" />
                {isPendingConfig ? "Saving..." : "Push to TV"}
              </button>
            </div>

            {configFeedback && (
              <p className="text-xs font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 rounded-xl px-3 py-2">
                {configFeedback}
              </p>
            )}

            {/* Intermission & Status Override */}
            <div className="space-y-3">
              <label htmlFor="foh-status-override" className="block text-xs font-bold uppercase tracking-wider text-zinc-400">
                Display Status Override
              </label>
              <select
                id="foh-status-override"
                value={lobbyConfig.statusOverride}
                onChange={(e) =>
                  setLobbyConfig((prev) => ({
                    ...prev,
                    statusOverride: e.target.value as LobbyStatusOverride,
                  }))
                }
                className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm text-white"
              >
                {STATUS_OVERRIDE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={isPendingConfig}
                  onClick={handleQuickIntermission}
                  className="px-3 py-1.5 rounded-xl bg-fuchsia-500/20 hover:bg-fuchsia-500/30 border border-fuchsia-500/40 text-fuchsia-200 text-xs font-bold"
                >
                  Start {lobbyConfig.intermissionMinutes}m Intermission
                </button>
                {lobbyConfig.statusOverride !== "auto" && (
                  <button
                    type="button"
                    disabled={isPendingConfig}
                    onClick={handleResumeAutoStatus}
                    className="px-3 py-1.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold"
                  >
                    Resume Auto Schedule
                  </button>
                )}
              </div>
            </div>

            {/* Welcome Headline & Concessions Note */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Welcome Headline (Optional)
                </label>
                <input
                  type="text"
                  value={lobbyConfig.welcomeHeadline}
                  onChange={(e) =>
                    setLobbyConfig((prev) => ({ ...prev, welcomeHeadline: e.target.value }))
                  }
                  placeholder="Welcome to Opening Night!"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm text-white placeholder:text-zinc-500"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Concessions &amp; Lobby Note
                </label>
                <input
                  type="text"
                  value={lobbyConfig.concessionsNote}
                  onChange={(e) =>
                    setLobbyConfig((prev) => ({ ...prev, concessionsNote: e.target.value }))
                  }
                  placeholder="Snacks, cast-grams, and merch open in the main lobby!"
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm text-white placeholder:text-zinc-500"
                />
              </div>
            </div>

            {/* Slide Rotation Timing & Visibility */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="foh-slide-duration" className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Slide Duration (sec)
                </label>
                <input
                  id="foh-slide-duration"
                  type="number"
                  min={5}
                  max={60}
                  value={lobbyConfig.slideDurationSeconds}
                  onChange={(e) =>
                    setLobbyConfig((prev) => ({
                      ...prev,
                      slideDurationSeconds: Math.min(
                        60,
                        Math.max(5, Number(e.target.value) || 12)
                      ),
                    }))
                  }
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label htmlFor="foh-intermission-minutes" className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1">
                  Intermission Length (min)
                </label>
                <input
                  id="foh-intermission-minutes"
                  type="number"
                  min={5}
                  max={45}
                  value={lobbyConfig.intermissionMinutes}
                  onChange={(e) =>
                    setLobbyConfig((prev) => ({
                      ...prev,
                      intermissionMinutes: Math.min(
                        45,
                        Math.max(5, Number(e.target.value) || 15)
                      ),
                    }))
                  }
                  className="w-full bg-zinc-950 border border-zinc-700 rounded-xl px-3 py-2 text-sm text-white"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <p className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                Enabled Slides
              </p>
              <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lobbyConfig.showPlaybillQrSlide}
                  onChange={(e) =>
                    setLobbyConfig((prev) => ({
                      ...prev,
                      showPlaybillQrSlide: e.target.checked,
                    }))
                  }
                />
                F1 Mobile Digital Playbill QR Slide
              </label>
              <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lobbyConfig.showCastSpotlightSlide}
                  onChange={(e) =>
                    setLobbyConfig((prev) => ({
                      ...prev,
                      showCastSpotlightSlide: e.target.checked,
                    }))
                  }
                />
                Cast Spotlight &amp; Headshots Slide
              </label>
              <label className="flex items-center gap-2.5 text-sm text-zinc-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lobbyConfig.showSponsorsSlide}
                  onChange={(e) =>
                    setLobbyConfig((prev) => ({
                      ...prev,
                      showSponsorsSlide: e.target.checked,
                    }))
                  }
                />
                Sponsors &amp; Lobby Announcements Slide
              </label>
            </div>

            {/* Lobby Announcements List */}
            <div className="space-y-3 pt-2 border-t border-zinc-800">
              <p className="text-xs font-bold uppercase tracking-wider text-zinc-400 flex items-center gap-1.5">
                <Megaphone className="w-3.5 h-3.5 text-amber-400" />
                Lobby Announcements ({lobbyConfig.announcements.length}/12)
              </p>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newAnnouncement}
                  onChange={(e) => setNewAnnouncement(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddAnnouncement();
                    }
                  }}
                  placeholder="Add an announcement for the lobby TV..."
                  className="flex-1 bg-zinc-950 border border-zinc-700 rounded-xl px-3.5 py-2 text-sm text-white placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  onClick={handleAddAnnouncement}
                  className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                  aria-label="Add announcement"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              {lobbyConfig.announcements.length > 0 && (
                <ul className="space-y-2">
                  {lobbyConfig.announcements.map((item, idx) => (
                    <li
                      key={`${idx}-${item}`}
                      className="flex items-center justify-between gap-2 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-200"
                    >
                      <span className="truncate">{item}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAnnouncement(idx)}
                        className="text-zinc-500 hover:text-rose-400 shrink-0"
                        aria-label="Remove announcement"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>

      {showCameraScanner && (
        <CameraQrScanner
          title="Patron Ticket QR Scanner"
          subtitle="Point your camera at the patron's QR ticket."
          onScan={(decoded) => {
            setShowCameraScanner(false);
            handleCodeCheckIn(decoded);
          }}
          onClose={() => setShowCameraScanner(false)}
        />
      )}
    </main>
  );
}
