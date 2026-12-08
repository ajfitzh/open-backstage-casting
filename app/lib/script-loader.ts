import { promises as fs } from "node:fs";
import path from "node:path";
import type { ShowScriptDocument } from "../../src/types/script.ts";
import { PUBLIC_DOMAIN_MUSICXML_ASSETS } from "../../src/data/scripts/music/public-domain-musicxml.ts";
import {
  validateAndNormalizeScriptDocument,
} from "./script-document-validation.ts";
import { readPrivateSpacesText } from "./spaces-private.ts";
import {
  sanitizeMusicAssetId,
  slugifyShowTitle,
} from "./script-helpers.ts";

export {
  buildCastAttributionMap,
  buildShowSlug,
  extractProductionIdFromSlug,
  findAssignedCharacterIdsForUser,
  formatTransposeSemitones,
  getBpmRange,
  getMyLinesEntries,
  sanitizeMusicAssetId,
  slugifyShowTitle,
  type MyLineEntry,
  type RawCastAssignment,
  type RawRosterEntry,
} from "./script-helpers.ts";

export type ScriptAssetSource = "local" | "spaces" | "template" | "database" | "none";

export interface ResolvedShowScript {
  script: ShowScriptDocument | null;
  fallbackDriveUrl: string;
  isTemplate: boolean;
  source: ScriptAssetSource;
}

export interface ShowMusicalCueSummary {
  assetId: string;
  title: string;
  defaultBpm: number;
  originalKey?: string;
  sceneId: string;
  sceneTitle: string;
}

/**
 * Matches ScriptViewerClient's unlocked condition: a script is unlocked when
 * a structured script exists with a non-pending licenseStatus (`licensed` or
 * `public_domain`) OR when an external fallback Drive URL is configured.
 */
export function isResolvedScriptUnlocked(
  resolved: Pick<ResolvedShowScript, "script" | "fallbackDriveUrl"> | null | undefined
): boolean {
  if (!resolved) return false;
  const hasUnlockedScript =
    Boolean(resolved.script) && resolved.script?.licenseStatus !== "pending";
  const hasDriveFallback = Boolean((resolved.fallbackDriveUrl || "").trim());
  return hasUnlockedScript || hasDriveFallback;
}

/**
 * Extracts unique MusicXML musical cues attached to a ShowScriptDocument so
 * the Blocking Board / 3D Choreography sync modal can offer 1-click selection.
 */
export function extractShowMusicalCues(
  script: ShowScriptDocument | null | undefined
): ShowMusicalCueSummary[] {
  if (!script) return [];
  const cues: ShowMusicalCueSummary[] = [];
  const seenAssets = new Set<string>();

  for (const scene of script.scenes) {
    for (const element of scene.elements) {
      if (element.type !== "musical_cue" || !element.musicAttachment?.assetId) {
        continue;
      }
      const assetId = sanitizeMusicAssetId(element.musicAttachment.assetId);
      if (!assetId || seenAssets.has(assetId)) continue;
      seenAssets.add(assetId);
      cues.push({
        assetId,
        title: element.musicAttachment.title || element.text || assetId,
        defaultBpm: element.musicAttachment.defaultBpm || 120,
        ...(element.musicAttachment.originalKey
          ? { originalKey: element.musicAttachment.originalKey }
          : {}),
        sceneId: scene.id,
        sceneTitle: scene.title,
      });
    }
  }

  return cues;
}

export interface StorageLoaderDeps {
  readLocalFile?: (filePath: string) => Promise<string | null>;
  readSpacesFile?: (objectKey: string) => Promise<string | null>;
  /**
   * Optional tenant-scoped script JSON stored in Postgres. Consulted only
   * after local disk, Spaces, and the template file all miss, so a seeded
   * production can publish a licensed script without Spaces credentials.
   */
  readDatabaseScript?: () => Promise<string | null>;
  cwd?: string;
}

async function defaultReadLocalFile(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, "utf-8");
  } catch {
    return null;
  }
}

function isCharlieBrownMatch(value: string | null | undefined): boolean {
  const normalized = (value || "").toLowerCase();
  return (
    normalized.includes("charlie brown") ||
    normalized.includes("charlie-brown") ||
    normalized.includes("peanuts")
  );
}

/**
 * Resolves the canonical script file slug (e.g. `charlie-brown-christmas`) from a production
 * record or route slug hint, strictly sanitized for filesystem & Spaces keys.
 */
export function resolveScriptSlugForProduction(
  production: { id?: number | string | null; title?: string | null } | null,
  slugHint?: string | null
): string | null {
  if (isCharlieBrownMatch(production?.title) || isCharlieBrownMatch(slugHint)) {
    return "charlie-brown-christmas";
  }

  const fromTitle = production?.title ? slugifyShowTitle(production.title) : "";
  if (fromTitle && sanitizeMusicAssetId(fromTitle)) {
    return fromTitle;
  }

  const cleanHint = (slugHint || "")
    .trim()
    .replace(/-\d+$/, "");
  const fromHint = slugifyShowTitle(cleanHint);
  if (fromHint && sanitizeMusicAssetId(fromHint)) {
    return fromHint;
  }

  return null;
}

function parseScriptJson(
  raw: string | null
): ShowScriptDocument | null {
  if (!raw) return null;

  try {
    const parsed: unknown = JSON.parse(raw);
    const validation =
      validateAndNormalizeScriptDocument(parsed);

    return validation.ok
      ? validation.document
      : null;
  } catch {
    return null;
  }
}

