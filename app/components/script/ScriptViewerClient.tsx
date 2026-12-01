"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  BookOpen,
  Eye,
  EyeOff,
  ExternalLink,
  Music,
  Sparkles,
  UserCheck,
  Users,
  FileText,
  Lock,
} from "lucide-react";
import type {
  CharacterCastAttributionMap,
  ScriptElement,
  ShowScriptDocument,
} from "@/src/types/script";
import { buildShowSlug, getMyLinesEntries } from "@/app/lib/script-helpers";
import { hapticLight } from "@/app/lib/haptics";
import CastAttributionPopover from "./CastAttributionPopover";
import MusicCuePlayer from "./MusicCuePlayer";
import ScriptLineStepper from "./ScriptLineStepper";
import { useScriptSpeech } from "./useScriptSpeech";
import {
  buildScriptCharacterNameMap,
  coerceActiveTimelineIndex,
  findNextEligibleTimelineIndex,
  findPreviousEligibleTimelineIndex,
  flattenScriptTimeline,
  getScriptElementSpeechText,
  isFrontMatterElement,
  isTimelineEntryEligible,
  resolveScriptElementVisibility,
  type CharacterVisibilityMode,
  type FrontMatterVisibilityMode,
} from "@/app/lib/script-rehearsal";

interface ScriptViewerClientProps {
  showSlug?: string;
  productionId: number | null;
  productionTitle: string;
  script: ShowScriptDocument | null;
  fallbackDriveUrl: string;
  attributionMap: CharacterCastAttributionMap;
  assignedCharacterIds: string[];
  isStaff: boolean;
}

type ViewMode = "full" | "my_lines";

function getTimelineEntryKey(sceneId: string, elementId: string): string {
  return `${sceneId}:${elementId}`;
}

