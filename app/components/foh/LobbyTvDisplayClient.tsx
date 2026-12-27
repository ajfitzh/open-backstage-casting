"use client";

import React, { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize2,
  Megaphone,
  Minimize2,
  Pause,
  Play,
  QrCode,
  Sparkles,
  Users,
} from "lucide-react";
import type { PublicLobbyDisplayBundle } from "@/app/lib/db/foh-lobby-public-repo";
import {
  buildLobbySlideSequence,
  computeLobbyDisplayState,
  getNextSlideIndex,
  type LobbyDisplayStatus,
  type LobbySlide,
} from "@/app/lib/foh-lobby-helpers";

interface LobbyTvDisplayClientProps {
  initialBundle: PublicLobbyDisplayBundle;
  requestedPerformanceId?: number | null;
}

const STATUS_BADGE_STYLES: Readonly<Record<LobbyDisplayStatus, string>> = {
  "doors-open": "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
  "curtain-countdown": "bg-amber-500/25 text-amber-200 border-amber-400/50",
  "act-in-progress": "bg-indigo-500/25 text-indigo-200 border-indigo-400/40",
  intermission: "bg-fuchsia-500/25 text-fuchsia-200 border-fuchsia-400/50",
  "post-show": "bg-sky-500/20 text-sky-200 border-sky-400/40",
};

