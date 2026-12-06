"use client";

import React from "react";
import { useParams, useSearchParams } from "next/navigation";
import { Sparkles } from "lucide-react";
import { usePresentReceiver } from "@/app/lib/use-present-receiver";
import {
  getBackgroundPresetById,
  resolveEffectiveOutputMode,
} from "@/app/lib/present-sync-helpers";

export default function MainProjectorLivePage() {
  const params = useParams<{ tenant: string }>();
  const searchParams = useSearchParams();
  const tenant = (params?.tenant || "default").toLowerCase();
  const serviceId = searchParams.get("serviceId") || "default";

  const { pack, liveState, currentFrame, alertActive } = usePresentReceiver({
    tenant,
    serviceId,
    role: "live",
  });

  const effectiveMode = resolveEffectiveOutputMode(liveState.panic);
  const bgPreset = getBackgroundPresetById(
    currentFrame?.resolvedBackgroundId || liveState.backgroundId
  );
  const effectiveTheme = currentFrame?.resolvedTheme || pack?.theme;
  const orgName = pack?.organizationName || tenant.toUpperCase();
  const isMotion = bgPreset.kind === "motion" && effectiveMode !== "black";

  return (
    <main
      className="relative flex h-screen w-screen flex-col items-center justify-center overflow-hidden select-none transition-colors duration-500"
      style={{
        background: effectiveMode === "black" ? "#000000" : bgPreset.cssBackground,
        color: effectiveTheme?.textColor || "#fafafa",
        fontFamily: effectiveTheme?.fontFamily || "Inter, system-ui, sans-serif",
      }}
    >
      {/* Subtle motion overlay when motion background is selected */}
      {isMotion && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 animate-pulse opacity-35"
          style={{
            background:
              "radial-gradient(circle at 75% 70%, rgba(129,140,248,0.45), transparent 55%)",
          }}
        />
      )}

      {/* Main 16:9 Content Stage with Smooth Crossfade */}
      <div
        key={`${effectiveMode}:${currentFrame?.frameId || "empty"}`}
        className="relative z-10 flex h-full w-full max-w-6xl flex-col items-center justify-center px-12 text-center transition-opacity duration-300"
      >
        {effectiveMode === "black" ? null : effectiveMode === "logo" ? (
          <div className="space-y-4">
            {effectiveTheme?.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={effectiveTheme.logoUrl}
                alt={orgName}
                className="mx-auto max-h-48 object-contain drop-shadow-2xl"
              />
            ) : (
              <Sparkles className="mx-auto h-20 w-20 text-indigo-300 drop-shadow-lg" />
            )}
            <h1 className="text-4xl font-bold tracking-tight text-white drop-shadow-md md:text-6xl">
              {orgName}
            </h1>
          </div>
        ) : effectiveMode === "clear" ? null : currentFrame ? (
          currentFrame.kind === "blank_logo" ? (
            <div className="space-y-4">
              <Sparkles className="mx-auto h-16 w-16 text-indigo-300/90" />
              <div className="text-3xl font-semibold tracking-tight text-white/95 md:text-5xl">
                {orgName}
              </div>
            </div>
          ) : currentFrame.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={currentFrame.imageUrl}
              alt={currentFrame.blockLabel || currentFrame.itemTitle}
              className="max-h-[92vh] max-w-[96vw] rounded-lg object-contain shadow-2xl"
            />
          ) : (
            <div
              className="space-y-3 font-bold leading-snug tracking-tight drop-shadow-[0_4px_24px_rgba(0,0,0,0.75)]"
              style={{
                fontSize: `${effectiveTheme?.fontSizePx || 48}px`,
              }}
            >
              {currentFrame.lines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          )
        ) : (
          <div className="space-y-2 opacity-60">
            <div className="text-xl font-medium tracking-wide text-white/80">
              Waiting for Operator Console…
            </div>
            <div className="text-xs text-white/50">
              Channel: staged-present:{tenant}:{serviceId}
            </div>
          </div>
        )}
      </div>

      {/* CCLI / Copyright Footer */}
      {effectiveMode === "live" &&
        currentFrame?.footer &&
        effectiveTheme?.showCopyrightFooter !== false && (
          <footer className="pointer-events-none absolute bottom-5 inset-x-10 z-10 text-center text-sm font-medium text-white/65 drop-shadow">
            {currentFrame.footer}
          </footer>
        )}

      {/* Discreet Nursery / Parent Alert Ticker */}
      {alertActive && liveState.alert && effectiveMode !== "black" && (
        <aside
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-6 z-30 rounded-xl border border-amber-300/50 bg-zinc-950/90 px-5 py-2.5 text-lg font-semibold text-amber-300 shadow-2xl backdrop-blur"
        >
          {liveState.alert.message}
        </aside>
      )}
    </main>
  );
}
