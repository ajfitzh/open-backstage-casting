"use client";

import React from "react";
import { useParams, useSearchParams } from "next/navigation";
import { usePresentReceiver } from "@/app/lib/use-present-receiver";
import {
  resolveEffectiveOutputMode,
  resolveLiveFrameLines,
} from "@/app/lib/present-sync-helpers";

export default function LivestreamLowerThirdPage() {
  const params = useParams<{ tenant: string }>();
  const searchParams = useSearchParams();
  const tenant = (params?.tenant || "default").toLowerCase();
  const serviceId = searchParams.get("serviceId") || "default";
  const isChroma = searchParams.get("chroma") === "1";

  const { liveState, currentFrame, alertActive } = usePresentReceiver({
    tenant,
    serviceId,
    role: "lower-third",
  });

  const effectiveMode = resolveEffectiveOutputMode(liveState.panic);
  const liveLines = resolveLiveFrameLines(currentFrame, liveState.liveTextOverrides);
  const showText =
    effectiveMode === "live" &&
    currentFrame &&
    currentFrame.kind !== "blank_logo" &&
    currentFrame.kind !== "video" &&
    liveLines.length > 0;

  return (
    <main
      className="relative flex h-screen w-screen flex-col justify-end overflow-hidden p-8 select-none"
      style={{
        backgroundColor: isChroma ? "#00b140" : "transparent",
      }}
    >
      {/* Bottom-Third Lyric / Scripture Overlay Card */}
      <div
        className={`mx-auto w-full max-w-5xl transition-opacity duration-300 ${
          showText ? "opacity-100" : "opacity-0"
        }`}
      >
        {showText && currentFrame && (
          <div className="rounded-2xl border border-white/15 bg-zinc-950/80 px-8 py-5 text-center shadow-2xl backdrop-blur-md">
            <div className="space-y-1 text-2xl font-bold leading-snug text-white drop-shadow md:text-4xl">
              {liveLines.slice(0, 3).map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
            {currentFrame.kind === "scripture" && currentFrame.footer && (
              <div className="mt-2 text-sm font-semibold uppercase tracking-wider text-indigo-300">
                {currentFrame.footer}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Discreet Nursery / Parent Alert Badge */}
      {alertActive && liveState.alert && effectiveMode !== "black" && (
        <aside
          role="status"
          className="fixed top-6 right-8 rounded-lg border border-amber-300/60 bg-zinc-950/90 px-4 py-2 text-base font-semibold text-amber-300 shadow-xl"
        >
          {liveState.alert.message}
        </aside>
      )}
    </main>
  );
}
