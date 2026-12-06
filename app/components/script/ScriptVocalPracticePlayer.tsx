"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  FastForward,
  Loader2,
  Music2,
  Pause,
  Play,
  Repeat,
  Rewind,
  RotateCcw,
  Upload,
} from "lucide-react";
import {
  formatMeasureBeatBadge,
  parseMusicXml,
  secondsToMeasureBeat,
  type MusicXmlParsedScore,
} from "@/app/lib/musicxml-sync";
import {
  DEFAULT_SCRUB_DELTA_SEC,
  VOCAL_PRACTICE_SPEED_PRESETS,
  applyMeasureLoop,
  clampPlaybackSpeed,
  clampPreRollSec,
  clearLoopBounds,
  computeScrubTarget,
  computeTimelinePercent,
  createInitialVocalPracticeState,
  evaluateLoopWrap,
  formatPlaybackSpeed,
  formatPracticeTime,
  setLoopPointA,
  setLoopPointB,
  toggleLoopEnabled,
  type VocalPracticeState,
  type VocalPracticeTrack,
} from "@/app/lib/script-vocal-practice";
import { hapticLight } from "@/app/lib/haptics";

interface PitchPreservingAudioElement extends HTMLAudioElement {
  mozPreservesPitch?: boolean;
  webkitPreservesPitch?: boolean;
}

export interface ScriptVocalPracticePlayerProps {
  showSlug: string;
  tracks: readonly VocalPracticeTrack[];
}

const PRE_ROLL_PRESETS = [0, 1, 2] as const;

function applyPitchPreservingPlaybackRate(
  audio: HTMLAudioElement,
  speed: number
): void {
  const target = audio as PitchPreservingAudioElement;
  target.preservesPitch = true;
  target.mozPreservesPitch = true;
  target.webkitPreservesPitch = true;
  target.playbackRate = clampPlaybackSpeed(speed);
}

