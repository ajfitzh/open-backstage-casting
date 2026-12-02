import type {
  CastAttributionActor,
  CharacterCastAttributionMap,
  ScriptCharacter,
  ScriptElement,
  ScriptScene,
} from "../../src/types/script.ts";

export interface RawCastAssignment {
  id?: number | string;
  roleId?: number | string | null;
  blueprintRoleId?: number | string | null;
  assignment?: string | null;
  roleName?: string | null;
  personId?: number | string | null;
  personName?: string | null;
  avatar?: string | null;
}

export interface RawRosterEntry {
  id?: number | string | null;
  personId?: number | string | null;
  name?: string | null;
  avatar?: string | null;
  headshotSubmitted?: boolean;
  auditionInfo?: {
    avatar?: string | null;
  } | null;
}

export interface MyLineEntry {
  sceneId: string;
  act: number;
  sceneNumber: number;
  sceneTitle: string;
  elementIndex: number;
  element: ScriptElement;
  cueElement: ScriptElement | null;
}

export function slugifyShowTitle(title: string): string {
  return (title || "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildShowSlug(show: { id?: number | string | null; title?: string | null }): string {
  const titleSlug = slugifyShowTitle(show.title || "");
  if (titleSlug && show.id != null && String(show.id).trim() !== "") {
    return `${titleSlug}-${show.id}`;
  }
  if (titleSlug) return titleSlug;
  if (show.id != null && String(show.id).trim() !== "") return String(show.id);
  return "active";
}

export function extractProductionIdFromSlug(slug: string): number | null {
  const trimmed = (slug || "").trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  const trailingMatch = trimmed.match(/-(\d+)$/);
  if (trailingMatch) {
    const parsed = Number(trailingMatch[1]);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

const VALID_MUSIC_ASSET_ID = /^[a-z0-9-]+$/i;

/**
 * Strictly validates a MusicXML assetId slug to prevent path traversal.
 * Returns the trimmed assetId if valid, or null if invalid.
 */
export function sanitizeMusicAssetId(assetId: string | null | undefined): string | null {
  const trimmed = (assetId || "").trim();
  if (!trimmed || trimmed.length > 120) return null;
  if (!VALID_MUSIC_ASSET_ID.test(trimmed)) return null;
  return trimmed;
}

export function getBpmRange(defaultBpm: number): { min: number; max: number; initial: number } {
  const safeDefault = Number.isFinite(defaultBpm) && defaultBpm > 0 ? Math.round(defaultBpm) : 120;
  const initial = Math.max(40, Math.min(220, safeDefault));
  const min = Math.max(40, Math.min(220, Math.round(initial * 0.5)));
  const max = Math.max(min, Math.min(220, Math.round(initial * 1.4)));
  return { min, max, initial };
}

export function formatTransposeSemitones(semitones: number): string {
  if (!Number.isFinite(semitones) || semitones === 0) return "0";
  return semitones > 0 ? `+${semitones}` : `${semitones}`;
}

function normalizeRoleName(name: string | null | undefined): string {
  return (name || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Joins ScriptCharacter entries against active production Cast Assignments.
 * Priority:
 *  1. Exact match on `character.blueprintRoleId` === `assignment.roleId` / `assignment.blueprintRoleId`
 *  2. Case-insensitive normalized match on `character.scriptName` vs `assignment.assignment` / `assignment.roleName`
 */
export function buildCastAttributionMap(
  characters: ScriptCharacter[],
  assignments: RawCastAssignment[],
  roster: RawRosterEntry[] = []
): CharacterCastAttributionMap {
  const rosterById = new Map<string, RawRosterEntry>();
  const rosterByName = new Map<string, RawRosterEntry>();

  for (const entry of roster) {
    const idCandidates = [entry.personId, entry.id].filter(
      (v) => v !== null && v !== undefined && String(v).trim() !== ""
    );
    for (const idVal of idCandidates) {
      rosterById.set(String(idVal), entry);
    }
    if (entry.name && entry.name.trim()) {
      rosterByName.set(entry.name.trim().toLowerCase(), entry);
    }
  }

  const map: CharacterCastAttributionMap = {};

  for (const char of characters) {
    const targetRoleId =
      char.blueprintRoleId !== undefined && char.blueprintRoleId !== null
        ? String(char.blueprintRoleId).trim()
        : null;
    const targetNameNorm = normalizeRoleName(char.scriptName);

    const matchedActors: CastAttributionActor[] = [];
    const seenActorKeys = new Set<string>();

    for (const a of assignments) {
      const actorName = (a.personName || "").trim();
      const hasPersonId =
        a.personId !== null && a.personId !== undefined && String(a.personId).trim() !== "";
      if (!actorName && !hasPersonId) continue;

      const assignRoleId =
        a.blueprintRoleId !== undefined && a.blueprintRoleId !== null
          ? String(a.blueprintRoleId).trim()
          : a.roleId !== undefined && a.roleId !== null
          ? String(a.roleId).trim()
          : null;
      const assignRoleLabel = (a.assignment || a.roleName || "").trim();
      const assignNameNorm = normalizeRoleName(assignRoleLabel);

      const matchesById = Boolean(targetRoleId && assignRoleId && targetRoleId === assignRoleId);
      const matchesByName =
        Boolean(targetNameNorm && assignNameNorm) &&
        (assignNameNorm === targetNameNorm ||
          (targetNameNorm === "ensemble" && assignNameNorm.includes("ensemble")));

      if (!matchesById && !matchesByName) continue;

      const rosterHit =
        (hasPersonId ? rosterById.get(String(a.personId)) : undefined) ||
        (actorName ? rosterByName.get(actorName.toLowerCase()) : undefined);

      const resolvedName = (rosterHit?.name || actorName || "Cast Member").trim();
      const resolvedAvatar =
        a.avatar ||
        (rosterHit?.headshotSubmitted ? rosterHit?.avatar : null) ||
        rosterHit?.auditionInfo?.avatar ||
        rosterHit?.avatar ||
        null;

      const dedupeKey = hasPersonId
        ? `id:${String(a.personId)}`
        : `name:${resolvedName.toLowerCase()}`;

      if (seenActorKeys.has(dedupeKey)) continue;
      seenActorKeys.add(dedupeKey);

      matchedActors.push({
        personId: a.personId ?? rosterHit?.personId ?? rosterHit?.id ?? null,
        actorName: resolvedName,
        avatar: resolvedAvatar,
        roleName: assignRoleLabel || char.scriptName,
      });
    }

    map[char.id] = {
      characterId: char.id,
      scriptName: char.scriptName,
      badgeColor: char.badgeColor,
      actors: matchedActors,
    };
  }

  return map;
}

/**
 * Finds which script character IDs belong to the logged-in user (or their household students)
 * so "My Lines" mode can auto-select their assigned character.
 */
export function findAssignedCharacterIdsForUser(
  attributionMap: CharacterCastAttributionMap,
  userPersonIds: Array<number | string>,
  userNames: string[] = []
): string[] {
  const idSet = new Set(
    userPersonIds
      .filter((v) => v !== null && v !== undefined && String(v).trim() !== "")
      .map((v) => String(v))
  );
  const nameSet = new Set(
    userNames
      .map((n) => n.trim().toLowerCase())
      .filter(Boolean)
  );

  const matched: string[] = [];
  for (const [charId, entry] of Object.entries(attributionMap)) {
    const hit = entry.actors.some((actor) => {
      if (actor.personId != null && idSet.has(String(actor.personId))) return true;
      if (actor.actorName && nameSet.has(actor.actorName.trim().toLowerCase())) return true;
      return false;
    });
    if (hit) matched.push(charId);
  }
  return matched;
}

/**
 * Builds the "My Lines" rehearsal list for a chosen character, automatically pairing
 * each matching element with `elements[i - 1]` as its highlighted Cue Line.
 */
export function getMyLinesEntries(
  scenes: ScriptScene[],
  selectedCharacterId: string
): MyLineEntry[] {
  if (!selectedCharacterId) return [];
  const results: MyLineEntry[] = [];

  for (const scene of scenes) {
    for (let i = 0; i < scene.elements.length; i++) {
      const el = scene.elements[i];
      const isPerformanceBlock =
        el.type === "dialogue" ||
        el.type === "lyric";

      if (
        !isPerformanceBlock ||
        !el.characterIds ||
        !el.characterIds.includes(
          selectedCharacterId
        )
      ) {
        continue;
      }

      results.push({
        sceneId: scene.id,
        act: scene.act,
        sceneNumber: scene.sceneNumber,
        sceneTitle: scene.title,
        elementIndex: i,
        element: el,
        cueElement: i > 0 ? scene.elements[i - 1] : null,
      });
    }
  }

  return results;
}
