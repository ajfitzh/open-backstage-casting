"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  CheckCircle2,
  AlertTriangle,
  Play,
  Pause,
  RotateCcw,
  Sliders,
  FileJson,
  Footprints,
} from "lucide-react";
import stepTouchFixture from "@/src/data/choreo/step-touch-harness.json";
import jazzSquareFixture from "@/src/data/choreo/jazz-square-harness.json";
import grapevineFixture from "@/src/data/choreo/grapevine-harness.json";
import pivotTurnFixture from "@/src/data/choreo/pivot-turn-harness.json";
import jumpFixture from "@/src/data/choreo/jump-harness.json";
import swayClapFixture from "@/src/data/choreo/sway-clap-harness.json";
import idleFixture from "@/src/data/choreo/idle-harness.json";
import walkFixture from "@/src/data/choreo/walk-harness.json";
import {
  DEFAULT_STAGE_CONFIG,
  buildStageActorMarkers,
  resolveVenueStageProfile,
  venueStageProfileToArchitectureMeters,
} from "@/app/[tenant]/(main)/production/[id]/blocking/blocking-math";
import type { BlockingCastMember } from "@/app/[tenant]/(main)/production/[id]/blocking/blocking-types";
import {
  evaluateChoreoPose,
  evaluateWalkCyclePose,
  getMusicalCountNumber,
  parseChoreoHarnessConfigJson,
  wrapPhraseBeat,
  type ChoreoHarnessMoveConfig,
  type ChoreoHarnessMoveId,
  type ChoreoMoveId,
  type StepTouchFootTargets,
} from "@/app/lib/choreo-motion-helpers";

const BlockingStage3D = dynamic(
  () => import("@/app/[tenant]/(main)/production/[id]/blocking/BlockingStage3D"),
  {
    ssr: false,
    loading: () => (
      <div className="relative w-full aspect-[100/65] min-h-[340px] bg-zinc-950 border border-zinc-800 rounded-2xl flex items-center justify-center text-sm text-zinc-400 shadow-xl">
        Loading 3D Move Harness...
      </div>
    ),
  }
);

interface HarnessMoveTabMeta {
  id: ChoreoHarnessMoveId;
  label: string;
  fixtureFile: string;
  fixtureData: unknown;
  beatButtons: readonly [
    { label: string; beat: number },
    { label: string; beat: number },
    { label: string; beat: number },
    { label: string; beat: number },
  ];
}

const HARNESS_MOVE_TABS: readonly HarnessMoveTabMeta[] = [
  {
    id: "step_touch",
    label: "Step-Touch",
    fixtureFile: "src/data/choreo/step-touch-harness.json",
    fixtureData: stepTouchFixture,
    beatButtons: [
      { label: "1 · Step R", beat: 0.72 },
      { label: "2 · Touch L", beat: 1.56 },
      { label: "3 · Step L", beat: 2.72 },
      { label: "4 · Touch R", beat: 3.56 },
    ],
  },
  {
    id: "jazz_square",
    label: "Jazz Square",
    fixtureFile: "src/data/choreo/jazz-square-harness.json",
    fixtureData: jazzSquareFixture,
    beatButtons: [
      { label: "1 · Cross Front", beat: 0.72 },
      { label: "2 · Step Back", beat: 1.72 },
      { label: "3 · Step Side", beat: 2.72 },
      { label: "4 · Together", beat: 3.62 },
    ],
  },
  {
    id: "grapevine",
    label: "Grapevine",
    fixtureFile: "src/data/choreo/grapevine-harness.json",
    fixtureData: grapevineFixture,
    beatButtons: [
      { label: "1 · Side", beat: 0.72 },
      { label: "2 · Behind", beat: 1.72 },
      { label: "3 · Side", beat: 2.72 },
      { label: "4 · Tap & Clap", beat: 3.35 },
    ],
  },
  {
    id: "pivot_turn",
    label: "Pivot Turn",
    fixtureFile: "src/data/choreo/pivot-turn-harness.json",
    fixtureData: pivotTurnFixture,
    beatButtons: [
      { label: "1 · Step Front", beat: 0.65 },
      { label: "2 · Pivot 180°", beat: 1.45 },
      { label: "3 · Step Out", beat: 2.65 },
      { label: "4 · Pivot 360°", beat: 3.45 },
    ],
  },
  {
    id: "jump",
    label: "Jump",
    fixtureFile: "src/data/choreo/jump-harness.json",
    fixtureData: jumpFixture,
    beatButtons: [
      { label: "1 · Airborne", beat: 0.5 },
      { label: "2 · Land Catch", beat: 1.12 },
      { label: "2+ · Crouch Prep", beat: 1.88 },
      { label: "3 · Airborne 2", beat: 2.5 },
    ],
  },
  {
    id: "sway_clap",
    label: "Sway & Clap",
    fixtureFile: "src/data/choreo/sway-clap-harness.json",
    fixtureData: swayClapFixture,
    beatButtons: [
      { label: "1 · Sway R", beat: 0.95 },
      { label: "2 · Clap 1", beat: 1.5 },
      { label: "3 · Sway L", beat: 2.6 },
      { label: "4 · Double Clap", beat: 3.4 },
    ],
  },
  {
    id: "idle",
    label: "Idle",
    fixtureFile: "src/data/choreo/idle-harness.json",
    fixtureData: idleFixture,
    beatButtons: [
      { label: "1 · Breath In", beat: 0.5 },
      { label: "2 · Shift R", beat: 1.0 },
      { label: "3 · Center", beat: 2.0 },
      { label: "4 · Shift L", beat: 3.0 },
    ],
  },
  {
    id: "walk",
    label: "Walk Cycle",
    fixtureFile: "src/data/choreo/walk-harness.json",
    fixtureData: walkFixture,
    beatButtons: [
      { label: "1 · L Swing", beat: 0.5 },
      { label: "2 · L Strike", beat: 1.0 },
      { label: "3 · R Swing", beat: 1.5 },
      { label: "4 · R Strike", beat: 2.0 },
    ],
  },
] as const;

