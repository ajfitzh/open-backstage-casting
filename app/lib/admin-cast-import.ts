import { z } from "zod";

export const castImportVocalRangeSchema = z.object({
  character: z.string().trim().min(1).max(160),
  topRange: z.string().trim().min(1).max(24),
  bottomRange: z.string().trim().min(1).max(24),
});

export const castImportTrackEntrySchema = z
  .object({
    personId: z.number().int().positive().optional(),
    email: z.string().trim().email().max(200).optional(),
    actorName: z.string().trim().max(160).optional(),
    primaryCharacter: z.string().trim().min(1).max(240),
    castTrack: z.string().trim().min(1).max(40).optional(),
    notes: z.string().trim().max(500).optional(),
    topRange: z.string().trim().min(1).max(24).optional(),
    bottomRange: z.string().trim().min(1).max(24).optional(),
    tracks: z.record(z.string().trim().min(1).max(120), z.string().trim().min(1).max(160)).optional(),
  })
  .refine((entry) => entry.personId !== undefined || Boolean(entry.email), {
    message: "Each cast track entry requires either personId or email.",
  });

export const castImportPayloadSchema = z.object({
  tenant: z.string().trim().min(1).max(80).optional(),
  productionId: z.number().int().positive(),
  sceneKeyMap: z.record(z.string().trim().min(1).max(120), z.number().int().positive()).optional(),
  vocalRanges: z.array(castImportVocalRangeSchema).max(200).optional(),
  tracks: z.array(castImportTrackEntrySchema).min(1).max(300),
});

export type CastImportPayload = z.infer<typeof castImportPayloadSchema>;
export type CastImportTrackEntry = z.infer<typeof castImportTrackEntrySchema>;
export type CastImportVocalRange = z.infer<typeof castImportVocalRangeSchema>;

export interface SceneLookupCandidate {
  id: number;
  baserowId?: number | null;
  act?: string | null;
  sceneName: string;
  sortOrder?: number | null;
}

/**
 * Formats a character vocal range cleanly (e.g. "Bb2–A4").
 * Returns null if neither bound is present.
 */
export function formatVocalRange(
  bottomRange?: string | null,
  topRange?: string | null
): string | null {
  const bottom = typeof bottomRange === "string" ? bottomRange.trim() : "";
  const top = typeof topRange === "string" ? topRange.trim() : "";
  if (bottom && top) return `${bottom}–${top}`;
  if (bottom) return bottom;
  if (top) return top;
  return null;
}

/**
 * Infers a compact cast track tag ("G1", "G2", or "All") from explicit input or
 * parenthetical markers in per-scene tracks (e.g. "Jack Kelly (G2)").
 */
export function inferCastTrack(
  explicitTrack?: string | null,
  tracks?: Readonly<Record<string, string>> | null
): string {
  const explicit = typeof explicitTrack === "string" ? explicitTrack.trim() : "";
  if (explicit) return explicit;
  if (!tracks) return "All";
  let sawG1 = false;
  let sawG2 = false;
  for (const label of Object.values(tracks)) {
    if (/\(\s*G1\s*\)/i.test(label)) sawG1 = true;
    if (/\(\s*G2\s*\)/i.test(label)) sawG2 = true;
  }
  if (sawG1 && !sawG2) return "G1";
  if (sawG2 && !sawG1) return "G2";
  if (sawG1 && sawG2) return "G1/G2";
  return "All";
}

/**
 * Detects tentative track markers such as "TBD (?)" or "X?".
 */
export function isTentativeTrackLabel(label: string): boolean {
  const trimmed = label.trim();
  if (!trimmed) return false;
  return /\bTBD\b|\bX\?|\(\s*\?\s*\)|\?\s*$/i.test(trimmed);
}

/**
 * Classifies a scene assignment slotType from its track role label.
 */
export function classifySceneSlotType(label: string): "Tentative" | "Offstage" | "Assigned" {
  if (isTentativeTrackLabel(label)) return "Tentative";
  if (/^offstage$/i.test(label.trim())) return "Offstage";
  return "Assigned";
}

/**
 * Formats the stored `scene_assignments.notes` value preserving exact per-scene
 * role overrides and flagging tentative appearances clearly.
 */
export function buildSceneAssignmentNote(label: string, extraNote?: string | null): string {
  const cleanLabel = label.trim();
  const base =
    isTentativeTrackLabel(cleanLabel) && !/tentative/i.test(cleanLabel)
      ? `${cleanLabel} [Tentative X?]`
      : cleanLabel;
  const extra = typeof extraNote === "string" ? extraNote.trim() : "";
  return extra ? `${base} — ${extra}` : base;
}

function parseActNumber(actLabel?: string | null): number | null {
  if (!actLabel) return null;
  const match = actLabel.match(/(\d+)/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Resolves a track sheet scene key (e.g., "act1-sc5", "act2-sc3", "822", or exact
 * scene title) to a DB `scenes.id` scoped to the target production.
 * Checking `actN-scM` strictly by act + in-act order avoids duplicate-title
 * collisions such as two scenes both named "Medda's Theater".
 */
export function resolveTargetSceneId(
  sceneKey: string,
  orderedScenes: readonly SceneLookupCandidate[],
  sceneKeyMap?: Readonly<Record<string, number>> | null
): number | null {
  const key = sceneKey.trim();
  if (!key) return null;

  const validIds = new Set(orderedScenes.map((s) => s.id));

  // 1. Explicit sceneKeyMap override (must belong to this production)
  const mappedId = sceneKeyMap?.[key];
  if (mappedId !== undefined) {
    return validIds.has(mappedId) ? mappedId : null;
  }

  // 2. Numeric key matching PK id or baserowId
  if (/^\d+$/.test(key)) {
    const num = Number(key);
    const byId = orderedScenes.find((s) => s.id === num || s.baserowId === num);
    return byId ? byId.id : null;
  }

  // 3. actN-scM positional key (duplicate-title-safe)
  const actSceneMatch = key.match(/^act\s*(\d+)[-_ ]*sc(?:ene)?\s*(\d+)$/i);
  if (actSceneMatch) {
    const actNum = Number(actSceneMatch[1]);
    const sceneIndex = Number(actSceneMatch[2]);
    const actScenes = orderedScenes
      .filter((s) => parseActNumber(s.act) === actNum)
      .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.id - b.id);
    const target = actScenes[sceneIndex - 1];
    return target ? target.id : null;
  }

  // 4. Case-insensitive exact sceneName match
  const lower = key.toLowerCase();
  const byName = orderedScenes.find((s) => s.sceneName.trim().toLowerCase() === lower);
  return byName ? byName.id : null;
}

/**
 * Checks whether a blueprint role name matches an imported role name
 * case-insensitively (exact match preferred).
 */
export function findMatchingRoleKey(
  roleName: string,
  existingLowerMap: ReadonlyMap<string, number>
): number | null {
  const normalized = roleName.trim().toLowerCase();
  if (!normalized) return null;
  const exact = existingLowerMap.get(normalized);
  return exact !== undefined ? exact : null;
}

/**
 * Returns true if a person row lookup belongs to the requested organization ID.
 */
export function isOrgOwnedRow(
  row: { organizationId: number } | null | undefined,
  organizationId: number
): boolean {
  return Boolean(row && row.organizationId === organizationId);
}
