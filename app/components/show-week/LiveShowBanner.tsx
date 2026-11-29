"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Bell,
  BellOff,
  Check,
  Loader2,
  Radio,
  Sparkles,
  UserSearch,
} from "lucide-react";
import { useSimulation } from "@/app/context/SimulationContext";
import { canViewRunnerAlerts } from "@/app/lib/permissions";
import { clearRunnerAlertAction } from "@/app/actions/show-week";
import {
  LIVE_STATE_UPDATED_EVENT,
  dispatchLiveStateUpdated,
  type ProductionLiveStateDto,
} from "@/app/lib/show-week-types";

interface LiveShowBannerProps {
  tenantSlug: string;
  productionId: number;
  isOnShowTeam?: boolean;
  /** "workspace" = slim bar under header; "bridge" = high-contrast kiosk banner */
  variant?: "workspace" | "bridge";
  /** Optional initial state from SSR */
  initialState?: ProductionLiveStateDto | null;
}

const EXCLUDED_WORKSPACE_PATHS = [
  "/login",
  "/audition-form",
  "/box-office",
  "/intercom/bridge",
  "/tickets",
  "/signup",
  "/forgot-password",
  "/reset-password",
];

function playOnDeckChime(ctxRef: React.MutableRefObject<AudioContext | null>) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx();
    }
    const ctx = ctxRef.current;
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const playNote = (freq: number, offset: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.0001, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    };
    // Subtle two-note cue chime (E5 -> B5)
    playNote(659.25, 0, 0.16);
    playNote(987.77, 0.14, 0.22);
  } catch {
    // Ignore autoplay errors when user hasn't interacted yet
  }
}

