"use client";

import React, { useRef } from "react";
import {
  Check,
  Flag,
  Mic,
  Pencil,
  Plus,
  Users,
  Volume2,
} from "lucide-react";
import type {
  CharacterCastAttributionMap,
  ScriptCharacter,
  ScriptCharacterLookupMap,
  ScriptScene,
} from "@/src/types/script";
import {
  getTimelineEntryKey,
  isFrontMatterElement,
  resolveScriptElementVisibility,
  type CharacterVisibilityMode,
  type FrontMatterVisibilityMode,
} from "@/app/lib/script-rehearsal";
import {
  SCRIPT_CUE_DEPARTMENT_META,
  formatCueBadgeCode,
  getCueAnchorKey,
  type ScriptCueExecutionState,
  type ScriptCueFlag,
  type ScriptCueWarnMarker,
} from "@/app/lib/script-cue-helpers";
import {
  REVISION_COLOR_STYLES,
  type ScriptRevisionColor,
  type ScriptRevisionLineDiff,
} from "@/app/lib/script-revision-helpers";
import {
  resolveElementMemorization,
  type LineMasteryStatus,
  type MemorizationSessionState,
} from "@/app/lib/script-memorization";
import type {
  ColdReadAdvanceMode,
  ColdReadPlaybackStatus,
} from "@/app/lib/script-coldread";
import type {
  ScriptBlockKey,
} from "@/app/lib/script-draft-state";
import type {
  ScriptElementEditablePatch,
} from "@/app/lib/script-document-editing";
import ScriptElementBlock from "./ScriptElementBlock";
import ScriptBlockInlineEditor from "./ScriptBlockInlineEditor";

interface ScriptFullViewProps {
  scenes: readonly ScriptScene[];
  timelineIndexByKey: ReadonlyMap<string, number>;
  activeTimelineIndex: number;
  selectedCharacterId: string;
  characterVisibilityMode: CharacterVisibilityMode;
  frontMatterVisibilityMode: FrontMatterVisibilityMode;
  characterById: ScriptCharacterLookupMap;
  attributionMap: CharacterCastAttributionMap;
  showSlug: string;
  hiddenCharacterLabel: string;
  editingEnabled?: boolean;
  editingBlock?: ScriptBlockKey | null;
  characters?: readonly ScriptCharacter[];
  callerModeEnabled?: boolean;
  goCuesByAnchor?: ReadonlyMap<string, ScriptCueFlag[]>;
  warnMarkersByAnchor?: ReadonlyMap<string, ScriptCueWarnMarker[]>;
  cueStatesById?: Readonly<Record<string, ScriptCueExecutionState>>;
  revisionDiffEnabled?: boolean;
  activeRevisionColor?: ScriptRevisionColor;
  diffsByElementKey?: ReadonlyMap<string, ScriptRevisionLineDiff>;
  cutLinesBySceneId?: ReadonlyMap<string, ScriptRevisionLineDiff[]>;
  memorizationState?: MemorizationSessionState;
  onToggleLinePeek?: (elementId: string) => void;
  onToggleWordPeek?: (elementId: string, wordIndex: number) => void;
  onSetLineMastery?: (elementId: string, status: LineMasteryStatus) => void;
  coldReadActiveKey?: string | null;
  coldReadStatus?: ColdReadPlaybackStatus;
  coldReadActorRemainingMs?: number;
  coldReadAdvanceMode?: ColdReadAdvanceMode;
  onColdReadAdvance?: () => void;
  onOpenCueEditor?: (args: {
    sceneId: string;
    sceneLabel: string;
    lineIndex: number;
    linePreview: string;
    existingCue?: ScriptCueFlag | null;
  }) => void;
  onReportLine?: (args: {
    sceneId: string;
    sceneName: string;
    lineId: string;
    lineSnippet: string;
  }) => void;
  onStartEditing?: (
    block: ScriptBlockKey
  ) => void;
  onSaveElement?: (
    sceneId: string,
    elementId: string,
    patch: ScriptElementEditablePatch
  ) => void;
  onCancelEditing?: () => void;
  registerBlockRef: (
    key: string,
    node: HTMLDivElement | null
  ) => void;
  selectTimelineIndex: (index: number) => void;
}

