"use client";

import React from "react";
import { Download, EyeOff, ExternalLink, Play, Radio, RotateCcw, Subtitles } from "lucide-react";
import {
  SCRIPT_CUE_DEPARTMENT_META,
  formatCueBadgeCode,
  type ScriptCueFlag,
} from "@/app/lib/script-cue-helpers";
import type { OscBridgeConnectionStatus } from "./ScriptOscBridgePopover";

interface ScriptCallerBarProps {
  totalCues: number;
  firedCount: number;
  standbyCue: ScriptCueFlag | null;
  nextCue: ScriptCueFlag | null;
  captionSyncEnabled?: boolean;
  captionBlackout?: boolean;
  captionsHref?: string | null;
  oscBridgeEnabled?: boolean;
  oscBridgeStatus?: OscBridgeConnectionStatus;
  onOpenOscBridge?: () => void;
  onToggleCaptionSync?: () => void;
  onToggleCaptionBlackout?: () => void;
  onFireGo: () => void;
  onResetFired: () => void;
  onJumpToCue: (cue: ScriptCueFlag) => void;
  onExportCsv: () => void;
}

export default function ScriptCallerBar({
  totalCues,
  firedCount,
  standbyCue,
  nextCue,
  captionSyncEnabled = false,
  captionBlackout = false,
  captionsHref = null,
  oscBridgeEnabled = false,
  oscBridgeStatus = "disconnected",
  onOpenOscBridge,
  onToggleCaptionSync,
  onToggleCaptionBlackout,
  onFireGo,
  onResetFired,
  onJumpToCue,
  onExportCsv,
}: ScriptCallerBarProps) {
  const standbyMeta = standbyCue
    ? SCRIPT_CUE_DEPARTMENT_META[standbyCue.department]
    : null;
  const nextMeta = nextCue
    ? SCRIPT_CUE_DEPARTMENT_META[nextCue.department]
    : null;

  return (
    <div
      data-testid="script-caller-bar"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-amber-500/30 bg-zinc-950/95 backdrop-blur-md shadow-[0_-12px_36px_rgba(0,0,0,0.65)] px-4 py-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)]"
    >
      <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
        {/* Standby & Next GO status */}
        <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                Standby
              </span>
              <span className="text-[10px] font-mono text-zinc-500">
                {firedCount}/{totalCues} fired
              </span>
            </div>

            {standbyCue && standbyMeta ? (
              <button
                type="button"
                onClick={() => onJumpToCue(standbyCue)}
                className="mt-0.5 inline-flex items-center gap-2 text-left group"
              >
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded-lg border text-xs font-black tracking-wider ${standbyMeta.pillClass}`}
                >
                  {formatCueBadgeCode(standbyCue)}
                </span>
                <span className="text-xs sm:text-sm font-bold text-white group-hover:text-amber-200 truncate max-w-[14rem] sm:max-w-[18rem]">
                  {standbyCue.label || `Line ${standbyCue.lineIndex + 1}`}
                </span>
              </button>
            ) : (
              <p className="mt-0.5 text-xs text-zinc-400">
                {totalCues === 0
                  ? "No cues plotted yet — click + Cue on any line."
                  : "All cues fired for this view."}
              </p>
            )}
          </div>

          {nextCue && nextMeta && (
            <div className="hidden lg:block border-l border-white/10 pl-3 min-w-0">
              <span className="block text-[10px] font-black uppercase tracking-widest text-zinc-500">
                Next GO
              </span>
              <button
                type="button"
                onClick={() => onJumpToCue(nextCue)}
                className="mt-0.5 inline-flex items-center gap-1.5 text-left hover:opacity-90"
              >
                <span
                  className={`inline-flex items-center px-1.5 py-0.5 rounded-md border text-[10px] font-black tracking-wider ${nextMeta.pillClass}`}
                >
                  {formatCueBadgeCode(nextCue)}
                </span>
                <span className="text-xs text-zinc-400 truncate max-w-[10rem]">
                  {nextCue.label || `Line ${nextCue.lineIndex + 1}`}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {onOpenOscBridge && (
            <button
              type="button"
              data-testid="script-osc-bridge-btn"
              onClick={onOpenOscBridge}
              title="Configure local OSC / QLab / EOS companion bridge"
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-colors ${
                oscBridgeEnabled && oscBridgeStatus === "connected"
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                  : oscBridgeEnabled && oscBridgeStatus === "error"
                  ? "bg-red-500/15 border-red-400/45 text-red-200"
                  : "bg-zinc-900 hover:bg-zinc-800 border-white/10 text-zinc-300"
              }`}
            >
              <Radio size={13} />
              <span className="hidden sm:inline">
                {oscBridgeEnabled && oscBridgeStatus === "connected"
                  ? "OSC Live"
                  : oscBridgeEnabled && oscBridgeStatus === "error"
                  ? "OSC Err"
                  : "OSC"}
              </span>
            </button>
          )}

          {onToggleCaptionSync && (
            <button
              type="button"
              data-testid="script-caption-sync-toggle"
              aria-pressed={captionSyncEnabled}
              onClick={onToggleCaptionSync}
              title="Sync selected script lines and GO presses to /captions"
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-colors ${
                captionSyncEnabled
                  ? "bg-sky-500/20 border-sky-400/50 text-sky-200"
                  : "bg-zinc-900 hover:bg-zinc-800 border-white/10 text-zinc-300"
              }`}
            >
              <Subtitles size={13} />
              <span className="hidden sm:inline">
                {captionSyncEnabled ? "Captions Live" : "Sync Captions"}
              </span>
            </button>
          )}

          {onToggleCaptionBlackout && (
            <button
              type="button"
              data-testid="script-caption-blackout-btn"
              aria-pressed={captionBlackout}
              onClick={onToggleCaptionBlackout}
              title="Blank / restore the projector surtitle screen"
              className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-[11px] font-black uppercase tracking-wider transition-colors ${
                captionBlackout
                  ? "bg-amber-500/25 border-amber-400/60 text-amber-200"
                  : "bg-zinc-900 hover:bg-zinc-800 border-white/10 text-zinc-300"
              }`}
            >
              <EyeOff size={13} />
              <span className="hidden sm:inline">
                {captionBlackout ? "Blackout ON" : "Blackout"}
              </span>
            </button>
          )}

          {captionsHref && (
            <a
              href={captionsHref}
              target="_blank"
              rel="noopener noreferrer"
              title="Open Projector / Audience Captions display in a new tab"
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-bold text-zinc-300 transition-colors"
            >
              <ExternalLink size={12} />
            </a>
          )}

          {firedCount > 0 && (
            <button
              type="button"
              onClick={onResetFired}
              title="Reset fired cues"
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-300 transition-colors"
            >
              <RotateCcw size={13} />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}

          <button
            type="button"
            onClick={onExportCsv}
            disabled={totalCues === 0}
            title="Export Calling Script Cue List CSV"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 transition-colors disabled:opacity-40"
          >
            <Download size={13} />
            <span className="hidden sm:inline">Cue CSV</span>
          </button>

          <button
            type="button"
            data-testid="script-caller-go-btn"
            onClick={onFireGo}
            disabled={!standbyCue}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.98] text-zinc-950 font-black text-sm uppercase tracking-wider shadow-lg shadow-emerald-500/25 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Play size={15} className="fill-current" />
            GO
            <kbd className="hidden sm:inline-block ml-1 px-1.5 py-0.5 rounded bg-zinc-950/20 text-[10px] font-mono">
              Space
            </kbd>
          </button>
        </div>
      </div>
    </div>
  );
}