export default function LiveShowBanner({
  tenantSlug,
  productionId,
  isOnShowTeam = false,
  variant = "workspace",
  initialState = null,
}: LiveShowBannerProps) {
  const pathname = usePathname() || "";
  const { role: globalRole, productionRole, isSimulating } = useSimulation();

  const effectiveCanViewAlerts = canViewRunnerAlerts(
    globalRole,
    productionRole,
    isSimulating ? false : isOnShowTeam
  );

  const isExcluded =
    variant === "workspace" &&
    EXCLUDED_WORKSPACE_PATHS.some((seg) => pathname.includes(seg));

  const [liveState, setLiveState] = useState<ProductionLiveStateDto | null>(
    initialState
  );
  const [chimeEnabled, setChimeEnabled] = useState<boolean>(variant === "bridge");
  const [clearingId, setClearingId] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const prevOnDeckRef = useRef<string | null>(initialState?.onDeckSceneLabel ?? null);
  const hasHydratedRef = useRef(false);

  // Persist staff chime preference in workspace mode
  useEffect(() => {
    if (variant !== "workspace") return;
    const t = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem("ob:live-cue-chime");
        if (saved === "1") setChimeEnabled(true);
      } catch {
        // Ignore storage errors
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, [variant]);

  const toggleChime = () => {
    const next = !chimeEnabled;
    setChimeEnabled(next);
    if (variant === "workspace") {
      try {
        window.localStorage.setItem("ob:live-cue-chime", next ? "1" : "0");
      } catch {
        // Ignore storage errors
      }
    }
    if (next) {
      playOnDeckChime(audioCtxRef);
    }
  };

  const applyIncomingState = useCallback(
    (next: ProductionLiveStateDto) => {
      setLiveState(next);
      const nextLabel = next.onDeckSceneLabel?.trim() || null;
      if (hasHydratedRef.current) {
        if (nextLabel && nextLabel !== prevOnDeckRef.current && chimeEnabled) {
          playOnDeckChime(audioCtxRef);
        }
      } else {
        hasHydratedRef.current = true;
      }
      prevOnDeckRef.current = nextLabel;
    },
    [chimeEnabled]
  );

  const fetchLiveState = useCallback(async () => {
    if (!productionId || productionId <= 0 || isExcluded) return;
    if (typeof document !== "undefined" && document.hidden) return;
    try {
      const res = await fetch(
        `/api/productions/${productionId}/live-state?tenant=${encodeURIComponent(
          tenantSlug
        )}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as ProductionLiveStateDto;
      applyIncomingState(data);
    } catch {
      // Silent retry on next poll
    }
  }, [applyIncomingState, isExcluded, productionId, tenantSlug]);

  useEffect(() => {
    if (isExcluded || !productionId || productionId <= 0) return;

    const initialTimer = window.setTimeout(() => {
      void fetchLiveState();
    }, 0);
    const timer = window.setInterval(() => {
      void fetchLiveState();
    }, 4000);

    const onCustomUpdate = (ev: Event) => {
      const custom = ev as CustomEvent<ProductionLiveStateDto>;
      if (custom.detail && custom.detail.productionId === productionId) {
        applyIncomingState(custom.detail);
      }
    };
    window.addEventListener(LIVE_STATE_UPDATED_EVENT, onCustomUpdate);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
      window.removeEventListener(LIVE_STATE_UPDATED_EVENT, onCustomUpdate);
    };
  }, [applyIncomingState, fetchLiveState, isExcluded, productionId]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const handleClearAlert = async (alertId: string) => {
    setClearingId(alertId);
    const res = await clearRunnerAlertAction(tenantSlug, productionId, alertId);
    if (res.success && res.state) {
      setLiveState(res.state);
      dispatchLiveStateUpdated(res.state);
    }
    setClearingId(null);
  };

  if (isExcluded || !liveState) return null;

  const hasCueBanner = Boolean(
    liveState.currentSceneLabel?.trim() || liveState.onDeckSceneLabel?.trim()
  );
  const visibleAlerts = effectiveCanViewAlerts
    ? liveState.activeRunnerAlerts || []
    : [];
  const hasRunnerAlerts = visibleAlerts.length > 0;

  if (!hasCueBanner && !hasRunnerAlerts) return null;

  if (variant === "bridge") {
    return (
      <div className="w-full max-w-3xl mb-4 space-y-2.5">
        {hasCueBanner && (
          <div className="rounded-2xl border-2 border-amber-500/50 bg-zinc-900/95 px-5 py-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-amber-400">
                <Radio className="w-3.5 h-3.5 animate-pulse" />
                Live Stage Cue
              </span>
              <button
                type="button"
                onClick={toggleChime}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10px] font-bold uppercase tracking-wider text-zinc-300"
              >
                {chimeEnabled ? (
                  <>
                    <Bell className="w-3 h-3 text-emerald-400" /> Chime On
                  </>
                ) : (
                  <>
                    <BellOff className="w-3 h-3 text-zinc-500" /> Chime Muted
                  </>
                )}
              </button>
            </div>
            <div className="space-y-1.5 text-left">
              {liveState.currentSceneLabel && (
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[11px] font-black uppercase tracking-wider">
                    NOW
                  </span>
                  <span className="text-lg font-extrabold text-white">
                    {liveState.currentSceneLabel}
                  </span>
                </div>
              )}
              {liveState.onDeckSceneLabel && (
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-black uppercase tracking-wider">
                    ON DECK
                  </span>
                  <span className="text-base font-bold text-amber-200">
                    {liveState.onDeckSceneLabel}
                    {liveState.onDeckCastNames.length > 0 && (
                      <span className="text-zinc-300 font-medium">
                        {" "}
                        — {liveState.onDeckCastNames.join(", ")}
                      </span>
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>
        )}

        {hasRunnerAlerts && (
          <div className="rounded-2xl border-2 border-red-500/60 bg-red-950/70 px-4 py-3 space-y-2">
            {visibleAlerts.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-wrap items-center justify-between gap-2 text-left"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <UserSearch className="w-4 h-4 text-amber-300 shrink-0" />
                  <span className="text-sm font-extrabold text-white truncate">
                    RUNNER: {alert.actorName} → {alert.location}
                  </span>
                  <span className="text-[11px] text-red-200/80">
                    (by {alert.createdBy})
                  </span>
                </div>
                <button
                  type="button"
                  disabled={clearingId === alert.id}
                  onClick={() => void handleClearAlert(alert.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black uppercase tracking-wider disabled:opacity-50"
                >
                  {clearingId === alert.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Check className="w-3 h-3" />
                  )}
                  Found / Clear
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="shrink-0 z-20 w-full max-w-[100vw] overflow-x-hidden border-b border-zinc-800 bg-zinc-900/95 backdrop-blur-md">
      {hasCueBanner && (
        <div className="px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0 flex-1">
            {liveState.currentSceneLabel && (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-[10px] font-black uppercase tracking-wider shrink-0">
                  NOW
                </span>
                <span className="font-bold text-white truncate max-w-[260px] sm:max-w-xs">
                  {liveState.currentSceneLabel}
                </span>
              </div>
            )}

            {liveState.onDeckSceneLabel && (
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[10px] font-black uppercase tracking-wider shrink-0 inline-flex items-center gap-1">
                  <Sparkles className="w-2.5 h-2.5" /> ON DECK
                </span>
                <span className="font-bold text-amber-200 truncate max-w-[240px] sm:max-w-sm">
                  {liveState.onDeckSceneLabel}
                </span>
                {liveState.onDeckCastNames.length > 0 && (
                  <span className="text-zinc-300 truncate max-w-[260px] sm:max-w-md hidden sm:inline">
                    — {liveState.onDeckCastNames.join(", ")}
                  </span>
                )}
              </div>
            )}
          </div>

          {effectiveCanViewAlerts && (
            <button
              type="button"
              onClick={toggleChime}
              title={chimeEnabled ? "Mute On Deck chime" : "Enable On Deck chime"}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-800/80 hover:bg-zinc-700 border border-zinc-700 text-[10px] font-bold uppercase tracking-wider text-zinc-300 shrink-0"
            >
              {chimeEnabled ? (
                <>
                  <Bell className="w-3 h-3 text-emerald-400" />
                  <span className="hidden sm:inline">Chime On</span>
                </>
              ) : (
                <>
                  <BellOff className="w-3 h-3 text-zinc-500" />
                  <span className="hidden sm:inline">Chime Off</span>
                </>
              )}
            </button>
          )}
        </div>
      )}

      {hasCueBanner && liveState.onDeckSceneLabel && liveState.onDeckCastNames.length > 0 && (
        <div className="px-3 pb-1.5 text-[11px] text-zinc-300 truncate sm:hidden">
          Cast: {liveState.onDeckCastNames.join(", ")}
        </div>
      )}

      {hasRunnerAlerts && (
        <div className="px-3 sm:px-5 py-2 bg-gradient-to-r from-red-950/90 via-amber-950/80 to-red-950/90 border-t border-red-500/30 flex flex-wrap items-center gap-2">
          {visibleAlerts.map((alert) => (
            <div
              key={alert.id}
              className="inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-xl bg-red-500/20 border border-amber-400/50 text-xs"
            >
              <span className="inline-flex items-center gap-1 font-black uppercase tracking-wider text-amber-300 text-[10px]">
                <UserSearch className="w-3.5 h-3.5" /> Runner Needed
              </span>
              <span className="font-extrabold text-white">
                {alert.actorName}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-black/40 text-amber-200 font-bold text-[10px]">
                {alert.location}
              </span>
              <button
                type="button"
                disabled={clearingId === alert.id}
                onClick={() => void handleClearAlert(alert.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider transition-colors disabled:opacity-50"
              >
                {clearingId === alert.id ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Check className="w-3 h-3" />
                )}
                Found / Clear
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
