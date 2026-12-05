"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  Clock,
  Maximize2,
  Megaphone,
  Minimize2,
  Minus,
  Pause,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Send,
  Timer,
  Tv,
  Users,
  X,
} from "lucide-react";
import {
  updateStageClockAction,
  type StageClockCommand,
} from "@/app/actions/show-week";
import {
  dispatchLiveStateUpdated,
  LIVE_STATE_UPDATED_EVENT,
  type ProductionLiveStateDto,
  type ShowCallerSceneOption,
} from "@/app/lib/show-week-types";
import type { ProductionRunTimingDto } from "@/app/lib/run-of-show-helpers";
import {
  computeStageClockDisplay,
  STAGE_CLOCK_PRESETS,
  type StageClockCalloutUrgency,
} from "@/app/lib/stage-clock-helpers";
import RunOfShowStopwatchPanel from "./RunOfShowStopwatchPanel";

interface StageClockClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  orgName: string;
  initialLiveState: ProductionLiveStateDto;
  scenes?: ShowCallerSceneOption[];
  initialRunTimings?: ProductionRunTimingDto[];
  canControl: boolean;
  initialKioskMode?: boolean;
}

function formatWallClock(nowMs: number): string {
  return new Date(nowMs).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function StageClockClient({
  tenant,
  productionId,
  productionTitle,
  orgName,
  initialLiveState,
  scenes = [],
  initialRunTimings = [],
  canControl,
  initialKioskMode = false,
}: StageClockClientProps) {
  const [liveState, setLiveState] = useState<ProductionLiveStateDto>(initialLiveState);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [displayOnly, setDisplayOnly] = useState<boolean>(initialKioskMode || !canControl);
  const [boothTab, setBoothTab] = useState<"clock" | "stopwatch">("clock");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Booth controls state
  const [customLabel, setCustomLabel] = useState("Places");
  const [customMinutes, setCustomMinutes] = useState("10");
  const [holdReasonInput, setHoldReasonInput] = useState("");
  const [calloutText, setCalloutText] = useState("");
  const [calloutUrgency, setCalloutUrgency] = useState<StageClockCalloutUrgency>("warning");

  // Smooth local 250ms tick for accurate countdown + wall clock
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  // Poll /api/productions/[productionId]/live-state every 2.5s to stay synced across booth & backstage iPads
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const res = await fetch(
          `/api/productions/${productionId}/live-state?tenant=${encodeURIComponent(tenant)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as ProductionLiveStateDto;
        if (active && data && typeof data.productionId === "number") {
          setLiveState(data);
        }
      } catch {
        // Ignore transient network drops; next poll will recover
      }
    };

    const timer = setInterval(poll, 2500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [tenant, productionId]);

  // Listen to same-tab live-state events
  useEffect(() => {
    const onUpdate = (e: Event) => {
      const detail = (e as CustomEvent<ProductionLiveStateDto>).detail;
      if (detail && detail.productionId === productionId) {
        setLiveState(detail);
      }
    };
    window.addEventListener(LIVE_STATE_UPDATED_EVENT, onUpdate);
    return () => window.removeEventListener(LIVE_STATE_UPDATED_EVENT, onUpdate);
  }, [productionId]);

  // Track browser fullscreen state
  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if fullscreen is blocked by browser
    }
  };

  const runCommand = useCallback(
    async (command: StageClockCommand) => {
      if (!canControl) return;
      setBusy(true);
      setErrorMsg(null);
      const res = await updateStageClockAction(tenant, productionId, command);
      setBusy(false);
      if (res.success && res.state) {
        setLiveState(res.state);
        dispatchLiveStateUpdated(res.state);
      } else {
        setErrorMsg(res.error || "Could not update stage clock.");
      }
    },
    [canControl, tenant, productionId]
  );

  const clock = liveState.stageClock;
  const display = useMemo(() => computeStageClockDisplay(clock, nowMs), [clock, nowMs]);

  const clockColorClass =
    display.severity === "hold"
      ? "text-red-400 animate-pulse"
      : display.severity === "critical"
        ? "text-red-500"
        : display.severity === "warning"
          ? "text-amber-400"
          : display.severity === "normal"
            ? "text-emerald-400"
            : "text-zinc-500";

  const frameRingClass =
    display.severity === "hold"
      ? "border-red-500/70 bg-red-950/25 shadow-[0_0_80px_-20px_rgba(239,68,68,0.45)]"
      : display.severity === "critical"
        ? "border-red-500/45 bg-zinc-950"
        : display.severity === "warning"
          ? "border-amber-500/40 bg-zinc-950"
          : "border-white/10 bg-zinc-950";

  const handleStartCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const mins = Number(customMinutes);
    if (!Number.isFinite(mins) || mins < 0 || mins > 240) {
      setErrorMsg("Enter a duration between 0 and 240 minutes.");
      return;
    }
    void runCommand({
      action: "start",
      label: customLabel.trim() || "Countdown",
      durationSeconds: Math.round(mins * 60),
    });
  };

  const handleSendCallout = (e: React.FormEvent) => {
    e.preventDefault();
    if (!calloutText.trim()) return;
    void runCommand({
      action: "callout",
      message: calloutText.trim(),
      urgency: calloutUrgency,
    });
    setCalloutText("");
  };

  return (
    <div className="min-h-screen bg-black text-white flex flex-col justify-between p-4 sm:p-6 lg:p-8 gap-6 select-none">
      {/* TOP BAR */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-black uppercase tracking-widest shrink-0">
            <Radio size={11} className="animate-pulse" /> Synced Live
          </span>
          <div className="min-w-0">
            <div className="text-[10px] font-black uppercase tracking-[0.2em] text-zinc-500 truncate">
              {orgName} • Green Room &amp; Backstage Clock
            </div>
            <h1 className="text-lg sm:text-2xl font-black uppercase italic tracking-tight text-white truncate">
              {productionTitle}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="px-4 py-2 rounded-2xl bg-zinc-900 border border-white/10 flex items-center gap-2">
            <Clock size={15} className="text-zinc-400" />
            <span className="font-mono text-sm sm:text-base font-black text-zinc-100 tabular-nums">
              {formatWallClock(nowMs)}
            </span>
          </div>

          {canControl && (
            <button
              type="button"
              onClick={() => setDisplayOnly((prev) => !prev)}
              className={`px-3.5 py-2 rounded-xl border text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                displayOnly
                  ? "bg-blue-600 border-blue-400 text-white"
                  : "bg-zinc-900 border-white/10 text-zinc-300 hover:bg-zinc-800"
              }`}
            >
              <Tv size={14} /> {displayOnly ? "Show Booth Controls" : "Display Mode"}
            </button>
          )}

          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 transition-colors"
            title={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
            aria-label={isFullscreen ? "Exit Fullscreen" : "Enter Fullscreen"}
          >
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </header>

      {/* HOLD ALERT BANNER */}
      {clock?.status === "hold" && (
        <div className="rounded-2xl border-2 border-red-500 bg-red-600/20 px-6 py-4 flex flex-wrap items-center justify-between gap-4 animate-pulse">
          <div className="flex items-center gap-3">
            <AlertOctagon size={28} className="text-red-400 shrink-0" />
            <div>
              <div className="text-xs font-black uppercase tracking-[0.25em] text-red-300">
                STAGE HOLD ACTIVE
              </div>
              <div className="text-xl sm:text-2xl font-black text-white">
                {clock.holdReason || "HOLD — Please stand by"}
              </div>
            </div>
          </div>
          {canControl && !displayOnly && (
            <button
              type="button"
              disabled={busy}
              onClick={() => runCommand({ action: "clear_hold" })}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider"
            >
              Resume from Hold
            </button>
          )}
        </div>
      )}

      {/* INSTANT TALENT CALLOUT BANNER */}
      {clock?.callout && (
        <div
          className={`rounded-2xl border px-6 py-4 flex items-center justify-between gap-4 ${
            clock.callout.urgency === "urgent"
              ? "bg-red-500/20 border-red-400/60 text-red-100"
              : clock.callout.urgency === "warning"
                ? "bg-amber-500/15 border-amber-400/50 text-amber-100"
                : "bg-blue-500/15 border-blue-400/50 text-blue-100"
          }`}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Megaphone size={22} className="shrink-0" />
            <div className="min-w-0">
              <div className="text-[10px] font-black uppercase tracking-widest opacity-80">
                Booth Callout • {clock.callout.createdBy}
              </div>
              <div className="text-lg sm:text-2xl font-black tracking-tight break-words">
                {clock.callout.message}
              </div>
            </div>
          </div>
          {canControl && !displayOnly && (
            <button
              type="button"
              disabled={busy}
              onClick={() => runCommand({ action: "clear_callout" })}
              className="p-2 rounded-xl bg-black/30 hover:bg-black/50 text-white shrink-0"
              title="Clear callout"
            >
              <X size={16} />
            </button>
          )}
        </div>
      )}

      {/* GIANT COUNTDOWN DISPLAY */}
      <main
        className={`flex-1 rounded-3xl border-2 p-6 sm:p-10 flex flex-col items-center justify-center text-center gap-6 transition-all ${frameRingClass}`}
      >
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-white/10 text-xs sm:text-sm font-black uppercase tracking-[0.2em] text-zinc-200">
          {clock?.label || "Standby"}
          {clock?.status === "paused" && (
            <span className="ml-2 px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[10px]">
              PAUSED
            </span>
          )}
          {display.isOvertime && clock?.status === "running" && (
            <span className="ml-2 px-2 py-0.5 rounded bg-red-500/25 text-red-300 text-[10px]">
              OVERTIME
            </span>
          )}
        </div>

        <div
          className={`font-mono font-black tracking-tight tabular-nums leading-none ${clockColorClass}`}
          style={{ fontSize: "clamp(4.5rem, 16vw, 13rem)" }}
          aria-live="polite"
        >
          {display.formattedClock}
        </div>

        {clock && clock.durationSeconds > 0 && (
          <div className="w-full max-w-2xl h-3 rounded-full bg-zinc-900 border border-white/10 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                display.severity === "hold" || display.severity === "critical"
                  ? "bg-red-500"
                  : display.severity === "warning"
                    ? "bg-amber-400"
                    : "bg-emerald-500"
              }`}
              style={{ width: `${display.progressPct}%` }}
            />
          </div>
        )}

        {/* LIVE SCENE & ON-DECK STRIP */}
        {(liveState.currentSceneLabel || liveState.onDeckSceneLabel) && (
          <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-2 gap-3 pt-4 border-t border-white/10 text-left">
            <div className="px-4 py-3 rounded-2xl bg-zinc-900/80 border border-white/10">
              <div className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                Now On Stage
              </div>
              <div className="text-base sm:text-lg font-black text-white truncate mt-0.5">
                {liveState.currentSceneLabel || "—"}
              </div>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-zinc-900/80 border border-amber-500/25">
              <div className="text-[10px] font-black uppercase tracking-widest text-amber-400 flex items-center gap-1.5">
                <Users size={11} /> On Deck
              </div>
              <div className="text-base sm:text-lg font-black text-white truncate mt-0.5">
                {liveState.onDeckSceneLabel || "—"}
              </div>
              {liveState.onDeckCastNames.length > 0 && (
                <div className="text-xs text-amber-200/80 truncate mt-0.5">
                  {liveState.onDeckCastNames.join(", ")}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* BOOTH CONTROLLER DOCK (Hidden in Display Mode) */}
      {canControl && !displayOnly && (
        <section className="rounded-3xl bg-zinc-900/90 border border-white/10 p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="inline-flex rounded-xl bg-zinc-950 p-1 border border-white/10">
              <button
                type="button"
                onClick={() => setBoothTab("clock")}
                className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                  boothTab === "clock"
                    ? "bg-emerald-600 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Clock size={13} /> Countdown &amp; Callouts
              </button>
              <button
                type="button"
                onClick={() => setBoothTab("stopwatch")}
                className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider inline-flex items-center gap-1.5 transition-colors ${
                  boothTab === "stopwatch"
                    ? "bg-blue-600 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Timer size={13} /> Run-of-Show Stopwatch
              </button>
            </div>
            <span className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">
              Booth Controller
            </span>
          </div>

          {boothTab === "stopwatch" ? (
            <RunOfShowStopwatchPanel
              tenant={tenant}
              productionId={productionId}
              scenes={scenes}
              initialRuns={initialRunTimings}
              nowMs={nowMs}
            />
          ) : (
            <>
              {errorMsg && (
                <div className="px-4 py-2.5 rounded-xl bg-red-500/15 border border-red-500/35 text-xs font-bold text-red-300">
                  {errorMsg}
                </div>
              )}

              {/* 1-TAP PRESETS */}
              <div className="space-y-2">
                <div className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                  Quick Presets (1-Tap Start)
                </div>
            <div className="flex flex-wrap gap-2">
              {STAGE_CLOCK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runCommand({
                      action: "start",
                      label: preset.label,
                      durationSeconds: preset.durationSeconds,
                    })
                  }
                  className="px-3.5 py-2 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-black text-white transition-colors disabled:opacity-50"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* TRANSPORT + CUSTOM TIMER + HOLD + CALLOUT */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Transport & Custom */}
            <div className="p-4 rounded-2xl bg-zinc-950 border border-white/10 space-y-3">
              <div className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                Transport &amp; Custom Timer
              </div>
              <div className="flex flex-wrap gap-2">
                {clock?.status === "running" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runCommand({ action: "pause" })}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black text-xs font-black uppercase inline-flex items-center gap-1.5"
                  >
                    <Pause size={13} /> Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy || !clock || clock.status === "idle"}
                    onClick={() => runCommand({ action: "resume" })}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-black uppercase inline-flex items-center gap-1.5"
                  >
                    <Play size={13} /> Resume
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runCommand({ action: "adjust", deltaSeconds: -60 })}
                  className="px-2.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-black text-zinc-200 inline-flex items-center gap-1"
                >
                  <Minus size={12} /> 1m
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runCommand({ action: "adjust", deltaSeconds: 60 })}
                  className="px-2.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-black text-zinc-200 inline-flex items-center gap-1"
                >
                  <Plus size={12} /> 1m
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runCommand({ action: "adjust", deltaSeconds: 300 })}
                  className="px-2.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-black text-zinc-200 inline-flex items-center gap-1"
                >
                  <Plus size={12} /> 5m
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runCommand({ action: "reset" })}
                  className="px-2.5 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-bold text-zinc-400 inline-flex items-center gap-1"
                >
                  <RotateCcw size={12} /> Reset
                </button>
              </div>

              <form onSubmit={handleStartCustom} className="flex items-center gap-2 pt-1">
                <input
                  value={customLabel}
                  onChange={(e) => setCustomLabel(e.target.value)}
                  placeholder="Label (e.g., Act II Places)"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white outline-none focus:border-emerald-500"
                />
                <input
                  type="number"
                  min={0}
                  max={240}
                  step="0.5"
                  value={customMinutes}
                  onChange={(e) => setCustomMinutes(e.target.value)}
                  className="w-16 px-2.5 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs font-mono text-white text-right outline-none focus:border-emerald-500"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase"
                >
                  Start
                </button>
              </form>
            </div>

            {/* Hold Alert Control */}
            <div className="p-4 rounded-2xl bg-zinc-950 border border-white/10 space-y-3">
              <div className="text-[10px] font-black uppercase tracking-widest text-red-400">
                Stage Hold Alert
              </div>
              <input
                value={holdReasonInput}
                onChange={(e) => setHoldReasonInput(e.target.value)}
                placeholder="Optional hold reason (e.g., Mic battery swap)"
                className="w-full px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white outline-none focus:border-red-500"
              />
              <div className="flex gap-2">
                {clock?.status === "hold" ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runCommand({ action: "clear_hold" })}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black uppercase tracking-wider"
                  >
                    Release Hold &amp; Resume
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      runCommand({
                        action: "hold",
                        holdReason: holdReasonInput.trim() || "HOLD — Please stand by",
                      })
                    }
                    className="flex-1 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-black uppercase tracking-wider inline-flex items-center justify-center gap-1.5"
                  >
                    <AlertOctagon size={14} /> Trigger HOLD
                  </button>
                )}
              </div>
            </div>

            {/* Instant Talent Callout */}
            <form
              onSubmit={handleSendCallout}
              className="p-4 rounded-2xl bg-zinc-950 border border-white/10 space-y-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                  Instant Talent Callout
                </span>
                <select
                  value={calloutUrgency}
                  onChange={(e) => setCalloutUrgency(e.target.value as StageClockCalloutUrgency)}
                  className="px-2 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[10px] font-bold uppercase text-zinc-200"
                >
                  <option value="info">Info</option>
                  <option value="warning">Warning</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>
              <div className="flex gap-2">
                <input
                  value={calloutText}
                  onChange={(e) => setCalloutText(e.target.value)}
                  placeholder="e.g., All Lost Boys to Stage Left NOW"
                  className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-zinc-900 border border-white/10 text-xs text-white outline-none focus:border-amber-500"
                />
                <button
                  type="submit"
                  disabled={busy || !calloutText.trim()}
                  className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-black text-xs font-black uppercase inline-flex items-center gap-1"
                >
                  <Send size={13} /> Post
                </button>
              </div>
              {clock?.callout && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => runCommand({ action: "clear_callout" })}
                  className="text-[11px] font-bold text-zinc-400 hover:text-white"
                >
                  Clear active callout
                </button>
              )}
            </form>
          </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
