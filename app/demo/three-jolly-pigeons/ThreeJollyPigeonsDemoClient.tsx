"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Music2, Play, Pause, RotateCcw, Sparkles, Volume2, VolumeX } from "lucide-react";
import {
  THREE_JOLLY_PIGEONS_MUSICXML,
  createSheStoopsDemoFixture,
} from "@/app/[tenant]/(main)/production/[id]/blocking/demo-she-stoops";
import {
  DEFAULT_STAGE_CONFIG,
  buildSceneTimeline,
  buildStageActorMarkers,
  clamp,
  getActorColor,
  interpolateBlockingFrame,
  resolveVenueStageProfile,
  sampleTimelineAtTime,
  setPieceToNormalized,
  venueStageProfileToArchitectureMeters,
} from "@/app/[tenant]/(main)/production/[id]/blocking/blocking-math";
import {
  THREE_JOLLY_PIGEONS_BEAT_IDS,
} from "@/app/lib/three-jolly-pigeons-song";
import {
  clampChoreoBpm,
  getMusicalCountNumber,
} from "@/app/lib/choreo-motion-helpers";
import {
  WebAudioMidiPlayer,
  parseMusicXmlToMidiScore,
} from "@/app/lib/midi-player";
import type { BlockingCastMember } from "@/app/[tenant]/(main)/production/[id]/blocking/blocking-types";

const BlockingStage3D = dynamic(
  () => import("@/app/[tenant]/(main)/production/[id]/blocking/BlockingStage3D"),
  {
    ssr: false,
    loading: () => (
      <div className="relative w-full aspect-[100/65] min-h-[340px] bg-zinc-950 border border-zinc-800 rounded-2xl flex items-center justify-center text-sm text-zinc-400 shadow-xl">
        Loading 3D Stage...
      </div>
    ),
  }
);

