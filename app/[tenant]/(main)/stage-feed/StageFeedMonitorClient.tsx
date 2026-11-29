"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
} from "livekit-client";
import {
  Bell,
  BellOff,
  Camera,
  LayoutGrid,
  Loader2,
  Maximize2,
  Minimize2,
  Monitor,
  Radio,
  Sparkles,
  UserSearch,
  VideoOff,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useSimulation } from "@/app/context/SimulationContext";
import {
  canPublishLiveFeed,
  canViewRunnerAlerts,
  getAllowedWatchFeeds,
  type FeedKey,
} from "@/app/lib/permissions";
import {
  LIVE_STATE_UPDATED_EVENT,
  type ProductionLiveStateDto,
} from "@/app/lib/show-week-types";

interface StageFeedMonitorClientProps {
  tenantSlug: string;
  productionId: number | null;
  productionTitle?: string | null;
  initialAllowedFeeds: FeedKey[];
  allowParentStageFeed: boolean;
  isOnShowTeam: boolean;
  initialKioskMode?: boolean;
  initialFeed?: FeedKey | null;
}

const FEED_LABELS: Record<FeedKey, string> = {
  stage: "Stage",
  lobby: "Lobby",
  exterior: "Exterior",
};

function playCueChime(ctxRef: React.MutableRefObject<AudioContext | null>) {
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
    playNote(659.25, 0, 0.16);
    playNote(987.77, 0.14, 0.22);
  } catch {
    // Ignore autoplay restrictions
  }
}

interface FeedVideoTileProps {
  tenantSlug: string;
  feedKey: FeedKey;
  productionId: number | null;
  compact: boolean;
  kioskMode?: boolean;
  liveState: ProductionLiveStateDto | null;
  showRunnerAlerts: boolean;
  onFocusFeed?: (feed: FeedKey) => void;
}

