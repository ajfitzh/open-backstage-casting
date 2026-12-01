import type {
  ScriptCharacter,
  ScriptElement,
  ScriptElementType,
  ScriptScene,
} from "../../src/types/script.ts";
import {
  optionalNumber,
  optionalStringArray,
  optionalText,
  requireContentText,
  requireNumber,
  requireRecord,
  requireText,
  type UnknownRecord,
} from "./script-validation-primitives.ts";
import {
  normalizeScriptMusicAttachment,
} from "./script-music-validation.ts";

export const SCRIPT_ELEMENT_TYPES =
  new Set<ScriptElementType>([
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

export function normalizeScriptCharacter(
  value: unknown,
  path: string,
  errors: string[]
): ScriptCharacter | null {
  const source = requireRecord(value, path, errors);
  if (!source) return null;

  if (
    source.blueprintRoleId !== undefined &&
    source.blueprintRoleId !== null &&
    typeof source.blueprintRoleId !== "string" &&
    typeof source.blueprintRoleId !== "number"
  ) {
    errors.push(
      `${path}.blueprintRoleId must be a string or number.`
    );
  }

  return {
    ...source,
    id: requireText(
      source.id,
      `${path}.id`,
      errors
    ),
    scriptName: requireText(
      source.scriptName,
      `${path}.scriptName`,
      errors
    ),
    badgeColor: requireText(
      source.badgeColor,
      `${path}.badgeColor`,
      errors
    ),
  } as ScriptCharacter;
}

export function normalizeScriptElement(
  value: unknown,
  path: string,
  errors: string[]
): ScriptElement | null {
  const source = requireRecord(value, path, errors);
  if (!source) return null;

  const elementType = requireText(
    source.type,
    `${path}.type`,
    errors
  );

  if (
    elementType &&
    !SCRIPT_ELEMENT_TYPES.has(
      elementType as ScriptElementType
    )
  ) {
    errors.push(
      `${path}.type is unsupported: ${elementType}.`
    );
  }

  const characterIds = optionalStringArray(
    source.characterIds,
    `${path}.characterIds`,
    errors
  );

  const parenthetical = optionalText(
    source.parenthetical,
    `${path}.parenthetical`,
    errors
  );

  const pageNumber = optionalNumber(
    source.pageNumber,
    `${path}.pageNumber`,
    errors
  );

  let presentation:
    | UnknownRecord
    | undefined;

  if (source.presentation !== undefined) {
    const candidate = requireRecord(
      source.presentation,
      `${path}.presentation`,
      errors
    );

    if (candidate) {
      for (const field of [
        "frontMatter",
        "tocNoise",
      ]) {
        if (
          candidate[field] !== undefined &&
          typeof candidate[field] !==
            "boolean"
        ) {
          errors.push(
            `${path}.presentation.${field} must be boolean.`
          );
        }
      }

      presentation = candidate;
    }
  }

  const attachment = normalizeScriptMusicAttachment(
    source.musicAttachment,
    `${path}.musicAttachment`,
    errors
  );

  // Remove known optional fields from the source spread, then add back only
  // values that survived validation. This ensures clearing an editor field
  // removes the property instead of retaining an own key with `undefined`.
  const preservedSource: UnknownRecord = {
    ...source,
  };

  for (const key of [
    "characterIds",
    "parenthetical",
    "pageNumber",
    "presentation",
    "musicAttachment",
  ]) {
    delete preservedSource[key];
  }

  return {
    ...preservedSource,
    id: requireText(
      source.id,
      `${path}.id`,
      errors
    ),
    type: elementType as ScriptElementType,
    text: requireContentText(
      source.text,
      `${path}.text`,
      errors
    ),
    ...(characterIds === undefined
      ? {}
      : { characterIds }),
    ...(parenthetical === undefined
      ? {}
      : { parenthetical }),
    ...(pageNumber === undefined
      ? {}
      : { pageNumber }),
    ...(presentation === undefined
      ? {}
      : { presentation }),
    ...(attachment === undefined
      ? {}
      : { musicAttachment: attachment }),
  } as ScriptElement;
}

export function normalizeScriptScene(
  value: unknown,
  path: string,
  errors: string[]
): ScriptScene | null {
  const source = requireRecord(value, path, errors);
  if (!source) return null;

  if (!Array.isArray(source.elements)) {
    errors.push(
      `${path}.elements must be an array.`
    );
  }

  const elements = Array.isArray(
    source.elements
  )
    ? source.elements
        .map((item, index) =>
          normalizeScriptElement(
            item,
            `${path}.elements[${index}]`,
            errors
          )
        )
        .filter(
          (
            item
          ): item is ScriptElement =>
            item !== null
        )
    : [];

  const setting = optionalText(
    source.setting,
    `${path}.setting`,
    errors
  );

  const castCharacterIds = optionalStringArray(
    source.castCharacterIds,
    `${path}.castCharacterIds`,
    errors
  );

  return {
    ...source,
    id: requireText(
      source.id,
      `${path}.id`,
      errors
    ),
    act: requireNumber(
      source.act,
      `${path}.act`,
      errors
    ),
    sceneNumber: requireNumber(
      source.sceneNumber,
      `${path}.sceneNumber`,
      errors
    ),
    title: requireText(
      source.title,
      `${path}.title`,
      errors
    ),
    ...(setting === undefined
      ? {}
      : { setting }),
    ...(castCharacterIds === undefined
      ? {}
      : { castCharacterIds }),
    elements,
  } as ScriptScene;
}
