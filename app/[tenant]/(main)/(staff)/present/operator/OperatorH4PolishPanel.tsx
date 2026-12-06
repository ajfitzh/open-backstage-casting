"use client";

import React, { useState, useTransition } from "react";
import {
  Edit3,
  Film,
  Music,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import type {
  PortableServicePack,
  PresentationSlideFrame,
  WorshipSong,
} from "@/app/lib/worship-presenter-helpers";
import {
  computeCountdownRemainingSec,
  formatCountdownClock,
  getEffectiveTransposeSemitones,
  parseTargetClockTimeToEpochMs,
  resolveLiveFrameLines,
  type PresentLiveAction,
  type PresentLiveState,
} from "@/app/lib/present-sync-helpers";
import {
  saveServicePlanAction,
  saveWorshipSongAction,
} from "@/app/actions/worship-presenter";

interface Props {
  tenantSlug: string;
  liveState: PresentLiveState;
  currentFrame: PresentationSlideFrame | null;
  activePack: PortableServicePack | null;
  songs: WorshipSong[];
  nowMs: number;
  dispatchAndSync: (action: PresentLiveAction) => void;
}

export default function OperatorH4PolishPanel({
  tenantSlug,
  liveState,
  currentFrame,
  activePack,
  songs,
  nowMs,
  dispatchAndSync,
}: Props) {
  // Video & Motion Background state
  const [motionUrlInput, setMotionUrlInput] = useState(liveState.motionBackgroundUrl || "");

  // Countdown state
  const [countdownLabel, setCountdownLabel] = useState(
    liveState.countdown.label || "Service Begins In"
  );
  const [targetClockInput, setTargetClockInput] = useState("10:30 AM");

  // Edit Live Slide modal state
  const [showEditModal, setShowEditModal] = useState(false);
  const [editLinesText, setEditLinesText] = useState("");
  const [alsoPersist, setAlsoPersist] = useState(false);
  const [editStatus, setEditStatus] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const countdownSec = computeCountdownRemainingSec(liveState.countdown, nowMs);
  const activeTranspose = getEffectiveTransposeSemitones(
    liveState,
    currentFrame?.queueItemId
  );
  const isLoopableFrame =
    currentFrame?.kind === "announcement" || currentFrame?.kind === "slide_deck";

  const openEditLiveSlide = () => {
    if (!currentFrame) return;
    const lines = resolveLiveFrameLines(currentFrame, liveState.liveTextOverrides);
    setEditLinesText(lines.join("\n"));
    setAlsoPersist(false);
    setEditStatus(null);
    setShowEditModal(true);
  };

  const handleApplyLiveEdit = () => {
    if (!currentFrame) return;
    const nextLines = editLinesText
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trimEnd());

    // 1. Broadcast immediately over BroadcastChannel (<16ms live fix)
    dispatchAndSync({
      type: "PATCH_LIVE_FRAME_LINES",
      frameId: currentFrame.frameId,
      lines: nextLines,
    });

    if (!alsoPersist || !activePack) {
      setShowEditModal(false);
      return;
    }

    // 2. Optionally persist back to Song or Service Plan via protected Server Action
    startTransition(async () => {
      const queueItem = activePack.service.items.find(
        (i) => i.id === currentFrame.queueItemId
      );
      if (currentFrame.kind === "song" && queueItem?.songId && currentFrame.blockId) {
        const song = songs.find((s) => s.id === queueItem.songId);
        if (song) {
          const updatedBlocks = song.blocks.map((b) =>
            b.id === currentFrame.blockId ? { ...b, lines: nextLines } : b
          );
          const res = await saveWorshipSongAction({
            tenant: tenantSlug,
            id: song.id,
            title: song.title,
            author: song.author,
            copyright: song.copyright,
            ccliNumber: song.ccliNumber,
            songKey: song.songKey,
            tempoBpm: song.tempoBpm,
            timeSignature: song.timeSignature,
            tags: song.tags,
            blocks: updatedBlocks,
            defaultArrangement: song.defaultArrangement,
            sourceFormat: song.sourceFormat,
          });
          setEditStatus(
            res.success ? "Saved to Song Library." : res.error
          );
        }
      } else if (queueItem) {
        const updatedItems = activePack.service.items.map((item) => {
          if (item.id !== queueItem.id) return item;
          if (item.kind === "announcement" || item.kind === "scripture") {
            return { ...item, bodyLines: nextLines };
          }
          if (item.kind === "slide_deck" && item.slides) {
            return {
              ...item,
              slides: item.slides.map((s, idx) =>
                idx === currentFrame.slideIndex ? { ...s, bodyLines: nextLines } : s
              ),
            };
          }
          return item;
        });
        const res = await saveServicePlanAction({
          tenant: tenantSlug,
          id: activePack.service.id,
          title: activePack.service.title,
          serviceDate: activePack.service.serviceDate,
          campusOrRoom: activePack.service.campusOrRoom,
          items: updatedItems,
        });
        setEditStatus(
          res.success ? "Saved to Service Plan." : res.error
        );
      }
      setShowEditModal(false);
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        {/* 1. Video Transport & Looping Motion Background */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-indigo-300">
              <Film className="h-3.5 w-3.5" />
              Video &amp; Motion BG
            </div>
            <span className="text-[10px] text-zinc-500">
              {liveState.videoTransport.playing ? "Playing" : "Paused"}
            </span>
          </div>

          {/* Standalone Video Transport */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                dispatchAndSync({
                  type: liveState.videoTransport.playing ? "VIDEO_PAUSE" : "VIDEO_PLAY",
                })
              }
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              {liveState.videoTransport.playing ? (
                <>
                  <Pause className="h-3.5 w-3.5" /> Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" /> Play
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => dispatchAndSync({ type: "VIDEO_SEEK", seconds: 0 })}
              className="rounded-lg border border-zinc-700 bg-zinc-950 p-1.5 text-zinc-300 hover:border-indigo-500"
              title="Restart clip (0:00)"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                dispatchAndSync({
                  type: "VIDEO_SET_MUTE",
                  muted: !liveState.videoTransport.muted,
                })
              }
              className="rounded-lg border border-zinc-700 bg-zinc-950 p-1.5 text-zinc-300 hover:border-indigo-500"
              title="Toggle Mute"
            >
              {liveState.videoTransport.muted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-400" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={liveState.videoTransport.volume}
              onChange={(e) =>
                dispatchAndSync({
                  type: "VIDEO_SET_VOLUME",
                  volume: Number(e.target.value),
                })
              }
              className="w-20 accent-indigo-500"
              title="Video Volume"
            />
          </div>

          {/* Looping Motion Background URL */}
          <div className="space-y-1.5 border-t border-zinc-800 pt-2.5">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Looping Motion BG (MP4/WebM)
            </div>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={motionUrlInput}
                onChange={(e) => setMotionUrlInput(e.target.value)}
                placeholder="https://.../motion-loop.mp4"
                className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-white"
              />
              <button
                type="button"
                onClick={() =>
                  dispatchAndSync({
                    type: "SET_MOTION_BACKGROUND",
                    url: motionUrlInput.trim() || null,
                  })
                }
                className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:border-indigo-500"
              >
                Set
              </button>
              {liveState.motionBackgroundUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setMotionUrlInput("");
                    dispatchAndSync({ type: "SET_MOTION_BACKGROUND", url: null });
                  }}
                  className="rounded-lg border border-rose-500/40 px-2 py-1 text-xs text-rose-300"
                >
                  Clear
                </button>
              )}
            </div>
          </div>
        </section>

        {/* 2. Pre-Service Countdown Timer */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Timer className="h-3.5 w-3.5" />
              Pre-Service Countdown
            </div>
            {liveState.countdown.active && (
              <span className="font-mono text-sm font-bold text-amber-200">
                {formatCountdownClock(countdownSec)}
              </span>
            )}
          </div>

          <input
            type="text"
            value={countdownLabel}
            onChange={(e) => setCountdownLabel(e.target.value)}
            placeholder="Service Begins In"
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-white"
          />

          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() =>
                dispatchAndSync({
                  type: "START_COUNTDOWN_DURATION",
                  durationSec: 300,
                  label: countdownLabel,
                })
              }
              className="rounded-md bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
            >
              5:00
            </button>
            <button
              type="button"
              onClick={() =>
                dispatchAndSync({
                  type: "START_COUNTDOWN_DURATION",
                  durationSec: 600,
                  label: countdownLabel,
                })
              }
              className="rounded-md bg-amber-500/20 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/30"
            >
              10:00
            </button>
            {liveState.countdown.active && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    dispatchAndSync({
                      type: liveState.countdown.running
                        ? "PAUSE_COUNTDOWN"
                        : "RESUME_COUNTDOWN",
                    })
                  }
                  className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                >
                  {liveState.countdown.running ? "Pause" : "Resume"}
                </button>
                <button
                  type="button"
                  onClick={() => dispatchAndSync({ type: "RESET_COUNTDOWN", durationSec: 300 })}
                  className="rounded-md border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={() => dispatchAndSync({ type: "HIDE_COUNTDOWN" })}
                  className="rounded-md border border-rose-500/40 px-2 py-1 text-xs text-rose-300"
                >
                  Hide
                </button>
              </>
            )}
          </div>

          <div className="flex gap-1.5">
            <input
              type="text"
              value={targetClockInput}
              onChange={(e) => setTargetClockInput(e.target.value)}
              placeholder="10:30 AM"
              className="flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => {
                const epoch = parseTargetClockTimeToEpochMs(targetClockInput);
                if (!epoch) return;
                dispatchAndSync({
                  type: "START_COUNTDOWN_TARGET",
                  targetEpochMs: epoch,
                  label: countdownLabel,
                });
              }}
              className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              To Clock
            </button>
          </div>
        </section>

        {/* 3. Auto-Advance Loop & Live Typo Fix */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-300">
              <Repeat className="h-3.5 w-3.5" />
              Announcement Loop
            </div>
            <button
              type="button"
              disabled={!isLoopableFrame && !liveState.autoLoop.enabled}
              onClick={() =>
                dispatchAndSync({
                  type: "SET_AUTO_LOOP",
                  enabled: !liveState.autoLoop.enabled,
                })
              }
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                liveState.autoLoop.enabled
                  ? "bg-emerald-600 text-white"
                  : "border border-zinc-700 bg-zinc-950 text-zinc-300 hover:border-emerald-500"
              } disabled:opacity-35`}
            >
              {liveState.autoLoop.enabled ? "Looping" : "Start Loop"}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {[5, 8, 12].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() =>
                  dispatchAndSync({
                    type: "SET_AUTO_LOOP",
                    enabled: liveState.autoLoop.enabled,
                    intervalSec: sec,
                  })
                }
                className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                  liveState.autoLoop.intervalSec === sec
                    ? "bg-indigo-600 text-white"
                    : "border border-zinc-800 bg-zinc-950 text-zinc-400"
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>

          <div className="border-t border-zinc-800 pt-2.5">
            <button
              type="button"
              disabled={!currentFrame}
              onClick={openEditLiveSlide}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-3 py-2 text-xs font-semibold text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-35"
            >
              <Edit3 className="h-3.5 w-3.5" />
              Edit Live Slide (Fix Typo)
            </button>
            {editStatus && (
              <p className="mt-1 text-center text-[11px] text-emerald-300">{editStatus}</p>
            )}
          </div>
        </section>

        {/* 4. Stage Monitor Chord Transposition */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-purple-300">
              <Music className="h-3.5 w-3.5" />
              Stage Chord Transpose
            </div>
            <span className="font-mono text-xs font-bold text-purple-200">
              {activeTranspose > 0 ? `+${activeTranspose}` : activeTranspose} st
            </span>
          </div>

          <p className="text-[11px] text-zinc-400">
            Shifts chords on <span className="text-zinc-200">/present/stage</span> in real time
            while keeping <span className="text-zinc-200">/present/live</span> chord-free.
          </p>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={!currentFrame?.queueItemId}
              onClick={() =>
                currentFrame?.queueItemId &&
                dispatchAndSync({
                  type: "SET_SONG_TRANSPOSE",
                  queueItemId: currentFrame.queueItemId,
                  delta: -1,
                })
              }
              className="rounded-lg border border-zinc-700 bg-zinc-950 py-2 text-xs font-bold text-white hover:border-purple-400 disabled:opacity-35"
            >
              -1
            </button>
            <button
              type="button"
              disabled={!currentFrame?.queueItemId || activeTranspose === 0}
              onClick={() =>
                currentFrame?.queueItemId &&
                dispatchAndSync({
                  type: "SET_SONG_TRANSPOSE",
                  queueItemId: currentFrame.queueItemId,
                  reset: true,
                })
              }
              className="rounded-lg border border-zinc-700 bg-zinc-950 py-2 text-xs font-semibold text-zinc-300 hover:border-purple-400 disabled:opacity-35"
            >
              Reset
            </button>
            <button
              type="button"
              disabled={!currentFrame?.queueItemId}
              onClick={() =>
                currentFrame?.queueItemId &&
                dispatchAndSync({
                  type: "SET_SONG_TRANSPOSE",
                  queueItemId: currentFrame.queueItemId,
                  delta: 1,
                })
              }
              className="rounded-lg border border-zinc-700 bg-zinc-950 py-2 text-xs font-bold text-white hover:border-purple-400 disabled:opacity-35"
            >
              +1
            </button>
          </div>
        </section>
      </div>

      {/* Live Typo Fix Modal */}
      {showEditModal && currentFrame && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Edit Live Slide — {currentFrame.blockLabel || currentFrame.itemTitle}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="rounded p-1 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <textarea
              rows={5}
              value={editLinesText}
              onChange={(e) => setEditLinesText(e.target.value)}
              className="w-full rounded-xl border border-zinc-700 bg-zinc-950 p-3 text-sm text-white focus:border-indigo-500 focus:outline-none"
            />

            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={alsoPersist}
                onChange={(e) => setAlsoPersist(e.target.checked)}
                className="rounded border-zinc-700 bg-zinc-950"
              />
              Also save permanently to Song Library / Service Plan
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="rounded-lg px-3.5 py-2 text-xs text-zinc-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleApplyLiveEdit}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {isPending ? "Saving..." : "Apply Live Now"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
