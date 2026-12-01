import type {
  ScriptCharacter,
  ScriptElement,
  ScriptElementType,
  ScriptScene,
} from "../../src/types/script.ts";

export type CharacterVisibilityMode =
  | "read_all"
  | "dim_my_character"
  | "hide_my_character";

export type FrontMatterVisibilityMode = "show" | "dim" | "hide";

export type ResolvedElementVisibility = "normal" | "dim" | "hidden";

export interface ScriptTimelineEntry {
  timelineIndex: number;
  sceneId: string;
  sceneTitle: string;
  act: number;
  sceneNumber: number;
  elementIndex: number;
  element: ScriptElement;
}

export interface RehearsalEligibilityOptions {
  selectedCharacterId?: string;
  skipSelectedCharacter?: boolean;
  characterVisibilityMode?: CharacterVisibilityMode;
  frontMatterVisibilityMode?: FrontMatterVisibilityMode;
}

export function getTimelineEntryKey(
  sceneId: string,
  elementId: string
): string {
  return `${sceneId}:${elementId}`;
}

const SPEAKABLE_ELEMENT_TYPES: ReadonlySet<ScriptElementType> = new Set([
  "dialogue",
  "lyric",
  "stage_direction",
  "musical_cue",
  "transition",
  "song",
  "cue",
  "vamp",
  "underscore",
]);

const CHARACTER_PERFORMANCE_TYPES: ReadonlySet<ScriptElementType> = new Set([
  "dialogue",
  "lyric",
]);

export function flattenScriptTimeline(
  scenes: ReadonlyArray<ScriptScene>,
  activeSceneId: string = "all"
): ScriptTimelineEntry[] {
  const timeline: ScriptTimelineEntry[] = [];

  for (const scene of scenes) {
    if (activeSceneId !== "all" && scene.id !== activeSceneId) {
      continue;
    }

    for (let elementIndex = 0; elementIndex < scene.elements.length; elementIndex += 1) {
      timeline.push({
        timelineIndex: timeline.length,
        sceneId: scene.id,
        sceneTitle: scene.title,
        act: scene.act,
        sceneNumber: scene.sceneNumber,
        elementIndex,
        element: scene.elements[elementIndex],
      });
    }
  }

  return timeline;
}

export function buildScriptCharacterNameMap(
  characters: ReadonlyArray<ScriptCharacter>
): Record<string, string> {
  const result: Record<string, string> = {};

  for (const character of characters) {
    const id = character.id?.trim();
    if (!id) continue;

    const scriptName = character.scriptName?.trim();
    result[id] = scriptName || humanizeCharacterId(id);
  }

  return result;
}

export function isFrontMatterElement(element: ScriptElement): boolean {
  return Boolean(element.presentation?.frontMatter || element.presentation?.tocNoise);
}

export function isCharacterPerformanceElement(element: ScriptElement): boolean {
  return CHARACTER_PERFORMANCE_TYPES.has(element.type);
}

export function isElementForCharacter(
  element: ScriptElement,
  selectedCharacterId: string | null | undefined
): boolean {
  if (!selectedCharacterId || !isCharacterPerformanceElement(element)) {
    return false;
  }

  return Boolean(element.characterIds?.includes(selectedCharacterId));
}

export function isSpeakableScriptElement(element: ScriptElement): boolean {
  return (
    SPEAKABLE_ELEMENT_TYPES.has(element.type) &&
    typeof element.text === "string" &&
    element.text.trim().length > 0
  );
}

