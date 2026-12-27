"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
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
  VolumeX,
  Users,
  ChevronDown,
  ChevronUp,
  Video,
} from "lucide-react";
import { useSimulation } from "@/app/context/SimulationContext";
import {
  canAccessIntercom,
  canPageDownstairs,
  getAllowedWatchFeeds,
  type FeedKey,
} from "@/app/lib/permissions";
import { hapticLight } from "@/app/lib/haptics";

interface IntercomMiniBarProps {
  tenantSlug: string;
  isOnShowTeam?: boolean;
}

type ConnectionState = "disconnected" | "connecting" | "connected" | "reconnecting";

interface RosterMember {
  identity: string;
  name: string;
  isLocal: boolean;
  isSpeaking: boolean;
}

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

function cleanParticipantName(p: Participant): string {
  const name = p.name?.trim();
  if (name) return name;
  // Strip trailing -channel-shortId suffix from identity if name is absent
  return p.identity.replace(/-(crew-comms|page-downstairs|bridge)-[a-f0-9]{8}$/i, "") || "Crew Member";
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

const METER_BAR_THRESHOLDS = [0.06, 0.16, 0.3, 0.48, 0.68];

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
  const [micLevel, setMicLevel] = useState(0);
  const [activeSpeaker, setActiveSpeaker] = useState<string | null>(null);
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [activeFeeds, setActiveFeeds] = useState<FeedKey[]>([]);

  const allowedWatchFeeds = useMemo(
    () => getAllowedWatchFeeds(role, null, productionRole, effectiveShowTeam),
    [role, productionRole, effectiveShowTeam]
  );

  const visibleActiveFeedCount = useMemo(
    () => activeFeeds.filter((f) => allowedWatchFeeds.includes(f)).length,
    [activeFeeds, allowedWatchFeeds]
  );

  const crewRoomRef = useRef<Room | null>(null);
  const pageRoomRef = useRef<Room | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const holdingCrewRef = useRef(false);
  const holdingPageRef = useRef(false);
  const micGuardCleanupRef = useRef<(() => void) | null>(null);

  const clearMicInterruptionGuard = useCallback(() => {
    if (micGuardCleanupRef.current) {
      micGuardCleanupRef.current();
      micGuardCleanupRef.current = null;
    }
  }, []);

  // Web Audio Analyser refs for local outgoing mic level meter
  const meterAudioCtxRef = useRef<AudioContext | null>(null);
  const meterSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const meterAnalyserRef = useRef<AnalyserNode | null>(null);
  const meterRafRef = useRef<number | null>(null);

  const stopMicMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      window.cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (meterSourceRef.current) {
      try {
        meterSourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      meterSourceRef.current = null;
    }
    if (meterAnalyserRef.current) {
      try {
        meterAnalyserRef.current.disconnect();
      } catch {
        // Ignore
      }
      meterAnalyserRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const startMicMeterFromRoom = useCallback(
    (room: Room | null) => {
      stopMicMeter();
      if (!room) return;

      const micPub = room.localParticipant.getTrackPublication(
        Track.Source.Microphone
      );
      const mediaStreamTrack = micPub?.track?.mediaStreamTrack;
      if (!mediaStreamTrack) return;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      try {
        if (!meterAudioCtxRef.current || meterAudioCtxRef.current.state === "closed") {
          meterAudioCtxRef.current = new AudioCtx();
        }
        const ctx = meterAudioCtxRef.current;
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }

        const stream = new MediaStream([mediaStreamTrack]);
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.5;
        source.connect(analyser);

        meterSourceRef.current = source;
        meterAnalyserRef.current = analyser;

        const data = new Uint8Array(analyser.fftSize);
        const tick = () => {
          if (!meterAnalyserRef.current) return;
          meterAnalyserRef.current.getByteTimeDomainData(data);
          let sumSquares = 0;
          for (let i = 0; i < data.length; i += 1) {
            const norm = (data[i] - 128) / 128;
            sumSquares += norm * norm;
          }
          const rms = Math.sqrt(sumSquares / data.length);
          // Boost speech RMS so normal talking fills 0..1 cleanly
          const scaled = Math.min(1, rms * 3.5);
          setMicLevel(scaled);
          meterRafRef.current = window.requestAnimationFrame(tick);
        };
        meterRafRef.current = window.requestAnimationFrame(tick);
      } catch {
        // Fallback silently if AnalyserNode cannot attach
      }
    },
    [stopMicMeter]
  );

  const detachAllAudioElements = useCallback(() => {
    const container = audioContainerRef.current;
    if (!container) return;
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
  }, []);

  const syncRosterFromRoom = useCallback((room: Room | null) => {
    if (!room) {
      setRoster([]);
      setActiveSpeaker(null);
      return;
    }
    const local = room.localParticipant;
    const members: RosterMember[] = [
      {
        identity: local.identity,
        name: cleanParticipantName(local),
        isLocal: true,
        isSpeaking: local.isSpeaking,
      },
    ];

    let remoteSpeakerName: string | null = null;
    room.remoteParticipants.forEach((p) => {
      const display = cleanParticipantName(p);
      if (p.isSpeaking && !remoteSpeakerName) {
        remoteSpeakerName = display;
      }
      members.push({
        identity: p.identity,
        name: display,
        isLocal: false,
        isSpeaking: p.isSpeaking,
      });
    });

    setRoster(members);
    setActiveSpeaker(remoteSpeakerName);
  }, []);

  const disconnectAll = useCallback(async () => {
    clearMicInterruptionGuard();
    holdingCrewRef.current = false;
    holdingPageRef.current = false;
    stopMicMeter();
    setIsTalkingCrew(false);
    setIsPaging(false);
    setActiveSpeaker(null);
    setRoster([]);
    setRosterOpen(false);
    setAudioBlocked(false);
    setPageReady(false);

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
  }, [clearMicInterruptionGuard, detachAllAudioElements, stopMicMeter]);

  // Disconnect if user loses permission (e.g. role simulation) or navigates to an excluded route
  useEffect(() => {
    if (!shouldRender && (crewRoomRef.current || pageRoomRef.current)) {
      void disconnectAll();
    }
  }, [shouldRender, disconnectAll]);

  // Ensure clean disconnect on unmount, tab close, or iOS pagehide so no zombie connections linger
  useEffect(() => {
    const handlePageExit = () => {
      void crewRoomRef.current?.disconnect();
      void pageRoomRef.current?.disconnect();
    };
    window.addEventListener("beforeunload", handlePageExit);
    window.addEventListener("pagehide", handlePageExit);
    return () => {
      window.removeEventListener("beforeunload", handlePageExit);
      window.removeEventListener("pagehide", handlePageExit);
      void disconnectAll();
      if (meterAudioCtxRef.current && meterAudioCtxRef.current.state !== "closed") {
        void meterAudioCtxRef.current.close().catch(() => {});
        meterAudioCtxRef.current = null;
      }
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

  // Poll active live camera feeds every 20s so the mini-bar can show "Live Feeds (N)"
  useEffect(() => {
    if (!shouldRender || allowedWatchFeeds.length === 0) return;

    let cancelled = false;

    const checkActiveFeeds = async () => {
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
        // Ignore transient network errors
      }
    };

    const initTimer = window.setTimeout(() => void checkActiveFeeds(), 0);
    const interval = window.setInterval(() => void checkActiveFeeds(), 20000);

    return () => {
      cancelled = true;
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [shouldRender, allowedWatchFeeds.length, tenantSlug]);

  const handleConnect = useCallback(async () => {
    if (connState !== "disconnected" || !available) return;
    setConnState("connecting");
    setStatusNote(null);
    setAudioBlocked(false);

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
        // Avoid duplicate audio elements for the same track SID
        if (track.sid && container.querySelector(`[data-lk-track="${track.sid}"]`)) {
          return;
        }
        const el = track.attach();
        el.autoplay = true;
        el.setAttribute("playsinline", "true");
        if (track.sid) {
          el.setAttribute("data-lk-track", track.sid);
        }
        container.appendChild(el);
        const playPromise = el.play();
        if (playPromise) {
          playPromise.catch(() => {
            setAudioBlocked(true);
          });
        }
      };

      const detachAudioTrack = (track: RemoteTrack) => {
        if (track.kind !== Track.Kind.Audio) return;
        track.detach().forEach((el) => el.remove());
      };

      const handleSpeakersChanged = (speakers: Participant[]) => {
        const speakingIds = new Set(speakers.map((s) => s.identity));
        const remote = speakers.find(
          (p) => p.identity !== crewRoom.localParticipant.identity
        );
        setActiveSpeaker(remote ? cleanParticipantName(remote) : null);

        const local = crewRoom.localParticipant;
        const nextMembers: RosterMember[] = [
          {
            identity: local.identity,
            name: cleanParticipantName(local),
            isLocal: true,
            isSpeaking: speakingIds.has(local.identity),
          },
        ];
        crewRoom.remoteParticipants.forEach((p) => {
          nextMembers.push({
            identity: p.identity,
            name: cleanParticipantName(p),
            isLocal: false,
            isSpeaking: speakingIds.has(p.identity),
          });
        });
        setRoster(nextMembers);
      };

      crewRoom
        .on(RoomEvent.TrackSubscribed, attachAudioTrack)
        .on(RoomEvent.TrackUnsubscribed, detachAudioTrack)
        .on(RoomEvent.ActiveSpeakersChanged, handleSpeakersChanged)
        .on(RoomEvent.ParticipantConnected, () => syncRosterFromRoom(crewRoom))
        .on(RoomEvent.ParticipantDisconnected, () => syncRosterFromRoom(crewRoom))
        .on(RoomEvent.AudioPlaybackStatusChanged, () => {
          setAudioBlocked(!crewRoom.canPlaybackAudio);
        })
        .on(RoomEvent.Reconnecting, () => {
          setConnState("reconnecting");
          // Reset active PTT state cleanly so UI never gets stuck "TX LIVE" during Wi-Fi roam
          if (holdingCrewRef.current) {
            clearMicInterruptionGuard();
            holdingCrewRef.current = false;
            setIsTalkingCrew(false);
            stopMicMeter();
          }
        })
        .on(RoomEvent.Reconnected, () => {
          setConnState("connected");
          syncRosterFromRoom(crewRoom);
          // Re-sync remote audio tracks & enforce muted mic unless actively holding PTT
          crewRoom.remoteParticipants.forEach((p) => {
            p.audioTrackPublications.forEach((pub) => {
              if (pub.track && pub.track.kind === Track.Kind.Audio) {
                attachAudioTrack(pub.track as RemoteTrack);
              }
            });
          });
          if (!holdingCrewRef.current) {
            void crewRoom.localParticipant
              .setMicrophoneEnabled(false)
              .catch(() => {});
          }
          setAudioBlocked(!crewRoom.canPlaybackAudio);
        })
        .on(RoomEvent.Disconnected, () => {
          stopMicMeter();
          holdingCrewRef.current = false;
          holdingPageRef.current = false;
          setConnState("disconnected");
          setActiveSpeaker(null);
          setRoster([]);
          setRosterOpen(false);
          setAudioBlocked(false);
          setIsTalkingCrew(false);
          setIsPaging(false);
          setPageReady(false);
          detachAllAudioElements();
          // Also tear down companion page-downstairs room if crew-comms disconnects
          if (pageRoomRef.current) {
            const pr = pageRoomRef.current;
            pageRoomRef.current = null;
            void pr.disconnect().catch(() => {});
          }
        });

      await crewRoom.connect(crewAuth.url, crewAuth.token, {
        autoSubscribe: true,
      });
      // Unlock audio playback within the user click gesture (critical on iOS Safari / WKWebView)
      await crewRoom.startAudio().catch(() => {
        setAudioBlocked(true);
      });
      setAudioBlocked(!crewRoom.canPlaybackAudio);

      // Attach any remote audio tracks that were already subscribed during connect
      crewRoom.remoteParticipants.forEach((p) => {
        p.audioTrackPublications.forEach((pub) => {
          if (pub.track && pub.track.kind === Track.Kind.Audio) {
            attachAudioTrack(pub.track as RemoteTrack);
          }
        });
      });

      crewRoomRef.current = crewRoom;
      syncRosterFromRoom(crewRoom);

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

        pageRoom
          .on(RoomEvent.Reconnecting, () => {
            setPageReady(false);
            if (holdingPageRef.current) {
              clearMicInterruptionGuard();
              holdingPageRef.current = false;
              setIsPaging(false);
              stopMicMeter();
            }
          })
          .on(RoomEvent.Reconnected, () => {
            setPageReady(true);
            if (!holdingPageRef.current) {
              void pageRoom.localParticipant
                .setMicrophoneEnabled(false)
                .catch(() => {});
            }
          })
          .on(RoomEvent.Disconnected, () => {
            setPageReady(false);
            setIsPaging(false);
            if (holdingPageRef.current) {
              clearMicInterruptionGuard();
              holdingPageRef.current = false;
              stopMicMeter();
            }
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
  }, [
    available,
    canPage,
    clearMicInterruptionGuard,
    connState,
    detachAllAudioElements,
    disconnectAll,
    stopMicMeter,
    syncRosterFromRoom,
    tenantSlug,
  ]);

  const handleResumeAudio = useCallback(async () => {
    const room = crewRoomRef.current;
    if (!room) return;
    await room.startAudio().catch(() => {});
    setAudioBlocked(!room.canPlaybackAudio);
  }, []);

  const attachMicInterruptionGuard = useCallback(
    (room: Room | null, onInterrupted: () => void) => {
      clearMicInterruptionGuard();
      if (!room) return;
      const micPub = room.localParticipant.getTrackPublication(
        Track.Source.Microphone
      );
      const track = micPub?.track?.mediaStreamTrack;
      if (!track) return;

      const handleInterrupt = () => {
        onInterrupted();
      };
      track.addEventListener("ended", handleInterrupt);
      track.addEventListener("mute", handleInterrupt);
      micGuardCleanupRef.current = () => {
        track.removeEventListener("ended", handleInterrupt);
        track.removeEventListener("mute", handleInterrupt);
      };
    },
    [clearMicInterruptionGuard]
  );

  const stopCrewTalk = useCallback(async () => {
    if (!holdingCrewRef.current) return;
    clearMicInterruptionGuard();
    holdingCrewRef.current = false;
    setIsTalkingCrew(false);
    stopMicMeter();
    hapticLight();
    if (crewRoomRef.current) {
      await crewRoomRef.current.localParticipant
        .setMicrophoneEnabled(false)
        .catch(() => {});
    }
  }, [clearMicInterruptionGuard, stopMicMeter]);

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
      setStatusNote(null);
      hapticLight();
      try {
        await crewRoomRef.current.localParticipant.setMicrophoneEnabled(true);
        // Guard against release occurring before mic finished enabling
        if (!holdingCrewRef.current && crewRoomRef.current) {
          await crewRoomRef.current.localParticipant.setMicrophoneEnabled(false);
          stopMicMeter();
          return;
        }
        startMicMeterFromRoom(crewRoomRef.current);
        attachMicInterruptionGuard(crewRoomRef.current, () => {
          setStatusNote("Mic interrupted — hold again to talk");
          void stopCrewTalk();
        });
      } catch {
        clearMicInterruptionGuard();
        holdingCrewRef.current = false;
        setIsTalkingCrew(false);
        stopMicMeter();
        setStatusNote("Mic permission required");
      }
    },
    [
      attachMicInterruptionGuard,
      clearMicInterruptionGuard,
      connState,
      startMicMeterFromRoom,
      stopCrewTalk,
      stopMicMeter,
    ]
  );

  const stopDownstairsPage = useCallback(async () => {
    if (!holdingPageRef.current) return;
    clearMicInterruptionGuard();
    holdingPageRef.current = false;
    setIsPaging(false);
    stopMicMeter();
    hapticLight();
    if (pageRoomRef.current) {
      await pageRoomRef.current.localParticipant
        .setMicrophoneEnabled(false)
        .catch(() => {});
    }
  }, [clearMicInterruptionGuard, stopMicMeter]);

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
      setStatusNote(null);
      hapticLight();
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
          stopMicMeter();
          return;
        }
        startMicMeterFromRoom(pageRoomRef.current);
        attachMicInterruptionGuard(pageRoomRef.current, () => {
          setStatusNote("Mic interrupted — hold again to page");
          void stopDownstairsPage();
        });
      } catch {
        clearMicInterruptionGuard();
        holdingPageRef.current = false;
        setIsPaging(false);
        stopMicMeter();
        setStatusNote("Mic permission required");
      }
    },
    [
      attachMicInterruptionGuard,
      clearMicInterruptionGuard,
      connState,
      pageReady,
      startMicMeterFromRoom,
      stopDownstairsPage,
      stopMicMeter,
    ]
  );

  // Release active PTT cleanly if the iPhone locks, receives a call, or switches apps
  useEffect(() => {
    const releaseAllPtt = () => {
      if (holdingCrewRef.current) void stopCrewTalk();
      if (holdingPageRef.current) void stopDownstairsPage();
    };
    const handleVisibility = () => {
      if (document.hidden) releaseAllPtt();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("blur", releaseAllPtt);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("blur", releaseAllPtt);
    };
  }, [stopCrewTalk, stopDownstairsPage]);

  if (!shouldRender) {
    return null;
  }

  const isTransmitting = isTalkingCrew || isPaging;
  const participantCount = Math.max(1, roster.length);

  return (
    <>
      {/* Hidden container for LiveKit remote audio elements */}
      <div ref={audioContainerRef} className="hidden" aria-hidden="true" />

      <div role="region" aria-label="Intercom" data-crew-intercom="" className="fixed bottom-0 inset-x-0 z-40 pointer-events-none max-w-[100vw] overflow-x-hidden px-3 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">
        <div className="mx-auto max-w-2xl flex flex-col items-end md:items-center relative">
          {/* Channel Roster Popover */}
          {rosterOpen && (connState === "connected" || connState === "reconnecting") && (
            <div className="pointer-events-auto mb-2 w-full max-w-xs self-start md:self-center rounded-xl border border-zinc-800 bg-zinc-950/95 backdrop-blur-md shadow-2xl shadow-black/70 overflow-hidden">
              <div className="flex items-center justify-between px-3 py-2 border-b border-zinc-800/80 bg-zinc-900/70">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Crew Channel ({participantCount})
                </span>
                <button
                  type="button"
                  onClick={() => setRosterOpen(false)}
                  className="text-[11px] text-zinc-400 hover:text-white px-1.5 py-0.5 rounded hover:bg-zinc-800"
                >
                  Close
                </button>
              </div>
              <ul className="max-h-44 overflow-y-auto divide-y divide-zinc-800/60">
                {roster.map((member) => (
                  <li
                    key={member.identity}
                    className={`flex items-center justify-between gap-2 px-3 py-2 text-xs ${
                      member.isSpeaking ? "bg-sky-950/40 text-sky-200" : "text-zinc-200"
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          member.isSpeaking
                            ? "bg-sky-400 animate-pulse"
                            : "bg-emerald-500/80"
                        }`}
                      />
                      <span className="truncate font-medium">
                        {member.name}
                        {member.isLocal && (
                          <span className="ml-1 text-[10px] font-normal text-zinc-400">
                            (You)
                          </span>
                        )}
                      </span>
                    </div>
                    {member.isSpeaking && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/20 border border-sky-500/40 px-2 py-0.5 text-[10px] font-semibold text-sky-300 shrink-0">
                        <Volume2 className="w-3 h-3" />
                        Speaking
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Disconnected State */}
          {connState === "disconnected" && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-zinc-800 bg-zinc-950/95 backdrop-blur-md px-3 py-1.5 shadow-xl shadow-black/60 max-w-full">
              {visibleActiveFeedCount > 0 && (
                <Link
                  href={`/${tenantSlug}/stage-feed`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/50 bg-sky-950/70 hover:bg-sky-900/70 px-2.5 py-1 text-[11px] font-bold text-sky-200 transition-colors shrink-0"
                >
                  <Video className="w-3 h-3 text-emerald-400 animate-pulse shrink-0" />
                  <span>Live Feeds ({visibleActiveFeedCount})</span>
                </Link>
              )}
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
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {/* Tappable Roster Count Pill */}
                  <button
                    type="button"
                    onClick={() => setRosterOpen((o) => !o)}
                    aria-expanded={rosterOpen}
                    aria-label="Toggle crew channel roster"
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium transition-colors shrink-0 ${
                      rosterOpen
                        ? "border-emerald-500/60 bg-emerald-950/60 text-emerald-200"
                        : "border-zinc-700/80 bg-zinc-900 hover:bg-zinc-800 text-zinc-200"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full shrink-0 ${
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
                    <Users className="w-3 h-3 text-zinc-400 shrink-0" />
                    <span>Crew ({participantCount})</span>
                  </button>

                  {/* Live Voice Traffic / TX LIVE + Mic Meter */}
                  <div className="min-w-0 flex items-center gap-2 text-xs overflow-hidden">
                    {connState === "reconnecting" ? (
                      <span className="font-medium text-amber-300 truncate">
                        Reconnecting…
                      </span>
                    ) : isTransmitting ? (
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider uppercase shrink-0 ${
                            isPaging
                              ? "bg-red-600 text-white"
                              : "bg-emerald-600 text-white"
                          }`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                          TX LIVE
                        </span>
                        {/* Animated 5-bar outgoing mic level meter */}
                        <div
                          className="flex items-end gap-0.5 h-3.5 shrink-0"
                          aria-label="Outgoing microphone level"
                        >
                          {METER_BAR_THRESHOLDS.map((threshold, idx) => {
                            const active = micLevel >= threshold;
                            const heights = ["h-1.5", "h-2", "h-2.5", "h-3", "h-3.5"];
                            const activeColor = isPaging
                              ? "bg-red-400"
                              : idx >= 4
                              ? "bg-amber-400"
                              : "bg-emerald-400";
                            return (
                              <span
                                key={threshold}
                                className={`w-1 rounded-full transition-all duration-75 ${
                                  heights[idx]
                                } ${active ? activeColor : "bg-zinc-700"}`}
                              />
                            );
                          })}
                        </div>
                      </div>
                    ) : activeSpeaker ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-sky-500/40 bg-sky-950/60 px-2 py-0.5 text-[11px] font-semibold text-sky-200 truncate">
                        <Volume2 className="w-3 h-3 text-sky-400 shrink-0 animate-pulse" />
                        <span className="truncate">Speaking: {activeSpeaker}</span>
                      </span>
                    ) : audioBlocked ? (
                      <button
                        type="button"
                        onClick={() => void handleResumeAudio()}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-500/60 bg-amber-950/60 px-2 py-0.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-900/60 shrink-0"
                      >
                        <VolumeX className="w-3 h-3 shrink-0" />
                        <span>Tap to Unmute Audio</span>
                      </button>
                    ) : statusNote ? (
                      <span className="text-[11px] text-amber-400 truncate">
                        {statusNote}
                      </span>
                    ) : (
                      <span className="text-[11px] text-zinc-400 truncate">
                        Ready
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {visibleActiveFeedCount > 0 && (
                    <Link
                      href={`/${tenantSlug}/stage-feed`}
                      className="inline-flex items-center gap-1 rounded-full border border-sky-500/50 bg-sky-950/70 hover:bg-sky-900/70 px-2 py-0.5 text-[11px] font-bold text-sky-200 transition-colors shrink-0 mr-1"
                    >
                      <Video className="w-3 h-3 text-emerald-400 animate-pulse shrink-0" />
                      <span className="hidden sm:inline">Live Feeds</span>
                      <span>({visibleActiveFeedCount})</span>
                    </Link>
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
