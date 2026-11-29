"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Room,
  RoomEvent,
  VideoPresets,
  createLocalAudioTrack,
  createLocalVideoTrack,
  type LocalAudioTrack,
  type LocalVideoTrack,
} from "livekit-client";
import {
  Camera,
  Eye,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  Moon,
  Radio,
  RefreshCw,
  ShieldCheck,
  Square,
  Video,
  VideoOff,
} from "lucide-react";
import { LIVE_FEED_CHANNELS, type FeedKey } from "@/app/lib/permissions";

interface BroadcasterClientProps {
  tenantSlug: string;
  initialFeed: FeedKey;
  productionTitle?: string | null;
}

type ResolutionMode = "720p" | "480p";
type BroadcastStatus = "idle" | "connecting" | "live" | "reconnecting";

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

const FEED_LABELS: Record<FeedKey, string> = {
  stage: "Stage",
  lobby: "Lobby",
  exterior: "Exterior",
};

const FEED_DESCRIPTIONS: Record<FeedKey, string> = {
  stage: "Greenroom & stage manager view (house audio on by default)",
  lobby: "Check-in & front-of-house monitoring (muted by default)",
  exterior: "Pickup lane & venue exterior monitoring (muted by default)",
};

export default function BroadcasterClient({
  tenantSlug,
  initialFeed,
  productionTitle,
}: BroadcasterClientProps) {
  const [feedKey, setFeedKey] = useState<FeedKey>(initialFeed);
  const [resolution, setResolution] = useState<ResolutionMode>("720p");
  const [audioEnabled, setAudioEnabled] = useState<boolean>(initialFeed === "stage");
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedVideoId, setSelectedVideoId] = useState<string>("");
  const [selectedAudioId, setSelectedAudioId] = useState<string>("");

  const [status, setStatus] = useState<BroadcastStatus>("idle");
  const [viewerCount, setViewerCount] = useState<number>(0);
  const [wakeLockActive, setWakeLockActive] = useState<boolean>(false);
  const [screenDimmed, setScreenDimmed] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [previewActive, setPreviewActive] = useState<boolean>(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const roomRef = useRef<Room | null>(null);
  const localVideoTrackRef = useRef<LocalVideoTrack | null>(null);
  const localAudioTrackRef = useRef<LocalAudioTrack | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const statusRef = useRef<BroadcastStatus>("idle");
  const audioEnabledRef = useRef<boolean>(audioEnabled);
  const trackGuardCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    audioEnabledRef.current = audioEnabled;
  }, [audioEnabled]);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockRef.current;
    wakeLockRef.current = null;
    if (sentinel) {
      try {
        await sentinel.release();
      } catch {
        // Ignore release errors
      }
    }
    setWakeLockActive(false);
  }, []);

  const requestWakeLock = useCallback(async () => {
    try {
      const nav = navigator as Navigator & {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      if (!nav.wakeLock?.request) return;
      const sentinel = await nav.wakeLock.request("screen");
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  const refreshDevices = useCallback(async (requestPermissionFirst = false) => {
    if (typeof navigator === "undefined" || !navigator.mediaDevices) return;
    try {
      if (requestPermissionFirst) {
        const tempStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        tempStream.getTracks().forEach((t) => t.stop());
      }
      const devices = await navigator.mediaDevices.enumerateDevices();
      const vids = devices.filter((d) => d.kind === "videoinput");
      const auds = devices.filter((d) => d.kind === "audioinput");
      setVideoDevices(vids);
      setAudioDevices(auds);
      setSelectedVideoId((prev) =>
        prev && vids.some((d) => d.deviceId === prev)
          ? prev
          : vids[0]?.deviceId || ""
      );
      setSelectedAudioId((prev) =>
        prev && auds.some((d) => d.deviceId === prev)
          ? prev
          : auds[0]?.deviceId || ""
      );
    } catch {
      // Permission denied or unsupported — handled when user starts broadcast
    }
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => {
      void refreshDevices(false);
    }, 0);

    const onDeviceChange = () => {
      void refreshDevices(false);
    };
    navigator.mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    return () => {
      window.clearTimeout(t);
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
    };
  }, [refreshDevices]);

  // Re-acquire wake lock if page returns to foreground while broadcasting
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === "visible" &&
        (statusRef.current === "live" || statusRef.current === "reconnecting")
      ) {
        void requestWakeLock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [requestWakeLock]);

  const stopTracksAndRoom = useCallback(async () => {
    if (trackGuardCleanupRef.current) {
      trackGuardCleanupRef.current();
      trackGuardCleanupRef.current = null;
    }
    const vTrack = localVideoTrackRef.current;
    const aTrack = localAudioTrackRef.current;
    const room = roomRef.current;

    localVideoTrackRef.current = null;
    localAudioTrackRef.current = null;
    roomRef.current = null;

    if (vTrack) {
      try {
        vTrack.detach();
        vTrack.stop();
      } catch {
        // Ignore
      }
    }
    if (aTrack) {
      try {
        aTrack.stop();
      } catch {
        // Ignore
      }
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setPreviewActive(false);

    if (room) {
      await room.disconnect().catch(() => {});
    }
    await releaseWakeLock();
    setScreenDimmed(false);
    setViewerCount(0);
    setStatus("idle");
  }, [releaseWakeLock]);

  useEffect(() => {
    const handlePageHide = () => {
      void stopTracksAndRoom();
    };
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      void stopTracksAndRoom();
    };
  }, [stopTracksAndRoom]);

  const handleSelectFeed = (nextFeed: FeedKey) => {
    if (status !== "idle") return;
    setFeedKey(nextFeed);
    setAudioEnabled(nextFeed === "stage");
    setErrorMessage(null);
  };

  const handleToggleAudio = async () => {
    const nextEnabled = !audioEnabled;
    setAudioEnabled(nextEnabled);

    if (status === "live" && roomRef.current) {
      try {
        if (localAudioTrackRef.current) {
          if (nextEnabled) {
            await localAudioTrackRef.current.unmute();
          } else {
            await localAudioTrackRef.current.mute();
          }
        } else if (nextEnabled) {
          const audioTrack = await createLocalAudioTrack({
            deviceId: selectedAudioId || undefined,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: true,
          });
          localAudioTrackRef.current = audioTrack;
          await roomRef.current.localParticipant.publishTrack(audioTrack);
        }
      } catch {
        setErrorMessage("Could not toggle microphone audio.");
      }
    }
  };

  const handleStartBroadcast = async () => {
    if (status !== "idle") return;
    setErrorMessage(null);
    setStatus("connecting");

    try {
      const tokenRes = await fetch("/api/intercom/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug,
          channel: "feed-publish",
          feedKey,
        }),
        cache: "no-store",
      });

      if (!tokenRes.ok) {
        const err = (await tokenRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Failed to get broadcast token (${tokenRes.status})`);
      }

      const { token, url } = (await tokenRes.json()) as {
        token: string;
        url: string;
        roomName: string;
      };

      const preset =
        resolution === "720p" ? VideoPresets.h720 : VideoPresets.h540;
      const videoResolution =
        resolution === "720p"
          ? { width: 1280, height: 720, frameRate: 24 }
          : { width: 854, height: 480, frameRate: 20 };

      const videoTrack = await createLocalVideoTrack({
        deviceId: selectedVideoId || undefined,
        facingMode: selectedVideoId ? undefined : "environment",
        resolution: videoResolution,
      });
      localVideoTrackRef.current = videoTrack;

      if (videoRef.current) {
        videoTrack.attach(videoRef.current);
        setPreviewActive(true);
      }

      // Refresh device labels now that camera permission has been granted
      void refreshDevices(false);

      let audioTrack: LocalAudioTrack | null = null;
      if (audioEnabled) {
        try {
          audioTrack = await createLocalAudioTrack({
            deviceId: selectedAudioId || undefined,
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: true,
          });
          localAudioTrackRef.current = audioTrack;
        } catch {
          // Continue video-only if mic permission is unavailable
          setAudioEnabled(false);
        }
      }

      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        publishDefaults: {
          videoSimulcastLayers: [VideoPresets.h360, preset],
        },
      });

      const syncViewers = () => {
        setViewerCount(room.remoteParticipants.size);
      };

      room
        .on(RoomEvent.ParticipantConnected, syncViewers)
        .on(RoomEvent.ParticipantDisconnected, syncViewers)
        .on(RoomEvent.Reconnecting, () => setStatus("reconnecting"))
        .on(RoomEvent.Reconnected, () => {
          setStatus("live");
          syncViewers();
          // Re-sync local audio mute state and screen wake lock after Wi-Fi roam
          const aTrack = localAudioTrackRef.current;
          if (aTrack) {
            if (audioEnabledRef.current) {
              void aTrack.unmute().catch(() => {});
            } else {
              void aTrack.mute().catch(() => {});
            }
          }
          void requestWakeLock();
        })
        .on(RoomEvent.Disconnected, () => {
          if (roomRef.current === room) {
            void stopTracksAndRoom();
          }
        });

      await room.connect(url, token, { autoSubscribe: false });
      await room.localParticipant.publishTrack(videoTrack, {
        videoEncoding: preset.encoding,
        simulcast: true,
      });
      if (audioTrack) {
        await room.localParticipant.publishTrack(audioTrack);
      }

      // Guard against OS/iOS camera or mic track interruption (incoming call, screen lock)
      const cleanups: Array<() => void> = [];
      const vMediaTrack = videoTrack.mediaStreamTrack;
      if (vMediaTrack) {
        const onVideoEnded = () => {
          if (roomRef.current === room) {
            void stopTracksAndRoom();
            setErrorMessage("Camera interrupted by device — tap Start Broadcast to resume.");
          }
        };
        vMediaTrack.addEventListener("ended", onVideoEnded);
        cleanups.push(() => vMediaTrack.removeEventListener("ended", onVideoEnded));
      }
      const aMediaTrack = audioTrack?.mediaStreamTrack;
      if (aMediaTrack) {
        const onAudioInterrupted = () => {
          if (roomRef.current === room) {
            setAudioEnabled(false);
          }
        };
        aMediaTrack.addEventListener("ended", onAudioInterrupted);
        aMediaTrack.addEventListener("mute", onAudioInterrupted);
        cleanups.push(() => {
          aMediaTrack.removeEventListener("ended", onAudioInterrupted);
          aMediaTrack.removeEventListener("mute", onAudioInterrupted);
        });
      }
      trackGuardCleanupRef.current = () => {
        cleanups.forEach((fn) => fn());
      };

      roomRef.current = room;
      syncViewers();
      await requestWakeLock();
      setStatus("live");
    } catch (err) {
      await stopTracksAndRoom();
      setErrorMessage(
        err instanceof Error ? err.message : "Could not start camera broadcast."
      );
    }
  };

  const isBroadcasting = status === "live" || status === "reconnecting";

  return (
    <div className="min-h-full bg-zinc-950 text-zinc-100 p-4 sm:p-6 pb-28">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <Camera className="w-5 h-5 text-emerald-400" />
              <h1 className="text-xl font-black tracking-tight text-white">
                Live Camera Broadcaster
              </h1>
            </div>
            <p className="text-xs text-zinc-400 mt-0.5">
              {productionTitle
                ? `${productionTitle} — Wireless production camera`
                : "Stream this device's camera to backstage monitors"}
            </p>
          </div>

          <Link
            href={`/${tenantSlug}/stage-feed`}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 hover:bg-zinc-800 px-3.5 py-2 text-xs font-bold text-zinc-200 transition-colors"
          >
            <Monitor className="w-4 h-4 text-sky-400" />
            Open Live Monitors
          </Link>
        </div>

        {/* Feed Target Selector Pills */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-black uppercase tracking-widest text-zinc-400">
              Feed Target
            </span>
            {isBroadcasting && (
              <span className="text-[11px] text-zinc-400">
                Stop broadcast to switch target camera
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {LIVE_FEED_CHANNELS.map((key) => {
              const selected = feedKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={status !== "idle"}
                  onClick={() => handleSelectFeed(key)}
                  className={`rounded-xl px-3 py-2.5 text-sm font-extrabold transition-all border ${
                    selected
                      ? "bg-emerald-600/20 border-emerald-500 text-emerald-200 shadow-lg shadow-emerald-950/40"
                      : "bg-zinc-950/70 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700"
                  } disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  {FEED_LABELS[key]}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-zinc-400">{FEED_DESCRIPTIONS[feedKey]}</p>
        </div>

        {/* Live Local Video Preview */}
        <div className="relative rounded-2xl border border-zinc-800 bg-black overflow-hidden aspect-video shadow-2xl">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            className="w-full h-full object-contain bg-black"
          />

          {!previewActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-zinc-500 p-6 text-center">
              <VideoOff className="w-10 h-10 text-zinc-600" />
              <p className="text-sm font-bold text-zinc-300">
                Camera Preview Ready — {FEED_LABELS[feedKey]} Feed
              </p>
              <p className="text-xs text-zinc-500 max-w-sm">
                Tap &ldquo;Start Broadcast&rdquo; below to stream this camera to authorized backstage monitors.
              </p>
            </div>
          )}

          {/* Top-Left Live Status Badge */}
          <div className="absolute top-3 left-3 flex flex-wrap items-center gap-2">
            {isBroadcasting ? (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider shadow-lg ${
                  status === "reconnecting"
                    ? "bg-amber-600 text-white"
                    : "bg-red-600 text-white"
                }`}
              >
                <span className="h-2 w-2 rounded-full bg-white animate-pulse" />
                {status === "reconnecting"
                  ? `RECONNECTING: ${FEED_LABELS[feedKey].toUpperCase()}`
                  : `BROADCASTING: ${FEED_LABELS[feedKey].toUpperCase()}`}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-zinc-900/90 border border-zinc-700 px-3 py-1 text-xs font-bold uppercase tracking-wider text-zinc-300">
                <Radio className="w-3.5 h-3.5 text-zinc-500" />
                STANDBY: {FEED_LABELS[feedKey].toUpperCase()}
              </span>
            )}

            {isBroadcasting && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-black/75 border border-zinc-700 px-2.5 py-1 text-xs font-bold text-zinc-200 backdrop-blur-sm">
                <Eye className="w-3.5 h-3.5 text-sky-400" />
                {viewerCount} {viewerCount === 1 ? "viewer" : "viewers"}
              </span>
            )}
          </div>

          {/* Top-Right Wake Lock Indicator */}
          {wakeLockActive && (
            <div className="absolute top-3 right-3">
              <span className="inline-flex items-center gap-1 rounded-full bg-black/75 border border-emerald-500/40 px-2.5 py-1 text-[11px] font-bold text-emerald-300 backdrop-blur-sm">
                <ShieldCheck className="w-3.5 h-3.5" />
                Screen Awake
              </span>
            </div>
          )}
        </div>

        {/* Error Banner */}
        {errorMessage && (
          <div className="rounded-xl border border-red-500/50 bg-red-950/60 px-4 py-3 text-xs font-medium text-red-200">
            {errorMessage}
          </div>
        )}

        {/* Controls Grid */}
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Camera Input Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="camera-select"
                  className="text-[11px] font-bold uppercase tracking-wider text-zinc-400"
                >
                  Camera Input
                </label>
                <button
                  type="button"
                  disabled={status !== "idle"}
                  onClick={() => void refreshDevices(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300 disabled:opacity-40"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh
                </button>
              </div>
              <select
                id="camera-select"
                value={selectedVideoId}
                disabled={status !== "idle"}
                onChange={(e) => setSelectedVideoId(e.target.value)}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
              >
                {videoDevices.length === 0 ? (
                  <option value="">Default Camera (Rear preferred)</option>
                ) : (
                  videoDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Camera ${idx + 1}`}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Audio Input Selector */}
            <div className="space-y-1.5">
              <label
                htmlFor="audio-select"
                className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400"
              >
                House Mic Input
              </label>
              <select
                id="audio-select"
                value={selectedAudioId}
                disabled={status !== "idle"}
                onChange={(e) => setSelectedAudioId(e.target.value)}
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:outline-none focus:border-emerald-500 disabled:opacity-50"
              >
                {audioDevices.length === 0 ? (
                  <option value="">Default Microphone</option>
                ) : (
                  audioDevices.map((d, idx) => (
                    <option key={d.deviceId || idx} value={d.deviceId}>
                      {d.label || `Microphone ${idx + 1}`}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>

          {/* Resolution & Audio Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mr-1">
                Quality:
              </span>
              {(["720p", "480p"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  disabled={status !== "idle"}
                  onClick={() => setResolution(mode)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold border transition-colors ${
                    resolution === mode
                      ? "bg-sky-600/20 border-sky-500 text-sky-200"
                      : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                  } disabled:opacity-50`}
                >
                  {mode === "720p" ? "720p HD" : "480p Low-BW"}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleToggleAudio()}
              className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                audioEnabled
                  ? "bg-emerald-600/20 border-emerald-500/60 text-emerald-200"
                  : "bg-zinc-950 border-zinc-700 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {audioEnabled ? (
                <>
                  <Mic className="w-4 h-4 text-emerald-400" />
                  House Audio On
                </>
              ) : (
                <>
                  <MicOff className="w-4 h-4 text-zinc-500" />
                  House Audio Muted
                </>
              )}
            </button>
          </div>

          {/* Primary Start / Stop CTA */}
          <div className="pt-2 space-y-2.5">
            {isBroadcasting ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    void requestWakeLock();
                    setScreenDimmed(true);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-2xl border border-zinc-700 bg-zinc-950 hover:bg-zinc-800 text-zinc-200 py-3 text-sm font-bold tracking-wide transition-colors select-none [-webkit-touch-callout:none]"
                >
                  <Moon className="w-4 h-4 text-amber-300" />
                  Dim Screen (Save Battery)
                </button>
                <button
                  type="button"
                  onClick={() => void stopTracksAndRoom()}
                  className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-red-600 hover:bg-red-500 active:bg-red-700 text-white py-4 text-base font-black tracking-wide shadow-xl shadow-red-950/60 transition-colors select-none [-webkit-touch-callout:none]"
                >
                  <Square className="w-5 h-5 fill-current" />
                  Stop Broadcast
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={status === "connecting"}
                onClick={() => void handleStartBroadcast()}
                className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white py-4 text-base font-black tracking-wide shadow-xl shadow-emerald-950/60 transition-colors disabled:opacity-60"
              >
                {status === "connecting" ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Connecting to {FEED_LABELS[feedKey]} Feed…
                  </>
                ) : (
                  <>
                    <Video className="w-5 h-5" />
                    Start Broadcast ({FEED_LABELS[feedKey]})
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Screen-Dim Battery Saver Overlay while Live */}
      {isBroadcasting && screenDimmed && (
        <button
          type="button"
          onClick={() => setScreenDimmed(false)}
          aria-label="Wake broadcaster screen"
          className="fixed inset-0 z-[100] bg-black/98 flex flex-col items-center justify-center gap-3 text-center px-6 select-none [-webkit-touch-callout:none] cursor-pointer"
        >
          <span className="inline-flex items-center gap-2 rounded-full border border-red-900/60 bg-red-950/40 px-4 py-1.5 text-xs font-black uppercase tracking-widest text-red-400">
            <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
            LIVE — Tap to Wake
          </span>
          <span className="text-[11px] font-medium text-zinc-600">
            {FEED_LABELS[feedKey]} Feed • {viewerCount}{" "}
            {viewerCount === 1 ? "viewer" : "viewers"}
            {wakeLockActive ? " • Wake Lock Active" : ""}
          </span>
        </button>
      )}
    </div>
  );
}