export default function ThreeJollyPigeonsDemoClient() {
  const demo = useMemo(() => {
    const fixture = createSheStoopsDemoFixture();
    const alehouse = fixture.scenes.find((s) => s.id === 9102) ?? fixture.scenes[0];
    const songIds = new Set<string>(THREE_JOLLY_PIGEONS_BEAT_IDS);
    const songBeats = (alehouse.blockingData?.beats ?? []).filter((beat) => songIds.has(beat.id));
    const setPieces = (alehouse.blockingData?.setPieces ?? []).map(setPieceToNormalized);
    const stageConfig = alehouse.blockingData?.stageConfig ?? DEFAULT_STAGE_CONFIG;
    const venueProfile = resolveVenueStageProfile(null);
    const stageArch = venueStageProfileToArchitectureMeters(venueProfile);
    const castById = new Map<string, BlockingCastMember>();
    for (const member of fixture.cast) {
      castById.set(String(member.personId), member);
    }
    const timeline = buildSceneTimeline(songBeats);
    const parsedMidi = parseMusicXmlToMidiScore(THREE_JOLLY_PIGEONS_MUSICXML);
    return {
      fixture,
      venueProfile,
      songBeats,
      setPieces,
      stageConfig,
      stageArch,
      castById,
      timeline,
      parsedMidi,
    };
  }, []);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [activeCount, setActiveCount] = useState<1 | 2 | 3 | 4>(1);
  const [selectedActorId, setSelectedActorId] = useState<string | null>(null);

  const playheadRef = useRef(0);
  const choreoBeatRef = useRef(0);
  const midiPlayerRef = useRef<WebAudioMidiPlayer | null>(null);

  const totalSec = demo.timeline.totalDurationSec;
  const clampedPlayheadSec = clamp(playheadSec, 0, totalSec);
  const sample = useMemo(
    () => sampleTimelineAtTime(demo.timeline, clampedPlayheadSec),
    [demo.timeline, clampedPlayheadSec]
  );

  const activeBeat = demo.songBeats[sample.beatIndex] ?? demo.songBeats[0];
  const activeBpm = clampChoreoBpm(activeBeat?.bpm ?? 120);

  // Initialize MIDI player once with inline public-domain MusicXML (zero network requests)
  useEffect(() => {
    const player = new WebAudioMidiPlayer();
    player.load(demo.parsedMidi, false);
    midiPlayerRef.current = player;
    return () => {
      player.dispose();
      midiPlayerRef.current = null;
    };
  }, [demo.parsedMidi]);

  // Keep playhead & choreo beat counter advancing smoothly during playback
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastNow = performance.now();
    let lastCount: 1 | 2 | 3 | 4 = getMusicalCountNumber(choreoBeatRef.current);

    const tick = (now: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
      lastNow = now;
      const nextSec = playheadRef.current + dtSec;
      choreoBeatRef.current += dtSec * (activeBpm / 60);
      const nextCount = getMusicalCountNumber(choreoBeatRef.current);
      if (nextCount !== lastCount) {
        lastCount = nextCount;
        setActiveCount(nextCount);
      }

      if (nextSec >= totalSec) {
        playheadRef.current = totalSec;
        setPlayheadSec(totalSec);
        setIsPlaying(false);
        return;
      }

      playheadRef.current = nextSec;
      setPlayheadSec(nextSec);
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, totalSec, activeBpm]);

  // Synchronize Web Audio MusicXML playback with Play / Pause / Mute / Seek
  useEffect(() => {
    const player = midiPlayerRef.current;
    if (!player) return;

    if (!isPlaying || isMuted) {
      if (player.getIsPlaying()) {
        player.pause();
      }
      return;
    }

    if (!player.getIsPlaying()) {
      void player.play(clampedPlayheadSec);
    } else if (Math.abs(player.getPositionSec() - clampedPlayheadSec) > 0.38) {
      player.seek(clampedPlayheadSec);
    }
  }, [isPlaying, isMuted, clampedPlayheadSec]);

  const handleTogglePlay = useCallback(() => {
    const player = midiPlayerRef.current;
    player?.unlock();
    if (isPlaying) {
      setIsPlaying(false);
      player?.pause();
      return;
    }
    if (playheadRef.current >= totalSec - 0.05) {
      playheadRef.current = 0;
      choreoBeatRef.current = 0;
      setPlayheadSec(0);
      setActiveCount(1);
    }
    setIsPlaying(true);
  }, [isPlaying, totalSec]);

  const handleRestart = useCallback(() => {
    const player = midiPlayerRef.current;
    player?.unlock();
    playheadRef.current = 0;
    choreoBeatRef.current = 0;
    setPlayheadSec(0);
    setActiveCount(1);
    if (isPlaying && !isMuted) {
      player?.seek(0);
    } else {
      player?.pause();
    }
  }, [isPlaying, isMuted]);

  const handleJumpToMeasure = useCallback(
    (idx: number) => {
      const targetSec = demo.timeline.beats[idx]?.startTimeSec ?? 0;
      playheadRef.current = targetSec;
      choreoBeatRef.current = targetSec * (120 / 60);
      setPlayheadSec(targetSec);
      setActiveCount(1);
      if (isPlaying && !isMuted) {
        midiPlayerRef.current?.seek(targetSec);
      }
    },
    [demo.timeline.beats, isPlaying, isMuted]
  );

  // Build interpolated 3D actor markers with exact procedural choreography moves
  const stageActors = useMemo(() => {
    const frame = interpolateBlockingFrame(
      demo.songBeats[sample.beatIndex] ?? null,
      demo.songBeats[sample.nextBeatIndex] ?? null,
      sample.progress
    );
    const positions = frame ? frame.positions : (activeBeat?.positions ?? {});
    const markers = buildStageActorMarkers({
      activePositions: positions,
      previousPositions: null,
      castById: demo.castById,
      effectiveMicAssignments: {},
      highlightedSet: new Set<string>(),
      selectedActorId,
      canEdit: false,
      facingAngles: frame?.facingAngles ?? null,
      actorOpacities: null,
      actorMovements: {},
    });
    const beatPositions = activeBeat?.positions;
    if (!beatPositions) return markers;
    return markers.map((marker) => {
      const pos = beatPositions[marker.personId];
      if (!pos) return marker;
      return {
        ...marker,
        color: getActorColor(Number(marker.personId) || 0),
        choreoMove: pos.choreoMove,
        choreoDirection: pos.choreoDirection,
        choreoRippleOffset: pos.choreoRippleOffset,
      };
    });
  }, [demo.songBeats, demo.castById, sample, activeBeat, selectedActorId]);

  const activeLightingZones = useMemo(() => {
    const frame = interpolateBlockingFrame(
      demo.songBeats[sample.beatIndex] ?? null,
      demo.songBeats[sample.nextBeatIndex] ?? null,
      sample.progress
    );
    return frame?.lightingZones ?? activeBeat?.lightingZones ?? {};
  }, [demo.songBeats, sample, activeBeat]);

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 pb-10">
      <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-4 sm:pt-6 space-y-4">
        {/* Compact Welcome Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-2xl border border-zinc-800 bg-zinc-900/70 px-4 py-3">
          <div className="space-y-0.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
              <Sparkles className="w-3.5 h-3.5" />
              Interactive 3D Stage Choreography Demo
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-white leading-tight">
              The Three Jolly Pigeons — She Stoops to Conquer
            </h1>
            <p className="text-xs text-zinc-400">
              Act I, Scene 2 · full song, 27 lines at 120 BPM · Drag the stage to orbit, pinch to zoom, or tap Play below.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTogglePlay}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition touch-manipulation ${
                isPlaying
                  ? "bg-amber-400 hover:bg-amber-300 text-zinc-950"
                  : "bg-emerald-500 hover:bg-emerald-400 text-zinc-950"
              }`}
            >
              {isPlaying ? (
                <>
                  <Pause className="w-4 h-4 fill-current" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Play Dance &amp; Music
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 transition touch-manipulation"
              aria-label="Restart from Measure 1"
              title="Restart from Measure 1"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 transition touch-manipulation"
              aria-label={isMuted ? "Unmute" : "Mute"}
              title={isMuted ? "Unmute" : "Mute"}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Full-Focus 3D Stage with Built-in Big Play Overlay */}
        <BlockingStage3D
          stageConfig={demo.stageConfig}
          stageArchitecture={demo.stageArch}
          stagePresetLabel="Proscenium Stage · 3D Demo"
          activeBeatIndex={sample.beatIndex}
          lightingZones={activeLightingZones}
          venueRig={demo.venueProfile.defaultLightingRig}
          setPieces={demo.setPieces}
          actors={stageActors}
          selectedActorId={selectedActorId}
          selectedPieceId={null}
          canEdit={false}
          isPlaying={isPlaying}
          isScrubbing={isPlaying}
          choreoBeatRef={choreoBeatRef}
          choreoIsPlaying={isPlaying}
          choreoBpm={activeBpm}
          onSelectActor={setSelectedActorId}
          onSelectPiece={() => {}}
          onClearSelection={() => setSelectedActorId(null)}
          onTogglePlayPause={handleTogglePlay}
          onRestart={handleRestart}
          isMuted={isMuted}
          onToggleMute={() => setIsMuted((m) => !m)}
          activeBeatLabel={activeBeat?.label}
          activeBeatCount={activeCount}
          hasSyncedMusic
        />

        {/* Active lyric + tap-to-jump grid, one cell per script line */}
        <section className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-300">
              <Music2 className="w-4 h-4" />
              <span>{activeBeat?.cueLine ? `♪ "${activeBeat.cueLine}"` : "The Three Jolly Pigeons"}</span>
            </div>
            <span className="text-[11px] font-mono text-zinc-400">
              {clampedPlayheadSec.toFixed(1)}s / {totalSec.toFixed(1)}s · 120 BPM · 4/4
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
            {demo.songBeats.map((beat, idx) => {
              const isActive = idx === sample.beatIndex;
              return (
                <button
                  key={beat.id}
                  type="button"
                  onClick={() => handleJumpToMeasure(idx)}
                  className={`text-left rounded-xl border p-2.5 transition touch-manipulation ${
                    isActive
                      ? "bg-emerald-500/15 border-emerald-400/70 text-white shadow-sm"
                      : "bg-zinc-950/70 border-zinc-800 text-zinc-300 hover:border-zinc-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 mb-0.5">
                    <span
                      className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                        isActive ? "bg-emerald-500 text-zinc-950" : "bg-zinc-800 text-zinc-300"
                      }`}
                    >
                      M{idx + 1}
                    </span>
                    <span className="text-[10px] text-zinc-500">120 BPM</span>
                  </div>
                  <p className="text-xs font-semibold truncate">
                    {beat.label.replace(/^M\d+:\s*/, "")}
                  </p>
                  {beat.cueLine && (
                    <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                      {beat.cueLine}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