export default function ScriptViewerClient({
  showSlug,
  productionId,
  productionTitle,
  script,
  fallbackDriveUrl,
  attributionMap,
  assignedCharacterIds,
  isStaff,
}: ScriptViewerClientProps) {
  const resolvedShowSlug =
    showSlug || buildShowSlug({ id: productionId, title: productionTitle });
  const [viewMode, setViewMode] = useState<ViewMode>("full");
  const [activeSceneId, setActiveSceneId] = useState<string>("all");
  const [activeTimelineIndex, setActiveTimelineIndex] = useState(0);
  const [followPlayback, setFollowPlayback] = useState(true);
  const [autoAdvance, setAutoAdvance] = useState(false);
  const [skipSelectedCharacter, setSkipSelectedCharacter] = useState(false);
  const [characterVisibilityMode, setCharacterVisibilityMode] =
    useState<CharacterVisibilityMode>("read_all");
  const [frontMatterVisibilityMode, setFrontMatterVisibilityMode] =
    useState<FrontMatterVisibilityMode>("dim");
  const blockRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const {
    supported: speechSupported,
    speaking: speechSpeaking,
    speak: speakLine,
    cancel: cancelSpeech,
  } = useScriptSpeech();

  // Default character for "My Lines": auto-select logged-in Cast member's assigned role,
  // falling back to the first character in the script.
  const defaultCharacterId = useMemo(() => {
    if (assignedCharacterIds.length > 0) return assignedCharacterIds[0];
    return script?.characters?.[0]?.id || "";
  }, [assignedCharacterIds, script]);

  const [selectedCharacterId, setSelectedCharacterId] = useState<string>(defaultCharacterId);
  const [memorizeMode, setMemorizeMode] = useState<boolean>(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  const characterById = useMemo(() => {
    const map = new Map<string, { id: string; scriptName: string; badgeColor: string }>();
    for (const c of script?.characters || []) {
      map.set(c.id, c);
    }
    return map;
  }, [script]);

  const characterNameById = useMemo(
    () => buildScriptCharacterNameMap(script?.characters || []),
    [script]
  );

  const rehearsalCharacters = useMemo(
    () =>
      (script?.characters || []).map((character) => ({
        id: character.id,
        label: character.scriptName,
      })),
    [script]
  );

  const visibleScenes = useMemo(() => {
    if (!script) return [];
    if (activeSceneId === "all") return script.scenes;
    return script.scenes.filter((s) => s.id === activeSceneId);
  }, [script, activeSceneId]);

  const rehearsalTimeline = useMemo(
    () => flattenScriptTimeline(visibleScenes),
    [visibleScenes]
  );

  const timelineIndexByKey = useMemo(() => {
    const result = new Map<string, number>();
    for (const entry of rehearsalTimeline) {
      result.set(
        getTimelineEntryKey(entry.sceneId, entry.element.id),
        entry.timelineIndex
      );
    }
    return result;
  }, [rehearsalTimeline]);

  const safeActiveTimelineIndex =
    rehearsalTimeline.length > 0
      ? Math.max(0, Math.min(activeTimelineIndex, rehearsalTimeline.length - 1))
      : -1;

  const activeTimelineEntry =
    safeActiveTimelineIndex >= 0
      ? rehearsalTimeline[safeActiveTimelineIndex] ?? null
      : null;

  const rehearsalEligibilityOptions = useMemo(
    () => ({
      selectedCharacterId,
      skipSelectedCharacter,
      characterVisibilityMode,
      frontMatterVisibilityMode,
    }),
    [
      selectedCharacterId,
      skipSelectedCharacter,
      characterVisibilityMode,
      frontMatterVisibilityMode,
    ]
  );

  const previousTimelineIndex =
    safeActiveTimelineIndex >= 0
      ? findPreviousEligibleTimelineIndex(
          rehearsalTimeline,
          safeActiveTimelineIndex,
          rehearsalEligibilityOptions
        )
      : null;

  const nextTimelineIndex =
    safeActiveTimelineIndex >= 0
      ? findNextEligibleTimelineIndex(
          rehearsalTimeline,
          safeActiveTimelineIndex,
          rehearsalEligibilityOptions
        )
      : null;

  const activeTimelineKey = activeTimelineEntry
    ? getTimelineEntryKey(
        activeTimelineEntry.sceneId,
        activeTimelineEntry.element.id
      )
    : null;

  useEffect(() => {
    if (!followPlayback || !activeTimelineKey) return;

    blockRefs.current.get(activeTimelineKey)?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [activeTimelineKey, followPlayback]);

  const registerBlockRef = useCallback(
    (key: string, node: HTMLDivElement | null) => {
      if (node) {
        blockRefs.current.set(key, node);
      } else {
        blockRefs.current.delete(key);
      }
    },
    []
  );

  const selectTimelineIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= rehearsalTimeline.length) return;
      cancelSpeech();
      hapticLight();
      setActiveTimelineIndex(index);
    },
    [cancelSpeech, rehearsalTimeline.length]
  );

  const handlePreviousLine = useCallback(() => {
    if (previousTimelineIndex === null) return;
    selectTimelineIndex(previousTimelineIndex);
  }, [previousTimelineIndex, selectTimelineIndex]);

  const handleNextLine = useCallback(() => {
    if (nextTimelineIndex === null) return;
    selectTimelineIndex(nextTimelineIndex);
  }, [nextTimelineIndex, selectTimelineIndex]);

  const handleSceneFilterChange = useCallback(
    (sceneId: string) => {
      cancelSpeech();
      hapticLight();
      setActiveSceneId(sceneId);
      setActiveTimelineIndex(0);
    },
    [cancelSpeech]
  );

  const handleSelectedCharacterChange = useCallback(
    (characterId: string) => {
      cancelSpeech();
      hapticLight();

      const nextOptions = {
        ...rehearsalEligibilityOptions,
        selectedCharacterId: characterId,
      };
      const nextIndex = coerceActiveTimelineIndex(
        rehearsalTimeline,
        safeActiveTimelineIndex,
        nextOptions
      );

      setSelectedCharacterId(characterId);
      setRevealedIds({});
      if (nextIndex !== null) {
        setActiveTimelineIndex(nextIndex);
      }
    },
    [
      cancelSpeech,
      rehearsalEligibilityOptions,
      rehearsalTimeline,
      safeActiveTimelineIndex,
    ]
  );

  const handleCharacterVisibilityModeChange = useCallback(
    (mode: CharacterVisibilityMode) => {
      cancelSpeech();

      const nextOptions = {
        ...rehearsalEligibilityOptions,
        characterVisibilityMode: mode,
      };
      const nextIndex = coerceActiveTimelineIndex(
        rehearsalTimeline,
        safeActiveTimelineIndex,
        nextOptions
      );

      setCharacterVisibilityMode(mode);
      if (nextIndex !== null) {
        setActiveTimelineIndex(nextIndex);
      }
    },
    [
      cancelSpeech,
      rehearsalEligibilityOptions,
      rehearsalTimeline,
      safeActiveTimelineIndex,
    ]
  );

  const handleFrontMatterVisibilityModeChange = useCallback(
    (mode: FrontMatterVisibilityMode) => {
      cancelSpeech();

      const nextOptions = {
        ...rehearsalEligibilityOptions,
        frontMatterVisibilityMode: mode,
      };
      const nextIndex = coerceActiveTimelineIndex(
        rehearsalTimeline,
        safeActiveTimelineIndex,
        nextOptions
      );

      setFrontMatterVisibilityMode(mode);
      if (nextIndex !== null) {
        setActiveTimelineIndex(nextIndex);
      }
    },
    [
      cancelSpeech,
      rehearsalEligibilityOptions,
      rehearsalTimeline,
      safeActiveTimelineIndex,
    ]
  );

  const handleSkipSelectedCharacterChange = useCallback(
    (enabled: boolean) => {
      cancelSpeech();

      const nextOptions = {
        ...rehearsalEligibilityOptions,
        skipSelectedCharacter: enabled,
      };
      const nextIndex = coerceActiveTimelineIndex(
        rehearsalTimeline,
        safeActiveTimelineIndex,
        nextOptions
      );

      setSkipSelectedCharacter(enabled);
      if (nextIndex !== null) {
        setActiveTimelineIndex(nextIndex);
      }
    },
    [
      cancelSpeech,
      rehearsalEligibilityOptions,
      rehearsalTimeline,
      safeActiveTimelineIndex,
    ]
  );

  const handleReadLine = useCallback(() => {
    if (safeActiveTimelineIndex < 0) return;

    let readIndex = safeActiveTimelineIndex;
    let entry = rehearsalTimeline[readIndex];

    if (!entry) return;

    if (!isTimelineEntryEligible(entry, rehearsalEligibilityOptions)) {
      const nextEligibleIndex = findNextEligibleTimelineIndex(
        rehearsalTimeline,
        readIndex,
        rehearsalEligibilityOptions
      );

      if (nextEligibleIndex === null) return;

      readIndex = nextEligibleIndex;
      entry = rehearsalTimeline[readIndex];
      setActiveTimelineIndex(readIndex);
    }

    const speechText = getScriptElementSpeechText(
      entry.element,
      characterNameById
    );

    if (!speechText) return;

    hapticLight();

    speakLine(speechText, {
      onEnd: () => {
        if (!autoAdvance) return;

        const nextEligibleIndex = findNextEligibleTimelineIndex(
          rehearsalTimeline,
          readIndex,
          rehearsalEligibilityOptions
        );

        if (nextEligibleIndex !== null) {
          setActiveTimelineIndex(nextEligibleIndex);
        }
      },
    });
  }, [
    autoAdvance,
    characterNameById,
    rehearsalEligibilityOptions,
    rehearsalTimeline,
    safeActiveTimelineIndex,
    speakLine,
  ]);

  const myLines = useMemo(() => {
    if (!script || !selectedCharacterId) return [];
    return getMyLinesEntries(visibleScenes, selectedCharacterId);
  }, [script, visibleScenes, selectedCharacterId]);

  const selectedCharacter = selectedCharacterId
    ? characterById.get(selectedCharacterId) || null
    : null;

  const isPendingLicense = !script || script.licenseStatus === "pending";
  const resolvedDriveUrl = (script?.fallbackDriveUrl || fallbackDriveUrl || "").trim();

  const toggleViewMode = (mode: ViewMode) => {
    cancelSpeech();
    hapticLight();
    setViewMode(mode);
  };

  const toggleLineReveal = (elementId: string) => {
    hapticLight();
    setRevealedIds((prev) => ({
      ...prev,
      [elementId]: !prev[elementId],
    }));
  };

  const toggleMemorizeAll = () => {
    hapticLight();
    setMemorizeMode((prev) => {
      const next = !prev;
      setRevealedIds({});
      return next;
    });
  };

  const renderCharacterBadges = (characterIds: string[]) => (
    <div className="flex flex-wrap items-center gap-1.5">
      {characterIds.map((cid) => {
        const char = characterById.get(cid);
        const color = char?.badgeColor || "#71717a";
        const label = char?.scriptName || cid.replace(/-/g, " ").toUpperCase();
        return (
          <span
            key={cid}
            className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border border-white/10 bg-zinc-950/80 text-white"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: color }}
            />
            {label}
          </span>
        );
      })}
    </div>
  );

  const renderCueBlock = (cue: ScriptElement) => {
    const cueChars = cue.characterIds || [];
    if (cue.type === "musical_cue") {
      return (
        <div className="flex items-start gap-2 text-xs text-amber-200/90">
          <Music size={13} className="text-amber-400 shrink-0 mt-0.5" />
          <span className="font-bold uppercase tracking-wide">{cue.text}</span>
        </div>
      );
    }
    if (cue.type === "stage_direction" || cue.type === "transition") {
      return (
        <p className="text-xs italic text-zinc-300 leading-relaxed">
          {cue.text}
        </p>
      );
    }
    const content = (
      <div className="space-y-1">
        {cueChars.length > 0 && renderCharacterBadges(cueChars)}
        {cue.parenthetical && (
          <p className="text-[11px] italic text-zinc-400">({cue.parenthetical})</p>
        )}
        <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
          {cue.text}
        </p>
      </div>
    );

    if (cueChars.length > 0) {
      return (
        <CastAttributionPopover
          characterIds={cueChars}
          attributionMap={attributionMap}
        >
          {content}
        </CastAttributionPopover>
      );
    }
    return content;
  };

  // Pending license / missing script fallback state
  if (isPendingLicense) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-[calc(env(safe-area-inset-bottom)+5.5rem)]">
        <div className="max-w-3xl mx-auto space-y-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-bold text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft size={14} /> Back to Show Hub
          </Link>

          <div className="bg-zinc-900 border border-white/10 rounded-3xl p-8 text-center space-y-4 shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center">
              <Lock size={24} className="text-amber-400" />
            </div>
            <div className="space-y-1.5">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">
                Script Licensing Pending
              </p>
              <h1 className="text-2xl font-black tracking-tight text-white">
                {productionTitle}
              </h1>
              <p className="text-sm text-zinc-400 max-w-md mx-auto">
                The interactive script for this production is not yet published in Open Backstage.
              </p>
            </div>

            {resolvedDriveUrl ? (
              <div className="pt-2">
                <a
                  href={resolvedDriveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-black uppercase tracking-widest transition-colors shadow-lg"
                >
                  <ExternalLink size={14} /> Open Production Script Folder
                </a>
              </div>
            ) : (
              <p className="text-xs text-zinc-500">
                {isStaff
                  ? "Upload or link a licensed script JSON or Google Drive folder to enable this viewer."
                  : "Check back soon once your production team publishes the rehearsal script."}
              </p>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-white p-4 sm:p-6 pb-[calc(env(safe-area-inset-bottom)+5.5rem)]">
      <div className="max-w-4xl mx-auto space-y-5">
        {/* TOP HEADER */}
        <header className="bg-zinc-900/90 border border-white/10 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-bold text-zinc-400">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 hover:text-white transition-colors"
              >
                <ArrowLeft size={14} /> Show Hub
              </Link>
              {productionId && (
                <>
                  <span className="text-zinc-700">•</span>
                  <Link
                    href={`/production/${productionId}/cast`}
                    className="hover:text-white transition-colors"
                  >
                    Cast
                  </Link>
                  <span className="text-zinc-700">•</span>
                  <Link
                    href={`/production/${productionId}/team`}
                    className="hover:text-white transition-colors"
                  >
                    Team
                  </Link>
                </>
              )}
            </div>

            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[10px] font-black uppercase tracking-widest">
              <BookOpen size={11} />
              {script.licenseStatus === "public_domain" ? "Public Domain" : "Licensed Script"}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1 min-w-0">
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
                {script.showTitle || productionTitle}
              </h1>
              <p className="text-xs text-zinc-400">
                Hover or tap any character name or dialogue line to inspect assigned cast members.
              </p>
            </div>

            {/* VIEW MODE TOGGLE */}
            <div
              role="tablist"
              aria-label="Script view mode"
              className="inline-flex p-1 rounded-2xl bg-zinc-950 border border-white/10 shrink-0 self-start sm:self-auto"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "full"}
                onClick={() => toggleViewMode("full")}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                  viewMode === "full"
                    ? "bg-blue-600 text-white shadow-lg"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <FileText size={13} /> Full Script
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "my_lines"}
                onClick={() => toggleViewMode("my_lines")}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                  viewMode === "my_lines"
                    ? "bg-amber-500 text-zinc-950 shadow-lg"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                <Sparkles size={13} /> My Lines
              </button>
            </div>
          </div>

          {/* SCENE FILTER PILLS */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 custom-scrollbar">
            <button
              type="button"
              onClick={() => handleSceneFilterChange("all")}
              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors border ${
                activeSceneId === "all"
                  ? "bg-white text-zinc-950 border-white"
                  : "bg-zinc-950/70 text-zinc-400 border-white/10 hover:text-white"
              }`}
            >
              All Scenes ({script.scenes.length})
            </button>
            {script.scenes.map((scene) => (
              <button
                key={scene.id}
                type="button"
                onClick={() => handleSceneFilterChange(scene.id)}
                className={`px-3 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap transition-colors border ${
                  activeSceneId === scene.id
                    ? "bg-blue-600 text-white border-blue-500"
                    : "bg-zinc-950/70 text-zinc-400 border-white/10 hover:text-white"
                }`}
              >
                Act {scene.act}, Sc {scene.sceneNumber}: {scene.title}
              </button>
            ))}
          </div>

          {viewMode === "full" && (
            <ScriptLineStepper
              activePosition={
                safeActiveTimelineIndex >= 0
                  ? safeActiveTimelineIndex + 1
                  : 0
              }
              total={rehearsalTimeline.length}
              canPrevious={previousTimelineIndex !== null}
              canNext={nextTimelineIndex !== null}
              followPlayback={followPlayback}
              autoAdvance={autoAdvance}
              skipSelectedCharacter={skipSelectedCharacter}
              speechSupported={speechSupported}
              speechSpeaking={speechSpeaking}
              canRead={Boolean(activeTimelineEntry)}
              characters={rehearsalCharacters}
              selectedCharacterId={selectedCharacterId}
              characterVisibilityMode={characterVisibilityMode}
              frontMatterVisibilityMode={frontMatterVisibilityMode}
              onPrevious={handlePreviousLine}
              onNext={handleNextLine}
              onRead={handleReadLine}
              onStop={cancelSpeech}
              onCharacterChange={handleSelectedCharacterChange}
              onCharacterVisibilityModeChange={
                handleCharacterVisibilityModeChange
              }
              onFrontMatterVisibilityModeChange={
                handleFrontMatterVisibilityModeChange
              }
              onFollowPlaybackChange={setFollowPlayback}
              onAutoAdvanceChange={setAutoAdvance}
              onSkipSelectedCharacterChange={
                handleSkipSelectedCharacterChange
              }
            />
          )}
        </header>

        {/* MY LINES CONTROLS */}
        {viewMode === "my_lines" && (
          <section className="bg-zinc-900 border border-amber-500/25 rounded-3xl p-4 sm:p-5 space-y-4 shadow-xl">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <UserCheck size={16} className="text-amber-400" />
                <h2 className="text-xs font-black uppercase tracking-widest text-amber-300">
                  Rehearsal Mode — Pick Your Character
                </h2>
              </div>

              <button
                type="button"
                onClick={toggleMemorizeAll}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${
                  memorizeMode
                    ? "bg-amber-500 text-zinc-950 border-amber-400"
                    : "bg-zinc-950 text-zinc-200 border-white/10 hover:border-white/25"
                }`}
              >
                {memorizeMode ? <Eye size={13} /> : <EyeOff size={13} />}
                {memorizeMode ? "Show All Lines" : "Hide My Lines (Memorize)"}
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              {script.characters.map((char) => {
                const isSelected = char.id === selectedCharacterId;
                const isMyAssigned = assignedCharacterIds.includes(char.id);
                return (
                  <button
                    key={char.id}
                    type="button"
                    onClick={() => {
                      handleSelectedCharacterChange(char.id);
                    }}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all border ${
                      isSelected
                        ? "bg-white text-zinc-950 border-white shadow-md"
                        : "bg-zinc-950/80 text-zinc-300 border-white/10 hover:border-white/25"
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: char.badgeColor }}
                    />
                    <span>{char.scriptName}</span>
                    {isMyAssigned && (
                      <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 text-[9px] font-black uppercase">
                        You
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* VIEW 1: FULL SCRIPT */}
        {viewMode === "full" && (
          <div className="space-y-6">
            {visibleScenes.map((scene) => {
              let lastPage: number | undefined;
              return (
                <section
                  key={scene.id}
                  className="bg-zinc-900/75 border border-white/10 rounded-3xl overflow-hidden shadow-xl"
                >
                  {/* SCENE HEADER */}
                  <div className="p-5 sm:p-6 bg-zinc-900 border-b border-white/10 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-400">
                        Act {scene.act} • Scene {scene.sceneNumber}
                      </span>
                      {scene.castCharacterIds && scene.castCharacterIds.length > 0 && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-zinc-400">
                          <Users size={11} /> {scene.castCharacterIds.length} Characters
                        </span>
                      )}
                    </div>
                    <h2 className="text-xl font-black tracking-tight text-white">
                      {scene.title}
                    </h2>
                    {scene.setting && (
                      <p className="text-xs italic text-zinc-400">{scene.setting}</p>
                    )}
                  </div>

                  {/* SCENE ELEMENTS */}
                  <div className="p-5 sm:p-6 space-y-4">
                    {scene.elements.map((el) => {
                      const showPageMarker =
                        el.pageNumber !== undefined && el.pageNumber !== lastPage;
                      if (el.pageNumber !== undefined) {
                        lastPage = el.pageNumber;
                      }

                      const timelineKey = getTimelineEntryKey(
                        scene.id,
                        el.id
                      );
                      const elementTimelineIndex =
                        timelineIndexByKey.get(timelineKey) ?? -1;
                      const isActiveBlock =
                        elementTimelineIndex === safeActiveTimelineIndex;
                      const elementVisibility =
                        resolveScriptElementVisibility(
                          el,
                          selectedCharacterId,
                          characterVisibilityMode,
                          frontMatterVisibilityMode
                        );
                      const isFrontMatterBlock = isFrontMatterElement(el);
                      const canSelectBlock =
                        elementVisibility !== "hidden";

                      if (
                        isFrontMatterBlock &&
                        elementVisibility === "hidden"
                      ) {
                        return null;
                      }

                      return (
                        <div
                          key={el.id}
                          ref={(node) => registerBlockRef(timelineKey, node)}
                          data-testid={`script-block-${el.id}`}
                          data-selected={isActiveBlock ? "true" : "false"}
                          data-visibility={elementVisibility}
                          aria-current={isActiveBlock ? "true" : undefined}
                          tabIndex={canSelectBlock ? 0 : -1}
                          onClick={() => {
                            if (
                              canSelectBlock &&
                              elementTimelineIndex >= 0
                            ) {
                              selectTimelineIndex(elementTimelineIndex);
                            }
                          }}
                          onKeyDown={(event) => {
                            if (event.target !== event.currentTarget) return;
                            if (
                              canSelectBlock &&
                              (event.key === "Enter" ||
                                event.key === " ")
                            ) {
                              event.preventDefault();
                              if (elementTimelineIndex >= 0) {
                                selectTimelineIndex(elementTimelineIndex);
                              }
                            }
                          }}
                          className={`space-y-3 rounded-2xl scroll-mt-40 outline-none transition-[box-shadow,opacity] ${
                            elementVisibility === "dim"
                              ? "opacity-45"
                              : ""
                          } ${
                            isActiveBlock
                              ? "ring-2 ring-blue-400/80 ring-offset-2 ring-offset-zinc-900"
                              : canSelectBlock
                              ? "focus-visible:ring-2 focus-visible:ring-blue-500/50"
                              : ""
                          }`}
                        >
                          {showPageMarker && (
                            <div className="flex items-center gap-3 pt-1">
                              <div className="h-px flex-1 bg-white/10" />
                              <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500 px-2 py-0.5 rounded-full bg-zinc-950 border border-white/10">
                                Page {el.pageNumber}
                              </span>
                              <div className="h-px flex-1 bg-white/10" />
                            </div>
                          )}

                          {el.type === "musical_cue" && (
                            <div>
                              <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-200">
                                <Music size={15} className="text-amber-400 shrink-0" />
                                <span className="text-xs font-black italic uppercase tracking-wider">
                                  {el.text}
                                </span>
                              </div>
                              {el.musicAttachment && (
                                <MusicCuePlayer
                                  showSlug={resolvedShowSlug}
                                  attachment={el.musicAttachment}
                                />
                              )}
                            </div>
                          )}

                          {el.type === "song" && (
                            <div className="rounded-2xl border border-purple-500/30 bg-purple-950/30 px-4 py-3 text-center">
                              <p className="text-sm font-black uppercase tracking-[0.16em] text-purple-200">
                                <span
                                  aria-hidden="true"
                                  className="mr-1.5 text-purple-400"
                                >
                                  ♪
                                </span>
                                {el.text}
                              </p>
                            </div>
                          )}

                          {(el.type === "cue" ||
                            el.type === "vamp" ||
                            el.type === "underscore") && (
                            <div className="flex items-start gap-2 rounded-2xl border border-cyan-500/20 bg-cyan-950/20 px-4 py-2.5">
                              <Music
                                size={13}
                                className="mt-0.5 shrink-0 text-cyan-400"
                              />
                              <div className="space-y-0.5">
                                <p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">
                                  {el.type === "vamp"
                                    ? "Vamp"
                                    : el.type === "underscore"
                                    ? "Underscore"
                                    : "Cue"}
                                </p>
                                <p className="text-xs italic leading-relaxed text-cyan-100/90">
                                  {el.text}
                                </p>
                              </div>
                            </div>
                          )}

                          {el.type === "stage_direction" && (
                            <div className="pl-4 border-l-2 border-zinc-700 py-1">
                              <p className="text-xs sm:text-sm italic text-zinc-400 leading-relaxed">
                                {el.text}
                              </p>
                            </div>
                          )}

                          {el.type === "transition" && (
                            <div className="text-right">
                              <span className="text-xs font-black uppercase tracking-widest text-zinc-400">
                                {el.text}
                              </span>
                            </div>
                          )}

                          {(el.type === "dialogue" || el.type === "lyric") && (
                            <CastAttributionPopover
                              characterIds={el.characterIds || []}
                              attributionMap={attributionMap}
                            >
                              <div
                                data-testid={`script-line-${el.id}`}
                                className={`rounded-2xl p-4 border transition-colors ${
                                  el.type === "lyric"
                                    ? "bg-indigo-950/35 border-indigo-500/25 hover:border-indigo-400/50"
                                    : "bg-zinc-950/60 border-white/5 hover:border-white/20"
                                }`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                                  {renderCharacterBadges(el.characterIds || [])}
                                  {el.type === "lyric" && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-indigo-300">
                                      <Music size={11} /> Lyric
                                    </span>
                                  )}
                                </div>
                                {el.parenthetical &&
                                  elementVisibility !== "hidden" && (
                                    <p className="text-xs italic text-zinc-400 mb-1">
                                      ({el.parenthetical})
                                    </p>
                                  )}

                                {elementVisibility === "hidden" ? (
                                  <div
                                    data-testid={`script-hidden-line-${el.id}`}
                                    className="flex items-center gap-2 rounded-xl border border-dashed border-amber-500/35 bg-amber-500/5 px-3 py-3 text-amber-200"
                                  >
                                    <EyeOff
                                      size={14}
                                      className="shrink-0 text-amber-400"
                                    />
                                    <p className="text-xs font-bold uppercase tracking-wider">
                                      Line hidden for{" "}
                                      {selectedCharacter?.scriptName ||
                                        "selected character"}
                                    </p>
                                  </div>
                                ) : (
                                  <p
                                    className={`text-sm sm:text-base leading-relaxed ${
                                      el.type === "lyric"
                                        ? "italic text-indigo-100"
                                        : "text-zinc-100"
                                    }`}
                                  >
                                    {el.type === "lyric" &&
                                      !/^[♪♫]/.test(el.text.trim()) && (
                                        <span
                                          aria-hidden="true"
                                          className="mr-1 text-indigo-300"
                                        >
                                          ♪
                                        </span>
                                      )}
                                    {el.text}
                                  </p>
                                )}
                              </div>
                            </CastAttributionPopover>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        {/* VIEW 2: MY LINES */}
        {viewMode === "my_lines" && (
          <div className="space-y-4">
            {myLines.length === 0 ? (
              <div className="bg-zinc-900/70 border border-dashed border-zinc-800 rounded-3xl p-10 text-center space-y-2">
                <p className="text-sm font-bold text-zinc-300">
                  No spoken or sung lines for{" "}
                  <span className="text-white">
                    {selectedCharacter?.scriptName || "this character"}
                  </span>{" "}
                  in the selected scene filter.
                </p>
                <p className="text-xs text-zinc-500">
                  Switch to All Scenes or select another character above.
                </p>
              </div>
            ) : (
              myLines.map((entry) => {
                const isHidden = memorizeMode && !revealedIds[entry.element.id];
                const charIds = entry.element.characterIds || [];
                const accentColor = selectedCharacter?.badgeColor || "#eab308";

                return (
                  <article
                    key={entry.element.id}
                    data-testid={`my-line-card-${entry.element.id}`}
                    className="bg-zinc-900 border border-white/10 rounded-3xl overflow-hidden shadow-xl"
                  >
                    {/* CARD HEADER */}
                    <div className="px-4 sm:px-5 py-2.5 bg-zinc-950/80 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[10px] font-black uppercase tracking-widest text-zinc-400">
                        Act {entry.act}, Sc {entry.sceneNumber} — {entry.sceneTitle}
                      </span>
                      {entry.element.pageNumber !== undefined && (
                        <span className="text-[10px] font-bold text-zinc-500">
                          Page {entry.element.pageNumber}
                        </span>
                      )}
                    </div>

                    {/* CUE LINE (elements[i - 1]) */}
                    <div className="px-4 sm:px-5 py-3.5 bg-amber-500/8 border-b border-amber-500/20 space-y-1.5">
                      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-amber-400">
                        Cue Line
                      </p>
                      {entry.cueElement ? (
                        renderCueBlock(entry.cueElement)
                      ) : (
                        <p className="text-xs italic text-zinc-500">
                          Top of scene — you have the opening line.
                        </p>
                      )}
                    </div>

                    {/* MY LINE */}
                    <div
                      className="p-4 sm:p-5 space-y-3"
                      style={{
                        borderLeft: `4px solid ${accentColor}`,
                      }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <CastAttributionPopover
                          characterIds={charIds}
                          attributionMap={attributionMap}
                        >
                          {renderCharacterBadges(charIds)}
                        </CastAttributionPopover>

                        <button
                          type="button"
                          data-stop-popover="true"
                          onClick={() => {
                            if (!memorizeMode) {
                              hapticLight();
                              setMemorizeMode(true);
                              setRevealedIds({});
                              return;
                            }
                            toggleLineReveal(entry.element.id);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-[11px] font-bold text-zinc-300 hover:text-white transition-colors"
                        >
                          {isHidden ? <Eye size={12} /> : <EyeOff size={12} />}
                          {isHidden ? "Tap to Reveal" : "Hide Line"}
                        </button>
                      </div>

                      {entry.element.parenthetical && (
                        <p className="text-xs italic text-zinc-400">
                          ({entry.element.parenthetical})
                        </p>
                      )}

                      {isHidden ? (
                        <button
                          type="button"
                          onClick={() => toggleLineReveal(entry.element.id)}
                          className="w-full text-left rounded-2xl bg-zinc-950/90 border border-dashed border-amber-500/35 px-4 py-4 hover:bg-zinc-950 transition-colors"
                        >
                          <p className="text-xs font-black uppercase tracking-widest text-amber-400 mb-1">
                            Line Hidden — Tap to Reveal
                          </p>
                          <p
                            aria-hidden="true"
                            className="text-sm text-zinc-600 blur-sm select-none"
                          >
                            {entry.element.text}
                          </p>
                        </button>
                      ) : (
                        <CastAttributionPopover
                          characterIds={charIds}
                          attributionMap={attributionMap}
                        >
                          <p className="text-base sm:text-lg font-medium text-white leading-relaxed">
                            {entry.element.text}
                          </p>
                        </CastAttributionPopover>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
}