function formatConfigJson(cfg: ChoreoHarnessMoveConfig): string {
  return JSON.stringify(
    {
      move: cfg.move,
      bpm: cfg.bpm,
      direction: cfg.direction ?? "right",
      lateralWeightShift: Number(cfg.lateralWeightShift.toFixed(3)),
      verticalDip: Number(cfg.verticalDip.toFixed(3)),
      stepWidth: Number(cfg.stepWidth.toFixed(3)),
      stepArcHeight: Number(cfg.stepArcHeight.toFixed(3)),
      stanceFootLock: cfg.stanceFootLock,
    },
    null,
    2
  );
}

function getFixtureJsonForMove(moveId: ChoreoHarnessMoveId): string {
  const found = HARNESS_MOVE_TABS.find((t) => t.id === moveId) ?? HARNESS_MOVE_TABS[0];
  return JSON.stringify(found.fixtureData, null, 2);
}

const INITIAL_JSON_TEXT = getFixtureJsonForMove("step_touch");
const INITIAL_PARSED = parseChoreoHarnessConfigJson(INITIAL_JSON_TEXT);
const FALLBACK_CONFIG: ChoreoHarnessMoveConfig = INITIAL_PARSED.ok
  ? INITIAL_PARSED.config
  : {
      move: "step_touch",
      bpm: 120,
      direction: "right",
      lateralWeightShift: 0.14,
      verticalDip: 0.055,
      stepWidth: 0.34,
      stepArcHeight: 0.095,
      stanceFootLock: true,
    };

export interface ChoreoHarnessClientProps {
  embeddedBanner?: boolean;
  onExitHarness?: () => void;
}

