"use client";

import React from "react";
import {
  Eye,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  formatEyeHeightFeetInches,
  type resolvePovCameraPose,
} from "../pov-camera-math";

export interface Stage3DViewportOverlaysProps {
  stageExpanded: boolean;
  isPovActive: boolean;
  povResolution: ReturnType<typeof resolvePovCameraPose>;
  onExitPov: () => void;
  isEditable: boolean;
  showLightBeams: boolean;
  contextLost: boolean;
  onRestoreContext: () => void;
  onSwitchTo2D?: () => void;
  onTogglePlayPause?: () => void;
  onRestart?: () => void;
  isPlaying: boolean;
  isMuted: boolean;
  onToggleMute?: () => void;
  activeBeatLabel?: string;
  activeBeatCount: number;
  hasSyncedMusic: boolean;
}

export function Stage3DViewportOverlays({
  stageExpanded,
  isPovActive,
  povResolution,
  onExitPov,
  isEditable,
  showLightBeams,
  contextLost,
  onRestoreContext,
  onSwitchTo2D,
  onTogglePlayPause,
  onRestart,
  isPlaying,
  isMuted,
  onToggleMute,
  activeBeatLabel,
  activeBeatCount,
  hasSyncedMusic,
}: Stage3DViewportOverlaysProps) {
  return (
    <>

      {/* Active POV Status Pill & Quick Exit */}
      {isPovActive && (
        <div className="absolute top-2.5 left-3 z-20 flex max-w-[calc(100%-3.5rem)] items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold border shadow-lg backdrop-blur-sm ${
              povResolution.isActorOffstageFallback
                ? "bg-amber-950/90 border-amber-500/50 text-amber-100"
                : "bg-emerald-950/90 border-emerald-500/50 text-emerald-100"
            }`}
          >
            <Eye className="w-3 h-3 shrink-0" />
            <span>
              POV: {povResolution.label}
              {povResolution.eyeHeightMeters !== null &&
              povResolution.activeActorId !== null
                ? ` · Eye ${formatEyeHeightFeetInches(povResolution.eyeHeightMeters)}`
                : ""}
            </span>
          </span>
          <button
            type="button"
            onClick={onExitPov}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold bg-zinc-950/90 hover:bg-zinc-800 text-zinc-200 border border-zinc-700/90 shadow-lg backdrop-blur-sm transition"
            title="Exit POV mode and restore orbit camera (Esc)"
          >
            <X className="w-3 h-3" />
            Exit POV
          </button>
        </div>
      )}

      {isPovActive && !stageExpanded ? (
        <div className="pointer-events-none hidden sm:block absolute bottom-2.5 left-3 z-20 px-2 py-0.5 rounded-md bg-zinc-950/75 border border-emerald-800/70 text-[10px] text-emerald-200/90 backdrop-blur-sm">
          POV sightline active · Switch actors/seats above or press Esc to return to Director Orbit
        </div>
      ) : isEditable && !stageExpanded ? (
        <div className="pointer-events-none hidden md:block absolute bottom-2.5 left-3 z-20 px-2 py-0.5 rounded-md bg-zinc-950/75 border border-zinc-800/80 text-[10px] text-zinc-400 backdrop-blur-sm">
          {showLightBeams
            ? "Drag floor focus pucks to aim lights · Drag actors/pieces · Shift+Drag or ring to rotate"
            : "Drag actors or set pieces to stage · Use ring or Shift+Drag on actor to rotate"}
        </div>
      ) : null}

      {stageExpanded && onTogglePlayPause && !contextLost && (
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex flex-col items-center gap-1.5">
          {activeBeatLabel && (
            <div className="max-w-[80%] truncate rounded-full border border-zinc-700/80 bg-zinc-950/85 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-100 shadow-lg backdrop-blur-md">
              {activeBeatLabel}
            </div>
          )}
          <button
            type="button"
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? "Pause" : "Play"}
            title={isPlaying ? "Pause" : "Play"}
            className={`pointer-events-auto inline-flex h-10 w-10 items-center justify-center rounded-full shadow-lg touch-manipulation ${
              isPlaying
                ? "bg-amber-400 text-zinc-950"
                : "bg-emerald-500 text-zinc-950"
            }`}
          >
            {isPlaying ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current" />
            )}
          </button>
        </div>
      )}

      {/* Prominent On-Stage Playback Overlay (Mobile-First & First-Time-User Friendly) */}
      {!stageExpanded && onTogglePlayPause && !contextLost && (
        <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-1.5 max-w-[94%] pointer-events-none">
          {activeBeatLabel && (
            <div className="px-3 py-0.5 rounded-full bg-zinc-950/85 border border-zinc-700/80 text-[11px] font-semibold text-zinc-100 shadow-lg backdrop-blur-md truncate max-w-[88vw] sm:max-w-md">
              {activeBeatLabel}
            </div>
          )}
          <div className="pointer-events-auto inline-flex items-center gap-1.5 p-1 rounded-full bg-zinc-950/90 border border-zinc-700/90 shadow-2xl backdrop-blur-md">
            {onRestart && (
              <button
                type="button"
                onClick={onRestart}
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border border-zinc-700/80 transition touch-manipulation"
                title="Restart from Measure 1"
                aria-label="Restart from Measure 1"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onTogglePlayPause}
              className={`inline-flex items-center gap-2 px-5 py-2 rounded-full text-sm font-bold shadow-lg transition active:scale-[0.98] touch-manipulation ${
                isPlaying
                  ? "bg-amber-400 hover:bg-amber-300 text-zinc-950"
                  : "bg-emerald-500 hover:bg-emerald-400 text-zinc-950"
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  <span>{hasSyncedMusic ? "Play Dance & Music" : "Play Stage"}</span>
                </>
              )}
            </button>

            {isPlaying && (
              <div
                className="hidden xs:inline-flex sm:inline-flex items-center gap-1 px-2"
                aria-label={`Beat ${activeBeatCount} of 4`}
              >
                {([1, 2, 3, 4] as const).map((n) => (
                  <span
                    key={n}
                    className={`w-2 h-2 rounded-full transition-transform ${
                      activeBeatCount === n
                        ? "bg-emerald-400 scale-125"
                        : "bg-zinc-600"
                    }`}
                  />
                ))}
              </div>
            )}

            {onToggleMute && (
              <button
                type="button"
                onClick={onToggleMute}
                className={`inline-flex items-center justify-center w-9 h-9 rounded-full border transition touch-manipulation ${
                  isMuted
                    ? "bg-rose-950/80 border-rose-500/60 text-rose-200 hover:bg-rose-900"
                    : "bg-zinc-900 border-zinc-700/80 text-zinc-200 hover:bg-zinc-800"
                }`}
                title={isMuted ? "Unmute Music" : "Mute Music"}
                aria-label={isMuted ? "Unmute Music" : "Mute Music"}
              >
                {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            )}
          </div>
        </div>
      )}

      {contextLost && (
        <div
          role="alert"
          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-zinc-950/95 p-6 text-center"
        >
          <p className="text-sm font-bold text-zinc-100">
            WebGL Context Interrupted
          </p>
          <p className="text-xs text-zinc-400 max-w-sm">
            Your browser released the 3D graphics context to save memory. Tap below to restore or switch to 2D.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onRestoreContext}
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
            >
              Restore 3D View
            </button>
            {onSwitchTo2D && (
              <button
                type="button"
                onClick={onSwitchTo2D}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold transition"
              >
                Switch to 2D View
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