function humanizeCharacterId(id: string): string {
  return id
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function cleanSpeechFragment(value: string | null | undefined): string {
  return (value || "")
    .trim()
    .replace(/^[♪♫]+\s*/, "")
    .replace(/^\((.*)\)$/, "$1")
    .trim();
}

export function getScriptElementSpeechText(
  element: ScriptElement,
  characterNameById: Readonly<Record<string, string>> = {}
): string {
  if (!isSpeakableScriptElement(element)) return "";

  const text = cleanSpeechFragment(element.text);
  if (!text) return "";

  if (!isCharacterPerformanceElement(element)) {
    return text;
  }

  const speakerNames = (element.characterIds || [])
    .map((id) => characterNameById[id]?.trim() || humanizeCharacterId(id))
    .filter(Boolean);

  const uniqueSpeakerNames = Array.from(new Set(speakerNames));
  const parenthetical = cleanSpeechFragment(element.parenthetical);

  return [uniqueSpeakerNames.join(" and "), parenthetical, text]
    .filter(Boolean)
    .join(". ");
}

export function resolveScriptElementVisibility(
  element: ScriptElement,
  selectedCharacterId: string | null | undefined,
  characterMode: CharacterVisibilityMode = "read_all",
  frontMatterMode: FrontMatterVisibilityMode = "dim"
): ResolvedElementVisibility {
  if (isFrontMatterElement(element)) {
    if (frontMatterMode === "hide") return "hidden";
    if (frontMatterMode === "dim") return "dim";
  }

  if (isElementForCharacter(element, selectedCharacterId)) {
    if (characterMode === "hide_my_character") return "hidden";
    if (characterMode === "dim_my_character") return "dim";
  }

  return "normal";
}

export function isTimelineEntryEligible(
  entry: ScriptTimelineEntry,
  options: RehearsalEligibilityOptions = {}
): boolean {
  if (!isSpeakableScriptElement(entry.element)) return false;

  const visibility = resolveScriptElementVisibility(
    entry.element,
    options.selectedCharacterId,
    options.characterVisibilityMode ?? "read_all",
    options.frontMatterVisibilityMode ?? "dim"
  );

  if (visibility === "hidden") return false;

  if (
    options.skipSelectedCharacter &&
    isElementForCharacter(entry.element, options.selectedCharacterId)
  ) {
    return false;
  }

  return true;
}

export function findFirstEligibleTimelineIndex(
  timeline: ReadonlyArray<ScriptTimelineEntry>,
  options: RehearsalEligibilityOptions = {}
): number | null {
  for (let index = 0; index < timeline.length; index += 1) {
    if (isTimelineEntryEligible(timeline[index], options)) {
      return index;
    }
  }

  return null;
}

export function findNextEligibleTimelineIndex(
  timeline: ReadonlyArray<ScriptTimelineEntry>,
  currentIndex: number,
  options: RehearsalEligibilityOptions = {}
): number | null {
  const startIndex = Math.max(-1, Math.floor(currentIndex));

  for (let index = startIndex + 1; index < timeline.length; index += 1) {
    if (isTimelineEntryEligible(timeline[index], options)) {
      return index;
    }
  }

  return null;
}

export function findPreviousEligibleTimelineIndex(
  timeline: ReadonlyArray<ScriptTimelineEntry>,
  currentIndex: number,
  options: RehearsalEligibilityOptions = {}
): number | null {
  const startIndex = Math.min(timeline.length, Math.floor(currentIndex));

  for (let index = startIndex - 1; index >= 0; index -= 1) {
    if (isTimelineEntryEligible(timeline[index], options)) {
      return index;
    }
  }

  return null;
}

export function coerceActiveTimelineIndex(
  timeline: ReadonlyArray<ScriptTimelineEntry>,
  currentIndex: number,
  options: RehearsalEligibilityOptions = {}
): number | null {
  if (timeline.length === 0) return null;

  const clampedIndex = Math.max(0, Math.min(Math.floor(currentIndex), timeline.length - 1));

  if (isTimelineEntryEligible(timeline[clampedIndex], options)) {
    return clampedIndex;
  }

  return (
    findNextEligibleTimelineIndex(timeline, clampedIndex, options) ??
    findPreviousEligibleTimelineIndex(timeline, clampedIndex, options) ??
    findFirstEligibleTimelineIndex(timeline, options)
  );
}