export default function LobbyTvDisplayClient({
  initialBundle,
  requestedPerformanceId = null,
}: LobbyTvDisplayClientProps) {
  const [bundle, setBundle] = useState<PublicLobbyDisplayBundle>(initialBundle);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [slideIndex, setSlideIndex] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const playbillFullUrl = useMemo(() => {
    if (typeof window === "undefined") return bundle.playbillPublicPath;
    return new URL(bundle.playbillPublicPath, window.location.origin).toString();
  }, [bundle.playbillPublicPath]);

  // Generate high-contrast scannable QR code for the F1 Mobile Digital Playbill
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(playbillFullUrl, {
      width: 420,
      margin: 2,
      color: {
        dark: "#09090b",
        light: "#ffffff",
      },
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl("");
      });
    return () => {
      active = false;
    };
  }, [playbillFullUrl]);

  // 1-second live clock for curtain/intermission countdown
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Poll public PII-free lobby endpoint every 30s so FOH announcements & intermission overrides appear live
  useEffect(() => {
    const refresh = async () => {
      try {
        const params = new URLSearchParams({
          tenant: bundle.tenantSlug,
          productionId: String(bundle.productionId),
        });
        if (requestedPerformanceId) {
          params.set("performanceId", String(requestedPerformanceId));
        }
        const res = await fetch(`/api/foh/lobby?${params.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const fresh = (await res.json()) as PublicLobbyDisplayBundle;
        if (fresh && fresh.productionId) {
          setBundle(fresh);
        }
      } catch {
        // Keep displaying current bundle if offline or transient error
      }
    };

    const interval = window.setInterval(refresh, 30000);
    return () => window.clearInterval(interval);
  }, [bundle.tenantSlug, bundle.productionId, requestedPerformanceId]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const activePerformance = useMemo(() => {
    const targetId = requestedPerformanceId ?? bundle.selectedPerformanceId;
    return (
      bundle.performances.find((p) => p.id === targetId) ??
      bundle.performances[0] ??
      null
    );
  }, [bundle.performances, bundle.selectedPerformanceId, requestedPerformanceId]);

  const lobbyState = useMemo(
    () =>
      computeLobbyDisplayState({
        performanceDate: activePerformance?.performanceDate ?? null,
        doorsOpenAt: activePerformance?.doorsOpenAt ?? null,
        nowMs,
        statusOverride: bundle.config.statusOverride,
        intermissionMinutes: bundle.config.intermissionMinutes,
        intermissionEndsAt: bundle.config.intermissionEndsAt,
      }),
    [activePerformance, nowMs, bundle.config]
  );

  const slides: LobbySlide[] = useMemo(
    () =>
      buildLobbySlideSequence({
        title: bundle.title,
        organizationName: bundle.organizationName,
        venueName: bundle.venueName,
        showImageUrl: bundle.showImageUrl,
        playbillUrl: playbillFullUrl,
        castSpotlights: bundle.castSpotlights,
        sponsors: bundle.sponsors,
        announcements: bundle.config.announcements,
        config: bundle.config,
      }),
    [bundle, playbillFullUrl]
  );

  const safeSlideIndex = slides.length > 0 ? slideIndex % slides.length : 0;
  const currentSlide = slides[safeSlideIndex] ?? slides[0];

  // Auto-rotate slides
  useEffect(() => {
    if (isPaused || slides.length <= 1) return;
    const ms = Math.max(5, bundle.config.slideDurationSeconds) * 1000;
    const id = window.setInterval(() => {
      setSlideIndex((prev) => getNextSlideIndex(prev, slides.length, 1));
    }, ms);
    return () => window.clearInterval(id);
  }, [isPaused, slides.length, bundle.config.slideDurationSeconds]);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be blocked by browser policy
    }
  };

  const formattedWallClock = useMemo(() => {
    return new Date(nowMs).toLocaleTimeString([], {
      hour: "numeric",
      minute: "2-digit",
    });
  }, [nowMs]);

  return (
    <main id="main-content" tabIndex={-1} className="min-h-screen w-full bg-zinc-950 text-white flex flex-col justify-between overflow-hidden select-none focus:outline-none">
      {/* 16:9 High-Contrast TV Header Bar */}
      <header className="px-8 lg:px-14 pt-6 pb-4 flex items-center justify-between border-b border-zinc-800/80 bg-zinc-950/90">
        <div className="flex items-center gap-4 min-w-0">
          {bundle.organizationLogoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={bundle.organizationLogoUrl}
              alt={bundle.organizationName}
              className="h-12 w-12 rounded-xl object-contain bg-zinc-900 p-1.5 border border-zinc-800 shrink-0"
            />
          ) : (
            <div
              className="h-12 w-12 rounded-xl flex items-center justify-center font-black text-xl text-zinc-950 shrink-0"
              style={{ backgroundColor: bundle.accentColor }}
            >
              {bundle.organizationName.slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs lg:text-sm font-bold uppercase tracking-[0.25em] text-zinc-400 truncate">
              {bundle.organizationName}
            </p>
            <h1 className="text-2xl lg:text-3xl font-black tracking-tight text-white truncate">
              {bundle.title}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-5 shrink-0">
          <div
            className={`px-4 py-2 rounded-full border text-sm lg:text-base font-extrabold uppercase tracking-wider ${
              STATUS_BADGE_STYLES[lobbyState.status]
            }`}
          >
            {lobbyState.phaseLabel}
          </div>
          {lobbyState.countdownSeconds !== null && lobbyState.status !== "post-show" && (
            <div className="flex items-center gap-2 bg-zinc-900 border border-zinc-800 rounded-xl px-4 py-2">
              <Clock className="w-5 h-5 text-amber-400" />
              <span className="font-mono text-2xl lg:text-3xl font-black tracking-wider text-amber-300">
                {lobbyState.countdownFormatted}
              </span>
            </div>
          )}
          <div className="hidden sm:block text-right">
            <p className="text-xs uppercase tracking-widest text-zinc-500 font-bold">
              Local Time
            </p>
            <p className="text-xl lg:text-2xl font-bold text-zinc-200 tabular-nums">
              {formattedWallClock}
            </p>
          </div>
        </div>
      </header>

      {/* Main 16:9 Stage Content */}
      <section className="flex-1 flex items-center justify-center px-8 lg:px-16 py-6">
        <div className="w-full max-w-[1600px] aspect-video max-h-[76vh] bg-zinc-900/70 border border-zinc-800 rounded-3xl p-8 lg:p-12 shadow-2xl flex flex-col justify-center overflow-hidden">
          {currentSlide?.kind === "poster-countdown" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center h-full">
              <div className="lg:col-span-5 flex items-center justify-center h-full">
                {currentSlide.showImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={currentSlide.showImageUrl}
                    alt={currentSlide.title}
                    className="max-h-[60vh] w-auto rounded-2xl border border-zinc-700/80 shadow-2xl object-contain"
                  />
                ) : (
                  <div
                    className="w-full max-w-sm aspect-[3/4] rounded-2xl border border-zinc-700/80 flex flex-col items-center justify-center p-8 text-center"
                    style={{
                      background: `radial-gradient(circle at top, ${bundle.accentColor}33, #18181b 70%)`,
                    }}
                  >
                    <Sparkles className="w-16 h-16 mb-4 text-amber-400" />
                    <p className="text-3xl font-black text-white">{currentSlide.title}</p>
                    <p className="text-zinc-400 mt-2 font-semibold">
                      {currentSlide.organizationName}
                    </p>
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 flex flex-col justify-center space-y-6">
                {currentSlide.welcomeHeadline && (
                  <p className="text-lg lg:text-2xl font-bold text-amber-300 tracking-wide">
                    {currentSlide.welcomeHeadline}
                  </p>
                )}
                <div>
                  <p className="text-sm lg:text-base font-bold uppercase tracking-[0.25em] text-zinc-400">
                    {activePerformance?.label || "Tonight's Performance"}
                  </p>
                  <h2 className="text-4xl lg:text-6xl font-black text-white tracking-tight mt-2 leading-tight">
                    {lobbyState.phaseLabel}
                  </h2>
                  <p className="text-xl lg:text-2xl text-zinc-300 mt-3">
                    {lobbyState.subLabel}
                  </p>
                </div>

                {lobbyState.countdownSeconds !== null && lobbyState.status !== "post-show" ? (
                  <div className="inline-flex items-baseline gap-5 bg-zinc-950/90 border border-zinc-800 rounded-2xl px-8 py-6 w-fit">
                    <span className="font-mono text-6xl lg:text-8xl font-black tracking-tight text-amber-400 tabular-nums">
                      {lobbyState.countdownFormatted}
                    </span>
                    <span className="text-lg lg:text-xl font-bold uppercase tracking-widest text-zinc-400">
                      {lobbyState.status === "intermission" ? "Until Act II" : "Until Curtain"}
                    </span>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-3 bg-zinc-950/80 border border-zinc-800 rounded-2xl px-6 py-4 w-fit">
                    <span className="text-2xl lg:text-3xl font-extrabold text-amber-300">
                      {lobbyState.countdownHuman}
                    </span>
                  </div>
                )}

                <div className="flex flex-wrap gap-4 text-base lg:text-lg text-zinc-400 pt-2">
                  {currentSlide.venueName && (
                    <span className="bg-zinc-950/80 border border-zinc-800 rounded-xl px-4 py-2 font-semibold text-zinc-200">
                      {currentSlide.venueName}
                    </span>
                  )}
                  {bundle.runtimeNote && (
                    <span className="bg-zinc-950/80 border border-zinc-800 rounded-xl px-4 py-2 font-semibold text-zinc-300">
                      {bundle.runtimeNote}
                    </span>
                  )}
                  {bundle.intermissionNote && (
                    <span className="bg-zinc-950/80 border border-zinc-800 rounded-xl px-4 py-2 font-semibold text-zinc-300">
                      {bundle.intermissionNote}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {currentSlide?.kind === "playbill-qr" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center h-full">
              <div className="lg:col-span-7 space-y-5">
                <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-500/20 border border-amber-400/40 text-amber-300 text-sm font-extrabold uppercase tracking-widest">
                  <QrCode className="w-4 h-4" />
                  Mobile Digital Playbill
                </div>
                <h2 className="text-4xl lg:text-6xl font-black text-white leading-tight">
                  {currentSlide.headline}
                </h2>
                <p className="text-xl lg:text-2xl text-zinc-300 leading-relaxed">
                  {currentSlide.subheadline}
                </p>
                <p className="text-base lg:text-lg font-mono text-zinc-400 break-all bg-zinc-950/80 border border-zinc-800 rounded-xl px-4 py-3">
                  {currentSlide.playbillUrl}
                </p>
              </div>
              <div className="lg:col-span-5 flex flex-col items-center justify-center">
                <div className="bg-white p-6 rounded-3xl shadow-2xl border-4 border-amber-400">
                  {qrDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrDataUrl}
                      alt="QR Code to Digital Playbill"
                      className="w-64 h-64 lg:w-80 lg:h-80 object-contain"
                    />
                  ) : (
                    <div className="w-64 h-64 lg:w-80 lg:h-80 flex items-center justify-center text-zinc-900 font-bold">
                      Generating QR...
                    </div>
                  )}
                </div>
                <p className="text-sm lg:text-base font-bold uppercase tracking-[0.2em] text-zinc-400 mt-4">
                  Point your phone camera to open
                </p>
              </div>
            </div>
          )}

          {currentSlide?.kind === "cast-spotlight" && (
            <div className="flex flex-col h-full justify-between">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-3">
                  <Users className="w-8 h-8 text-amber-400" />
                  <h2 className="text-3xl lg:text-5xl font-black text-white">
                    {currentSlide.heading}
                  </h2>
                </div>
                <span className="text-sm lg:text-base font-bold uppercase tracking-widest text-zinc-400">
                  {bundle.title}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-3 gap-6 flex-1 items-center">
                {currentSlide.spotlights.map((member) => (
                  <div
                    key={`${member.personId ?? member.actorName}-${member.roleName}`}
                    className="bg-zinc-950/85 border border-zinc-800 rounded-2xl p-5 flex items-center gap-5"
                  >
                    {member.headshotUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={member.headshotUrl}
                        alt={member.actorName}
                        className="w-20 h-20 lg:w-24 lg:h-24 rounded-2xl object-cover border border-zinc-700 shrink-0"
                      />
                    ) : (
                      <div
                        className="w-20 h-20 lg:w-24 lg:h-24 rounded-2xl flex items-center justify-center text-2xl lg:text-3xl font-black text-zinc-950 shrink-0"
                        style={{ backgroundColor: bundle.accentColor }}
                      >
                        {member.initials}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xl lg:text-2xl font-black text-white truncate">
                        {member.actorName}
                      </p>
                      <p className="text-base lg:text-lg font-bold text-amber-300 truncate mt-1">
                        {member.roleName}
                      </p>
                      {member.castTrack && (
                        <span className="inline-block mt-1.5 text-xs font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-zinc-800 text-zinc-300">
                          {member.castTrack}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {currentSlide?.kind === "sponsors-announcements" && (
            <div className="flex flex-col h-full justify-between gap-6">
              <div className="flex items-center gap-3">
                <Megaphone className="w-8 h-8 text-amber-400" />
                <h2 className="text-3xl lg:text-5xl font-black text-white">
                  {currentSlide.heading}
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 flex-1 items-start">
                {currentSlide.announcements.length > 0 && (
                  <div className="space-y-4">
                    <h3 className="text-sm font-extrabold uppercase tracking-[0.2em] text-amber-300">
                      Front-of-House Announcements
                    </h3>
                    <ul className="space-y-3">
                      {currentSlide.announcements.map((note, idx) => (
                        <li
                          key={`${idx}-${note}`}
                          className="bg-zinc-950/90 border border-zinc-800 rounded-2xl px-6 py-4 text-xl lg:text-2xl font-semibold text-zinc-100 leading-snug"
                        >
                          {note}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="space-y-6">
                  {currentSlide.concessionsNote && (
                    <div className="bg-amber-500/10 border border-amber-400/30 rounded-2xl p-6">
                      <h3 className="text-sm font-extrabold uppercase tracking-[0.2em] text-amber-300 mb-2">
                        Concessions & Lobby Info
                      </h3>
                      <p className="text-xl lg:text-2xl font-semibold text-white">
                        {currentSlide.concessionsNote}
                      </p>
                    </div>
                  )}

                  {currentSlide.sponsors.length > 0 && (
                    <div>
                      <h3 className="text-sm font-extrabold uppercase tracking-[0.2em] text-zinc-400 mb-3">
                        Production Sponsors
                      </h3>
                      <div className="flex flex-wrap gap-3">
                        {currentSlide.sponsors.map((sponsor) => (
                          <span
                            key={sponsor}
                            className="bg-zinc-950/90 border border-zinc-700 rounded-xl px-5 py-3 text-lg lg:text-xl font-bold text-zinc-100"
                          >
                            {sponsor}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Subtle Bottom TV Rotation Controls */}
      <footer className="px-8 lg:px-14 pb-5 pt-2 flex items-center justify-between text-zinc-400">
        <div className="flex items-center gap-2">
          {slides.map((slide, idx) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => setSlideIndex(idx)}
              aria-label={`Show slide ${idx + 1}`}
              className="group min-w-[24px] min-h-[24px] flex items-center justify-center rounded-full"
            >
              <span
                aria-hidden="true"
                className={`h-2.5 rounded-full transition-all ${
                  idx === safeSlideIndex
                    ? "w-10 bg-amber-400"
                    : "w-2.5 bg-zinc-700 group-hover:bg-zinc-500"
                }`}
              />
            </button>
          ))}
          <span className="ml-3 text-xs font-bold uppercase tracking-widest text-zinc-500">
            Slide {safeSlideIndex + 1} / {slides.length}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              setSlideIndex((prev) => getNextSlideIndex(prev, slides.length, -1))
            }
            aria-label="Previous slide"
            className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-zinc-300"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsPaused((p) => !p)}
            aria-label={isPaused ? "Resume rotation" : "Pause rotation"}
            className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-zinc-300 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider"
          >
            {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
            {isPaused ? "Paused" : "Auto"}
          </button>
          <button
            type="button"
            onClick={() =>
              setSlideIndex((prev) => getNextSlideIndex(prev, slides.length, 1))
            }
            aria-label="Next slide"
            className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-zinc-300"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "Enter fullscreen"}
            className="p-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-600 text-zinc-300"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </footer>
    </main>
  );
}
