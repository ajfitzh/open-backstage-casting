"use client";

import React, { useRef } from "react";
import {
  Pencil,
  Users,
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
            className="bg-zinc-900/75 border border-white/10 rounded-3xl overflow-hidden shadow-xl"
          >
            <div className="p-5 sm:p-6 bg-zinc-900 border-b border-white/10 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-400">
                  Act {scene.act} • Scene{" "}
                  {scene.sceneNumber}
                </span>

                {scene.castCharacterIds &&
                  scene.castCharacterIds.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-zinc-400">
                      <Users size={11} />
                      {scene.castCharacterIds.length}{" "}
                      Characters
                    </span>
                  )}
              </div>

              <h2 className="text-xl font-black tracking-tight text-white">
                {scene.title}
              </h2>

              {scene.setting && (
                <p className="text-xs italic text-zinc-400">
                  {scene.setting}
                </p>
              )}
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {scene.elements.map((element) => {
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
                    className={`space-y-3 rounded-2xl scroll-mt-40 outline-none transition-[box-shadow,opacity] ${
                      visibility === "dim"
                        ? "opacity-45"
                        : ""
                    } ${
                      isActive
                        ? "ring-2 ring-blue-400/80 ring-offset-2 ring-offset-zinc-900"
                        : canSelect
                        ? "focus-visible:ring-2 focus-visible:ring-blue-500/50"
                        : ""
                    }`}
                  >
                    {showPageMarker && (
                      <div className="flex items-center gap-3 pt-1">
                        <div className="h-px flex-1 bg-white/10" />

                        <span className="text-[10px] font-black uppercase tracking-widest text-zinc-500 px-2 py-0.5 rounded-full bg-zinc-950 border border-white/10">
                          Page {element.pageNumber}
                        </span>

                        <div className="h-px flex-1 bg-white/10" />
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
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
