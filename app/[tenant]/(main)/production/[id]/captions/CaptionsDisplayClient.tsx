"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlignCenter,
  AlignVerticalJustifyEnd,
  Eye,
  EyeOff,
  Monitor,
  Smartphone,
  SlidersHorizontal,
} from "lucide-react";
import {
  formatCaptionForProjection,
  normalizeLiveCaptionState,
  type LiveCaptionState,
} from "@/app/lib/captions-helpers";

type DisplayMode = "projector" | "mobile";
type AlignmentMode = "bottom" | "center";
type FontSizeKey = "S" | "M" | "L" | "XL";

interface CaptionsDisplayClientProps {
  tenant: string;
  productionId: number;
  productionTitle: string;
  initialCaption: LiveCaptionState | null;
}

const FONT_SIZE_CLASSES: Record<FontSizeKey, { text: string; speaker: string; wrapWidth: number }> = {
  S: {
    text: "text-xl sm:text-2xl md:text-3xl leading-snug",
    speaker: "text-xs sm:text-sm tracking-[0.22em]",
    wrapWidth: 56,
  },
  M: {
    text: "text-2xl sm:text-4xl md:text-5xl leading-snug",
    speaker: "text-sm sm:text-base tracking-[0.22em]",
    wrapWidth: 48,
  },
  L: {
    text: "text-3xl sm:text-5xl md:text-6xl leading-tight",
    speaker: "text-base sm:text-lg tracking-[0.22em]",
    wrapWidth: 42,
  },
  XL: {
    text: "text-4xl sm:text-6xl md:text-7xl leading-tight",
    speaker: "text-lg sm:text-xl tracking-[0.22em]",
    wrapWidth: 34,
  },
};

