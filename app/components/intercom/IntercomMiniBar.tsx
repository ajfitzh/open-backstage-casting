"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteTrack,
} from "livekit-client";
import {
  Radio,
  Mic,
  Megaphone,
  PhoneOff,
  Loader2,
  Volume2,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import { useSimulation } from "@/app/context/SimulationContext";
import { canAccessIntercom, canPageDownstairs } from "@/app/lib/permissions";

interface IntercomMiniBarProps {
  tenantSlug: string;
  isOnShowTeam?: boolean;
}

type ConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";

const EXCLUDED_PATH_SEGMENTS = [
  "/login",
  "/audition-form",
  "/box-office",
  "/intercom/bridge",
  "/tickets",
  "/signup",
  "/forgot-password",
  "/reset-password",
];

function isExcludedPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return EXCLUDED_PATH_SEGMENTS.some(
    (segment) => pathname === segment || pathname.includes(segment)
  );
}

interface TokenResponse {
  token: string;
  url: string;
  roomName: string;
}

async function fetchIntercomToken(
  tenantSlug: string,
  channel: "crew-comms" | "page-downstairs"
): Promise<TokenResponse> {
  const res = await fetch("/api/intercom/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tenantSlug, channel }),
    cache: "no-store",
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || `Token request failed (${res.status})`);
  }
  return (await res.json()) as TokenResponse;
}

