"use client";

import React from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Bell, Clock, MessageSquare, Timer } from "lucide-react";
import { usePresentReceiver } from "@/app/lib/use-present-receiver";
import {
  computeCountdownRemainingSec,
  formatCountdownClock,
  getEffectiveTransposeSemitones,
  resolveEffectiveOutputMode,
  resolveLiveFrameLines,
} from "@/app/lib/present-sync-helpers";
import { transposeChordLines } from "@/app/lib/worship-presenter-helpers";

export default function StageConfidenceMonitorPage() {
  const params = useParams<{ tenant: string }>();
  const searchParams = useSearchParams();
  const tenant = (params?.tenant || "default").toLowerCase();
  const serviceId = searchParams.get("serviceId") || "default";

  const { pack, frames, liveState, currentFrame, nextFrame, alertActive, nowMs } =
    usePresentReceiver({
      tenant,
      serviceId,
      role: "stage",
    });

  const effectiveMode = resolveEffectiveOutputMode(liveState.panic);
  const formattedClock = new Date(nowMs).toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });

  const currentTranspose = getEffectiveTransposeSemitones(
    liveState,
    currentFrame?.queueItemId
  );
  const nextTranspose = getEffectiveTransposeSemitones(
    liveState,
    nextFrame?.queueItemId
  );

  const hasCurrentOverride = Boolean(
    currentFrame && liveState.liveTextOverrides?.[currentFrame.frameId]
  );
  const currentDisplayLines = hasCurrentOverride
    ? resolveLiveFrameLines(currentFrame, liveState.liveTextOverrides)
    : currentFrame?.chordLines && currentFrame.chordLines.length > 0
      ? transposeChordLines(currentFrame.chordLines, currentTranspose)
      : currentFrame?.lines || [];

  const hasNextOverride = Boolean(
    nextFrame && liveState.liveTextOverrides?.[nextFrame.frameId]
  );
  const nextDisplayLines = hasNextOverride
    ? resolveLiveFrameLines(nextFrame, liveState.liveTextOverrides)
    : nextFrame?.chordLines && nextFrame.chordLines.length > 0
      ? transposeChordLines(nextFrame.chordLines, nextTranspose)
      : nextFrame?.lines || [];

  const countdownSec = computeCountdownRemainingSec(liveState.countdown, nowMs);

  return (
    <main className="flex h-screen w-screen flex-col justify-between overflow-hidden bg-black p-6 text-zinc-100 select-none">
      {/* Top Status Bar: Service Title, Countdown, Transpose, Output Mode & Live Clock */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Stage Confidence Monitor
          </div>
          <div className="mt-0.5 text-lg font-bold text-white">
            {liveState.serviceTitle || pack?.service.title || "Waiting for Service…"}
            {frames.length > 0 && (
              <span className="ml-3 font-mono text-sm font-normal text-zinc-400">
                Slide {liveState.activeFrameIndex + 1} / {frames.length}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {liveState.countdown.active && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-1.5 font-mono text-lg font-bold text-amber-200">
              <Timer className="h-4 w-4 text-amber-300" />
              {formatCountdownClock(countdownSec)}
            </div>
          )}

          {currentTranspose !== 0 && (
            <span className="rounded-full border border-indigo-400/50 bg-indigo-500/20 px-3 py-1 text-xs font-bold text-indigo-200">
              Chords: {currentTranspose > 0 ? `+${currentTranspose}` : currentTranspose} st
            </span>
          )}

          <span
            className={`rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
              effectiveMode === "live"
                ? "bg-emerald-500/20 text-emerald-300"
                : "bg-rose-500/25 text-rose-300"
            }`}
          >
            House: {effectiveMode}
          </span>
          <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2 font-mono text-2xl font-bold text-white">
            <Clock className="h-5 w-5 text-emerald-400" />
            {formattedClock}
          </div>
        </div>
      </header>

      {/* Center Stage: Current Slide (High Contrast) + Next Slide Preview */}
      <div className="my-5 grid flex-1 grid-cols-1 gap-6 overflow-hidden lg:grid-cols-12">
        {/* Current Slide */}
        <section className="flex flex-col justify-center rounded-2xl border border-zinc-800 bg-zinc-950 p-8 lg:col-span-8">
          <div className="mb-4 text-sm font-bold uppercase tracking-widest text-indigo-400">
            Current • {currentFrame?.blockLabel || currentFrame?.itemTitle || "Standby"}
          </div>
          {currentFrame?.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={currentFrame.imageUrl}
              alt={currentFrame.blockLabel || currentFrame.itemTitle}
              className="max-h-[55vh] w-full rounded-xl object-contain"
            />
          ) : currentFrame?.kind === "video" ? (
            <div className="text-3xl font-semibold text-indigo-300">
              ▶ Video Clip: {currentFrame.itemTitle}{" "}
              <span className="text-lg text-zinc-400">
                ({liveState.videoTransport.playing ? "Playing" : "Paused"})
              </span>
            </div>
          ) : currentDisplayLines.length > 0 ? (
            <div className="space-y-3 text-4xl font-bold leading-snug text-white md:text-5xl">
              {currentDisplayLines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          ) : (
            <div className="text-2xl italic text-zinc-600">
              {currentFrame?.kind === "blank_logo"
                ? "[Logo / Blank Hold]"
                : "Waiting for Operator Console…"}
            </div>
          )}
        </section>

        {/* Next Slide Preview */}
        <aside className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-zinc-950/70 p-6 lg:col-span-4">
          <div>
            <div className="mb-3 text-xs font-bold uppercase tracking-widest text-amber-400">
              Next • {nextFrame?.blockLabel || nextFrame?.itemTitle || "End of Service"}
            </div>
            {nextFrame?.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={nextFrame.imageUrl}
                alt={nextFrame.blockLabel || nextFrame.itemTitle}
                className="max-h-48 w-full rounded-lg border border-zinc-800 object-contain"
              />
            ) : nextDisplayLines.length > 0 ? (
              <div className="space-y-2 text-2xl font-medium leading-snug text-zinc-300">
                {nextDisplayLines.map((line, i) => (
                  <p key={i}>{line}</p>
                ))}
              </div>
            ) : (
              <p className="text-sm italic text-zinc-600">No upcoming slide.</p>
            )}
          </div>

          {currentFrame?.footer && (
            <div className="mt-4 border-t border-zinc-800 pt-3 text-xs text-zinc-500">
              {currentFrame.footer}
            </div>
          )}
        </aside>
      </div>

      {/* Bottom Bar: Stage Notes & Nursery Alerts */}
      <footer className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3">
          <MessageSquare className="h-5 w-5 shrink-0 text-indigo-400" />
          <div className="text-sm">
            <span className="font-semibold uppercase tracking-wider text-zinc-500">
              Stage Note:{" "}
            </span>
            <span className="font-medium text-zinc-100">
              {liveState.stageNote || "—"}
            </span>
          </div>
        </div>

        <div
          className={`flex items-center gap-3 rounded-xl border px-4 py-3 ${
            alertActive && liveState.alert
              ? "border-amber-400/60 bg-amber-500/15 text-amber-200"
              : "border-zinc-800 bg-zinc-950 text-zinc-500"
          }`}
        >
          <Bell className="h-5 w-5 shrink-0" />
          <div className="text-sm font-semibold">
            {alertActive && liveState.alert ? liveState.alert.message : "No active nursery alerts"}
          </div>
        </div>
      </footer>
    </main>
  );
}