export default function ChoreoHarnessClient({
  embeddedBanner = false,
  onExitHarness,
}: ChoreoHarnessClientProps = {}) {
  const [jsonText, setJsonText] = useState<string>(INITIAL_JSON_TEXT);
  const [activeConfig, setActiveConfig] = useState<ChoreoHarnessMoveConfig>(FALLBACK_CONFIG);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [isScrubbingBeat, setIsScrubbingBeat] = useState<boolean>(false);
  const [displayPhraseBeat, setDisplayPhraseBeat] = useState<number>(0);
  const [activeCount, setActiveCount] = useState<1 | 2 | 3 | 4>(1);
  const [selectedActorId, setSelectedActorId] = useState<string | null>("101");
  const [ensembleMode, setEnsembleMode] = useState<boolean>(false);

  const choreoBeatRef = useRef<number>(0);

  const activeTabMeta = useMemo(
    () => HARNESS_MOVE_TABS.find((t) => t.id === activeConfig.move) ?? HARNESS_MOVE_TABS[0],
    [activeConfig.move]
  );

  const stageSetup = useMemo(() => {
    const venueProfile = resolveVenueStageProfile(null);
    const stageArch = venueStageProfileToArchitectureMeters(venueProfile);
    const cast: BlockingCastMember[] = [
      {
        personId: 101,
        name: "Lead Dancer (Center)",
        roleName: "Lead",
        allRoles: ["Lead"],
        headshot: null,
        heightInches: 67,
        buildType: "average",
      },
      {
        personId: 102,
        name: "Chorus Left",
        roleName: "Ensemble L",
        allRoles: ["Ensemble L"],
        headshot: null,
        heightInches: 65,
        buildType: "slim",
      },
      {
        personId: 103,
        name: "Chorus Right",
        roleName: "Ensemble R",
        allRoles: ["Ensemble R"],
        headshot: null,
        heightInches: 70,
        buildType: "broad",
      },
    ];
    const castById = new Map<string, BlockingCastMember>();
    for (const c of cast) {
      castById.set(String(c.personId), c);
    }
    return {
      venueProfile,
      stageArch,
      stageConfig: DEFAULT_STAGE_CONFIG,
      castById,
    };
  }, []);

  const applyJsonString = useCallback((raw: string) => {
    setJsonText(raw);
    const res = parseChoreoHarnessConfigJson(raw);
    if (res.ok) {
      setActiveConfig(res.config);
      setParseError(null);
    } else {
      setParseError(res.error);
    }
  }, []);

  const handleSelectMovePreset = useCallback(
    (moveId: ChoreoHarnessMoveId) => {
      const nextRaw = getFixtureJsonForMove(moveId);
      applyJsonString(nextRaw);
      choreoBeatRef.current = 0;
      setDisplayPhraseBeat(0);
      setActiveCount(1);
    },
    [applyJsonString]
  );

  const updateTuningField = useCallback(
    <K extends keyof ChoreoHarnessMoveConfig>(key: K, value: ChoreoHarnessMoveConfig[K]) => {
      setActiveConfig((prev) => {
        const next: ChoreoHarnessMoveConfig = { ...prev, [key]: value };
        setJsonText(formatConfigJson(next));
        setParseError(null);
        return next;
      });
    },
    []
  );

  const handleResetFixture = useCallback(() => {
    applyJsonString(getFixtureJsonForMove(activeConfig.move));
  }, [applyJsonString, activeConfig.move]);

  // Continuous 4-count phrase RAF loop driven purely by in-memory BPM (no DB or MusicXML required)
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastNow = performance.now();
    let lastUiSync = lastNow;

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      choreoBeatRef.current += dtSec * (activeConfig.bpm / 60);
      const wrapped = wrapPhraseBeat(choreoBeatRef.current);
      const count = getMusicalCountNumber(wrapped);

      if (now - lastUiSync >= 45) {
        lastUiSync = now;
        setDisplayPhraseBeat(wrapped);
        setActiveCount(count);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, activeConfig.bpm]);

  const handleScrubBeat = useCallback((nextBeat: number) => {
    setIsPlaying(false);
    setIsScrubbingBeat(true);
    choreoBeatRef.current = nextBeat;
    const wrapped = wrapPhraseBeat(nextBeat);
    setDisplayPhraseBeat(wrapped);
    setActiveCount(getMusicalCountNumber(wrapped));
  }, []);

  const handleRestart = useCallback(() => {
    choreoBeatRef.current = 0;
    setDisplayPhraseBeat(0);
    setActiveCount(1);
  }, []);

  const stageActors = useMemo(() => {
    const isWalk = activeConfig.move === "walk";
    // When previewing walk-between-marks while playing, gently translate across downstage or inspect stride in place when paused
    const positions: Record<string, { x: number; y: number; facingDeg: number }> = ensembleMode
      ? {
          "101": { x: 50, y: 74, facingDeg: 0 },
          "102": { x: 34, y: 66, facingDeg: 0 },
          "103": { x: 66, y: 66, facingDeg: 0 },
        }
      : {
          "101": { x: 50, y: 76, facingDeg: 0 },
        };

    const markers = buildStageActorMarkers({
      activePositions: positions,
      previousPositions: null,
      castById: stageSetup.castById,
      effectiveMicAssignments: {},
      highlightedSet: new Set<string>(),
      selectedActorId,
      canEdit: false,
      facingAngles: null,
      actorOpacities: null,
      actorMovements: {},
    });

    const stepTouchTuning = {
      lateralWeightShift: activeConfig.lateralWeightShift,
      verticalDip: activeConfig.verticalDip,
      stepWidth: activeConfig.stepWidth,
      stepArcHeight: activeConfig.stepArcHeight,
      stanceFootLock: activeConfig.stanceFootLock,
    };

    const effectiveChoreoMove: ChoreoMoveId =
      activeConfig.move === "walk" ? "idle" : activeConfig.move;

    return markers.map((m) => ({
      ...m,
      color: m.personId === "101" ? "#10b981" : m.personId === "102" ? "#38bdf8" : "#f59e0b",
      choreoMove: effectiveChoreoMove,
      choreoDirection: activeConfig.direction ?? "right",
      choreoRippleOffset: 0 as const,
      stepTouchTuning,
      forceWalkCyclePreview: isWalk,
    }));
  }, [stageSetup.castById, selectedActorId, ensembleMode, activeConfig]);

  // Live telemetry sample for inspecting pelvis shift, vertical dip, and world foot locking
  const liveTelemetry = useMemo((): {
    dx: number;
    dy: number;
    dz: number;
    weightBalance: number;
    footTargets?: StepTouchFootTargets;
  } => {
    if (activeConfig.move === "walk") {
      const w = evaluateWalkCyclePose(displayPhraseBeat * Math.PI, 1, activeConfig);
      return {
        dx: w.dx,
        dy: w.dy,
        dz: 0,
        weightBalance: w.weightBalance,
        footTargets: w.footTargets,
      };
    }
    return evaluateChoreoPose({
      move: activeConfig.move,
      beat: displayPhraseBeat,
      direction: activeConfig.direction ?? "right",
      stepTouchTuning: activeConfig,
    });
  }, [activeConfig, displayPhraseBeat]);

  const choreoRenderActive = isPlaying || isScrubbingBeat || displayPhraseBeat >= 0;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 pb-10">
      <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 space-y-4">
        <header className="flex flex-col gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/80 px-4 py-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="space-y-0.5">
              <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                <Footprints className="w-3.5 h-3.5" />
                Local JSON Choreography Physics Harness · All 7 D4 Moves + Walk Cycle
              </div>
              <h1 className="text-lg sm:text-xl font-bold text-white">
                Grounded Weight Distribution &amp; World-Locked Stance Foot Sandbox
              </h1>
              <p className="text-xs text-zinc-400">
                Fixture: <code className="text-zinc-200">{activeTabMeta.fixtureFile}</code> ·
                Switch moves below, scrub beat-by-beat, or toggle{" "}
                <code className="text-emerald-300">stanceFootLock</code> to inspect planted foot contact.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEnsembleMode((v) => !v)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                  ensembleMode
                    ? "bg-sky-500/20 border-sky-400/60 text-sky-200"
                    : "bg-zinc-900 border-zinc-700 text-zinc-300 hover:border-zinc-600"
                }`}
              >
                {ensembleMode ? "3-Actor Trio" : "Solo Inspector"}
              </button>
              <button
                type="button"
                onClick={() => setIsPlaying((p) => !p)}
                className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-bold transition ${
                  isPlaying
                    ? "bg-amber-400 hover:bg-amber-300 text-zinc-950"
                    : "bg-emerald-500 hover:bg-emerald-400 text-zinc-950"
                }`}
              >
                {isPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                {isPlaying ? "Pause" : "Play Loop"}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 transition"
                title="Reset to Beat 0 (Count 1)"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              {embeddedBanner && onExitHarness && (
                <button
                  type="button"
                  onClick={onExitHarness}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 transition"
                >
                  Exit Harness
                </button>
              )}
            </div>
          </div>

          {/* Quick Move Selector Tabs + Mobile Dropdown */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-800/80">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mr-1">
              Move Preset:
            </span>
            <select
              aria-label="Select choreography move preset"
              value={activeConfig.move}
              onChange={(e) => handleSelectMovePreset(e.target.value as ChoreoHarnessMoveId)}
              className="sm:hidden px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 text-xs font-semibold text-zinc-100"
            >
              {HARNESS_MOVE_TABS.map((tab) => (
                <option key={tab.id} value={tab.id}>
                  {tab.label} ({tab.id})
                </option>
              ))}
            </select>
            <div className="hidden sm:flex flex-wrap items-center gap-1.5" role="tablist">
              {HARNESS_MOVE_TABS.map((tab) => {
                const isSelected = activeConfig.move === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => handleSelectMovePreset(tab.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold border transition ${
                      isSelected
                        ? "bg-emerald-500 text-zinc-950 border-emerald-400 shadow-sm"
                        : "bg-zinc-950/90 text-zinc-300 border-zinc-800 hover:border-zinc-700 hover:text-white"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* 3D Stage Viewport + Beat Scrubber */}
          <div className="lg:col-span-8 space-y-3">
            <BlockingStage3D
              stageConfig={stageSetup.stageConfig}
              stageArchitecture={stageSetup.stageArch}
              stagePresetLabel={`Move Harness · ${activeTabMeta.label} (${activeConfig.move}) @ ${activeConfig.bpm} BPM`}
              showFiveFootGrid
              activeBeatIndex={0}
              lightingZones={{
                DSC: "#fef3c7",
                CS: "#e0f2fe",
                DSL: "#fde68a",
                DSR: "#fde68a",
              }}
              venueRig={stageSetup.venueProfile.defaultLightingRig}
              setPieces={[]}
              actors={stageActors}
              selectedActorId={selectedActorId}
              selectedPieceId={null}
              canEdit={false}
              isPlaying={isPlaying}
              isScrubbing={choreoRenderActive}
              choreoBeatRef={choreoBeatRef}
              choreoIsPlaying={choreoRenderActive}
              choreoBpm={activeConfig.bpm}
              onSelectActor={setSelectedActorId}
              onSelectPiece={() => {}}
              onClearSelection={() => setSelectedActorId(null)}
              onTogglePlayPause={() => setIsPlaying((p) => !p)}
              onRestart={handleRestart}
              activeBeatLabel={`${activeTabMeta.label} · Count ${activeCount} of 4 · Beat ${displayPhraseBeat.toFixed(2)}`}
              activeBeatCount={activeCount}
            />

            {/* Frame-Accurate 4-Count Phrase Scrubber + Live Foot/Pelvis Telemetry */}
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-zinc-200">4-Count Phrase Scrubber</span>
                  <div className="inline-flex flex-wrap items-center gap-1">
                    {activeTabMeta.beatButtons.map((preset, idx) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => handleScrubBeat(preset.beat)}
                        className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border transition ${
                          activeCount === idx + 1
                            ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                            : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
                <span className="text-[11px] font-mono text-zinc-400">
                  phraseBeat: {displayPhraseBeat.toFixed(2)} / 4.00
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={3.99}
                step={0.01}
                value={displayPhraseBeat}
                onChange={(e) => handleScrubBeat(Number(e.target.value))}
                aria-label="Scrub 4-count phrase beat"
                className="w-full accent-emerald-400 cursor-pointer"
              />

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 px-2.5 py-2">
                  <div className="text-zinc-500">Pelvis (dx / dy / dz)</div>
                  <div className="text-emerald-300 font-bold">
                    {liveTelemetry.dx.toFixed(2)} / {liveTelemetry.dy.toFixed(2)} /{" "}
                    {liveTelemetry.dz.toFixed(2)}m
                  </div>
                </div>
                <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 px-2.5 py-2">
                  <div className="text-zinc-500">Weight Balance</div>
                  <div className="text-sky-300 font-bold">
                    {liveTelemetry.weightBalance > 0.25
                      ? `Right (+${liveTelemetry.weightBalance.toFixed(2)})`
                      : liveTelemetry.weightBalance < -0.25
                      ? `Left (${liveTelemetry.weightBalance.toFixed(2)})`
                      : `Center (${liveTelemetry.weightBalance.toFixed(2)})`}
                  </div>
                </div>
                <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 px-2.5 py-2">
                  <div className="text-zinc-500">L Foot (X,Z / liftY)</div>
                  <div className="text-zinc-200 font-bold">
                    {liveTelemetry.footTargets
                      ? `${liveTelemetry.footTargets.leftFootLocalX.toFixed(2)},${liveTelemetry.footTargets.leftFootLocalZ.toFixed(2)} / ${liveTelemetry.footTargets.leftFootLiftY.toFixed(2)}m`
                      : "unlocked (gliding)"}
                  </div>
                </div>
                <div className="rounded-xl bg-zinc-950/80 border border-zinc-800 px-2.5 py-2">
                  <div className="text-zinc-500">R Foot (X,Z / liftY)</div>
                  <div className="text-zinc-200 font-bold">
                    {liveTelemetry.footTargets
                      ? `${liveTelemetry.footTargets.rightFootLocalX.toFixed(2)},${liveTelemetry.footTargets.rightFootLocalZ.toFixed(2)} / ${liveTelemetry.footTargets.rightFootLiftY.toFixed(2)}m`
                      : "unlocked (gliding)"}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Live Parameter Sliders + Editable JSON Fixture */}
          <div className="lg:col-span-4 space-y-3">
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-200">
                  <Sliders className="w-3.5 h-3.5 text-emerald-400" />
                  Tunable Parameters
                </span>
                <button
                  type="button"
                  onClick={handleResetFixture}
                  className="text-[11px] font-semibold text-zinc-400 hover:text-emerald-300 transition"
                >
                  Reload {activeConfig.move}.json
                </button>
              </div>

              <label className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950/80 border border-zinc-800 px-3 py-2 cursor-pointer">
                <div>
                  <div className="text-xs font-bold text-zinc-100">stanceFootLock</div>
                  <div className="text-[11px] text-zinc-400">
                    Lock supporting foot in world X/Z on contact
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={activeConfig.stanceFootLock}
                  onChange={(e) => updateTuningField("stanceFootLock", e.target.checked)}
                  className="w-4 h-4 accent-emerald-400"
                />
              </label>

              <div className="space-y-2.5 text-xs">
                <div>
                  <div className="flex justify-between text-zinc-300 mb-0.5">
                    <span>bpm</span>
                    <span className="font-mono text-emerald-300">{activeConfig.bpm}</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={180}
                    step={2}
                    value={activeConfig.bpm}
                    onChange={(e) => updateTuningField("bpm", Number(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-zinc-300 mb-0.5">
                    <span>lateralWeightShift (m)</span>
                    <span className="font-mono text-emerald-300">
                      {activeConfig.lateralWeightShift.toFixed(3)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.4}
                    step={0.005}
                    value={activeConfig.lateralWeightShift}
                    onChange={(e) =>
                      updateTuningField("lateralWeightShift", Number(e.target.value))
                    }
                    className="w-full accent-emerald-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-zinc-300 mb-0.5">
                    <span>verticalDip (m)</span>
                    <span className="font-mono text-emerald-300">
                      {activeConfig.verticalDip.toFixed(3)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.2}
                    step={0.005}
                    value={activeConfig.verticalDip}
                    onChange={(e) => updateTuningField("verticalDip", Number(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-zinc-300 mb-0.5">
                    <span>stepWidth / stride (m)</span>
                    <span className="font-mono text-emerald-300">
                      {activeConfig.stepWidth.toFixed(3)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.65}
                    step={0.01}
                    value={activeConfig.stepWidth}
                    onChange={(e) => updateTuningField("stepWidth", Number(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-zinc-300 mb-0.5">
                    <span>stepArcHeight / jumpHeight (m)</span>
                    <span className="font-mono text-emerald-300">
                      {activeConfig.stepArcHeight.toFixed(3)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.45}
                    step={0.005}
                    value={activeConfig.stepArcHeight}
                    onChange={(e) => updateTuningField("stepArcHeight", Number(e.target.value))}
                    className="w-full accent-emerald-400"
                  />
                </div>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-zinc-300">Lead Direction</span>
                  <div className="inline-flex rounded-lg border border-zinc-700 overflow-hidden">
                    {(["right", "left"] as const).map((dir) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => updateTuningField("direction", dir)}
                        className={`px-2.5 py-1 text-[11px] font-semibold capitalize ${
                          (activeConfig.direction ?? "right") === dir
                            ? "bg-emerald-500 text-zinc-950"
                            : "bg-zinc-950 text-zinc-300 hover:bg-zinc-800"
                        }`}
                      >
                        {dir}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/75 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-200">
                  <FileJson className="w-3.5 h-3.5 text-sky-400" />
                  Live JSON Move Config
                </span>
                {parseError ? (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-400">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Invalid JSON
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Synced Live
                  </span>
                )}
              </div>

              <textarea
                value={jsonText}
                onChange={(e) => applyJsonString(e.target.value)}
                rows={11}
                spellCheck={false}
                aria-label="Live JSON choreography move fixture"
                className="w-full rounded-xl bg-zinc-950 border border-zinc-800 focus:border-emerald-500/70 focus:outline-none p-3 font-mono text-xs text-zinc-100 leading-relaxed"
              />

              {parseError && (
                <p className="text-[11px] text-amber-300 font-mono bg-amber-950/50 border border-amber-800/60 rounded-lg px-2.5 py-1.5">
                  {parseError}
                </p>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
