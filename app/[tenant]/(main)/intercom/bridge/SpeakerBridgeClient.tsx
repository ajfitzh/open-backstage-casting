"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Room,
  RoomEvent,
  Track,
  type Participant,
  type RemoteTrack,
  type TrackPublication,
} from "livekit-client";
import { Volume2, Radio, Loader2, Power, BellRing, AlertTriangle } from "lucide-react";
import LiveShowBanner from "@/app/components/show-week/LiveShowBanner";

interface SpeakerBridgeClientProps {
  tenantSlug: string;
  productionId?: number | null;
}

type BridgeStatus = "idle" | "connecting" | "listening" | "incoming" | "reconnecting";

interface TokenResponse {
  token: string;
  url: string;
  roomName: string;
}

export default function SpeakerBridgeClient({
  tenantSlug,
  productionId = null,
}: SpeakerBridgeClientProps) {
  const [status, setStatus] = useState<BridgeStatus>("idle");
  const [callerName, setCallerName] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [roomName, setRoomName] = useState<string>(`${tenantSlug}-page-downstairs`);

  const roomRef = useRef<Room | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);
  const armedRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);
  const lastChimeAtRef = useRef<number>(0);
  const connectBridgeRef = useRef<(() => Promise<void>) | null>(null);

  const ensureAudioContext = useCallback(async () => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;
    if (!audioCtxRef.current) {
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === "suspended") {
      await audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  // Pleasant ~400ms two-tone pre-announcement chime (C5 523.25 Hz -> G5 783.99 Hz)
  const playChime = useCallback(
    async (force = false) => {
      const nowMs = Date.now();
      if (!force && nowMs - lastChimeAtRef.current < 1500) {
        return;
      }
      lastChimeAtRef.current = nowMs;

      const ctx = await ensureAudioContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const playTone = (freq: number, startOffset: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + startOffset);

        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.28, now + startOffset + 0.02);
        gain.gain.exponentialRampToValueAtTime(
          0.0001,
          now + startOffset + duration
        );

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration + 0.02);
      };

      // C5 (0..200ms) -> G5 (180..420ms)
      playTone(523.25, 0, 0.2);
      playTone(783.99, 0.18, 0.24);
    },
    [ensureAudioContext]
  );

  const clearAudioContainer = useCallback(() => {
    const container = audioContainerRef.current;
    if (!container) return;
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
  }, []);

  const stopBridge = useCallback(async () => {
    armedRef.current = false;
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    const existing = roomRef.current;
    roomRef.current = null;
    if (existing) {
      await existing.disconnect().catch(() => {});
    }
    clearAudioContainer();
    setCallerName(null);
    setErrorMsg(null);
    setStatus("idle");
  }, [clearAudioContainer]);

  const connectBridge = useCallback(async () => {
    if (!armedRef.current) return;
    setErrorMsg(null);
    setStatus((prev) => (prev === "idle" ? "connecting" : "reconnecting"));

    try {
      const res = await fetch("/api/intercom/token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tenantSlug, channel: "bridge" }),
        cache: "no-store",
      });

      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || `Unable to fetch bridge token (${res.status})`);
      }

      const authData = (await res.json()) as TokenResponse;
      setRoomName(authData.roomName);

      // Tear down any previous room before connecting fresh
      if (roomRef.current) {
        await roomRef.current.disconnect().catch(() => {});
        roomRef.current = null;
      }
      clearAudioContainer();

      // Strictly listen-only: never request microphone permissions
      const room = new Room({
        adaptiveStream: false,
        dynacast: false,
      });

      const handlePageStart = (name: string) => {
        setCallerName(name);
        setStatus("incoming");
        void playChime(false);
      };

      const checkActivePagings = () => {
        let activeName: string | null = null;
        room.remoteParticipants.forEach((participant) => {
          participant.audioTrackPublications.forEach((pub) => {
            if (!pub.isMuted && pub.track) {
              activeName = participant.name || participant.identity;
            }
          });
        });

        if (activeName) {
          setCallerName(activeName);
          setStatus("incoming");
        } else {
          setCallerName(null);
          setStatus("listening");
        }
      };

      const attachAudioTrack = (track: RemoteTrack) => {
        if (track.kind !== Track.Kind.Audio) return;
        const container = audioContainerRef.current;
        if (!container) return;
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
          playPromise.catch(() => {});
        }
      };

      room
        .on(RoomEvent.TrackSubscribed, (track: RemoteTrack, pub: TrackPublication, participant: Participant) => {
          if (track.kind !== Track.Kind.Audio) return;
          attachAudioTrack(track);
          if (!pub.isMuted) {
            handlePageStart(participant.name || participant.identity);
          }
        })
        .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
          if (track.kind !== Track.Kind.Audio) return;
          track.detach().forEach((el) => el.remove());
          checkActivePagings();
        })
        .on(RoomEvent.TrackUnmuted, (pub: TrackPublication, participant: Participant) => {
          if (pub.kind !== Track.Kind.Audio) return;
          if (participant.identity === room.localParticipant.identity) return;
          handlePageStart(participant.name || participant.identity);
        })
        .on(RoomEvent.TrackMuted, (pub: TrackPublication) => {
          if (pub.kind !== Track.Kind.Audio) return;
          checkActivePagings();
        })
        .on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
          const remote = speakers.find(
            (p) => p.identity !== room.localParticipant.identity
          );
          if (remote) {
            handlePageStart(remote.name || remote.identity);
          } else {
            checkActivePagings();
          }
        })
        .on(RoomEvent.ParticipantDisconnected, () => {
          checkActivePagings();
        })
        .on(RoomEvent.Reconnecting, () => {
          setCallerName(null);
          setStatus("reconnecting");
        })
        .on(RoomEvent.Reconnected, () => {
          checkActivePagings();
        })
        .on(RoomEvent.Disconnected, () => {
          clearAudioContainer();
          setCallerName(null);
          if (armedRef.current) {
            setStatus("reconnecting");
            reconnectTimerRef.current = window.setTimeout(() => {
              void connectBridgeRef.current?.();
            }, 3000);
          } else {
            setStatus("idle");
          }
        });

      await room.connect(authData.url, authData.token, {
        autoSubscribe: true,
      });
      await room.startAudio().catch(() => {});

      room.remoteParticipants.forEach((p) => {
        p.audioTrackPublications.forEach((pub) => {
          if (pub.track && pub.track.kind === Track.Kind.Audio) {
            attachAudioTrack(pub.track as RemoteTrack);
          }
        });
      });

      roomRef.current = room;
      checkActivePagings();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Connection failed";
      setErrorMsg(msg);
      if (armedRef.current) {
        setStatus("reconnecting");
        reconnectTimerRef.current = window.setTimeout(() => {
          void connectBridgeRef.current?.();
        }, 4000);
      } else {
        setStatus("idle");
      }
    }
  }, [clearAudioContainer, playChime, tenantSlug]);

  useEffect(() => {
    connectBridgeRef.current = connectBridge;
  }, [connectBridge]);

  const handleStartBridge = useCallback(async () => {
    armedRef.current = true;
    await ensureAudioContext();
    await connectBridge();
  }, [connectBridge, ensureAudioContext]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      void roomRef.current?.disconnect();
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
      void stopBridge();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [stopBridge]);

  return (
    <div className="min-h-[calc(100dvh-4rem)] w-full max-w-[100vw] overflow-x-hidden bg-zinc-950 text-white flex flex-col items-center justify-center p-6">
      <div ref={audioContainerRef} className="hidden" aria-hidden="true" />

      {productionId && productionId > 0 && (
        <LiveShowBanner
          tenantSlug={tenantSlug}
          productionId={productionId}
          variant="bridge"
        />
      )}

      <div className="w-full max-w-xl rounded-3xl border border-zinc-800 bg-zinc-900/80 p-8 shadow-2xl space-y-8 text-center">
        {/* Header */}
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-950 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-zinc-300">
            <Radio className="w-3.5 h-3.5 text-emerald-400" />
            70V Speaker Bridge • Listen Only
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Downstairs Paging Receiver
          </h1>
          <p className="text-xs font-mono text-zinc-400 break-all">
            Channel: {roomName}
          </p>
        </div>

        {/* High-Contrast Live Status Banner */}
        <div
          className={`rounded-2xl border-2 p-6 transition-all ${
            status === "incoming"
              ? "border-red-500 bg-red-950/70 text-red-100 shadow-lg shadow-red-950/60"
              : status === "listening"
              ? "border-emerald-500/80 bg-emerald-950/40 text-emerald-100"
              : status === "reconnecting" || status === "connecting"
              ? "border-amber-500/80 bg-amber-950/40 text-amber-100"
              : "border-zinc-800 bg-zinc-950/80 text-zinc-400"
          }`}
        >
          <div className="flex flex-col items-center gap-3">
            {status === "incoming" ? (
              <>
                <Volume2 className="w-12 h-12 text-red-400 animate-pulse" />
                <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
                  Incoming Page from {callerName || "Staff"}
                </p>
                <p className="text-xs uppercase tracking-widest text-red-300 font-semibold">
                  Audio Live on 70V Output
                </p>
              </>
            ) : status === "listening" ? (
              <>
                <span className="h-4 w-4 rounded-full bg-emerald-400 animate-pulse" />
                <p className="text-2xl font-bold text-emerald-300">Listening</p>
                <p className="text-sm text-zinc-300">
                  Ready for backstage announcements. Microphone disabled.
                </p>
              </>
            ) : status === "connecting" || status === "reconnecting" ? (
              <>
                <Loader2 className="w-10 h-10 text-amber-400 animate-spin" />
                <p className="text-2xl font-bold text-amber-300">
                  {status === "connecting" ? "Connecting…" : "Reconnecting"}
                </p>
                <p className="text-sm text-amber-200/80">
                  Auto-reconnect active — keeping paging line open.
                </p>
              </>
            ) : (
              <>
                <Power className="w-10 h-10 text-zinc-500" />
                <p className="text-xl font-bold text-zinc-300">Standby</p>
                <p className="text-sm text-zinc-400">
                  Tap the button below to unlock audio playback and join the paging channel.
                </p>
              </>
            )}
          </div>
        </div>

        {errorMsg && (
          <div className="flex items-center justify-center gap-2 rounded-xl border border-amber-800/70 bg-amber-950/40 px-4 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Primary Action */}
        {status === "idle" ? (
          <button
            type="button"
            onClick={() => void handleStartBridge()}
            className="w-full rounded-2xl bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white font-bold text-lg py-5 px-6 shadow-xl shadow-emerald-950/50 transition-colors"
          >
            Start Audio Bridge
          </button>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void playChime(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-sm font-semibold px-4 py-3 transition-colors"
            >
              <BellRing className="w-4 h-4 text-amber-400" />
              Test Chime
            </button>
            <button
              type="button"
              onClick={() => void stopBridge()}
              className="inline-flex items-center gap-2 rounded-xl border border-red-800/70 bg-red-950/60 hover:bg-red-900/70 text-red-200 text-sm font-semibold px-4 py-3 transition-colors"
            >
              <Power className="w-4 h-4" />
              Stop Bridge
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
