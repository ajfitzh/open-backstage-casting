import type {
  ScriptCharacter,
  ScriptScene,
  ShowScriptDocument,
} from "../../src/types/script.ts";
import {
  normalizeScriptCharacter,
  normalizeScriptScene,
} from "./script-structure-validation.ts";
import {
  optionalText,
  requireRecord,
  requireText,
} from "./script-validation-primitives.ts";

export interface ValidatedScriptDocument {
  ok: true;
  document: ShowScriptDocument;
}

export interface InvalidScriptDocument {
  ok: false;
  errors: string[];
}

export type ScriptDocumentValidationResult =
  | ValidatedScriptDocument
  | InvalidScriptDocument;

const LICENSE_STATUSES = new Set([
  "pending",
  "licensed",
  "public_domain",
]);

export function validateAndNormalizeScriptDocument(
  input: unknown
): ScriptDocumentValidationResult {
  const errors: string[] = [];
  const source = requireRecord(
    input,
    "script",
    errors
  );

  if (!source) {
    return { ok: false, errors };
  }

  if (!Array.isArray(source.characters)) {
    errors.push(
      "script.characters must be an array."
    );
  }

  if (!Array.isArray(source.scenes)) {
    errors.push(
      "script.scenes must be an array."
    );
  }

  const characters = Array.isArray(
    source.characters
  )
    ? source.characters
        .map((item, index) =>
          normalizeScriptCharacter(
            item,
            `script.characters[${index}]`,
            errors
          )
        )
        .filter(
          (
            item
          ): item is ScriptCharacter =>
            item !== null
        )
    : [];

  const scenes = Array.isArray(source.scenes)
    ? source.scenes
        .map((item, index) =>
          normalizeScriptScene(
            item,
            `script.scenes[${index}]`,
            errors
          )
        )
        .filter(
          (
            item
          ): item is ScriptScene =>
            item !== null
        )
    : [];

  const characterIds = new Set<string>();

  for (const item of characters) {
    if (characterIds.has(item.id)) {
      errors.push(
        `Duplicate character id: ${item.id}.`
      );
    }

    characterIds.add(item.id);
  }

  const sceneIds = new Set<string>();
  const elementIds = new Set<string>();

  for (const currentScene of scenes) {
    if (sceneIds.has(currentScene.id)) {
      errors.push(
        `Duplicate scene id: ${currentScene.id}.`
      );
    }

    sceneIds.add(currentScene.id);

    for (const id of
      currentScene.castCharacterIds || []) {
      if (!characterIds.has(id)) {
        errors.push(
          `Scene ${currentScene.id} references unknown character ${id}.`
        );
      }
    }

    for (const currentElement of
      currentScene.elements) {
      if (elementIds.has(currentElement.id)) {
        errors.push(
          `Duplicate element id: ${currentElement.id}.`
        );
      }

      elementIds.add(currentElement.id);

      for (const id of
        currentElement.characterIds || []) {
        if (!characterIds.has(id)) {
          errors.push(
            `Element ${currentElement.id} references unknown character ${id}.`
          );
        }
      }
    }
  }

  const licenseStatus = requireText(
    source.licenseStatus,
    "script.licenseStatus",
    errors
  );

  if (
    licenseStatus &&
    !LICENSE_STATUSES.has(licenseStatus)
  ) {
    errors.push(
      `script.licenseStatus is unsupported: ${licenseStatus}.`
    );
  }

  const fallbackDriveUrl = optionalText(
    source.fallbackDriveUrl,
    "script.fallbackDriveUrl",
    errors
  );

  const document = {
    ...source,
    schemaVersion: requireText(
      source.schemaVersion,
      "script.schemaVersion",
      errors
    ),
    productionId: requireText(
      source.productionId,
      "script.productionId",
      errors
    ),
    showTitle: requireText(
      source.showTitle,
      "script.showTitle",
      errors
    ),
    licenseStatus,
    ...(fallbackDriveUrl === undefined
      ? {}
      : { fallbackDriveUrl }),
    characters,
    scenes,
  } as ShowScriptDocument;

  return errors.length > 0
    ? { ok: false, errors }
    : { ok: true, document };
}
