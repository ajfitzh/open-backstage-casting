"use client";

import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bell,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  ExternalLink,
  HardDriveDownload,
  Image as ImageIcon,
  Keyboard,
  Layers,
  ListMusic,
  Monitor,
  PowerOff,
  Radio,
  Sparkles,
  Tv,
  WifiOff,
  X,
} from "lucide-react";
import type { WorshipPresenterDashboardBundle } from "@/app/lib/db/worship-presenter-repo";
import {
  buildPortableServicePack,
  type PortableServicePack,
  type PresentationSlideFrame,
  type ServicePlan,
} from "@/app/lib/worship-presenter-helpers";
import {
  PRESENT_BACKGROUND_PRESETS,
  createInitialPresentLiveState,
  getBackgroundPresetById,
  getJumpableSectionsForQueueItem,
  getNextAutoAdvanceFrameIndex,
  getPresentChannelName,
  isParentAlertActive,
  mapOperatorKeyToIntent,
  presentLiveReducer,
  resolveEffectiveOutputMode,
  resolveLiveFrameLines,
  type PresentChannelMessage,
  type PresentLiveAction,
} from "@/app/lib/present-sync-helpers";
import {
  loadServicePackOffline,
  precacheSlideDeckImages,
  saveServicePackOffline,
} from "@/app/lib/present-offline-cache";
import QuickScriptureAndAudioPanel from "./QuickScriptureAndAudioPanel";
import OperatorH4PolishPanel from "./OperatorH4PolishPanel";

interface Props {
  initialDashboard: WorshipPresenterDashboardBundle;
}