export default function CaptionsDisplayClient({
  tenant,
  productionId,
  productionTitle,
  initialCaption,
}: CaptionsDisplayClientProps) {
  const [caption, setCaption] = useState<LiveCaptionState | null>(initialCaption);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("projector");
  const [alignment, setAlignment] = useState<AlignmentMode>("bottom");
  const [fontSize, setFontSize] = useState<FontSizeKey>("L");
  const [stripDirections, setStripDirections] = useState(true);
  const [showControls, setShowControls] = useState(true);
  const [pollConnected, setPollConnected] = useState(true);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/productions/${productionId}/live-state?tenant=${encodeURIComponent(
            tenant
          )}&scope=captions`,
          { cache: "no-store" }
        );
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as { liveCaption?: unknown };
          setCaption(normalizeLiveCaptionState(data.liveCaption));
          setPollConnected(true);
        } else {
          setPollConnected(false);
        }
      } catch {
        if (active) setPollConnected(false);
      } finally {
        if (active) {
          timer = setTimeout(poll, 1800);
        }
      }
    };

    timer = setTimeout(poll, 1800);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [tenant, productionId]);

  const sizeConfig = FONT_SIZE_CLASSES[fontSize];

  const formatted = useMemo(
    () =>
      formatCaptionForProjection(caption, {
        stripStageDirections: stripDirections,
        maxCharsPerLine: sizeConfig.wrapWidth,
        maxLines: 2,
      }),
    [caption, stripDirections, sizeConfig.wrapWidth]
  );

  const isMobileDim = displayMode === "mobile";

  return (
    <div
      data-testid="captions-display-root"
      data-display-mode={displayMode}
      data-blackout={formatted.isBlackout ? "true" : "false"}
      className="fixed inset-0 z-50 bg-black text-white select-none flex flex-col overflow-hidden"
    >
      {/* Top Floating Controls Bar (can be hidden for pure projector feed) */}
      {showControls ? (
        <header className="w-full px-4 py-3 bg-zinc-950/90 border-b border-white/10 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                pollConnected ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
              }`}
            />
            <span className="text-xs font-black uppercase tracking-wider text-zinc-200 truncate">
              {productionTitle} • Captions
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Projector vs Mobile OLED Mode */}
            <div className="inline-flex p-0.5 rounded-xl bg-black border border-white/10">
              <button
                type="button"
                onClick={() => setDisplayMode("projector")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider transition-colors ${
                  displayMode === "projector"
                    ? "bg-amber-500 text-zinc-950"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Monitor size={12} />
                Projector
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode("mobile")}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase tracking-wider transition-colors ${
                  displayMode === "mobile"
                    ? "bg-zinc-800 text-zinc-100"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Smartphone size={12} />
                Mobile Dim
              </button>
            </div>

            {/* Alignment toggle */}
            <div className="inline-flex p-0.5 rounded-xl bg-black border border-white/10">
              <button
                type="button"
                onClick={() => setAlignment("bottom")}
                title="Bottom-Third Alignment"
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                  alignment === "bottom"
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <AlignVerticalJustifyEnd size={12} />
                <span className="hidden sm:inline">Lower 3rd</span>
              </button>
              <button
                type="button"
                onClick={() => setAlignment("center")}
                title="Centered Alignment"
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                  alignment === "center"
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <AlignCenter size={12} />
                <span className="hidden sm:inline">Center</span>
              </button>
            </div>

            {/* Font size S / M / L / XL */}
            <div
              role="group"
              aria-label="Caption font size"
              className="inline-flex p-0.5 rounded-xl bg-black border border-white/10"
            >
              {(["S", "M", "L", "XL"] as FontSizeKey[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontSize(sz)}
                  className={`px-2 py-1.5 rounded-lg text-[11px] font-black transition-colors ${
                    fontSize === sz
                      ? "bg-white text-zinc-950"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>

            {/* Strip inline stage directions */}
            <button
              type="button"
              onClick={() => setStripDirections((prev) => !prev)}
              aria-pressed={stripDirections}
              title="Strip inline (stage directions) from projected dialogue"
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-colors ${
                stripDirections
                  ? "bg-zinc-800 border-white/20 text-zinc-100"
                  : "bg-black border-white/10 text-zinc-500"
              }`}
            >
              <SlidersHorizontal size={12} />
              <span className="hidden md:inline">
                {stripDirections ? "Clean Text" : "Raw Text"}
              </span>
            </button>

            {/* Hide controls for clean LED/Projector feed */}
            <button
              type="button"
              onClick={() => setShowControls(false)}
              title="Hide controls for pure projector output"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-bold text-zinc-300 transition-colors"
            >
              <EyeOff size={12} />
              <span className="hidden sm:inline">Hide UI</span>
            </button>
          </div>
        </header>
      ) : (
        <button
          type="button"
          onClick={() => setShowControls(true)}
          aria-label="Show caption display controls"
          className="fixed top-3 right-3 z-50 p-2 rounded-full bg-zinc-950/60 hover:bg-zinc-900 border border-white/10 text-zinc-500 hover:text-white opacity-30 hover:opacity-100 transition-opacity"
        >
          <Eye size={14} />
        </button>
      )}

      {/* Main Surtitle Canvas — fixed-height container prevents layout shift on updates/blackout */}
      <main
        className={`flex-1 w-full flex flex-col items-center px-6 sm:px-12 ${
          alignment === "bottom"
            ? "justify-end pb-10 sm:pb-16"
            : "justify-center py-10"
        }`}
      >
        <div
          data-testid="captions-stage-box"
          className="w-full max-w-6xl min-h-[10rem] sm:min-h-[14rem] flex flex-col items-center justify-center text-center"
        >
          {formatted.isBlackout ? (
            <span className="sr-only">Captions screen blacked out</span>
          ) : (
            <div className="space-y-2.5 sm:space-y-4 w-full">
              {formatted.speaker && (
                <p
                  className={`font-black uppercase ${sizeConfig.speaker} ${
                    isMobileDim ? "text-amber-400/55" : "text-amber-300"
                  }`}
                >
                  {formatted.speaker}
                </p>
              )}

              <div
                className={`font-sans font-bold tracking-tight space-y-1 ${sizeConfig.text} ${
                  isMobileDim ? "text-zinc-400/80" : "text-white"
                }`}
              >
                {formatted.lines.map((line, idx) => (
                  <p key={idx}>{line}</p>
                ))}
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