/**
 * Resolves the structured script JSON for a production in strict priority order:
 *  1. Local disk (dev): `src/data/scripts/${slug}.json`
 *  2. Private DigitalOcean Spaces (Vercel/prod): `scripts/${slug}.json`
 *  3. Template fallback: `src/data/scripts/${slug}.template.json`
 *  4. Database document, when `readDatabaseScript` is provided
 */
export async function resolveScriptForProduction(
  production: { id?: number | string | null; title?: string | null } | null,
  slugHint?: string | null,
  fallbackDriveUrl?: string | null,
  deps?: StorageLoaderDeps
): Promise<ResolvedShowScript> {
  const cleanFallback = (fallbackDriveUrl || "").trim();
  const scriptSlug = resolveScriptSlugForProduction(production, slugHint);

  if (!scriptSlug) {
    return {
      script: null,
      fallbackDriveUrl: cleanFallback,
      isTemplate: false,
      source: "none",
    };
  }

  const readLocal = deps?.readLocalFile ?? defaultReadLocalFile;
  const readSpaces = deps?.readSpacesFile ?? readPrivateSpacesText;
  const baseDir = path.join(deps?.cwd ?? process.cwd(), "src", "data", "scripts");

  // 1. Local disk (dev)
  const localRaw = await readLocal(path.join(baseDir, `${scriptSlug}.json`));
  const localDoc = parseScriptJson(localRaw);
  if (localDoc) {
    return {
      script: {
        ...localDoc,
        fallbackDriveUrl: localDoc.fallbackDriveUrl || cleanFallback,
      },
      fallbackDriveUrl: localDoc.fallbackDriveUrl || cleanFallback,
      isTemplate: false,
      source: "local",
    };
  }

  // 2. Private DigitalOcean Spaces (Vercel/prod)
  const spacesRaw = await readSpaces(`scripts/${scriptSlug}.json`);
  const spacesDoc = parseScriptJson(spacesRaw);
  if (spacesDoc) {
    return {
      script: {
        ...spacesDoc,
        fallbackDriveUrl: spacesDoc.fallbackDriveUrl || cleanFallback,
      },
      fallbackDriveUrl: spacesDoc.fallbackDriveUrl || cleanFallback,
      isTemplate: false,
      source: "spaces",
    };
  }

  // 3. Template fallback (checked before DB, but an uploaded DB script overrides a template placeholder)
  const templateRaw = await readLocal(path.join(baseDir, `${scriptSlug}.template.json`));
  const templateDoc = parseScriptJson(templateRaw);

  // 4. Database document (seeded or PDF-ingested licensed payload, no Spaces credentials required)
  if (deps?.readDatabaseScript) {
    const databaseRaw = await deps.readDatabaseScript();
    const databaseDoc = parseScriptJson(databaseRaw);
    if (databaseDoc) {
      return {
        script: {
          ...databaseDoc,
          fallbackDriveUrl: databaseDoc.fallbackDriveUrl || cleanFallback,
        },
        fallbackDriveUrl: databaseDoc.fallbackDriveUrl || cleanFallback,
        isTemplate: false,
        source: "database",
      };
    }
  }

  if (templateDoc) {
    return {
      script: {
        ...templateDoc,
        fallbackDriveUrl: templateDoc.fallbackDriveUrl || cleanFallback,
      },
      fallbackDriveUrl: templateDoc.fallbackDriveUrl || cleanFallback,
      isTemplate: true,
      source: "template",
    };
  }

  return {
    script: null,
    fallbackDriveUrl: cleanFallback,
    isTemplate: false,
    source: "none",
  };
}

export interface ResolvedMusicXml {
  xml: string;
  source: Exclude<ScriptAssetSource, "none">;
}

/**
 * Resolves a MusicXML score by sanitized `assetId` in strict priority order:
 *  1. Local disk (dev): `src/data/scripts/music/${assetId}.musicxml`
 *  2. Private DigitalOcean Spaces (Vercel/prod): `scripts/music/${assetId}.musicxml`
 *  3. Template fallback: `src/data/scripts/music/${assetId}.template.musicxml`
 */
export async function resolveMusicXmlAsset(
  assetId: string,
  deps?: StorageLoaderDeps
): Promise<ResolvedMusicXml | null> {
  const cleanAssetId = sanitizeMusicAssetId(assetId);
  if (!cleanAssetId) return null;

  const readLocal = deps?.readLocalFile ?? defaultReadLocalFile;
  const readSpaces = deps?.readSpacesFile ?? readPrivateSpacesText;
  const musicDir = path.join(deps?.cwd ?? process.cwd(), "src", "data", "scripts", "music");

  // 1. Local disk (dev)
  const localXml = await readLocal(path.join(musicDir, `${cleanAssetId}.musicxml`));
  if (localXml !== null) {
    return { xml: localXml, source: "local" };
  }

  // 2. Private DigitalOcean Spaces (Vercel/prod)
  const spacesXml = await readSpaces(`scripts/music/${cleanAssetId}.musicxml`);
  if (spacesXml !== null) {
    return { xml: spacesXml, source: "spaces" };
  }

  // 3. Template fallback (filesystem)
  const templateXml = await readLocal(path.join(musicDir, `${cleanAssetId}.template.musicxml`));
  if (templateXml !== null) {
    return { xml: templateXml, source: "template" };
  }

  // 4. Bundled public-domain fallback (always present in standalone/Docker builds)
  const bundledXml = PUBLIC_DOMAIN_MUSICXML_ASSETS[cleanAssetId];
  if (bundledXml) {
    return { xml: bundledXml, source: "template" };
  }

  return null;
}