export default function OperatorConsoleClient({ initialDashboard }: Props) {
  const services = initialDashboard.state.services;
  const songs = initialDashboard.state.songs;
  const theme = initialDashboard.state.defaultTheme;
  const tenantSlug = initialDashboard.tenantSlug;

  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    services[0]?.id || "default"
  );
  const [boothCacheStatus, setBoothCacheStatus] = useState<{
    cached: boolean;
    storage?: string;
    savedAt?: string;
    bytes?: number;
  }>({ cached: false });
  const [offlinePackOverride, setOfflinePackOverride] = useState<PortableServicePack | null>(null);

  // Alert & Stage Note inputs
  const [alertCode, setAlertCode] = useState("");
  const [alertMessage, setAlertMessage] = useState("");
  const [alertDurationSec, setAlertDurationSec] = useState<number>(60);
  const [stageNoteInput, setStageNoteInput] = useState("");

  const activeService: ServicePlan | null = useMemo(
    () => services.find((s) => s.id === selectedServiceId) || services[0] || null,
    [services, selectedServiceId]
  );

  const activePack: PortableServicePack | null = useMemo(() => {
    if (offlinePackOverride && offlinePackOverride.service.id === selectedServiceId) {
      return offlinePackOverride;
    }
    if (!activeService) return null;
    return buildPortableServicePack({
      tenantSlug,
      organizationName: initialDashboard.organizationName,
      service: activeService,
      songs,
      theme,
      includeChords: true,
    });
  }, [
    offlinePackOverride,
    selectedServiceId,
    activeService,
    tenantSlug,
    initialDashboard.organizationName,
    songs,
    theme,
  ]);

  const frames = useMemo(() => activePack?.frames || [], [activePack]);

  const [liveState, rawDispatch] = useReducer(presentLiveReducer, undefined, () =>
    createInitialPresentLiveState({
      tenantSlug,
      serviceId: activeService?.id || "default",
      serviceTitle: activeService?.title || "No Service Selected",
      frames,
    })
  );

  const channelRef = useRef<BroadcastChannel | null>(null);
  const latestStateRef = useRef(liveState);
  const latestPackRef = useRef(activePack);

  useEffect(() => {
    latestStateRef.current = liveState;
  }, [liveState]);

  useEffect(() => {
    latestPackRef.current = activePack;
  }, [activePack]);

  // Broadcast helper (<16ms local-first sync)
  const broadcastState = useCallback((stateToSend: typeof liveState) => {
    const ch = channelRef.current;
    if (!ch) return;
    const msg: PresentChannelMessage = {
      type: "STATE_SYNC",
      sender: "operator",
      state: stateToSend,
    };
    ch.postMessage(msg);
  }, []);

  const dispatchAndSync = useCallback(
    (action: PresentLiveAction) => {
      const nextState = presentLiveReducer(latestStateRef.current, action);
      latestStateRef.current = nextState;
      rawDispatch(action);
      broadcastState(nextState);
    },
    [broadcastState]
  );

  // Open BroadcastChannel for active tenant + serviceId
  useEffect(() => {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
      return;
    }
    const channelName = getPresentChannelName(tenantSlug, liveState.serviceId || selectedServiceId);
    const channel = new BroadcastChannel(channelName);
    channelRef.current = channel;

    channel.onmessage = (event: MessageEvent<PresentChannelMessage>) => {
      const data = event.data;
      if (!data || typeof data !== "object") return;
      if (data.type === "REQUEST_SYNC") {
        if (latestPackRef.current) {
          channel.postMessage({
            type: "PACK_SYNC",
            sender: "operator",
            pack: latestPackRef.current,
          } satisfies PresentChannelMessage);
        }
        channel.postMessage({
          type: "STATE_SYNC",
          sender: "operator",
          state: latestStateRef.current,
        } satisfies PresentChannelMessage);
      }
    };

    // Announce current state immediately when channel connects
    if (latestPackRef.current) {
      channel.postMessage({
        type: "PACK_SYNC",
        sender: "operator",
        pack: latestPackRef.current,
      } satisfies PresentChannelMessage);
    }
    channel.postMessage({
      type: "STATE_SYNC",
      sender: "operator",
      state: latestStateRef.current,
    } satisfies PresentChannelMessage);

    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [tenantSlug, liveState.serviceId, selectedServiceId]);

  // Hydrate service when service selection changes
  useEffect(() => {
    if (!activePack) return;
    dispatchAndSync({
      type: "HYDRATE_SERVICE",
      serviceId: activePack.service.id,
      serviceTitle: activePack.service.title,
      frames: activePack.frames,
    });
  }, [activePack?.service.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Check if current service is already cached in IndexedDB
  useEffect(() => {
    let cancelled = false;
    if (!selectedServiceId) return;
    void loadServicePackOffline(tenantSlug, selectedServiceId).then((cached) => {
      if (cancelled) return;
      if (cached) {
        setBoothCacheStatus({
          cached: true,
          storage: "indexeddb",
          savedAt: cached.exportedAt,
        });
      } else {
        setBoothCacheStatus({ cached: false });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [tenantSlug, selectedServiceId]);

  // Auto-dismiss expired alert ticker
  useEffect(() => {
    if (!liveState.alert?.expiresAt) return;
    const msRemaining = Date.parse(liveState.alert.expiresAt) - Date.now();
    if (msRemaining <= 0) {
      dispatchAndSync({ type: "DISMISS_ALERT" });
      return;
    }
    const timer = window.setTimeout(() => {
      dispatchAndSync({ type: "DISMISS_ALERT" });
    }, msRemaining);
    return () => window.clearTimeout(timer);
  }, [liveState.alert, dispatchAndSync]);

  // Live 1s clock tick for Pre-Service Countdown preview
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Auto-Advance Loop for announcement / slide_deck items
  useEffect(() => {
    if (!liveState.autoLoop.enabled) return;
    const nextIdx = getNextAutoAdvanceFrameIndex(frames, liveState.activeFrameIndex);
    if (nextIdx < 0) {
      dispatchAndSync({ type: "SET_AUTO_LOOP", enabled: false });
      return;
    }
    const timer = window.setTimeout(() => {
      dispatchAndSync({ type: "GO_TO_FRAME", frameIndex: nextIdx, frames });
    }, Math.max(2, liveState.autoLoop.intervalSec) * 1000);
    return () => window.clearTimeout(timer);
  }, [
    liveState.autoLoop.enabled,
    liveState.autoLoop.intervalSec,
    liveState.activeFrameIndex,
    frames,
    dispatchAndSync,
  ]);

  // Keyboard-first operator controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      const intent = mapOperatorKeyToIntent(e.key, {
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
      });
      if (!intent) return;

      e.preventDefault();
      if (intent.type === "next") {
        dispatchAndSync({ type: "NEXT_SLIDE", frames });
      } else if (intent.type === "prev") {
        dispatchAndSync({ type: "PREV_SLIDE", frames });
      } else if (intent.type === "toggle_panic") {
        dispatchAndSync({ type: "TOGGLE_PANIC", flag: intent.flag });
      } else if (intent.type === "jump_section") {
        dispatchAndSync({
          type: "JUMP_TO_SECTION",
          sectionKey: intent.sectionKey,
          frames,
        });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [frames, dispatchAndSync]);

  const handleLoadServiceForBooth = async () => {
    if (!activePack) return;
    const res = await saveServicePackOffline(activePack);
    await precacheSlideDeckImages(activePack);
    setOfflinePackOverride(activePack);
    setBoothCacheStatus({
      cached: res.ok,
      storage: res.storage,
      savedAt: res.savedAt,
      bytes: res.bytes,
    });
    if (channelRef.current) {
      channelRef.current.postMessage({
        type: "PACK_SYNC",
        sender: "operator",
        pack: activePack,
      } satisfies PresentChannelMessage);
      channelRef.current.postMessage({
        type: "STATE_SYNC",
        sender: "operator",
        state: latestStateRef.current,
      } satisfies PresentChannelMessage);
    }
  };

  const handlePushScriptureLive = (
    scriptureFrames: PresentationSlideFrame[],
    label: string
  ) => {
    if (scriptureFrames.length === 0) return;
    const basePack: PortableServicePack = activePack || {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      tenantSlug,
      organizationName: initialDashboard.organizationName,
      service: {
        id: selectedServiceId || "default",
        title: "Quick Live Session",
        serviceDate: new Date().toISOString().slice(0, 10),
        items: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      theme,
      songsById: {},
      frames: [],
    };

    const startIndex = basePack.frames.length;
    const updatedFrames = [...basePack.frames, ...scriptureFrames];
    const updatedPack: PortableServicePack = {
      ...basePack,
      exportedAt: new Date().toISOString(),
      service: {
        ...basePack.service,
        items: [
          ...basePack.service.items,
          {
            id: scriptureFrames[0].queueItemId,
            kind: "scripture",
            title: label,
            scriptureRef: label,
            bodyLines: scriptureFrames.flatMap((f) => f.lines),
          },
        ],
      },
      frames: updatedFrames,
    };

    setOfflinePackOverride(updatedPack);
    latestPackRef.current = updatedPack;
    void saveServicePackOffline(updatedPack);

    if (channelRef.current) {
      channelRef.current.postMessage({
        type: "PACK_SYNC",
        sender: "operator",
        pack: updatedPack,
      } satisfies PresentChannelMessage);
    }

    dispatchAndSync({
      type: "GO_TO_FRAME",
      frameIndex: startIndex,
      frames: updatedFrames,
    });
  };

  const openOutputWindow = (path: string) => {
    const svcParam = encodeURIComponent(liveState.serviceId || selectedServiceId || "default");
    const separator = path.includes("?") ? "&" : "?";
    window.open(
      `${path}${separator}serviceId=${svcParam}`,
      "_blank",
      "noopener,noreferrer"
    );
  };

  const currentFrame = frames[liveState.activeFrameIndex] || null;
  const nextFrame = frames[liveState.activeFrameIndex + 1] || null;
  const effectiveMode = resolveEffectiveOutputMode(liveState.panic);
  const bgPreset = getBackgroundPresetById(liveState.backgroundId);
  const jumpableSections = useMemo(
    () => getJumpableSectionsForQueueItem(frames, liveState.activeQueueItemId),
    [frames, liveState.activeQueueItemId]
  );
  const alertActive = isParentAlertActive(liveState.alert);

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 p-4 md:p-6">
      <div className="mx-auto max-w-[1600px] space-y-5">
        {/* Top Control Header */}
        <header className="flex flex-col gap-4 rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              Live Booth Operator Console • Milestone H2
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-bold text-white">
                {initialDashboard.organizationName}
              </h1>
              <select
                value={selectedServiceId}
                onChange={(e) => setSelectedServiceId(e.target.value)}
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-white"
              >
                {services.length === 0 ? (
                  <option value="default">No services saved yet</option>
                ) : (
                  services.map((svc) => (
                    <option key={svc.id} value={svc.id}>
                      {svc.title} ({svc.serviceDate})
                    </option>
                  ))
                )}
              </select>
              <Link
                href="/present/plan"
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 hover:border-indigo-500 hover:text-white"
              >
                <ListMusic className="h-3.5 w-3.5" />
                Edit Plan
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!activePack}
              onClick={handleLoadServiceForBooth}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                boothCacheStatus.cached
                  ? "border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  : "bg-indigo-600 text-white hover:bg-indigo-500"
              } disabled:opacity-40`}
            >
              {boothCacheStatus.cached ? (
                <WifiOff className="h-3.5 w-3.5" />
              ) : (
                <HardDriveDownload className="h-3.5 w-3.5" />
              )}
              {boothCacheStatus.cached ? "Cached for Offline Booth" : "Load Service for Booth"}
            </button>

            <button
              type="button"
              onClick={() => openOutputWindow("/present/live")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-indigo-500"
            >
              <Monitor className="h-3.5 w-3.5 text-indigo-400" />
              Projector
              <ExternalLink className="h-3 w-3 opacity-60" />
            </button>
            <button
              type="button"
              onClick={() => openOutputWindow("/present/stage")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-emerald-500"
            >
              <Tv className="h-3.5 w-3.5 text-emerald-400" />
              Stage Monitor
              <ExternalLink className="h-3 w-3 opacity-60" />
            </button>
            <button
              type="button"
              onClick={() => openOutputWindow("/present/lower-third")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 hover:border-amber-500"
            >
              <Layers className="h-3.5 w-3.5 text-amber-400" />
              Lower-Thirds
              <ExternalLink className="h-3 w-3 opacity-60" />
            </button>
            <button
              type="button"
              onClick={() => openOutputWindow("/present/lower-third?chroma=1")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-700/60 bg-emerald-950/30 px-2.5 py-2 text-xs font-medium text-emerald-300 hover:border-emerald-500"
              title="Open Lower-Thirds with Chroma Key Green (#00b140) for OBS"
            >
              OBS Green
            </button>
          </div>
        </header>

        {/* Main 3-Column Booth Grid */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Column 1: Order of Service Queue */}
          <aside className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3 lg:col-span-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Order of Service ({activePack?.service.items.length || 0})
            </h2>
            {!activePack || activePack.service.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-800 p-6 text-center text-xs text-zinc-500">
                No items in this service yet. Open{" "}
                <Link href="/present/plan" className="text-indigo-400 underline">
                  Order of Service Builder
                </Link>{" "}
                to add songs and announcements.
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[620px] overflow-y-auto pr-1">
                {activePack.service.items.map((item, idx) => {
                  const isActive = liveState.activeQueueItemId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() =>
                        dispatchAndSync({
                          type: "GO_TO_QUEUE_ITEM",
                          queueItemId: item.id,
                          frames,
                        })
                      }
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                        isActive
                          ? "border-indigo-500 bg-indigo-500/15 text-white"
                          : "border-zinc-800 bg-zinc-950/60 text-zinc-300 hover:border-zinc-700"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium">
                          {idx + 1}. {item.title}
                        </div>
                        <div className="text-[11px] uppercase tracking-wider text-zinc-500">
                          {item.kind.replace("_", " ")}
                        </div>
                      </div>
                      {isActive && (
                        <span className="ml-2 rounded-full bg-indigo-500 px-2 py-0.5 text-[10px] font-bold text-white">
                          LIVE
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Column 2: Slide Deck Grid & Spontaneous Section Jumps */}
          <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-4 lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Slides ({frames.length > 0 ? liveState.activeFrameIndex + 1 : 0} / {frames.length})
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => dispatchAndSync({ type: "PREV_SLIDE", frames })}
                  disabled={liveState.activeFrameIndex <= 0}
                  className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-semibold text-white hover:border-indigo-500 disabled:opacity-30"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Prev
                </button>
                <button
                  type="button"
                  onClick={() => dispatchAndSync({ type: "NEXT_SLIDE", frames })}
                  disabled={liveState.activeFrameIndex >= frames.length - 1}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-30"
                >
                  Next
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Spontaneous Section Jump Bar */}
            {jumpableSections.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
                <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                  Jump:
                </span>
                {jumpableSections.map((sec) => (
                  <button
                    key={sec.label}
                    type="button"
                    onClick={() =>
                      dispatchAndSync({
                        type: "GO_TO_FRAME",
                        frameIndex: sec.frameIndex,
                        frames,
                      })
                    }
                    className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                      liveState.activeFrameIndex === sec.frameIndex
                        ? "bg-indigo-600 text-white"
                        : "border border-zinc-700 bg-zinc-900 text-zinc-200 hover:border-indigo-500"
                    }`}
                  >
                    {sec.code} <span className="opacity-65 font-normal">({sec.label})</span>
                  </button>
                ))}
              </div>
            )}

            {/* Slide Cards */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 max-h-[540px] overflow-y-auto pr-1">
              {frames.map((frame, idx) => {
                const isActive = idx === liveState.activeFrameIndex;
                return (
                  <button
                    key={frame.frameId}
                    type="button"
                    onClick={() =>
                      dispatchAndSync({
                        type: "GO_TO_FRAME",
                        frameIndex: idx,
                        frames,
                      })
                    }
                    className={`flex min-h-[112px] flex-col justify-between rounded-xl border p-3 text-left transition ${
                      isActive
                        ? "border-indigo-500 bg-indigo-950/40 ring-2 ring-indigo-500/40"
                        : "border-zinc-800 bg-zinc-950/80 hover:border-zinc-600"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider">
                      <span className="truncate text-indigo-400">
                        {frame.blockLabel || frame.itemTitle}
                      </span>
                      <span className="font-mono text-zinc-500">#{idx + 1}</span>
                    </div>
                    <div className="my-1.5 space-y-0.5 text-xs text-zinc-100 line-clamp-3">
                      {frame.kind === "blank_logo" ? (
                        <span className="italic text-zinc-500">[Logo / Blank Hold]</span>
                      ) : (
                        frame.lines.slice(0, 4).map((line, i) => <p key={i}>{line}</p>)
                      )}
                    </div>
                    <div className="truncate text-[10px] text-zinc-500">{frame.itemTitle}</div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Column 3: Live Output Monitor, Panic Controls, Backgrounds & Alerts */}
          <aside className="space-y-4 lg:col-span-4">
            {/* Live Program Preview */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Live Program Output
                </h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    effectiveMode === "live"
                      ? "bg-emerald-500/20 text-emerald-300"
                      : "bg-rose-500/20 text-rose-300"
                  }`}
                >
                  {effectiveMode}
                </span>
              </div>

              <div
                className="relative flex aspect-video w-full flex-col items-center justify-center overflow-hidden rounded-xl border border-zinc-700 p-5 text-center"
                style={{
                  background: effectiveMode === "black" ? "#000000" : bgPreset.cssBackground,
                }}
              >
                {effectiveMode === "black" ? (
                  <span className="text-xs uppercase tracking-widest text-zinc-700">
                    Black Screen Active
                  </span>
                ) : effectiveMode === "logo" ? (
                  <div className="space-y-1">
                    <Sparkles className="mx-auto h-7 w-7 text-indigo-300" />
                    <div className="text-sm font-bold text-white">
                      {initialDashboard.organizationName}
                    </div>
                  </div>
                ) : effectiveMode === "clear" ? (
                  <span className="text-xs uppercase tracking-widest text-zinc-400/70">
                    Text Cleared
                  </span>
                ) : currentFrame ? (
                  <>
                    <div className="space-y-1 text-sm font-semibold text-white">
                      {resolveLiveFrameLines(currentFrame, liveState.liveTextOverrides).map(
                        (l, i) => (
                          <p key={i}>{l}</p>
                        )
                      )}
                    </div>
                    {currentFrame.footer && (
                      <div className="absolute bottom-2 inset-x-3 truncate text-[9px] text-white/60">
                        {currentFrame.footer}
                      </div>
                    )}
                  </>
                ) : (
                  <span className="text-xs text-zinc-500">No slide active</span>
                )}

                {alertActive && liveState.alert && (
                  <div className="absolute bottom-1.5 right-2 rounded bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-zinc-950 shadow">
                    {liveState.alert.message}
                  </div>
                )}
              </div>

              {nextFrame && (
                <div className="rounded-lg border border-zinc-800 bg-zinc-950/70 px-3 py-2 text-xs text-zinc-400">
                  <span className="font-semibold text-zinc-300">Next:</span>{" "}
                  {nextFrame.blockLabel || nextFrame.itemTitle} —{" "}
                  {nextFrame.lines[0] || "[Logo Hold]"}
                </div>
              )}

              {/* Panic Controls */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => dispatchAndSync({ type: "TOGGLE_PANIC", flag: "clearText" })}
                  className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition ${
                    liveState.panic.clearText
                      ? "border-amber-400 bg-amber-500/20 text-amber-200"
                      : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500"
                  }`}
                >
                  <EyeOff className="h-4 w-4" />
                  Clear [C]
                </button>
                <button
                  type="button"
                  onClick={() => dispatchAndSync({ type: "TOGGLE_PANIC", flag: "logoScreen" })}
                  className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition ${
                    liveState.panic.logoScreen
                      ? "border-indigo-400 bg-indigo-500/20 text-indigo-200"
                      : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500"
                  }`}
                >
                  <ImageIcon className="h-4 w-4" />
                  Logo [L]
                </button>
                <button
                  type="button"
                  onClick={() => dispatchAndSync({ type: "TOGGLE_PANIC", flag: "blackScreen" })}
                  className={`flex flex-col items-center gap-1 rounded-xl border py-2.5 text-xs font-semibold transition ${
                    liveState.panic.blackScreen
                      ? "border-rose-500 bg-rose-500/25 text-rose-200"
                      : "border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-zinc-500"
                  }`}
                >
                  <PowerOff className="h-4 w-4" />
                  Black [B]
                </button>
              </div>
            </div>

            {/* Background Picker */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Background (Still / Gradient / Motion)
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {PRESENT_BACKGROUND_PRESETS.map((preset) => {
                  const selected = liveState.backgroundId === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        dispatchAndSync({ type: "SET_BACKGROUND", backgroundId: preset.id })
                      }
                      className={`rounded-lg border p-2 text-left transition ${
                        selected
                          ? "border-indigo-400 ring-1 ring-indigo-400"
                          : "border-zinc-800 hover:border-zinc-600"
                      }`}
                      style={{ background: preset.cssBackground }}
                    >
                      <div className="text-[11px] font-semibold text-white drop-shadow">
                        {preset.label}
                      </div>
                      <div className="text-[9px] uppercase text-white/70">{preset.kind}</div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Nursery / Parent Alert Ticker */}
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                  <Bell className="h-3.5 w-3.5" />
                  Nursery / Parent Alert Ticker
                </h2>
                {alertActive && (
                  <button
                    type="button"
                    onClick={() => dispatchAndSync({ type: "DISMISS_ALERT" })}
                    className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-2 py-0.5 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/30"
                  >
                    <X className="h-3 w-3" />
                    Dismiss
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={alertCode}
                  onChange={(e) => setAlertCode(e.target.value)}
                  placeholder="Code (#14)"
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                />
                <input
                  type="text"
                  value={alertMessage}
                  onChange={(e) => setAlertMessage(e.target.value)}
                  placeholder="Optional custom message"
                  className="col-span-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <select
                  value={alertDurationSec}
                  onChange={(e) => setAlertDurationSec(Number(e.target.value))}
                  className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-300"
                >
                  <option value={30}>Auto-clear: 30s</option>
                  <option value={60}>Auto-clear: 60s</option>
                  <option value={120}>Auto-clear: 2m</option>
                  <option value={0}>Manual dismiss</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    dispatchAndSync({
                      type: "SET_ALERT",
                      code: alertCode,
                      message: alertMessage,
                      autoClearSeconds: alertDurationSec || null,
                    });
                    setAlertCode("");
                    setAlertMessage("");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-amber-400"
                >
                  <AlertTriangle className="h-3.5 w-3.5" />
                  Send Alert
                </button>
              </div>

              {/* Stage Confidence Note */}
              <div className="border-t border-zinc-800 pt-3 space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Stage Confidence Note (Stage Monitor Only)
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={stageNoteInput}
                    onChange={(e) => setStageNoteInput(e.target.value)}
                    placeholder="e.g. Repeat chorus twice, acoustic only..."
                    className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => dispatchAndSync({ type: "SET_STAGE_NOTE", note: stageNoteInput })}
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-indigo-500"
                  >
                    Send
                  </button>
                </div>
              </div>
            </div>

            {/* Keyboard Cheat Sheet */}
            <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5 text-[11px] text-zinc-400">
              <div className="flex items-center gap-1.5 font-semibold text-zinc-300">
                <Keyboard className="h-3.5 w-3.5 text-indigo-400" />
                Hotkeys
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
                <span>
                  <ArrowRight className="inline h-3 w-3" /> / Space: Next
                </span>
                <span>
                  <ArrowLeft className="inline h-3 w-3" />: Prev
                </span>
                <span>C: Clear</span>
                <span>B: Black</span>
                <span>L: Logo</span>
                <span>1-4: V1-V4</span>
                <span>Shift+C/B/T: Chorus/Bridge/Tag</span>
              </div>
            </div>
          </aside>
        </div>

        {/* Milestone H3: Quick Scripture Lookup & Pre-Decoded Web Audio Cues */}
        <QuickScriptureAndAudioPanel
          tenantSlug={tenantSlug}
          onPushScriptureLive={handlePushScriptureLive}
        />

        {/* Milestone H4: Video Transport, Countdown, Auto-Loop, Live Typo Fix & Stage Transpose */}
        <OperatorH4PolishPanel
          tenantSlug={tenantSlug}
          liveState={liveState}
          currentFrame={currentFrame}
          activePack={activePack}
          songs={songs}
          nowMs={nowMs}
          dispatchAndSync={dispatchAndSync}
        />
      </div>
    </main>
  );
}
