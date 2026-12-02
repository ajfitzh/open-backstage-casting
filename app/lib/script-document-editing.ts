import type {
  ScriptElement,
  ShowScriptDocument,
} from "../../src/types/script.ts";
import {
  validateAndNormalizeScriptDocument,
} from "./script-document-validation.ts";

export type ScriptElementEditablePatch =
  Partial<
    Pick<
      ScriptElement,
      | "type"
      | "text"
      | "characterIds"
      | "parenthetical"
      | "pageNumber"
      | "presentation"
    >
  >;

export type NewScriptElement =
  Omit<ScriptElement, "id"> &
    Partial<Pick<ScriptElement, "id">>;

export interface InsertScriptElementOptions {
  afterElementId?: string | null;
}

function validateEditedDocument(
  document: ShowScriptDocument
): ShowScriptDocument {
  const result =
    validateAndNormalizeScriptDocument(
      document
    );

  if (!result.ok) {
    throw new Error(
      result.errors.join("\n")
    );
  }

  return result.document;
}

function getSceneOrThrow(
  document: ShowScriptDocument,
  sceneId: string
) {
  const scene = document.scenes.find(
    (candidate) => candidate.id === sceneId
  );

  if (!scene) {
    throw new Error(
      `Script scene not found: ${sceneId}.`
    );
  }

  return scene;
}

function inferElementIdPrefix(
  sceneId: string,
  elementIds: readonly string[]
): string {
  const prefixCounts =
    new Map<string, number>();

  for (const id of elementIds) {
    const match = id.match(
      /^(.*-el)(\d+)$/
    );

    if (!match) continue;

    prefixCounts.set(
      match[1],
      (prefixCounts.get(match[1]) || 0) + 1
    );
  }

  const rankedPrefixes = [
    ...prefixCounts.entries(),
  ].sort(
    ([leftPrefix, leftCount], [
      rightPrefix,
      rightCount,
    ]) =>
      rightCount - leftCount ||
      leftPrefix.localeCompare(rightPrefix)
  );

  if (rankedPrefixes.length > 0) {
    return rankedPrefixes[0][0];
  }

  const normalizedSceneId = sceneId
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return `${normalizedSceneId || "scene"}-el`;
}

export function generateNextScriptElementId(
  document: ShowScriptDocument,
  sceneId: string
): string {
  const scene = getSceneOrThrow(
    document,
    sceneId
  );

  const allElementIds = new Set(
    document.scenes.flatMap(
      (candidate) =>
        candidate.elements.map(
          (element) => element.id
        )
    )
  );

  const sceneElementIds =
    scene.elements.map(
      (element) => element.id
    );

  const prefix = inferElementIdPrefix(
    scene.id,
    sceneElementIds
  );

  const highestExistingNumber =
    sceneElementIds.reduce(
      (highest, id) => {
        const match = id.match(
          new RegExp(
            `^${escapeRegularExpression(
              prefix
            )}(\\d+)$`
          )
        );

        if (!match) return highest;

        return Math.max(
          highest,
          Number(match[1]) || 0
        );
      },
      0
    );

  let nextNumber =
    highestExistingNumber + 1;

  while (true) {
    const candidate =
      `${prefix}${String(
        nextNumber
      ).padStart(3, "0")}`;

    if (!allElementIds.has(candidate)) {
      return candidate;
    }

    nextNumber += 1;
  }
}

function escapeRegularExpression(
  value: string
): string {
  return value.replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );
}

export function updateScriptElementInDocument(
  document: ShowScriptDocument,
  sceneId: string,
  elementId: string,
  patch: ScriptElementEditablePatch
): ShowScriptDocument {
  getSceneOrThrow(document, sceneId);

  let found = false;
  let changed = false;

  const editedDocument = {
    ...document,
    scenes: document.scenes.map(
      (scene) => {
        if (scene.id !== sceneId) {
          return scene;
        }

        return {
          ...scene,
          elements: scene.elements.map(
            (element) => {
              if (
                element.id !== elementId
              ) {
                return element;
              }

              found = true;

              const updatedElement = {
                ...element,
                ...patch,

                // Stable element identity cannot be changed through editing.
                id: element.id,
              };

              // JSON-equivalent data represents no authored change. Returning
              // the original element/document prevents false dirty state and
              // unnecessary undo-history entries.
              if (
                JSON.stringify(
                  updatedElement
                ) ===
                JSON.stringify(element)
              ) {
                return element;
              }

              changed = true;
              return updatedElement;
            }
          ),
        };
      }
    ),
  };

  if (!found) {
    throw new Error(
      `Script element not found: ${sceneId}/${elementId}.`
    );
  }

  if (!changed) {
    return document;
  }

  return validateEditedDocument(
    editedDocument
  );
}

export function insertScriptElementInDocument(
  document: ShowScriptDocument,
  sceneId: string,
  input: NewScriptElement,
  options: InsertScriptElementOptions = {}
): ShowScriptDocument {
  const scene = getSceneOrThrow(
    document,
    sceneId
  );

  const elementId =
    input.id?.trim() ||
    generateNextScriptElementId(
      document,
      sceneId
    );

  const newElement: ScriptElement = {
    ...input,
    id: elementId,
  };

  let insertionIndex =
    scene.elements.length;

  if (options.afterElementId) {
    const afterIndex =
      scene.elements.findIndex(
        (element) =>
          element.id ===
          options.afterElementId
      );

    if (afterIndex === -1) {
      throw new Error(
        `Insertion anchor not found: ${sceneId}/${options.afterElementId}.`
      );
    }

    insertionIndex = afterIndex + 1;
  }

  const editedDocument = {
    ...document,
    scenes: document.scenes.map(
      (candidate) => {
        if (candidate.id !== sceneId) {
          return candidate;
        }

        return {
          ...candidate,
          elements: [
            ...candidate.elements.slice(
              0,
              insertionIndex
            ),
            newElement,
            ...candidate.elements.slice(
              insertionIndex
            ),
          ],
        };
      }
    ),
  };

  return validateEditedDocument(
    editedDocument
  );
}
