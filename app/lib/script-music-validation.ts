import type {
  ScriptMusicAttachment,
  ScriptMusicPart,
} from "../../src/types/script.ts";
import {
  optionalNumber,
  optionalText,
  requireNumber,
  requireRecord,
  requireText,
} from "./script-validation-primitives.ts";

function musicPart(
  value: unknown,
  path: string,
  errors: string[]
): ScriptMusicPart | null {
  const source = requireRecord(value, path, errors);
  if (!source) return null;

  const midiChannel = optionalNumber(
    source.midiChannel,
    `${path}.midiChannel`,
    errors
  );

  return {
    ...source,
    id: requireText(
      source.id,
      `${path}.id`,
      errors
    ),
    label: requireText(
      source.label,
      `${path}.label`,
      errors
    ),
    ...(midiChannel === undefined
      ? {}
      : { midiChannel }),
  } as ScriptMusicPart;
}

export function normalizeScriptMusicAttachment(
  value: unknown,
  path: string,
  errors: string[]
): ScriptMusicAttachment | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  const source = requireRecord(value, path, errors);
  if (!source) return undefined;

  let parts: ScriptMusicPart[] | undefined;

  if (source.parts !== undefined) {
    if (!Array.isArray(source.parts)) {
      errors.push(
        `${path}.parts must be an array.`
      );
    } else {
      parts = source.parts
        .map((part, index) =>
          musicPart(
            part,
            `${path}.parts[${index}]`,
            errors
          )
        )
        .filter(
          (
            part
          ): part is ScriptMusicPart =>
            part !== null
        );
    }
  }

  const originalKey = optionalText(
    source.originalKey,
    `${path}.originalKey`,
    errors
  );

  const minTranspose = optionalNumber(
    source.minTranspose,
    `${path}.minTranspose`,
    errors
  );

  const maxTranspose = optionalNumber(
    source.maxTranspose,
    `${path}.maxTranspose`,
    errors
  );

  const audioUrl = optionalText(
    source.audioUrl,
    `${path}.audioUrl`,
    errors
  );

  return {
    ...source,
    assetId: requireText(
      source.assetId,
      `${path}.assetId`,
      errors
    ),
    title: requireText(
      source.title,
      `${path}.title`,
      errors
    ),
    defaultBpm: requireNumber(
      source.defaultBpm,
      `${path}.defaultBpm`,
      errors
    ),
    ...(originalKey === undefined
      ? {}
      : { originalKey }),
    ...(minTranspose === undefined
      ? {}
      : { minTranspose }),
    ...(maxTranspose === undefined
      ? {}
      : { maxTranspose }),
    ...(parts === undefined
      ? {}
      : { parts }),
    ...(audioUrl === undefined
      ? {}
      : { audioUrl }),
  } as ScriptMusicAttachment;
}