function FeedVideoTile({
  tenantSlug,
  feedKey,
  productionId,
  compact,
  kioskMode = false,
  liveState,
  showRunnerAlerts,
  onFocusFeed,
}: FeedVideoTileProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const roomRef = useRef<Room | null>(null);

  const [connStatus, setConnStatus] = useState<
    "connecting" | "connected" | "reconnecting" | "error"
  >("connecting");
  const [hasVideo, setHasVideo] = useState(false);
  const [hasAudioTrack, setHasAudioTrack] = useState(false);
  const [muted, setMuted] = useState<boolean>(feedKey !== "stage" || compact);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
    const container = audioContainerRef.current;
    if (!container) return;
    const audioEls = container.querySelectorAll("audio");
    audioEls.forEach((el) => {
      el.muted = muted;
      if (!muted) {
        void el.play().catch(() => setAudioBlocked(true));
      }
    });
  }, [muted]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(document.fullscreenElement === containerRef.current);
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const videoEl = videoRef.current;
    const audioElContainer = audioContainerRef.current;

    const cleanupMedia = () => {
      if (videoEl) {
        videoEl.srcObject = null;
      }
      if (audioElContainer) {
        while (audioElContainer.firstChild) {
          audioElContainer.removeChild(audioElContainer.firstChild);
        }
      }
    };

    const connectRoom = async () => {
      try {
        const res = await fetch("/api/intercom/token", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            tenantSlug,
            channel: "feed-watch",
            feedKey,
            productionId: productionId ?? undefined,
          }),
          cache: "no-store",
        });

        if (!res.ok) {
          if (!cancelled) setConnStatus("error");
          return;
        }

        const { token, url } = (await res.json()) as {
          token: string;
          url: string;
          roomName: string;
        };
        if (cancelled) return;

        const room = new Room({
          adaptiveStream: true,
          dynacast: true,
        });

        const attachTrack = (track: RemoteTrack) => {
          if (track.kind === Track.Kind.Video && videoRef.current) {
            track.attach(videoRef.current);
            setHasVideo(true);
          } else if (track.kind === Track.Kind.Audio && audioContainerRef.current) {
            if (
              track.sid &&
              audioContainerRef.current.querySelector(`[data-lk-track="${track.sid}"]`)
            ) {
              return;
            }
            const el = track.attach();
            el.autoplay = true;
            el.muted = mutedRef.current;
            el.setAttribute("playsinline", "true");
            if (track.sid) el.setAttribute("data-lk-track", track.sid);
            audioContainerRef.current.appendChild(el);
            setHasAudioTrack(true);
            if (!mutedRef.current) {
              const p = el.play();
              if (p) {
                p.catch(() => setAudioBlocked(true));
              }
            }
          }
        };

        const detachTrack = (track: RemoteTrack) => {
          track.detach().forEach((el) => {
            if (el.tagName === "AUDIO") {
              el.remove();
            }
          });
          if (track.kind === Track.Kind.Video) {
            // Check if any other remote video track remains
            let stillHasVideo = false;
            room.remoteParticipants.forEach((p) => {
              p.videoTrackPublications.forEach((pub) => {
                if (pub.track && pub.track.sid !== track.sid) {
                  stillHasVideo = true;
                }
              });
            });
            setHasVideo(stillHasVideo);
          } else if (track.kind === Track.Kind.Audio) {
            let stillHasAudio = false;
            room.remoteParticipants.forEach((p) => {
              p.audioTrackPublications.forEach((pub) => {
                if (pub.track && pub.track.sid !== track.sid) {
                  stillHasAudio = true;
                }
              });
            });
            setHasAudioTrack(stillHasAudio);
          }
        };

        const syncAllRemoteTracks = () => {
          room.remoteParticipants.forEach((p) => {
            p.videoTrackPublications.forEach((pub) => {
              if (pub.track && pub.track.kind === Track.Kind.Video) {
                attachTrack(pub.track as RemoteTrack);
              }
            });
            p.audioTrackPublications.forEach((pub) => {
              if (pub.track && pub.track.kind === Track.Kind.Audio) {
                attachTrack(pub.track as RemoteTrack);
              }
            });
          });
        };

        room
          .on(RoomEvent.TrackSubscribed, attachTrack)
          .on(RoomEvent.TrackUnsubscribed, detachTrack)
          .on(RoomEvent.Reconnecting, () => {
            if (!cancelled) setConnStatus("reconnecting");
          })
          .on(RoomEvent.Reconnected, () => {
            if (!cancelled) {
              setConnStatus("connected");
              syncAllRemoteTracks();
            }
          })
          .on(RoomEvent.Disconnected, () => {
            setHasVideo(false);
            setHasAudioTrack(false);
            cleanupMedia();
          });

        await room.connect(url, token, { autoSubscribe: true });
        if (cancelled) {
          await room.disconnect();
          return;
        }

        roomRef.current = room;
        setConnStatus("connected");

        // Attach already-published remote tracks
        syncAllRemoteTracks();
      } catch {
        if (!cancelled) setConnStatus("error");
      }
    };

    const handlePageHide = () => {
      const room = roomRef.current;
      roomRef.current = null;
      if (room) {
        void room.disconnect().catch(() => {});
      }
    };
    window.addEventListener("pagehide", handlePageHide);

    const startTimer = window.setTimeout(() => {
      void connectRoom();
    }, 0);

    return () => {
      cancelled = true;
      window.removeEventListener("pagehide", handlePageHide);
      window.clearTimeout(startTimer);
      const room = roomRef.current;
      roomRef.current = null;
      if (room) {
        void room.disconnect().catch(() => {});
      }
      cleanupMedia();
    };
  }, [feedKey, productionId, tenantSlug]);

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement === el) {
        await document.exitFullscreen();
      } else if (el.requestFullscreen) {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen errors on unsupported devices
    }
  };

  const handleToggleMute = async () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    setAudioBlocked(false);
    if (!nextMuted && roomRef.current) {
      await roomRef.current.startAudio().catch(() => setAudioBlocked(true));
    }
  };

  const isStage = feedKey === "stage";
  const hasCueOverlay =
    isStage &&
    Boolean(
      liveState?.currentSceneLabel?.trim() || liveState?.onDeckSceneLabel?.trim()
    );
  const visibleAlerts =
    isStage && showRunnerAlerts ? liveState?.activeRunnerAlerts || [] : [];

  return (
    <div
      ref={containerRef}
      className={`relative w-full bg-black overflow-hidden ${
        kioskMode
          ? "h-[100dvh] w-[100vw] rounded-none border-none"
          : isFullscreen
          ? "h-screen w-screen rounded-none border-none"
          : compact
          ? "aspect-video rounded-2xl border border-zinc-800 shadow-2xl"
          : "min-h-[55vh] sm:min-h-[68vh] rounded-2xl border border-zinc-800 shadow-2xl"
      }`}
    >
      {/* Hidden audio elements for remote house audio */}
      <div ref={audioContainerRef} className="hidden" aria-hidden="true" />

      {/* Video Surface */}
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className={`w-full h-full object-contain bg-black ${
          hasVideo ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Offline / Waiting Placeholder */}
      {!hasVideo && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-6 text-center bg-zinc-950/90">
          {connStatus === "connecting" ? (
            <>
              <Loader2 className="w-8 h-8 animate-spin text-zinc-500" />
              <p className="text-sm font-bold text-zinc-300">
                Connecting to {FEED_LABELS[feedKey]} Feed…
              </p>
            </>
          ) : (
            <>
              <VideoOff className="w-9 h-9 text-zinc-600" />
              <p className="text-sm sm:text-base font-bold text-zinc-300">
                Camera Offline — Waiting for {FEED_LABELS[feedKey]} Feed
              </p>
              <p className="text-xs text-zinc-500 max-w-sm">
                This monitor will appear automatically as soon as the {FEED_LABELS[feedKey].toLowerCase()} camera starts broadcasting.
              </p>
            </>
          )}
        </div>
      )}

      {/* Top-Left Feed Badge */}
      <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider backdrop-blur-md border ${
            hasVideo
              ? "bg-black/75 border-emerald-500/50 text-emerald-300"
              : "bg-black/75 border-zinc-700 text-zinc-400"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              hasVideo ? "bg-emerald-400 animate-pulse" : "bg-zinc-600"
            }`}
          />
          {FEED_LABELS[feedKey]} {hasVideo ? "LIVE" : "OFFLINE"}
        </span>

        {connStatus === "reconnecting" && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-950/90 border border-amber-500/60 px-2.5 py-1 text-[11px] font-bold text-amber-200 backdrop-blur-md">
            <Loader2 className="w-3 h-3 animate-spin" />
            Reconnecting…
          </span>
        )}

        {audioBlocked && !muted && (
          <button
            type="button"
            onClick={() => void handleToggleMute()}
            className="inline-flex items-center gap-1 rounded-full bg-amber-600/90 hover:bg-amber-500 px-2.5 py-1 text-[11px] font-bold text-white"
          >
            <VolumeX className="w-3.5 h-3.5" />
            Tap for Audio
          </button>
        )}
      </div>

      {/* Top-Right Tile Controls */}
      <div className="absolute top-3 right-3 z-20 flex items-center gap-1.5">
        {hasAudioTrack && (
          <button
            type="button"
            onClick={() => void handleToggleMute()}
            title={muted ? "Unmute house audio" : "Mute house audio"}
            className={`p-2 rounded-xl border backdrop-blur-md transition-colors ${
              muted
                ? "bg-black/70 border-zinc-700 text-zinc-400 hover:text-white"
                : "bg-emerald-600/80 border-emerald-400/50 text-white"
            }`}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
        )}

        {compact && onFocusFeed && (
          <button
            type="button"
            onClick={() => onFocusFeed(feedKey)}
            title={`Focus ${FEED_LABELS[feedKey]} feed`}
            className="px-2.5 py-1.5 rounded-xl bg-black/70 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-200 backdrop-blur-md transition-colors"
          >
            Focus
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleToggleFullscreen()}
          title={isFullscreen ? "Exit Fullscreen" : "Fullscreen"}
          className="p-2 rounded-xl bg-black/70 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 backdrop-blur-md transition-colors"
        >
          {isFullscreen ? (
            <Minimize2 className="w-4 h-4" />
          ) : (
            <Maximize2 className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* ACTIVE RUNNER ALERTS Overlay (Stage Tile Only — Top Center Flashing Banner) */}
      {visibleAlerts.length > 0 && (
        <div className="absolute top-14 inset-x-3 z-20 flex flex-col items-center gap-2 pointer-events-none">
          {visibleAlerts.map((alert) => (
            <div
              key={alert.id}
              className={`w-full max-w-2xl rounded-xl border-2 border-amber-400 bg-red-600/95 shadow-2xl shadow-red-950/80 px-4 py-2.5 flex items-center justify-center gap-2.5 animate-pulse ${
                compact ? "text-xs" : "text-base md:text-2xl"
              }`}
            >
              <UserSearch className={compact ? "w-4 h-4 shrink-0" : "w-6 h-6 shrink-0"} />
              <span className="font-black uppercase tracking-wide text-white text-center">
                RUNNER NEEDED: {alert.actorName} → {alert.location}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* TV-Readable Lower-Third Cue Overlay (Stage Tile Only) */}
      {hasCueOverlay && liveState && (
        <div
          className={`absolute bottom-0 inset-x-0 z-20 bg-gradient-to-t from-black/95 via-black/80 to-transparent pointer-events-none ${
            compact ? "px-3 pt-6 pb-2.5 space-y-1" : "px-5 pt-10 pb-4 sm:px-7 sm:pb-6 space-y-2"
          }`}
        >
          {liveState.currentSceneLabel && (
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span
                className={`rounded bg-emerald-500 text-black font-black uppercase tracking-wider shrink-0 ${
                  compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs md:text-sm"
                }`}
              >
                NOW PLAYING
              </span>
              <span
                className={`font-bold text-white drop-shadow ${
                  compact ? "text-sm leading-tight" : "text-xl md:text-3xl leading-tight"
                }`}
              >
                {liveState.currentSceneLabel}
              </span>
            </div>
          )}

          {liveState.onDeckSceneLabel && (
            <div className="flex flex-wrap items-baseline gap-2.5">
              <span
                className={`inline-flex items-center gap-1 rounded bg-amber-400 text-black font-black uppercase tracking-wider shrink-0 ${
                  compact ? "px-1.5 py-0.5 text-[10px]" : "px-2.5 py-1 text-xs md:text-sm"
                }`}
              >
                <Sparkles className={compact ? "w-2.5 h-2.5" : "w-3.5 h-3.5"} />
                ON DECK
              </span>
              <span
                className={`font-bold text-amber-200 drop-shadow ${
                  compact ? "text-sm leading-tight" : "text-xl md:text-3xl leading-tight"
                }`}
              >
                {liveState.onDeckSceneLabel}
                {liveState.onDeckCastNames.length > 0 && (
                  <span
                    className={`font-semibold text-zinc-200 ${
                      compact ? "text-xs" : "text-base md:text-2xl"
                    }`}
                  >
                    {" "}
                    — {liveState.onDeckCastNames.join(", ")}
                  </span>
                )}
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function StageFeedMonitorClient({
  tenantSlug,
  productionId,
  productionTitle,
  initialAllowedFeeds,
  allowParentStageFeed,
  isOnShowTeam,
  initialKioskMode = false,
  initialFeed = null,
}: StageFeedMonitorClientProps) {
  const { role, productionRole, isSimulating } = useSimulation();
  const effectiveShowTeam = isSimulating ? false : isOnShowTeam;

  const allowedFeeds = useMemo(() => {
    if (!isSimulating) return initialAllowedFeeds;
    return getAllowedWatchFeeds(
      role,
      { allowParentStageFeed },
      productionRole,
      effectiveShowTeam
    );
  }, [
    allowParentStageFeed,
    effectiveShowTeam,
    initialAllowedFeeds,
    isSimulating,
    productionRole,
    role,
  ]);

  const canBroadcast = useMemo(
    () => canPublishLiveFeed(role, productionRole, effectiveShowTeam),
    [role, productionRole, effectiveShowTeam]
  );

  const showRunnerAlerts = useMemo(
    () => canViewRunnerAlerts(role, productionRole, effectiveShowTeam),
    [role, productionRole, effectiveShowTeam]
  );

  const defaultFeed: FeedKey =
    initialFeed && allowedFeeds.includes(initialFeed)
      ? initialFeed
      : allowedFeeds.includes("stage")
      ? "stage"
      : allowedFeeds[0] || "stage";

  const [viewMode, setViewMode] = useState<"single" | "grid">("single");
  const [selectedFeed, setSelectedFeed] = useState<FeedKey>(defaultFeed);
  const [activeFeeds, setActiveFeeds] = useState<FeedKey[]>([]);
  const [liveState, setLiveState] = useState<ProductionLiveStateDto | null>(null);
  const [chimeEnabled, setChimeEnabled] = useState<boolean>(
    Boolean(initialKioskMode && allowedFeeds.includes("stage"))
  );

  const audioCtxRef = useRef<AudioContext | null>(null);
  const prevOnDeckRef = useRef<string | null>(null);
  const hasHydratedCueRef = useRef<boolean>(false);

  const effectiveSelectedFeed: FeedKey = allowedFeeds.includes(selectedFeed)
    ? selectedFeed
    : defaultFeed;
  const effectiveViewMode: "single" | "grid" =
    allowedFeeds.length >= 2 ? viewMode : "single";

  // Poll active feeds every 8s
  useEffect(() => {
    let cancelled = false;
    const pollActiveFeeds = async () => {
      if (typeof document !== "undefined" && document.hidden) return;
      try {
        const res = await fetch(
          `/api/intercom/feeds?tenantSlug=${encodeURIComponent(tenantSlug)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { activeFeeds?: FeedKey[] };
        if (!cancelled && Array.isArray(data.activeFeeds)) {
          setActiveFeeds(data.activeFeeds);
        }
      } catch {
        // Silent retry
      }
    };

    const t = window.setTimeout(() => void pollActiveFeeds(), 0);
    const interval = window.setInterval(() => void pollActiveFeeds(), 8000);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
      window.clearInterval(interval);
    };
  }, [tenantSlug]);

  // Subscribe to production live state for Stage Cue Overlay
  const applyCueState = useCallback(
    (next: ProductionLiveStateDto) => {
      setLiveState(next);
      const nextLabel = next.onDeckSceneLabel?.trim() || null;
      if (hasHydratedCueRef.current) {
        if (nextLabel && nextLabel !== prevOnDeckRef.current && chimeEnabled) {
          playCueChime(audioCtxRef);
        }
      } else {
        hasHydratedCueRef.current = true;
      }
      prevOnDeckRef.current = nextLabel;
    },
    [chimeEnabled]
  );

  useEffect(() => {
    if (!productionId || !allowedFeeds.includes("stage")) return;

    const fetchState = async () => {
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
        applyCueState(data);
      } catch {
        // Silent retry
      }
    };

    const initTimer = window.setTimeout(() => void fetchState(), 0);
    const pollTimer = window.setInterval(() => void fetchState(), 4000);

    const onCustom = (ev: Event) => {
      const custom = ev as CustomEvent<ProductionLiveStateDto>;
      if (custom.detail && custom.detail.productionId === productionId) {
        applyCueState(custom.detail);
      }
    };
    window.addEventListener(LIVE_STATE_UPDATED_EVENT, onCustom);

    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(pollTimer);
      window.removeEventListener(LIVE_STATE_UPDATED_EVENT, onCustom);
    };
  }, [allowedFeeds, applyCueState, productionId, tenantSlug]);

  // In TV Kiosk mode (?kiosk=1), auto-attempt Web Audio unlock on mount (and on first remote/tap gesture)
  useEffect(() => {
    if (!initialKioskMode) return;

    const tryUnlockAudio = () => {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        if (!audioCtxRef.current || audioCtxRef.current.state === "closed") {
          audioCtxRef.current = new AudioCtx();
        }
        if (audioCtxRef.current.state === "suspended") {
          void audioCtxRef.current.resume().catch(() => {});
        }
      } catch {
        // Ignore browser autoplay restrictions until first interaction
      }
    };

    tryUnlockAudio();
    window.addEventListener("pointerdown", tryUnlockAudio, { once: true });
    window.addEventListener("keydown", tryUnlockAudio, { once: true });
    return () => {
      window.removeEventListener("pointerdown", tryUnlockAudio);
      window.removeEventListener("keydown", tryUnlockAudio);
    };
  }, [initialKioskMode]);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  const handleToggleChime = () => {
    const next = !chimeEnabled;
    setChimeEnabled(next);
    if (next) {
      playCueChime(audioCtxRef);
    }
  };

  if (allowedFeeds.length === 0) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6 bg-zinc-950 text-zinc-200">
        <div className="max-w-md w-full rounded-2xl border border-red-900/50 bg-zinc-900/70 p-6 text-center space-y-2">
          <h1 className="text-lg font-bold text-red-400">Access Restricted</h1>
          <p className="text-sm text-zinc-400">
            Your current role does not have access to live production camera feeds.
          </p>
        </div>
      </div>
    );
  }

  // Dedicated TV Kiosk Mode (?kiosk=1): full-bleed fullscreen video with burned-in cue overlay
  if (initialKioskMode) {
    return (
      <div className="fixed inset-0 z-[90] h-[100dvh] w-[100vw] bg-black overflow-hidden">
        <FeedVideoTile
          key={effectiveSelectedFeed}
          tenantSlug={tenantSlug}
          feedKey={effectiveSelectedFeed}
          productionId={productionId}
          compact={false}
          kioskMode
          liveState={liveState}
          showRunnerAlerts={showRunnerAlerts}
        />
      </div>
    );
  }

  return (
    <div className="min-h-full bg-zinc-950 text-zinc-100 p-4 sm:p-6 pb-28">
      <div className="max-w-7xl mx-auto space-y-4">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Monitor className="w-5 h-5 text-sky-400" />
              <h1 className="text-xl font-black tracking-tight text-white">
                Live Feeds &amp; Greenroom Monitor
              </h1>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              {productionTitle
                ? `${productionTitle} — Real-time camera monitors & stage cue display`
                : "Real-time backstage camera monitors"}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Chime on Cue Change toggle (for Stage monitors) */}
            {allowedFeeds.includes("stage") && (
              <button
                type="button"
                onClick={handleToggleChime}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition-colors ${
                  chimeEnabled
                    ? "bg-emerald-600/20 border-emerald-500/60 text-emerald-200"
                    : "bg-zinc-900 border-zinc-700 text-zinc-300 hover:bg-zinc-800"
                }`}
              >
                {chimeEnabled ? (
                  <>
                    <Bell className="w-3.5 h-3.5 text-emerald-400" />
                    Chime on Cue Change: On
                  </>
                ) : (
                  <>
                    <BellOff className="w-3.5 h-3.5 text-zinc-500" />
                    Chime on Cue Change
                  </>
                )}
              </button>
            )}

            {/* Single vs Multi-Cam Grid toggle (when user has 2+ feeds) */}
            {allowedFeeds.length >= 2 && (
              <div className="inline-flex rounded-xl border border-zinc-800 bg-zinc-900 p-1">
                <button
                  type="button"
                  onClick={() => setViewMode("single")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    effectiveViewMode === "single"
                      ? "bg-zinc-800 text-white shadow"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  Single
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("grid")}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                    effectiveViewMode === "grid"
                      ? "bg-zinc-800 text-white shadow"
                      : "text-zinc-400 hover:text-zinc-200"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Multi-Cam ({allowedFeeds.length})
                </button>
              </div>
            )}

            {/* Broadcast Camera shortcut for Staff/Directors/Admins */}
            {canBroadcast && (
              <Link
                href={`/${tenantSlug}/stage-feed/broadcast?feed=${effectiveSelectedFeed}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-3.5 py-2 text-xs font-black text-white transition-colors"
              >
                <Camera className="w-3.5 h-3.5" />
                Broadcast Camera
              </Link>
            )}
          </div>
        </div>

        {/* Single Mode Quick Switcher Tabs */}
        {effectiveViewMode === "single" && allowedFeeds.length > 1 && (
          <div className="flex flex-wrap items-center gap-2">
            {allowedFeeds.map((key) => {
              const isSelected = effectiveSelectedFeed === key;
              const isLive = activeFeeds.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedFeed(key)}
                  className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-extrabold transition-all ${
                    isSelected
                      ? "bg-sky-600/20 border-sky-500 text-white shadow-lg shadow-sky-950/40"
                      : "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isLive ? "bg-emerald-400 animate-pulse" : "bg-zinc-600"
                    }`}
                  />
                  {FEED_LABELS[key]}
                  {isLive && (
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-400">
                      LIVE
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Video Display Area */}
        {effectiveViewMode === "single" ? (
          <FeedVideoTile
            key={effectiveSelectedFeed}
            tenantSlug={tenantSlug}
            feedKey={effectiveSelectedFeed}
            productionId={productionId}
            compact={false}
            liveState={liveState}
            showRunnerAlerts={showRunnerAlerts}
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {allowedFeeds.map((feed) => (
              <FeedVideoTile
                key={feed}
                tenantSlug={tenantSlug}
                feedKey={feed}
                productionId={productionId}
                compact
                liveState={liveState}
                showRunnerAlerts={showRunnerAlerts}
                onFocusFeed={(target) => {
                  setSelectedFeed(target);
                  setViewMode("single");
                }}
              />
            ))}
          </div>
        )}

        {/* Footer Info */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 pt-1">
          <div className="flex items-center gap-2">
            <Radio className="w-3.5 h-3.5 text-zinc-600" />
            <span>
              Active cameras:{" "}
              {activeFeeds.length > 0
                ? activeFeeds.map((k) => FEED_LABELS[k]).join(", ")
                : "None broadcasting right now"}
            </span>
          </div>
          {canBroadcast && (
            <span>
              Tip: Open{" "}
              <Link
                href={`/${tenantSlug}/stage-feed/broadcast`}
                className="text-emerald-400 hover:underline font-semibold"
              >
                Broadcast Camera
              </Link>{" "}
              on an iPad or iPhone to stream Stage, Lobby, or Exterior video.
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