export default function ScriptFullView({
  scenes,
  timelineIndexByKey,
  activeTimelineIndex,
  selectedCharacterId,
  characterVisibilityMode,
  frontMatterVisibilityMode,
  characterById,
  attributionMap,
  showSlug,
  hiddenCharacterLabel,
  editingEnabled = false,
  editingBlock = null,
  characters = [],
  callerModeEnabled = false,
  goCuesByAnchor,
  warnMarkersByAnchor,
  cueStatesById,
  revisionDiffEnabled = false,
  activeRevisionColor = "Blue",
  diffsByElementKey,
  cutLinesBySceneId,
  memorizationState,
  onToggleLinePeek,
  onToggleWordPeek,
  onSetLineMastery,
  coldReadActiveKey = null,
  coldReadStatus = "idle",
  coldReadActorRemainingMs = 0,
  coldReadAdvanceMode = "auto_timer",
  onColdReadAdvance,
  onOpenCueEditor,
  onReportLine,
  onStartEditing,
  onSaveElement,
  onCancelEditing,
  registerBlockRef,
  selectTimelineIndex,
}: ScriptFullViewProps) {
  const editButtonRefs = useRef(
    new Map<string, HTMLButtonElement>()
  );

  const restoreEditButtonFocus = (
    elementId: string
  ) => {
    window.requestAnimationFrame(() => {
      editButtonRefs.current
        .get(elementId)
        ?.focus();
    });
  };

  return (
    <div className="space-y-6">
      {scenes.map((scene) => {
        let lastPage: number | undefined;

        return (
          <section
            key={scene.id}
            className="bg-white dark:bg-zinc-900/75 border border-slate-200 dark:border-white/10 rounded-3xl overflow-hidden shadow-xl"
          >
            <div className="p-5 sm:p-6 bg-slate-50 dark:bg-zinc-900 border-b border-slate-200 dark:border-white/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-600 dark:text-blue-400">
                  Act {scene.act} • Scene{" "}
                  {scene.sceneNumber}
                </span>

                {scene.castCharacterIds &&
                  scene.castCharacterIds.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 dark:text-zinc-400">
                      <Users size={11} />
                      {scene.castCharacterIds.length}{" "}
                      Characters
                    </span>
                  )}
              </div>

              <h2 className="text-xl font-black tracking-tight text-slate-900 dark:text-white">
                {scene.title}
              </h2>

              {scene.setting && (
                <p className="text-xs italic text-slate-600 dark:text-zinc-400">
                  {scene.setting}
                </p>
              )}
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {scene.elements.map((element, elementIndex) => {
                const showPageMarker =
                  element.pageNumber !== undefined &&
                  element.pageNumber !== lastPage;

                if (element.pageNumber !== undefined) {
                  lastPage = element.pageNumber;
                }

                const timelineKey =
                  getTimelineEntryKey(
                    scene.id,
                    element.id
                  );

                const timelineIndex =
                  timelineIndexByKey.get(
                    timelineKey
                  ) ?? -1;

                const isActive =
                  timelineIndex ===
                  activeTimelineIndex;

                const visibility =
                  resolveScriptElementVisibility(
                    element,
                    selectedCharacterId,
                    characterVisibilityMode,
                    frontMatterVisibilityMode
                  );

                const isHiddenFrontMatter =
                  isFrontMatterElement(element) &&
                  visibility === "hidden";

                if (isHiddenFrontMatter) return null;

                const canSelect =
                  visibility !== "hidden";

                const isEditing =
                  editingEnabled &&
                  editingBlock?.sceneId ===
                    scene.id &&
                  editingBlock?.elementId ===
                    element.id;

                const anchorKey = getCueAnchorKey(scene.id, elementIndex);
                const lineCues = goCuesByAnchor?.get(anchorKey) ?? [];
                const lineWarns = warnMarkersByAnchor?.get(anchorKey) ?? [];
                const hasStandbyCue = Boolean(
                  callerModeEnabled &&
                    lineCues.some((c) => cueStatesById?.[c.id] === "standby")
                );
                const showCueMarginRow =
                  lineCues.length > 0 ||
                  lineWarns.length > 0 ||
                  (callerModeEnabled && Boolean(onOpenCueEditor));
                const sceneLabel = `Act ${scene.act}, Sc ${scene.sceneNumber}: ${scene.title}`;

                const select = () => {
                  if (
                    canSelect &&
                    timelineIndex >= 0
                  ) {
                    selectTimelineIndex(
                      timelineIndex
                    );
                  }
                };

                const lineDiff = revisionDiffEnabled
                  ? diffsByElementKey?.get(timelineKey) ?? null
                  : null;
                const revStyle = REVISION_COLOR_STYLES[activeRevisionColor];

                const isColdReadActive =
                  coldReadActiveKey !== null &&
                  coldReadActiveKey === timelineKey;
                const isColdReadActorTurn =
                  isColdReadActive && coldReadStatus === "waiting_for_actor";
                const isColdReadSpeakingCue =
                  isColdReadActive && coldReadStatus === "speaking_cue";

                return (
                  <div
                    key={element.id}
                    ref={(node) =>
                      registerBlockRef(
                        timelineKey,
                        node
                      )
                    }
                    data-testid={`script-block-${element.id}`}
                    data-cue-anchor={anchorKey}
                    data-revision-change={lineDiff?.changeType}
                    data-coldread-state={
                      isColdReadActorTurn
                        ? "actor_turn"
                        : isColdReadSpeakingCue
                        ? "speaking_cue"
                        : undefined
                    }
                    data-selected={
                      isActive ? "true" : "false"
                    }
                    data-visibility={visibility}
                    aria-current={
                      isActive ? "true" : undefined
                    }
                    tabIndex={canSelect ? 0 : -1}
                    onClick={select}
                    onKeyDown={(event) => {
                      if (
                        event.target !==
                        event.currentTarget
                      ) {
                        return;
                      }

                      if (
                        canSelect &&
                        (event.key === "Enter" ||
                          event.key === " ")
                      ) {
                        event.preventDefault();
                        select();
                      }
                    }}
                    className={`group relative space-y-2.5 rounded-2xl scroll-mt-40 outline-none transition-[box-shadow,opacity] ${
                      visibility === "dim"
                        ? "opacity-45"
                        : ""
                    } ${
                      lineDiff
                        ? `border-l-4 pl-2.5 ${revStyle.borderClass} ${revStyle.tintClass}`
                        : ""
                    } ${
                      isColdReadActorTurn
                        ? "ring-2 ring-amber-400 ring-offset-2 ring-offset-zinc-900"
                        : isColdReadSpeakingCue
                        ? "ring-2 ring-cyan-400 ring-offset-2 ring-offset-zinc-900"
                        : hasStandbyCue
                        ? "ring-2 ring-emerald-400/80 ring-offset-2 ring-offset-zinc-900"
                        : isActive
                        ? "ring-2 ring-blue-400/80 ring-offset-2 ring-offset-zinc-900"
                        : canSelect
                        ? "focus-visible:ring-2 focus-visible:ring-blue-500/50"
                        : ""
                    }`}
                  >
                    {onReportLine && !isEditing && (
                      <button
                        type="button"
                        data-stop-popover="true"
                        data-testid={`script-report-line-${element.id}`}
                        aria-label="Flag typo or issue on this line"
                        title="Flag line / report typo"
                        onClick={(event) => {
                          event.stopPropagation();
                          onReportLine({
                            sceneId: scene.id,
                            sceneName: sceneLabel,
                            lineId: element.id,
                            lineSnippet: element.text,
                          });
                        }}
                        className={`absolute right-2 top-2 z-10 inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/80 bg-white/90 text-slate-400 shadow-sm transition-opacity hover:border-amber-400/60 hover:text-amber-600 focus:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/60 dark:border-white/10 dark:bg-zinc-900/90 dark:text-zinc-500 dark:hover:border-amber-400/50 dark:hover:text-amber-300 ${
                          isActive
                            ? "opacity-90"
                            : "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
                        }`}
                      >
                        <Flag size={12} />
                      </button>
                    )}

                    {isColdReadActorTurn && (
                      <div
                        data-testid={`script-coldread-inline-turn-${element.id}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 rounded-t-2xl bg-amber-500/20 border-b border-amber-400/35"
                      >
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-200">
                          <Mic size={12} className="animate-pulse text-amber-300" />
                          Your Turn
                          {coldReadAdvanceMode === "auto_timer"
                            ? ` · ${(Math.max(0, coldReadActorRemainingMs) / 1000).toFixed(1)}s`
                            : " · Speak Aloud"}
                        </span>
                        {onColdReadAdvance && (
                          <button
                            type="button"
                            data-stop-popover="true"
                            onClick={(e) => {
                              e.stopPropagation();
                              onColdReadAdvance();
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-zinc-950 text-[10px] font-black uppercase tracking-wider transition-colors"
                          >
                            <Check size={11} />
                            Done / Next
                          </button>
                        )}
                      </div>
                    )}
                    {isColdReadSpeakingCue && (
                      <div
                        data-testid={`script-coldread-inline-cue-${element.id}`}
                        className="flex items-center gap-1.5 px-3 py-1 rounded-t-2xl bg-cyan-500/15 border-b border-cyan-400/30 text-[10px] font-black uppercase tracking-wider text-cyan-200"
                      >
                        <Volume2 size={11} className="animate-pulse text-cyan-300" />
                        Scene Partner Speaking
                      </div>
                    )}
                    {lineDiff && (
                      <div className="flex items-center justify-between gap-2 px-1 pt-1">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-black uppercase tracking-wider ${revStyle.badgeClass}`}
                        >
                          * {lineDiff.changeType === "added" ? "Added" : "Revised"} ({activeRevisionColor})
                        </span>
                        {lineDiff.changeType === "modified" && lineDiff.previousText && (
                          <span className="text-[11px] text-zinc-500 line-through truncate max-w-[60%]">
                            {lineDiff.previousText}
                          </span>
                        )}
                      </div>
                    )}
                    {showPageMarker && (
                      <div className="flex items-center gap-3 pt-1">
                        <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />

                        <span className="text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-zinc-500 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-zinc-950 border border-slate-200 dark:border-white/10">
                          Page {element.pageNumber}
                        </span>

                        <div className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
                      </div>
                    )}

                    {showCueMarginRow && (
                      <div
                        data-testid={`script-cue-margin-${anchorKey}`}
                        className="flex flex-wrap items-center justify-between gap-2 px-1"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          {lineWarns.map((warn) => {
                            const meta = SCRIPT_CUE_DEPARTMENT_META[warn.department];
                            const state = cueStatesById?.[warn.cueId];
                            return (
                              <span
                                key={`warn-${warn.cueId}`}
                                data-testid={`script-cue-warn-${warn.cueId}`}
                                title={`Auto-WARN for ${formatCueBadgeCode(warn)} (Line ${warn.goLineIndex + 1})${warn.label ? ` — ${warn.label}` : ""}`}
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[10px] font-bold uppercase tracking-wider ${meta.warnClass} ${
                                  state === "fired" ? "opacity-35 line-through" : ""
                                }`}
                              >
                                <span className="font-black">WARN</span>
                                <span>{formatCueBadgeCode(warn)}</span>
                              </span>
                            );
                          })}

                          {lineCues.map((cue) => {
                            const meta = SCRIPT_CUE_DEPARTMENT_META[cue.department];
                            const state = cueStatesById?.[cue.id];
                            const isFired = callerModeEnabled && state === "fired";
                            const isStandby = callerModeEnabled && state === "standby";
                            const interactive = callerModeEnabled && Boolean(onOpenCueEditor);

                            const pillClasses = `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border text-[11px] font-black tracking-wide transition-all ${meta.pillClass} ${
                              isFired
                                ? "opacity-45 line-through"
                                : isStandby
                                ? "ring-2 ring-emerald-400/80 shadow-md shadow-emerald-500/20"
                                : ""
                            } ${interactive ? "cursor-pointer hover:brightness-110" : ""}`;

                            const pillContent = (
                              <>
                                {isFired ? (
                                  <Check size={11} className="shrink-0" />
                                ) : (
                                  <Flag size={11} className="shrink-0" />
                                )}
                                <span>{formatCueBadgeCode(cue)}</span>
                                {cue.label && (
                                  <span className="font-semibold opacity-90 max-w-[14rem] truncate">
                                    — {cue.label}
                                  </span>
                                )}
                                {cue.autoFollowSec != null && (
                                  <span className="text-[9px] font-mono px-1 py-0.2 rounded bg-black/30 opacity-85">
                                    AF {cue.autoFollowSec}s
                                  </span>
                                )}
                              </>
                            );

                            if (interactive && onOpenCueEditor) {
                              return (
                                <button
                                  key={cue.id}
                                  type="button"
                                  data-testid={`script-cue-pill-${cue.id}`}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onOpenCueEditor({
                                      sceneId: scene.id,
                                      sceneLabel,
                                      lineIndex: elementIndex,
                                      linePreview: element.text,
                                      existingCue: cue,
                                    });
                                  }}
                                  className={pillClasses}
                                  title="Click to edit cue flag"
                                >
                                  {pillContent}
                                </button>
                              );
                            }

                            return (
                              <span
                                key={cue.id}
                                data-testid={`script-cue-pill-${cue.id}`}
                                className={pillClasses}
                              >
                                {pillContent}
                              </span>
                            );
                          })}
                        </div>

                        {callerModeEnabled && onOpenCueEditor && (
                          <button
                            type="button"
                            data-stop-popover="true"
                            data-testid={`script-add-cue-${anchorKey}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenCueEditor({
                                sceneId: scene.id,
                                sceneLabel,
                                lineIndex: elementIndex,
                                linePreview: element.text,
                                existingCue: null,
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-zinc-950/80 hover:bg-amber-500/15 border border-slate-200 dark:border-white/10 hover:border-amber-400/40 text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-zinc-400 hover:text-amber-700 dark:hover:text-amber-200 transition-colors shrink-0"
                          >
                            <Plus size={11} />
                            Cue
                          </button>
                        )}
                      </div>
                    )}

                    {editingEnabled &&
                      onStartEditing && (
                        <div
                          hidden={isEditing}
                          className="flex justify-end"
                        >
                          <button
                            ref={(node) => {
                              if (node) {
                                editButtonRefs.current.set(
                                  element.id,
                                  node
                                );
                              } else {
                                editButtonRefs.current.delete(
                                  element.id
                                );
                              }
                            }}
                            type="button"
                            data-stop-popover="true"
                            data-testid={`script-edit-block-${element.id}`}
                            onClick={(event) => {
                              event.stopPropagation();

                              if (
                                canSelect &&
                                timelineIndex >= 0
                              ) {
                                selectTimelineIndex(
                                  timelineIndex
                                );
                              }

                              onStartEditing({
                                sceneId: scene.id,
                                elementId:
                                  element.id,
                              });
                            }}
                            className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 py-2 text-xs font-bold text-blue-200 hover:bg-blue-500/20"
                          >
                            <Pencil size={13} />
                            Edit Block
                          </button>
                        </div>
                      )}

                    {isEditing &&
                    onSaveElement &&
                    onCancelEditing ? (
                      <ScriptBlockInlineEditor
                        key={element.id}
                        element={element}
                        characters={characters}
                        onSave={(patch) => {
                          onSaveElement(
                            scene.id,
                            element.id,
                            patch
                          );

                          restoreEditButtonFocus(
                            element.id
                          );
                        }}
                        onCancel={() => {
                          onCancelEditing();

                          restoreEditButtonFocus(
                            element.id
                          );
                        }}
                      />
                    ) : (
                      <ScriptElementBlock
                        element={element}
                        variant="full"
                        characterById={
                          characterById
                        }
                        attributionMap={
                          attributionMap
                        }
                        showSlug={showSlug}
                        visibility={visibility}
                        hiddenCharacterLabel={
                          hiddenCharacterLabel
                        }
                        memorization={
                          memorizationState?.enabled &&
                          onToggleLinePeek &&
                          onToggleWordPeek &&
                          onSetLineMastery
                            ? {
                                masked: resolveElementMemorization(
                                  element,
                                  memorizationState
                                ),
                                isLinePeeked: Boolean(
                                  memorizationState.peekedLineIds[element.id]
                                ),
                                mastery:
                                  memorizationState.masteryByLineId[
                                    element.id
                                  ] ?? "unmarked",
                                onToggleLinePeek: () =>
                                  onToggleLinePeek(element.id),
                                onToggleWordPeek: (wordIndex) =>
                                  onToggleWordPeek(element.id, wordIndex),
                                onSetMastery: (status) =>
                                  onSetLineMastery(element.id, status),
                              }
                            : undefined
                        }
                      />
                    )}
                  </div>
                );
              })}

              {revisionDiffEnabled &&
                (cutLinesBySceneId?.get(scene.id)?.length ?? 0) > 0 && (
                  <div className="mt-4 rounded-2xl bg-rose-950/25 border border-rose-500/30 p-4 space-y-2">
                    <p className="text-[10px] font-black uppercase tracking-widest text-rose-300">
                      * Cut Lines ({activeRevisionColor} Pages)
                    </p>
                    <ul className="space-y-1.5">
                      {(cutLinesBySceneId?.get(scene.id) ?? []).map((cut) => (
                        <li
                          key={`cut-${cut.elementId}`}
                          className="text-xs text-rose-200/80 line-through"
                        >
                          [L{cut.lineIndex + 1}] {cut.previousText}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