export default function ScriptVocalPracticePlayer({
  showSlug,
  tracks,
}: ScriptVocalPracticePlayerProps) {
  const [state, setState] = useState<VocalPracticeState>(() =>
    createInitialVocalPracticeState(tracks[0]?.id ?? null)
  );
  const [localAudioUrl, setLocalAudioUrl] = useState<string | null>(null);
  const [localAudioName, setLocalAudioName] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(0);
  const [audioError, setAudioError] = useState<string | null>(null);

  const [musicXmlFetchState, setMusicXmlFetchState] = useState<{
    key: string;
    score: MusicXmlParsedScore | null;
  } | null>(null);
  const [measureAInput, setMeasureAInput] = useState<string>("1");
  const [measureBInput, setMeasureBInput] = useState<string>("4");

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const activeTrack: VocalPracticeTrack | null = useMemo(() => {
    if (tracks.length === 0) return null;
    if (state.selectedTrackId) {
      const found = tracks.find((t) => t.id === state.selectedTrackId);
      if (found) return found;
    }
    return tracks[0] ?? null;
  }, [tracks, state.selectedTrackId]);

  const activeAudioSrc = localAudioUrl || activeTrack?.audioUrl || null;
  const [trackedAudioSrc, setTrackedAudioSrc] = useState<string | null>(
    activeAudioSrc
  );
  if (trackedAudioSrc !== activeAudioSrc) {
    setTrackedAudioSrc(activeAudioSrc);
    setIsPlaying(false);
    setCurrentTimeSec(0);
    setAudioDurationSec(0);
    setAudioError(null);
  }

  const activeMusicXmlKey =
    state.enabled && activeTrack?.assetId && showSlug
      ? `${showSlug}:${activeTrack.assetId}:${activeTrack.defaultBpm ?? ""}`
      : null;

  const musicXmlScore =
    activeMusicXmlKey && musicXmlFetchState?.key === activeMusicXmlKey
      ? musicXmlFetchState.score
      : null;
  const musicXmlLoading =
    activeMusicXmlKey !== null &&
    musicXmlFetchState?.key !== activeMusicXmlKey;

  const effectiveDurationSec =
    audioDurationSec > 0
      ? audioDurationSec
      : musicXmlScore?.totalDurationSec ?? 0;

  // Revoke local object URL on unmount or replacement
  useEffect(() => {
    return () => {
      if (localAudioUrl) {
        URL.revokeObjectURL(localAudioUrl);
      }
    };
  }, [localAudioUrl]);

  // Load MusicXML score when panel is enabled and selected track has a MusicXML asset
  useEffect(() => {
    if (!activeMusicXmlKey || !activeTrack?.assetId || !showSlug) {
      return;
    }

    let cancelled = false;
    const requestKey = activeMusicXmlKey;

    fetch(
      `/api/shows/${encodeURIComponent(showSlug)}/music/${encodeURIComponent(
        activeTrack.assetId
      )}`,
      { credentials: "same-origin" }
    )
      .then(async (res) => {
        if (!res.ok) return null;
        return res.text();
      })
      .then((xmlText) => {
        if (cancelled) return;
        if (!xmlText) {
          setMusicXmlFetchState({ key: requestKey, score: null });
          return;
        }
        const parsed = parseMusicXml(xmlText, {
          fallbackTempoBpm: activeTrack.defaultBpm ?? undefined,
        });
        if (parsed.ok) {
          setMusicXmlFetchState({ key: requestKey, score: parsed.score });
          const firstNum = parsed.score.measures[0]?.number ?? 1;
          const lastNum =
            parsed.score.measures[parsed.score.measures.length - 1]?.number ??
            firstNum;
          setMeasureAInput(String(firstNum));
          setMeasureBInput(String(lastNum));
        } else {
          setMusicXmlFetchState({ key: requestKey, score: null });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMusicXmlFetchState({ key: requestKey, score: null });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeMusicXmlKey, activeTrack?.assetId, activeTrack?.defaultBpm, showSlug]);

  // Keep audio playbackRate & pitch preservation synchronized
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    applyPitchPreservingPlaybackRate(audio, state.playbackSpeed);
  }, [state.playbackSpeed, activeAudioSrc]);

  // Pause & reset DOM audio element when switching audio sources
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
  }, [activeAudioSrc]);

  const seekTo = useCallback(
    (targetSec: number) => {
      const clamped =
        effectiveDurationSec > 0
          ? Math.max(0, Math.min(effectiveDurationSec, targetSec))
          : Math.max(0, targetSec);
      const audio = audioRef.current;
      if (audio && activeAudioSrc) {
        audio.currentTime = clamped;
      }
      setCurrentTimeSec(clamped);
    },
    [effectiveDurationSec, activeAudioSrc]
  );

  // Tight loop boundary polling while playing so A-B wraps cleanly even between native timeupdate ticks
  useEffect(() => {
    if (!isPlaying || !activeAudioSrc) return;

    const tick = () => {
      const audio = audioRef.current;
      if (!audio) return;
      const nowSec = audio.currentTime;
      const currentState = stateRef.current;
      const evaluation = evaluateLoopWrap({
        currentTimeSec: nowSec,
        loopBounds: currentState.loopBounds,
        loopEnabled: currentState.loopEnabled,
        loopCount: currentState.loopCount,
        preRollSec: currentState.preRollSec,
        durationSec: audio.duration || effectiveDurationSec,
      });

      if (evaluation.shouldWrap && evaluation.seekTargetSec !== null) {
        audio.currentTime = evaluation.seekTargetSec;
        setCurrentTimeSec(evaluation.seekTargetSec);
        setState((prev) => ({
          ...prev,
          loopCount: evaluation.nextLoopCount,
        }));
      } else {
        setCurrentTimeSec(nowSec);
      }
    };

    const intervalId = window.setInterval(tick, 50);
    return () => window.clearInterval(intervalId);
  }, [isPlaying, activeAudioSrc, effectiveDurationSec]);

  const handleToggleEnabled = () => {
    hapticLight();
    setState((prev) => {
      const nextEnabled = !prev.enabled;
      if (!nextEnabled && audioRef.current) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
      return {
        ...prev,
        enabled: nextEnabled,
      };
    });
  };

  const handleTrackChange = (trackId: string) => {
    hapticLight();
    if (localAudioUrl) {
      URL.revokeObjectURL(localAudioUrl);
      setLocalAudioUrl(null);
      setLocalAudioName(null);
    }
    setState((prev) => ({
      ...clearLoopBounds(prev),
      selectedTrackId: trackId,
    }));
  };

  const handleLocalFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (localAudioUrl) {
      URL.revokeObjectURL(localAudioUrl);
    }
    const nextUrl = URL.createObjectURL(file);
    setLocalAudioUrl(nextUrl);
    setLocalAudioName(file.name);
    setAudioError(null);
    event.target.value = "";
  };

  const handlePlayPause = async () => {
    const audio = audioRef.current;
    if (!audio || !activeAudioSrc) return;
    hapticLight();
    setAudioError(null);

    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
      return;
    }

    applyPitchPreservingPlaybackRate(audio, state.playbackSpeed);
    if (
      state.loopEnabled &&
      state.loopBounds &&
      (audio.currentTime < Math.max(0, state.loopBounds.startSec - state.preRollSec) ||
        audio.currentTime >= state.loopBounds.endSec)
    ) {
      const startTarget = Math.max(
        0,
        state.loopBounds.startSec - state.preRollSec
      );
      audio.currentTime = startTarget;
      setCurrentTimeSec(startTarget);
    }

    try {
      await audio.play();
      setIsPlaying(true);
    } catch {
      setAudioError("Could not start audio playback for this rehearsal track.");
      setIsPlaying(false);
    }
  };

  const handleScrubDelta = (deltaSec: number) => {
    hapticLight();
    const target = computeScrubTarget(
      currentTimeSec,
      deltaSec,
      effectiveDurationSec,
      {
        loopEnabled: state.loopEnabled,
        loopBounds: state.loopBounds,
      }
    );
    seekTo(target);
  };

  const handleSpeedChange = (speed: number) => {
    hapticLight();
    const clamped = clampPlaybackSpeed(speed);
    setState((prev) => ({
      ...prev,
      playbackSpeed: clamped,
    }));
  };

  const handleSetPointA = () => {
    hapticLight();
    setState((prev) => setLoopPointA(prev, currentTimeSec, effectiveDurationSec));
  };

  const handleSetPointB = () => {
    hapticLight();
    setState((prev) => setLoopPointB(prev, currentTimeSec, effectiveDurationSec));
  };

  const handleClearLoop = () => {
    hapticLight();
    setState((prev) => clearLoopBounds(prev));
  };

  const handleToggleLoop = () => {
    hapticLight();
    setState((prev) => toggleLoopEnabled(prev));
  };

  const handlePreRollChange = (preRollSec: number) => {
    hapticLight();
    setState((prev) => ({
      ...prev,
      preRollSec: clampPreRollSec(preRollSec),
    }));
  };

  const handleApplyMeasureLoop = () => {
    if (!musicXmlScore) return;
    const startNum = Number.parseInt(measureAInput, 10);
    const endNum = Number.parseInt(measureBInput, 10);
    if (!Number.isFinite(startNum) || !Number.isFinite(endNum)) return;

    hapticLight();
    const { state: nextState, resolution } = applyMeasureLoop(
      state,
      musicXmlScore,
      startNum,
      endNum,
      audioDurationSec > 0 ? audioDurationSec : null
    );
    if (!resolution) return;

    setState(nextState);
    setMeasureAInput(String(resolution.startMeasureNumber));
    setMeasureBInput(String(resolution.endMeasureNumber));
    seekTo(Math.max(0, resolution.bounds.startSec - nextState.preRollSec));
  };

  const playheadPosition = useMemo(() => {
    if (!musicXmlScore) return null;
    return secondsToMeasureBeat(musicXmlScore, currentTimeSec);
  }, [musicXmlScore, currentTimeSec]);

  const progressPct = computeTimelinePercent(currentTimeSec, effectiveDurationSec);
  const loopStartPct = state.loopBounds
    ? computeTimelinePercent(state.loopBounds.startSec, effectiveDurationSec)
    : null;
  const loopEndPct = state.loopBounds
    ? computeTimelinePercent(state.loopBounds.endSec, effectiveDurationSec)
    : null;
  const pointAPct =
    !state.loopBounds && state.pointASec !== null
      ? computeTimelinePercent(state.pointASec, effectiveDurationSec)
      : null;
  const pointBPct =
    !state.loopBounds && state.pointBSec !== null
      ? computeTimelinePercent(state.pointBSec, effectiveDurationSec)
      : null;

  const firstMeasureNumber = musicXmlScore?.measures[0]?.number ?? 1;
  const lastMeasureNumber =
    musicXmlScore?.measures[musicXmlScore.measures.length - 1]?.number ?? 1;

  return (
    <section
      data-testid="script-vocal-practice-player"
      aria-label="Vocal Practice A-B Loop Player"
      className={`rounded-2xl border px-3.5 py-2.5 transition-colors space-y-2.5 ${
        state.enabled
          ? "bg-violet-950/20 border-violet-500/35"
          : "bg-zinc-950/75 border-white/10"
      }`}
    >
      {/* Hidden audio element & optional local file picker */}
      <audio
        ref={audioRef}
        src={activeAudioSrc ?? undefined}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const el = e.currentTarget;
          applyPitchPreservingPlaybackRate(el, stateRef.current.playbackSpeed);
          if (Number.isFinite(el.duration) && el.duration > 0) {
            setAudioDurationSec(el.duration);
          }
        }}
        onTimeUpdate={(e) => {
          const el = e.currentTarget;
          const currentState = stateRef.current;
          const evaluation = evaluateLoopWrap({
            currentTimeSec: el.currentTime,
            loopBounds: currentState.loopBounds,
            loopEnabled: currentState.loopEnabled,
            loopCount: currentState.loopCount,
            preRollSec: currentState.preRollSec,
            durationSec: el.duration || effectiveDurationSec,
          });
          if (evaluation.shouldWrap && evaluation.seekTargetSec !== null) {
            el.currentTime = evaluation.seekTargetSec;
            setCurrentTimeSec(evaluation.seekTargetSec);
            setState((prev) => ({
              ...prev,
              loopCount: evaluation.nextLoopCount,
            }));
          } else {
            setCurrentTimeSec(el.currentTime);
          }
        }}
        onEnded={(e) => {
          const el = e.currentTarget;
          const currentState = stateRef.current;
          if (currentState.loopEnabled && currentState.loopBounds) {
            const target = Math.max(
              0,
              currentState.loopBounds.startSec - currentState.preRollSec
            );
            el.currentTime = target;
            setCurrentTimeSec(target);
            setState((prev) => ({ ...prev, loopCount: prev.loopCount + 1 }));
            void el.play().catch(() => setIsPlaying(false));
          } else {
            setIsPlaying(false);
          }
        }}
        onError={() => {
          if (activeAudioSrc) {
            setAudioError("Unable to load this rehearsal audio track.");
            setIsPlaying(false);
          }
        }}
      />

      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*"
        onChange={handleLocalFileChange}
        className="hidden"
        aria-label="Load local rehearsal audio file"
      />

      {/* TOP ROW: Toggle + Track selector + Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="script-vocal-practice-toggle"
            aria-pressed={state.enabled}
            onClick={handleToggleEnabled}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
              state.enabled
                ? "bg-violet-500 text-zinc-950 border-violet-400 shadow-sm"
                : "bg-zinc-900 text-zinc-200 border-white/10 hover:border-white/25"
            }`}
            title="Toggle Vocal Practice player with A-B measure looping and speed control"
          >
            <Music2 size={13} />
            <span>
              {state.enabled ? "Vocal Practice Active" : "Vocal Practice"}
            </span>
          </button>

          {!state.enabled && (
            <span className="text-[11px] font-semibold text-zinc-400">
              {tracks.length > 0
                ? `${tracks.length} musical cue${tracks.length === 1 ? "" : "s"}`
                : "No audio tracks attached"}
            </span>
          )}

          {state.enabled && tracks.length > 0 && (
            <select
              aria-label="Select vocal practice track"
              data-testid="vocal-practice-track-select"
              value={activeTrack?.id ?? ""}
              onChange={(e) => handleTrackChange(e.target.value)}
              className="rounded-xl bg-zinc-900 border border-white/15 px-2.5 py-1.5 text-[11px] font-bold text-white focus:outline-none focus:ring-1 focus:ring-violet-400 max-w-[260px]"
            >
              {tracks.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.title}
                  {track.sceneLabel ? ` (${track.sceneLabel})` : ""}
                </option>
              ))}
            </select>
          )}

          {state.enabled && localAudioName && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-500/15 border border-violet-400/30 text-[10px] font-bold text-violet-200 truncate max-w-[180px]">
              Local: {localAudioName}
            </span>
          )}
        </div>

        {state.enabled && (
          <div className="flex flex-wrap items-center gap-2">
            {musicXmlLoading && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-zinc-400">
                <Loader2 size={11} className="animate-spin text-violet-400" />
                Syncing measures…
              </span>
            )}

            {playheadPosition && (
              <span
                data-testid="vocal-practice-measure-badge"
                className="px-2 py-1 rounded-lg bg-zinc-900 border border-violet-400/30 text-[10px] font-black uppercase tracking-wider text-violet-200 tabular-nums"
              >
                {formatMeasureBeatBadge(playheadPosition)}
                {playheadPosition.activeRehearsalMark
                  ? ` · [${playheadPosition.activeRehearsalMark}]`
                  : ""}
              </span>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[10px] font-black uppercase tracking-wider text-zinc-300 hover:text-white transition-colors"
              title="Attach a local MP3, WAV, or M4A rehearsal track for vocal practice"
            >
              <Upload size={11} />
              <span>{localAudioName ? "Swap Audio" : "Load Audio"}</span>
            </button>
          </div>
        )}
      </div>

      {/* EXPANDED PLAYER BODY */}
      {state.enabled && (
        <div className="space-y-3 pt-1 border-t border-white/10">
          {/* Empty state when no tracks & no local audio */}
          {tracks.length === 0 && !activeAudioSrc ? (
            <div
              data-testid="vocal-practice-empty-state"
              className="rounded-xl border border-white/10 bg-zinc-900/70 px-3.5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300"
            >
              <span>
                No rehearsal audio tracks or musical cues are attached to this
                script yet. Load a local MP3/WAV track to practice with A-B
                looping and pitch-preserved speed control.
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-500 text-zinc-950 font-black uppercase tracking-wider text-[11px] hover:bg-violet-400 transition-colors shrink-0"
              >
                <Upload size={12} />
                Load Rehearsal Track
              </button>
            </div>
          ) : (
            <>
              {/* Audio missing note when MusicXML cue exists without audioUrl */}
              {!activeAudioSrc && activeTrack && (
                <div className="rounded-xl border border-amber-500/25 bg-amber-950/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-amber-200">
                  <span>
                    <strong>{activeTrack.title}</strong>
                    {musicXmlScore
                      ? ` (${musicXmlScore.measures.length} MusicXML measures synced)`
                      : ""}{" "}
                    has no rehearsal audio file linked yet. Attach a local
                    MP3/WAV track to enable audio playback, or use the inline
                    score player below.
                  </span>
                </div>
              )}

              {audioError && (
                <div className="rounded-xl border border-red-500/30 bg-red-950/30 px-3 py-2 flex items-center gap-2 text-[11px] text-red-200">
                  <AlertTriangle size={13} className="text-red-400 shrink-0" />
                  <span>{audioError}</span>
                </div>
              )}

              {/* TRANSPORT + SPEED ROW */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="vocal-practice-scrub-back"
                    onClick={() => handleScrubDelta(-DEFAULT_SCRUB_DELTA_SEC)}
                    disabled={effectiveDurationSec <= 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-black text-zinc-200 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                    title="Jump back 5 seconds"
                  >
                    <Rewind size={12} />
                    <span>-5s</span>
                  </button>

                  <button
                    type="button"
                    data-testid="vocal-practice-play-pause"
                    onClick={handlePlayPause}
                    disabled={!activeAudioSrc}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-colors disabled:opacity-35 disabled:cursor-not-allowed ${
                      isPlaying
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30"
                        : "bg-emerald-500 text-zinc-950 border-emerald-400 hover:bg-emerald-400"
                    }`}
                  >
                    {isPlaying ? <Pause size={12} /> : <Play size={12} />}
                    <span>{isPlaying ? "Pause" : "Play"}</span>
                  </button>

                  <button
                    type="button"
                    data-testid="vocal-practice-scrub-forward"
                    onClick={() => handleScrubDelta(DEFAULT_SCRUB_DELTA_SEC)}
                    disabled={effectiveDurationSec <= 0}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-black text-zinc-200 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                    title="Skip forward 5 seconds"
                  >
                    <span>+5s</span>
                    <FastForward size={12} />
                  </button>
                </div>

                {/* Pitch-preserved Playback Speed selector (0.5x – 1.25x) */}
                <div
                  role="group"
                  aria-label="Playback speed"
                  className="inline-flex flex-wrap items-center gap-0.5 p-0.5 rounded-xl bg-zinc-950 border border-white/10"
                >
                  <span className="px-1.5 text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    Speed
                  </span>
                  {VOCAL_PRACTICE_SPEED_PRESETS.map((preset) => {
                    const isSelected = state.playbackSpeed === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        data-testid={`vocal-practice-speed-${preset}`}
                        aria-pressed={isSelected}
                        onClick={() => handleSpeedChange(preset)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-black tabular-nums transition-colors ${
                          isSelected
                            ? "bg-violet-500 text-zinc-950"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        {formatPlaybackSpeed(preset)}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* TIMELINE SCRUB BAR WITH A-B LOOP REGION */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-bold text-zinc-400 tabular-nums">
                  <span data-testid="vocal-practice-current-time">
                    {formatPracticeTime(currentTimeSec)}
                  </span>
                  {state.loopBounds ? (
                    <span className="text-amber-300 font-black">
                      Loop: {formatPracticeTime(state.loopBounds.startSec)} –{" "}
                      {formatPracticeTime(state.loopBounds.endSec)}
                      {state.startMeasureNumber !== null &&
                      state.endMeasureNumber !== null
                        ? ` (m. ${state.startMeasureNumber}–${state.endMeasureNumber})`
                        : ""}
                    </span>
                  ) : (
                    <span>Pitch-preserved tempo</span>
                  )}
                  <span data-testid="vocal-practice-duration">
                    {formatPracticeTime(effectiveDurationSec)}
                  </span>
                </div>

                <div className="relative h-6 flex items-center">
                  {/* Track background */}
                  <div className="relative w-full h-2.5 rounded-full bg-zinc-900 border border-white/10 overflow-hidden">
                    {/* Playback progress fill */}
                    <div
                      className="absolute inset-y-0 left-0 bg-violet-500/60 transition-[width] duration-75"
                      style={{ width: `${progressPct}%` }}
                    />

                    {/* Highlighted A-B loop region */}
                    {loopStartPct !== null && loopEndPct !== null && (
                      <div
                        data-testid="vocal-practice-loop-region"
                        className={`absolute inset-y-0 border-x-2 transition-colors ${
                          state.loopEnabled
                            ? "bg-amber-400/35 border-amber-400"
                            : "bg-zinc-400/20 border-zinc-400/60"
                        }`}
                        style={{
                          left: `${loopStartPct}%`,
                          width: `${Math.max(1, loopEndPct - loopStartPct)}%`,
                        }}
                      />
                    )}

                    {/* Single A or B pin before both bounds are set */}
                    {pointAPct !== null && (
                      <div
                        className="absolute inset-y-0 w-0.5 bg-amber-400"
                        style={{ left: `${pointAPct}%` }}
                      />
                    )}
                    {pointBPct !== null && (
                      <div
                        className="absolute inset-y-0 w-0.5 bg-emerald-400"
                        style={{ left: `${pointBPct}%` }}
                      />
                    )}
                  </div>

                  {/* Interactive range scrub overlay */}
                  <input
                    type="range"
                    aria-label="Vocal practice timeline scrub"
                    data-testid="vocal-practice-scrub-slider"
                    min={0}
                    max={effectiveDurationSec > 0 ? effectiveDurationSec : 1}
                    step={0.05}
                    value={Math.min(
                      currentTimeSec,
                      effectiveDurationSec > 0 ? effectiveDurationSec : 1
                    )}
                    disabled={effectiveDurationSec <= 0}
                    onChange={(e) => seekTo(Number(e.target.value))}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* A-B LOOP CONTROLS ROW */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="vocal-practice-set-a"
                    onClick={handleSetPointA}
                    disabled={effectiveDurationSec <= 0}
                    className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-500/30 text-[11px] font-black text-amber-300 disabled:opacity-35 disabled:cursor-not-allowed transition-colors tabular-nums"
                  >
                    Set A
                    {state.pointASec !== null
                      ? ` (${formatPracticeTime(state.pointASec)})`
                      : ""}
                  </button>

                  <button
                    type="button"
                    data-testid="vocal-practice-set-b"
                    onClick={handleSetPointB}
                    disabled={effectiveDurationSec <= 0}
                    className="px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-emerald-500/30 text-[11px] font-black text-emerald-300 disabled:opacity-35 disabled:cursor-not-allowed transition-colors tabular-nums"
                  >
                    Set B
                    {state.pointBSec !== null
                      ? ` (${formatPracticeTime(state.pointBSec)})`
                      : ""}
                  </button>

                  <button
                    type="button"
                    data-testid="vocal-practice-loop-toggle"
                    aria-pressed={state.loopEnabled}
                    onClick={handleToggleLoop}
                    disabled={!state.loopBounds}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-colors disabled:opacity-35 disabled:cursor-not-allowed tabular-nums ${
                      state.loopEnabled
                        ? "bg-amber-500 text-zinc-950 border-amber-400"
                        : "bg-zinc-900 text-zinc-300 border-white/10 hover:text-white"
                    }`}
                  >
                    <Repeat size={12} />
                    <span>
                      {state.loopEnabled ? "Loop On" : "Loop Off"}
                      {state.loopBounds ? ` · ${state.loopCount}×` : ""}
                    </span>
                  </button>

                  <button
                    type="button"
                    data-testid="vocal-practice-clear-loop"
                    onClick={handleClearLoop}
                    disabled={
                      state.pointASec === null &&
                      state.pointBSec === null &&
                      !state.loopBounds
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[11px] font-bold text-zinc-300 hover:text-white disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                  >
                    <RotateCcw size={11} />
                    <span>Clear Loop</span>
                  </button>
                </div>

                {/* Pre-roll lead-in selector */}
                <div className="inline-flex items-center gap-1 p-0.5 rounded-xl bg-zinc-950 border border-white/10">
                  <span className="px-1.5 text-[10px] font-black uppercase tracking-wider text-zinc-400">
                    Lead-in
                  </span>
                  {PRE_ROLL_PRESETS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => handlePreRollChange(sec)}
                      aria-pressed={state.preRollSec === sec}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black tabular-nums transition-colors ${
                        state.preRollSec === sec
                          ? "bg-violet-500 text-zinc-950"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              {/* MEASURE-BASED A-B JUMP INPUTS (when MusicXML sync data is present) */}
              {musicXmlScore && musicXmlScore.measures.length > 0 && (
                <div
                  data-testid="vocal-practice-measure-loop-controls"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-900/80 border border-violet-500/20 px-3 py-2"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-violet-300">
                      Measure A-B Loop
                    </span>

                    <label className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-300">
                      <span>m.</span>
                      <input
                        type="number"
                        data-testid="vocal-practice-measure-a-input"
                        aria-label="Loop start measure"
                        min={firstMeasureNumber}
                        max={lastMeasureNumber}
                        value={measureAInput}
                        onChange={(e) => setMeasureAInput(e.target.value)}
                        className="w-16 rounded-lg bg-zinc-950 border border-white/15 px-2 py-1 text-xs font-bold text-white tabular-nums focus:outline-none focus:ring-1 focus:ring-violet-400"
                      />
                    </label>

                    <span className="text-xs text-zinc-500">to</span>

                    <label className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-300">
                      <span>m.</span>
                      <input
                        type="number"
                        data-testid="vocal-practice-measure-b-input"
                        aria-label="Loop end measure"
                        min={firstMeasureNumber}
                        max={lastMeasureNumber}
                        value={measureBInput}
                        onChange={(e) => setMeasureBInput(e.target.value)}
                        className="w-16 rounded-lg bg-zinc-950 border border-white/15 px-2 py-1 text-xs font-bold text-white tabular-nums focus:outline-none focus:ring-1 focus:ring-violet-400"
                      />
                    </label>

                    <button
                      type="button"
                      data-testid="vocal-practice-apply-measure-loop"
                      onClick={handleApplyMeasureLoop}
                      className="px-2.5 py-1 rounded-lg bg-violet-500 hover:bg-violet-400 text-zinc-950 text-[10px] font-black uppercase tracking-wider transition-colors"
                    >
                      Loop Measures
                    </button>
                  </div>

                  {musicXmlScore.rehearsalMarks.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-[10px] font-bold text-zinc-400 mr-0.5">
                        Marks:
                      </span>
                      {musicXmlScore.rehearsalMarks.slice(0, 6).map((mark) => (
                        <button
                          key={`${mark.label}-${mark.measureIndex}`}
                          type="button"
                          onClick={() => {
                            hapticLight();
                            seekTo(mark.startSec);
                          }}
                          className="px-2 py-0.5 rounded-md bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-[10px] font-black text-violet-200 transition-colors"
                          title={`Jump to rehearsal mark ${mark.label} (m. ${mark.measureNumber})`}
                        >
                          {mark.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