export default function IntercomMiniBar({
  tenantSlug,
  isOnShowTeam = false,
}: IntercomMiniBarProps) {
  const pathname = usePathname();
  const { role, productionRole, isSimulating } = useSimulation();

  // When simulating a non-staff role, do not inherit real show_team bypass
  const effectiveShowTeam = isSimulating ? false : isOnShowTeam;
  const hasIntercomAccess = useMemo(
    () => canAccessIntercom(role, productionRole, effectiveShowTeam),
    [role, productionRole, effectiveShowTeam]
  );
  const canPage = useMemo(
    () => canPageDownstairs(role, productionRole, effectiveShowTeam),
    [role, productionRole, effectiveShowTeam]
  );

  const hiddenByRoute = isExcludedPath(pathname);
  const shouldRender = hasIntercomAccess && !hiddenByRoute;

  const [available, setAvailable] = useState<boolean | null>(null);
  const [connState, setConnState] = useState<ConnectionState>("disconnected");
  const [pageReady, setPageReady] = useState(false);
  const [isTalkingCrew, setIsTalkingCrew] = useState(false);
  const [isPaging, setIsPaging] = useState(false);
  const [activeSpeaker, setActiveSpeaker] = useState<string | null>(null);
  const [participantCount, setParticipantCount] = useState<number>(1);
  const [minimized, setMinimized] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const crewRoomRef = useRef<Room | null>(null);
  const pageRoomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const holdingCrewRef = useRef(false);
  const holdingPageRef = useRef(false);

  const detachAllAudioElements = useCallback(() => {
    const container = audioContainerRef.current;
    if (!container) return;
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
  }, []);

  const disconnectAll = useCallback(async () => {
    holdingCrewRef.current = false;
    holdingPageRef.current = false;
    setIsTalkingCrew(false);
    setIsPaging(false);
    setActiveSpeaker(null);
    setPageReady(false);
    setParticipantCount(1);

    const crewRoom = crewRoomRef.current;
    const pageRoom = pageRoomRef.current;
    crewRoomRef.current = null;
    pageRoomRef.current = null;

    await Promise.allSettled([
      crewRoom ? crewRoom.disconnect() : Promise.resolve(),
      pageRoom ? pageRoom.disconnect() : Promise.resolve(),
    ]);

    detachAllAudioElements();
    setConnState("disconnected");
  }, [detachAllAudioElements]);

  // Disconnect if user loses permission (e.g. role simulation) or navigates to an excluded route
  useEffect(() => {
    if (!shouldRender && (crewRoomRef.current || pageRoomRef.current)) {
      void disconnectAll();
    }
  }, [shouldRender, disconnectAll]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      void disconnectAll();
    };
  }, [disconnectAll]);

  // Auto-discovery polling on mount and every 30s while disconnected
  useEffect(() => {
    if (!shouldRender) return;
    if (connState !== "disconnected") return;

    let cancelled = false;

    const checkStatus = async () => {
      try {
        const res = await fetch("/api/intercom/status", { cache: "no-store" });
        if (!res.ok) {
          if (!cancelled) setAvailable(false);
          return;
        }
        const data = (await res.json()) as { available?: boolean };
        if (!cancelled) {
          setAvailable(Boolean(data.available));
        }
      } catch {
        if (!cancelled) setAvailable(false);
      }
    };

    void checkStatus();
    const timer = window.setInterval(() => {
      void checkStatus();
    }, 30000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [shouldRender, connState]);

  const handleConnect = useCallback(async () => {
    if (connState !== "disconnected" || !available) return;
    setConnState("connecting");
    setStatusNote(null);

    try {
      const crewTokenPromise = fetchIntercomToken(tenantSlug, "crew-comms");
      const pageTokenPromise = canPage
        ? fetchIntercomToken(tenantSlug, "page-downstairs").catch(() => null)
        : Promise.resolve(null);

      const [crewAuth, pageAuth] = await Promise.all([
        crewTokenPromise,
        pageTokenPromise,
      ]);

      const crewRoom = new Room({
        adaptiveStream: false,
        dynacast: true,
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      const attachAudioTrack = (track: RemoteTrack) => {
        if (track.kind !== Track.Kind.Audio) return;
        const container = audioContainerRef.current;
        if (!container) return;
        const el = track.attach();
        el.autoplay = true;
        el.setAttribute("playsinline", "true");
        container.appendChild(el);
      };

      const detachAudioTrack = (track: RemoteTrack) => {
        if (track.kind !== Track.Kind.Audio) return;
        track.detach().forEach((el) => el.remove());
      };

      const updateSpeakers = (speakers: Participant[]) => {
        const remote = speakers.find(
          (p) => p.identity !== crewRoom.localParticipant.identity
        );
        setActiveSpeaker(remote ? remote.name || remote.identity : null);
      };

      const updateCount = () => {
        setParticipantCount(crewRoom.remoteParticipants.size + 1);
      };

      crewRoom
        .on(RoomEvent.TrackSubscribed, attachAudioTrack)
        .on(RoomEvent.TrackUnsubscribed, detachAudioTrack)
        .on(RoomEvent.ActiveSpeakersChanged, updateSpeakers)
        .on(RoomEvent.ParticipantConnected, updateCount)
        .on(RoomEvent.ParticipantDisconnected, updateCount)
        .on(RoomEvent.Reconnecting, () => setConnState("reconnecting"))
        .on(RoomEvent.Reconnected, () => setConnState("connected"))
        .on(RoomEvent.Disconnected, () => {
          setConnState("disconnected");
          setActiveSpeaker(null);
          setIsTalkingCrew(false);
          setIsPaging(false);
          setPageReady(false);
          detachAllAudioElements();
        });

      await crewRoom.connect(crewAuth.url, crewAuth.token, {
        autoSubscribe: true,
      });
      // Unlock audio playback within the user click gesture (critical on iOS Safari / WKWebView)
      await crewRoom.startAudio().catch(() => {});

      crewRoomRef.current = crewRoom;
      updateCount();

      // Pre-connect page-downstairs room (autoSubscribe: false, muted) for zero-lag Hold-to-Page
      if (canPage && pageAuth) {
        const pageRoom = new Room({
          adaptiveStream: false,
          dynacast: false,
          audioCaptureDefaults: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });

        pageRoom.on(RoomEvent.Disconnected, () => {
          setPageReady(false);
          setIsPaging(false);
        });

        try {
          await pageRoom.connect(pageAuth.url, pageAuth.token, {
            autoSubscribe: false,
          });
          pageRoomRef.current = pageRoom;
          setPageReady(true);
        } catch {
          // Non-fatal: crew-comms still works even if page-downstairs fails
          setPageReady(false);
        }
      }

      setConnState("connected");
      setMinimized(false);
    } catch {
      await disconnectAll();
      setStatusNote("Could not connect");
    }
  }, [available, canPage, connState, detachAllAudioElements, disconnectAll, tenantSlug]);

  const startCrewTalk = useCallback(
    async (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (connState !== "connected" || !crewRoomRef.current) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
      holdingCrewRef.current = true;
      setIsTalkingCrew(true);
      try {
        await crewRoomRef.current.localParticipant.setMicrophoneEnabled(true);
        // Guard against release occurring before mic finished enabling
        if (!holdingCrewRef.current && crewRoomRef.current) {
          await crewRoomRef.current.localParticipant.setMicrophoneEnabled(false);
        }
      } catch {
        holdingCrewRef.current = false;
        setIsTalkingCrew(false);
        setStatusNote("Mic permission required");
      }
    },
    [connState]
  );

  const stopCrewTalk = useCallback(async () => {
    if (!holdingCrewRef.current) return;
    holdingCrewRef.current = false;
    setIsTalkingCrew(false);
    if (crewRoomRef.current) {
      await crewRoomRef.current.localParticipant
        .setMicrophoneEnabled(false)
        .catch(() => {});
    }
  }, []);

  const startDownstairsPage = useCallback(
    async (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      if (connState !== "connected" || !pageRoomRef.current || !pageReady) return;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture is unsupported
      }
      holdingPageRef.current = true;
      setIsPaging(true);
      try {
        // Ensure crew-comms is muted while paging downstairs
        if (crewRoomRef.current && holdingCrewRef.current) {
          holdingCrewRef.current = false;
          setIsTalkingCrew(false);
          await crewRoomRef.current.localParticipant.setMicrophoneEnabled(false);
        }
        await pageRoomRef.current.localParticipant.setMicrophoneEnabled(true);
        if (!holdingPageRef.current && pageRoomRef.current) {
          await pageRoomRef.current.localParticipant.setMicrophoneEnabled(false);
        }
      } catch {
        holdingPageRef.current = false;
        setIsPaging(false);
        setStatusNote("Mic permission required");
      }
    },
    [connState, pageReady]
  );

  const stopDownstairsPage = useCallback(async () => {
    if (!holdingPageRef.current) return;
    holdingPageRef.current = false;
    setIsPaging(false);
    if (pageRoomRef.current) {
      await pageRoomRef.current.localParticipant
        .setMicrophoneEnabled(false)
        .catch(() => {});
    }
  }, []);

  if (!shouldRender) {
    return null;
  }

  return (
    <>
      {/* Hidden container for LiveKit remote audio elements */}
      <div ref={audioContainerRef} className="hidden" aria-hidden="true" />

      <div className="fixed bottom-0 inset-x-0 z-40 pointer-events-none max-w-[100vw] overflow-x-hidden px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-2xl flex justify-end md:justify-center">
          {/* Disconnected State */}
          {connState === "disconnected" && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-950/95 backdrop-blur-md px-3 py-1.5 shadow-xl shadow-black/60 max-w-full">
              {available === false ? (
                <div
                  className="flex items-center gap-2 text-xs text-zinc-500 select-none"
                  aria-disabled="true"
                >
                  <span className="h-2 w-2 rounded-full bg-zinc-600 shrink-0" />
                  <Radio className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Intercom Offline</span>
                </div>
              ) : available === null ? (
                <div className="flex items-center gap-2 text-xs text-zinc-400 select-none">
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span className="truncate">Checking Intercom…</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-1.5 text-xs text-zinc-300 min-w-0">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
                    <Radio className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    <span className="font-medium truncate">Crew Intercom</span>
                  </div>
                  {statusNote && (
                    <span className="text-[11px] text-amber-400 truncate max-w-[110px]">
                      {statusNote}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleConnect}
                    className="rounded-full bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white text-xs font-semibold px-3 py-1 transition-colors shrink-0"
                  >
                    Connect
                  </button>
                </>
              )}
            </div>
          )}

          {/* Connecting State */}
          {connState === "connecting" && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-950/95 backdrop-blur-md px-4 py-2 shadow-xl shadow-black/60">
              <Loader2 className="w-4 h-4 animate-spin text-emerald-400 shrink-0" />
              <span className="text-xs font-medium text-zinc-200">
                Connecting to Crew Comms…
              </span>
            </div>
          )}

          {/* Connected / Reconnecting State */}
          {(connState === "connected" || connState === "reconnecting") && (
            <div className="pointer-events-auto w-full rounded-2xl border border-zinc-800 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/70 overflow-hidden">
              {/* Top Status Row */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-zinc-800/80 bg-zinc-900/60">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                      connState === "reconnecting"
                        ? "bg-amber-400 animate-pulse"
                        : isPaging
                        ? "bg-red-500 animate-pulse"
                        : isTalkingCrew
                        ? "bg-emerald-400 animate-pulse"
                        : activeSpeaker
                        ? "bg-sky-400 animate-pulse"
                        : "bg-emerald-500"
                    }`}
                  />
                  <div className="min-w-0 flex items-center gap-1.5 text-xs">
                    {connState === "reconnecting" ? (
                      <span className="font-medium text-amber-300 truncate">
                        Reconnecting…
                      </span>
                    ) : isPaging ? (
                      <span className="font-semibold text-red-400 truncate">
                        PAGING DOWNSTAIRS LIVE
                      </span>
                    ) : isTalkingCrew ? (
                      <span className="font-semibold text-emerald-400 truncate">
                        Transmitting to Crew…
                      </span>
                    ) : activeSpeaker ? (
                      <span className="flex items-center gap-1 font-medium text-sky-300 truncate">
                        <Volume2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{activeSpeaker}</span>
                      </span>
                    ) : (
                      <span className="font-medium text-zinc-300 truncate">
                        Crew Comms ({participantCount})
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {statusNote && (
                    <span className="text-[11px] text-amber-400 mr-1 truncate max-w-[120px]">
                      {statusNote}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => setMinimized((m) => !m)}
                    aria-label={minimized ? "Expand intercom controls" : "Collapse intercom controls"}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                  >
                    {minimized ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void disconnectAll()}
                    aria-label="Disconnect intercom"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-red-950/50 transition-colors"
                  >
                    <PhoneOff className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Hold-to-Talk Controls */}
              {!minimized && (
                <div
                  className={`grid gap-2 p-2.5 ${
                    canPage ? "grid-cols-2" : "grid-cols-1"
                  }`}
                >
                  <button
                    type="button"
                    disabled={connState !== "connected"}
                    onPointerDown={startCrewTalk}
                    onPointerUp={stopCrewTalk}
                    onPointerCancel={stopCrewTalk}
                    onLostPointerCapture={stopCrewTalk}
                    onContextMenu={(e) => e.preventDefault()}
                    className={`select-none touch-none [-webkit-touch-callout:none] flex items-center justify-center gap-2 rounded-xl px-3 py-3.5 text-sm font-semibold transition-all border ${
                      isTalkingCrew
                        ? "bg-emerald-600 border-emerald-400 text-white shadow-lg shadow-emerald-950/60 scale-[0.99]"
                        : "bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-100"
                    } disabled:opacity-50`}
                  >
                    <Mic className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {isTalkingCrew ? "Talking (Crew)" : "Hold to Talk (Crew)"}
                    </span>
                  </button>

                  {canPage && (
                    <button
                      type="button"
                      disabled={connState !== "connected" || !pageReady}
                      onPointerDown={startDownstairsPage}
                      onPointerUp={stopDownstairsPage}
                      onPointerCancel={stopDownstairsPage}
                      onLostPointerCapture={stopDownstairsPage}
                      onContextMenu={(e) => e.preventDefault()}
                      className={`select-none touch-none [-webkit-touch-callout:none] flex items-center justify-center gap-2 rounded-xl px-3 py-3.5 text-sm font-semibold transition-all border ${
                        isPaging
                          ? "bg-red-600 border-red-400 text-white shadow-lg shadow-red-950/60 scale-[0.99]"
                          : "bg-zinc-900 hover:bg-zinc-800 border-amber-700/60 text-amber-200"
                      } disabled:opacity-40`}
                    >
                      <Megaphone className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {isPaging ? "Paging Live…" : "Hold to Page (Downstairs)"}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
