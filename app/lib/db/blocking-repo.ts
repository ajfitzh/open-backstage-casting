import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { toMediaUrl } from "@/app/lib/spaces-media";
import type {
  BlockingBeat,
  BlockingSetPiece,
  BlockingSetPieceOverride,
  BlockingSetPieceShape,
  BlockingSetPieceTransition,
  BlockingSetPieceVisibility,
  BlockingStageConfig,
  SceneBlockingData,
  ScriptLineBlockingState,
  ScriptLineType,
  StageZoneKey,
} from "@/db/schema/operations";
import {
  SET_PIECE_SHAPES,
  SET_PIECE_VISIBILITIES,
} from "@/app/lib/set-piece-track";
import type { WingAnchorKey } from "@/app/lib/stage-zones";
import type { VenueStageProfile } from "@/db/schema/productions";
import {
  sanitizeFixtureCueOverrides,
  sanitizeVenueLightingRig,
} from "@/app/lib/blocking-export";
import { sanitizeMusicXmlSyncState } from "@/app/lib/musicxml-sync";
import {
  normalizeScriptLineBlockingState,
  normalizeScriptLineType,
  type ParsedScriptLineInput,
  type SceneScriptLineDto,
} from "@/app/lib/blocking-script";
import {
  deriveBuildType,
  parseHeightInches,
  sanitizeVenueStageProfile,
} from "@/app/[tenant]/(main)/production/[id]/blocking/blocking-math";
import type { ActorBuildType } from "@/app/[tenant]/(main)/production/[id]/blocking/blocking-types";
import { getOrganizationBySlugPg } from "./core-repo";
import { resolveByPkThenBaserowId } from "./id-resolution";

const VALID_STAGE_ZONES = new Set<StageZoneKey>([
  "USL",
  "USC",
  "USR",
  "CSL",
  "CS",
  "CSR",
  "DSL",
  "DSC",
  "DSR",
]);

const VALID_WING_ANCHORS = new Set<WingAnchorKey>(["OFFSTAGE_SL", "OFFSTAGE_SR"]);
const VALID_SET_PIECE_SHAPES = new Set<BlockingSetPieceShape>(SET_PIECE_SHAPES);
const VALID_SET_PIECE_VISIBILITIES = new Set<BlockingSetPieceVisibility>(
  SET_PIECE_VISIBILITIES
);
const VALID_TIMING_MODES = new Set<"word" | "beat" | "transition">([
  "word",
  "beat",
  "transition",
]);

function sanitizeSetPieceTransition(
  raw: unknown
): BlockingSetPieceTransition | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const t = raw as Record<string, unknown>;
  const rotateDeltaDeg =
    typeof t.rotateDeltaDeg === "number" && Number.isFinite(t.rotateDeltaDeg)
      ? clamp(t.rotateDeltaDeg, -720, 720)
      : undefined;
  const direction =
    t.direction === "cw" || t.direction === "ccw" ? t.direction : undefined;
  const durationSec =
    typeof t.durationSec === "number" &&
    Number.isFinite(t.durationSec) &&
    t.durationSec > 0
      ? clamp(t.durationSec, 0.1, 120)
      : undefined;
  if (
    rotateDeltaDeg === undefined &&
    direction === undefined &&
    durationSec === undefined
  ) {
    return undefined;
  }
  return {
    ...(rotateDeltaDeg !== undefined ? { rotateDeltaDeg } : {}),
    ...(direction !== undefined ? { direction } : {}),
    ...(durationSec !== undefined ? { durationSec } : {}),
  };
}

export const DEFAULT_STAGE_CONFIG: BlockingStageConfig = {
  widthFt: 36,
  depthFt: 24,
  showGrid: true,
  showApron: true,
};

export interface BlockingSceneItem {
  id: number;
  name: string;
  act: string;
  type: string;
  order: number;
  pages: string;
  shareWithCast: boolean;
  blockingData: SceneBlockingData;
  scriptLines: SceneScriptLineDto[];
}

export interface BlockingCastMember {
  personId: number;
  name: string;
  roleName: string;
  allRoles: string[];
  headshot: string | null;
  heightInches: number;
  buildType: ActorBuildType;
  dateOfBirth?: string | null;
  grade?: string | null;
  tShirtSize?: string | null;
}

export interface BlockingVenueInfo {
  id: number;
  name: string;
  stageProfile: VenueStageProfile | null;
}

export interface BlockingBoardData {
  productionId: number;
  productionTitle: string;
  venue: BlockingVenueInfo | null;
  scenes: BlockingSceneItem[];
  cast: BlockingCastMember[];
}

function extId(row: { id: number; baserowId?: number | null }): number {
  return row.baserowId ?? row.id;
}

function clamp(val: number, min: number, max: number): number {
  if (!Number.isFinite(val)) return min;
  return Math.max(min, Math.min(max, val));
}

export function normalizeBlockingData(raw: unknown): SceneBlockingData {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const rawConfig =
    obj.stageConfig && typeof obj.stageConfig === "object"
      ? (obj.stageConfig as Record<string, unknown>)
      : {};

  const stageConfig: BlockingStageConfig = {
    widthFt:
      typeof rawConfig.widthFt === "number" && Number.isFinite(rawConfig.widthFt)
        ? clamp(rawConfig.widthFt, 12, 120)
        : DEFAULT_STAGE_CONFIG.widthFt,
    depthFt:
      typeof rawConfig.depthFt === "number" && Number.isFinite(rawConfig.depthFt)
        ? clamp(rawConfig.depthFt, 10, 80)
        : DEFAULT_STAGE_CONFIG.depthFt,
    showGrid:
      typeof rawConfig.showGrid === "boolean"
        ? rawConfig.showGrid
        : DEFAULT_STAGE_CONFIG.showGrid,
    showApron:
      typeof rawConfig.showApron === "boolean"
        ? rawConfig.showApron
        : DEFAULT_STAGE_CONFIG.showApron,
    ...(typeof rawConfig.wingPortalsPerSide === "number" &&
    Number.isFinite(rawConfig.wingPortalsPerSide)
      ? { wingPortalsPerSide: Math.round(clamp(rawConfig.wingPortalsPerSide, 1, 6)) }
      : {}),
    ...(typeof rawConfig.calibrationScale === "number" &&
    Number.isFinite(rawConfig.calibrationScale) &&
    rawConfig.calibrationScale > 0
      ? { calibrationScale: clamp(rawConfig.calibrationScale, 0.05, 20) }
      : {}),
    ...(typeof rawConfig.referenceUnitLabel === "string" &&
    rawConfig.referenceUnitLabel.trim()
      ? { referenceUnitLabel: rawConfig.referenceUnitLabel.trim().slice(0, 80) }
      : {}),
  };

  const rawPieces = Array.isArray(obj.setPieces) ? obj.setPieces : [];
  const setPieces: BlockingSetPiece[] = rawPieces
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
    .map((p, idx) => {
      const shape: BlockingSetPieceShape =
        typeof p.shape === "string" &&
        VALID_SET_PIECE_SHAPES.has(p.shape as BlockingSetPieceShape)
          ? (p.shape as BlockingSetPieceShape)
          : "rect";
      const visibility: BlockingSetPieceVisibility | undefined =
        typeof p.visibility === "string" &&
        VALID_SET_PIECE_VISIBILITIES.has(p.visibility as BlockingSetPieceVisibility)
          ? (p.visibility as BlockingSetPieceVisibility)
          : undefined;
      const transition = sanitizeSetPieceTransition(p.transition);
      const coordSpace =
        p.coordSpace === "feet_center" || p.coordSpace === "normalized"
          ? p.coordSpace
          : undefined;
      return {
        id: typeof p.id === "string" && p.id.trim() ? p.id.trim() : `piece-${idx + 1}`,
        label:
          typeof p.label === "string" && p.label.trim()
            ? p.label.trim().slice(0, 60)
            : "Set Piece",
        shape,
        // Relaxed [-60, 160] range preserves offstage wing staging coordinates.
        x: clamp(Number(p.x ?? 50), -60, 160),
        y: clamp(Number(p.y ?? 30), -60, 160),
        w: clamp(Number(p.w ?? 14), 1, 100),
        h: clamp(Number(p.h ?? 8), 1, 100),
        rotation:
          typeof p.rotation === "number" && Number.isFinite(p.rotation)
            ? p.rotation % 360
            : 0,
        color: typeof p.color === "string" && p.color.trim() ? p.color.trim() : undefined,
        ...(coordSpace ? { coordSpace } : {}),
        ...(typeof p.widthFt === "number" && Number.isFinite(p.widthFt) && p.widthFt > 0
          ? { widthFt: clamp(p.widthFt, 0.25, 120) }
          : {}),
        ...(typeof p.depthFt === "number" && Number.isFinite(p.depthFt) && p.depthFt > 0
          ? { depthFt: clamp(p.depthFt, 0.25, 120) }
          : {}),
        ...(typeof p.heightFt === "number" && Number.isFinite(p.heightFt) && p.heightFt > 0
          ? { heightFt: clamp(p.heightFt, 0.25, 60) }
          : {}),
        ...(typeof p.attachedToId === "string" && p.attachedToId.trim()
          ? { attachedToId: p.attachedToId.trim().slice(0, 80) }
          : {}),
        ...(visibility ? { visibility } : {}),
        ...(transition ? { transition } : {}),
      };
    });

  const rawBeats = Array.isArray(obj.beats) ? obj.beats : [];
  const beats: BlockingBeat[] = rawBeats
    .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === "object"))
    .map((b, idx) => {
      const rawPositions =
        b.positions && typeof b.positions === "object"
          ? (b.positions as Record<string, unknown>)
          : {};
      const positions: BlockingBeat["positions"] = {};
      for (const [key, value] of Object.entries(rawPositions)) {
        if (!key || !value || typeof value !== "object") continue;
        const pos = value as Record<string, unknown>;
        const x = Number(pos.x);
        const y = Number(pos.y);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          const rawFacing = pos.facingDeg !== undefined ? Number(pos.facingDeg) : NaN;
          const entry: BlockingBeat["positions"][string] = {
            x: Math.round(clamp(x, 0, 100) * 10) / 10,
            y: Math.round(clamp(y, 0, 100) * 10) / 10,
          };
          if (Number.isFinite(rawFacing)) {
            entry.facingDeg = Math.round((((rawFacing % 360) + 360) % 360) * 10) / 10;
          }
          if (typeof pos.entryWing === "string" && VALID_WING_ANCHORS.has(pos.entryWing as WingAnchorKey)) {
            entry.entryWing = pos.entryWing as WingAnchorKey;
          }
          if (typeof pos.exitWing === "string" && VALID_WING_ANCHORS.has(pos.exitWing as WingAnchorKey)) {
            entry.exitWing = pos.exitWing as WingAnchorKey;
          }
          positions[String(key)] = entry;
        }
      }

      const rawLightingZones =
        b.lightingZones && typeof b.lightingZones === "object"
          ? (b.lightingZones as Record<string, unknown>)
          : {};
      const lightingZones: Partial<Record<StageZoneKey, string>> = {};
      for (const [zKey, zVal] of Object.entries(rawLightingZones)) {
        if (
          VALID_STAGE_ZONES.has(zKey as StageZoneKey) &&
          typeof zVal === "string" &&
          zVal.trim()
        ) {
          lightingZones[zKey as StageZoneKey] = zVal.trim().slice(0, 30);
        }
      }

      const fixtureOverrides = sanitizeFixtureCueOverrides(b.fixtureOverrides);
      const rawDuration =
        b.durationSec !== undefined &&
        b.durationSec !== null &&
        b.durationSec !== ""
          ? Number(b.durationSec)
          : NaN;
      const durationSec =
        Number.isFinite(rawDuration) && rawDuration > 0
          ? Math.round(rawDuration * 100) / 100
          : undefined;

      const rawAnchor =
        b.triggerAnchor && typeof b.triggerAnchor === "object"
          ? (b.triggerAnchor as Record<string, unknown>)
          : null;
      let triggerAnchor: BlockingBeat["triggerAnchor"] = undefined;
      if (rawAnchor) {
        const lineId =
          typeof rawAnchor.lineId === "string" && rawAnchor.lineId.trim()
            ? rawAnchor.lineId.trim().slice(0, 80)
            : undefined;
        const wordIndexRaw =
          rawAnchor.wordIndex !== undefined && rawAnchor.wordIndex !== null && rawAnchor.wordIndex !== ""
            ? Number(rawAnchor.wordIndex)
            : NaN;
        const wordIndex =
          Number.isFinite(wordIndexRaw) && wordIndexRaw >= 0
            ? Math.floor(wordIndexRaw)
            : undefined;
        const timingMode =
          typeof rawAnchor.timingMode === "string" &&
          VALID_TIMING_MODES.has(rawAnchor.timingMode as "word" | "beat" | "transition")
            ? (rawAnchor.timingMode as "word" | "beat" | "transition")
            : undefined;
        if (lineId !== undefined || wordIndex !== undefined || timingMode !== undefined) {
          triggerAnchor = {
            ...(lineId !== undefined ? { lineId } : {}),
            ...(wordIndex !== undefined ? { wordIndex } : {}),
            ...(timingMode !== undefined ? { timingMode } : {}),
          };
        }
      }

      const rawSetPieceStates =
        b.setPieceStates && typeof b.setPieceStates === "object"
          ? (b.setPieceStates as Record<string, unknown>)
          : null;
      let setPieceStates: Record<string, BlockingSetPieceOverride> | undefined = undefined;
      if (rawSetPieceStates) {
        const cleaned: Record<string, BlockingSetPieceOverride> = {};
        for (const [pieceId, rawOv] of Object.entries(rawSetPieceStates)) {
          if (!pieceId || !rawOv || typeof rawOv !== "object") continue;
          const ov = rawOv as Record<string, unknown>;
          const entry: BlockingSetPieceOverride = {};
          if (typeof ov.x === "number" && Number.isFinite(ov.x)) {
            entry.x = clamp(ov.x, -60, 160);
          }
          if (typeof ov.y === "number" && Number.isFinite(ov.y)) {
            entry.y = clamp(ov.y, -60, 160);
          }
          if (typeof ov.rotation === "number" && Number.isFinite(ov.rotation)) {
            entry.rotation = ov.rotation % 360;
          }
          if (
            typeof ov.visibility === "string" &&
            VALID_SET_PIECE_VISIBILITIES.has(ov.visibility as BlockingSetPieceVisibility)
          ) {
            entry.visibility = ov.visibility as BlockingSetPieceVisibility;
          }
          if (ov.attachedToId === null) {
            entry.attachedToId = null;
          } else if (typeof ov.attachedToId === "string" && ov.attachedToId.trim()) {
            entry.attachedToId = ov.attachedToId.trim().slice(0, 80);
          }
          const trans = sanitizeSetPieceTransition(ov.transition);
          if (trans) entry.transition = trans;
          if (Object.keys(entry).length > 0) {
            cleaned[String(pieceId)] = entry;
          }
        }
        if (Object.keys(cleaned).length > 0) {
          setPieceStates = cleaned;
        }
      }

      return {
        id: typeof b.id === "string" && b.id.trim() ? b.id.trim() : `beat-${idx + 1}`,
        order:
          typeof b.order === "number" && Number.isFinite(b.order) ? b.order : idx + 1,
        label:
          typeof b.label === "string" && b.label.trim()
            ? b.label.trim().slice(0, 120)
            : `Beat ${idx + 1}`,
        ...(durationSec !== undefined ? { durationSec } : {}),
        pageRef:
          typeof b.pageRef === "string" ? b.pageRef.trim().slice(0, 40) : "",
        cueLine:
          typeof b.cueLine === "string" ? b.cueLine.trim().slice(0, 400) : "",
        notes: typeof b.notes === "string" ? b.notes.trim().slice(0, 800) : "",
        lightingCue:
          typeof b.lightingCue === "string" ? b.lightingCue.trim().slice(0, 80) : "",
        soundCueNumber:
          typeof b.soundCueNumber === "string"
            ? b.soundCueNumber.trim().slice(0, 40)
            : "",
        soundCueTitle:
          typeof b.soundCueTitle === "string"
            ? b.soundCueTitle.trim().slice(0, 120)
            : "",
        audioUrl:
          typeof b.audioUrl === "string" ? b.audioUrl.trim().slice(0, 1000) : "",
        lightingZones,
        ...(fixtureOverrides && fixtureOverrides.length > 0 ? { fixtureOverrides } : {}),
        ...(triggerAnchor ? { triggerAnchor } : {}),
        ...(setPieceStates ? { setPieceStates } : {}),
        positions,
      };
    })
    .sort((a, b) => a.order - b.order)
    .map((b, idx) => ({ ...b, order: idx + 1 }));

  const rawMics =
    obj.micAssignments && typeof obj.micAssignments === "object"
      ? (obj.micAssignments as Record<string, unknown>)
      : {};
  const micAssignments: Record<string, number> = {};
  for (const [personKey, channelVal] of Object.entries(rawMics)) {
    const ch = Math.round(Number(channelVal));
    if (personKey && Number.isFinite(ch) && ch >= 1 && ch <= 16) {
      micAssignments[String(personKey)] = ch;
    }
  }

  const rigConfig = sanitizeVenueLightingRig(obj.rigConfig);
  const musicXmlSync = sanitizeMusicXmlSyncState(obj.musicXmlSync);

  return {
    shareWithCast: Boolean(obj.shareWithCast),
    stageConfig,
    ...(rigConfig ? { rigConfig } : {}),
    setPieces,
    beats,
    micAssignments,
    ...(musicXmlSync ? { musicXmlSync } : {}),
  };
}

async function resolveProductionRow(orgId: number, externalProdId: number) {
  const db = getDb();
  const [byId] = await db
    .select()
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.id, externalProdId)
      )
    )
    .limit(1);
  if (byId) return byId;

  const [byBaserow] = await db
    .select()
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.baserowId, externalProdId)
      )
    )
    .limit(1);
  return byBaserow ?? null;
}

export async function getBlockingBoardDataPg(
  tenantSlug: string,
  externalProdId: number,
  options?: { sharedOnly?: boolean }
): Promise<BlockingBoardData | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const prod = await resolveProductionRow(org.id, externalProdId);
  if (!prod) return null;

  const db = getDb();
  const [sceneRows, assignmentRows, venueRow] = await Promise.all([
    db
      .select()
      .from(schema.scenes)
      .where(
        and(
          eq(schema.scenes.organizationId, org.id),
          eq(schema.scenes.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.scenes.sortOrder), asc(schema.scenes.id)),
    db
      .select({
        personId: schema.people.id,
        personBaserowId: schema.people.baserowId,
        fullName: schema.people.fullName,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        headshotUrl: schema.people.headshotUrl,
        heightInches: schema.people.heightInches,
        tShirtSize: schema.people.tShirtSize,
        dateOfBirth: schema.people.dateOfBirth,
        roleName: schema.blueprintRoles.roleName,
      })
      .from(schema.assignments)
      .innerJoin(schema.people, eq(schema.assignments.personId, schema.people.id))
      .leftJoin(
        schema.blueprintRoles,
        eq(schema.assignments.roleId, schema.blueprintRoles.id)
      )
      .where(
        and(
          eq(schema.assignments.organizationId, org.id),
          eq(schema.assignments.productionId, prod.id)
        )
      ),
    prod.venueId
      ? (async () => {
          const venueId = prod.venueId!;
          const {
            VENUE_PROFILE_REVALIDATE_SECONDS,
            runWithTaggedCache,
            venueProfileCacheTag,
          } = await import("@/app/lib/cache-tags");
          return runWithTaggedCache(
            ["venue-profile", String(org.id), String(venueId)],
            [venueProfileCacheTag(venueId)],
            VENUE_PROFILE_REVALIDATE_SECONDS,
            async () =>
              db
                .select({
                  id: schema.venues.id,
                  name: schema.venues.name,
                  stageProfile: schema.venues.stageProfile,
                })
                .from(schema.venues)
                .where(
                  and(
                    eq(schema.venues.organizationId, org.id),
                    eq(schema.venues.id, venueId)
                  )
                )
                .limit(1)
                .then((rows) => rows[0] ?? null)
                .catch(async () => {
                  const fallbackRows = await db
                    .select({
                      id: schema.venues.id,
                      name: schema.venues.name,
                    })
                    .from(schema.venues)
                    .where(
                      and(
                        eq(schema.venues.organizationId, org.id),
                        eq(schema.venues.id, venueId)
                      )
                    )
                    .limit(1)
                    .catch(() => []);
                  const row = fallbackRows[0];
                  return row ? { id: row.id, name: row.name, stageProfile: null } : null;
                })
          );
        })()
      : Promise.resolve(null),
  ]);

  const visibleSceneRows = options?.sharedOnly
    ? sceneRows.filter((row) => normalizeBlockingData(row.blockingData).shareWithCast)
    : sceneRows;

  const internalSceneIds = visibleSceneRows.map((s) => s.id);
  const internalPersonIds = Array.from(
    new Set(assignmentRows.map((row) => row.personId))
  );

  const [scriptLineRows, auditionRows, measurementRows] = await Promise.all([
    internalSceneIds.length > 0
      ? db
          .select()
          .from(schema.sceneScriptLines)
          .where(
            and(
              eq(schema.sceneScriptLines.organizationId, org.id),
              inArray(schema.sceneScriptLines.sceneId, internalSceneIds)
            )
          )
          .orderBy(
            asc(schema.sceneScriptLines.sortOrder),
            asc(schema.sceneScriptLines.id)
          )
          .catch(() => [])
      : Promise.resolve([]),
    internalPersonIds.length > 0
      ? db
          .select({
            performerId: schema.auditions.performerId,
            grade: schema.auditions.grade,
          })
          .from(schema.auditions)
          .where(
            and(
              eq(schema.auditions.organizationId, org.id),
              eq(schema.auditions.productionId, prod.id),
              inArray(schema.auditions.performerId, internalPersonIds)
            )
          )
          .catch(() => [])
      : Promise.resolve([]),
    internalPersonIds.length > 0
      ? db
          .select({
            personId: schema.measurements.personId,
            height: schema.measurements.height,
            chest: schema.measurements.chest,
            waist: schema.measurements.waist,
          })
          .from(schema.measurements)
          .where(
            and(
              eq(schema.measurements.organizationId, org.id),
              inArray(schema.measurements.personId, internalPersonIds)
            )
          )
          .orderBy(desc(schema.measurements.createdAt), desc(schema.measurements.id))
          .catch(() => [])
      : Promise.resolve([]),
  ]);

  const gradeByInternalPersonId = new Map<number, string>();
  for (const row of auditionRows) {
    if (row.performerId && row.grade?.trim() && !gradeByInternalPersonId.has(row.performerId)) {
      gradeByInternalPersonId.set(row.performerId, row.grade.trim());
    }
  }

  const latestMeasurementByPersonId = new Map<
    number,
    { height: number | null; chest: number | null; waist: number | null }
  >();
  for (const row of measurementRows) {
    if (row.personId && !latestMeasurementByPersonId.has(row.personId)) {
      latestMeasurementByPersonId.set(row.personId, {
        height: row.height ?? null,
        chest: row.chest ?? null,
        waist: row.waist ?? null,
      });
    }
  }

  const linesByInternalSceneId = new Map<number, SceneScriptLineDto[]>();
  for (const row of scriptLineRows) {
    const list = linesByInternalSceneId.get(row.sceneId) ?? [];
    list.push({
      id: row.id,
      sceneId: row.sceneId,
      sortOrder: row.sortOrder,
      lineType: normalizeScriptLineType(row.lineType),
      characterName: row.characterName ?? null,
      lineText: row.lineText,
      blockingState: normalizeScriptLineBlockingState(row.blockingState),
      updatedAt: row.updatedAt ? row.updatedAt.toISOString() : undefined,
    });
    linesByInternalSceneId.set(row.sceneId, list);
  }

  const scenes: BlockingSceneItem[] = visibleSceneRows
    .map((row) => {
      const normalized = normalizeBlockingData(row.blockingData);
      const externalSceneId = extId(row);
      const rawLines = linesByInternalSceneId.get(row.id) ?? [];
      return {
        id: externalSceneId,
        name: row.sceneName || `Scene ${externalSceneId}`,
        act: row.act || "Act 1",
        type: row.sceneType || "Scene",
        order: row.sortOrder ?? externalSceneId,
        pages: row.pages || "",
        shareWithCast: Boolean(normalized.shareWithCast),
        blockingData: normalized,
        scriptLines: rawLines.map((line) => ({ ...line, sceneId: externalSceneId })),
      };
    })
    .sort((a, b) => a.order - b.order);

  const castMap = new Map<number, BlockingCastMember>();
  for (const row of assignmentRows) {
    const pid = row.personBaserowId ?? row.personId;
    const displayName =
      row.fullName?.trim() ||
      `${row.firstName || ""} ${row.lastName || ""}`.trim() ||
      "Unknown Performer";
    const roleLabel = row.roleName?.trim() || "Ensemble";

    const existing = castMap.get(pid);
    if (existing) {
      if (roleLabel && !existing.allRoles.includes(roleLabel)) {
        existing.allRoles.push(roleLabel);
        existing.roleName = existing.allRoles.join(" / ");
      }
      if (!existing.headshot && row.headshotUrl) {
        existing.headshot = toMediaUrl(row.headshotUrl) || null;
      }
    } else {
      const grade = gradeByInternalPersonId.get(row.personId) ?? null;
      const latestMeasurement = latestMeasurementByPersonId.get(row.personId);
      const resolvedHeightInches = parseHeightInches(
        row.heightInches ?? latestMeasurement?.height,
        {
          dateOfBirth: row.dateOfBirth,
          grade,
        }
      );
      const resolvedBuildType = deriveBuildType({
        heightInches: resolvedHeightInches,
        tShirtSize: row.tShirtSize,
        chestInches: latestMeasurement?.chest,
        waistInches: latestMeasurement?.waist,
        dateOfBirth: row.dateOfBirth,
        grade,
      });

      castMap.set(pid, {
        personId: pid,
        name: displayName,
        roleName: roleLabel,
        allRoles: roleLabel ? [roleLabel] : [],
        headshot: toMediaUrl(row.headshotUrl) || null,
        heightInches: resolvedHeightInches,
        buildType: resolvedBuildType,
        dateOfBirth: row.dateOfBirth || null,
        grade,
        tShirtSize: row.tShirtSize || null,
      });
    }
  }

  const cast = Array.from(castMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  const venue: BlockingVenueInfo | null = venueRow
    ? {
        id: venueRow.id,
        name: venueRow.name,
        stageProfile: sanitizeVenueStageProfile(venueRow.stageProfile),
      }
    : null;

  return {
    productionId: extId(prod),
    productionTitle: prod.title || "Active Production",
    venue,
    scenes,
    cast,
  };
}

export async function saveVenueStageProfilePg(
  tenantSlug: string,
  venueId: number,
  rawProfile: VenueStageProfile
): Promise<
  { ok: true; stageProfile: VenueStageProfile } | { ok: false; error: string }
> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ok: false, error: "Organization not found." };

  const sanitized = sanitizeVenueStageProfile(rawProfile);
  if (!sanitized) {
    return { ok: false, error: "Invalid venue stage profile." };
  }

  const db = getDb();
  const [updated] = await db
    .update(schema.venues)
    .set({ stageProfile: sanitized })
    .where(
      and(
        eq(schema.venues.organizationId, org.id),
        eq(schema.venues.id, venueId)
      )
    )
    .returning({
      id: schema.venues.id,
    });

  if (!updated) {
    return { ok: false, error: "Venue not found in this organization." };
  }

  const { revalidateCacheTag, venueProfileCacheTag } = await import("@/app/lib/cache-tags");
  await revalidateCacheTag(venueProfileCacheTag(venueId));

  return { ok: true, stageProfile: sanitized };
}

export async function saveSceneBlockingDataPg(
  tenantSlug: string,
  externalProdId: number,
  externalSceneId: number,
  rawData: SceneBlockingData
): Promise<{ ok: true; blockingData: SceneBlockingData } | { ok: false; error: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ok: false, error: "Organization not found." };

  const prod = await resolveProductionRow(org.id, externalProdId);
  if (!prod) return { ok: false, error: "Production not found." };

  const db = getDb();
  const sceneRow = await resolveSceneRow(org.id, prod.id, externalSceneId);

  if (!sceneRow) {
    return { ok: false, error: "Scene not found in this production." };
  }

  const normalized = normalizeBlockingData(rawData);

  await db
    .update(schema.scenes)
    .set({ blockingData: normalized })
    .where(eq(schema.scenes.id, sceneRow.id));

  return { ok: true, blockingData: normalized };
}

export async function getSharedBlockingProductionIdsPg(
  tenantSlug: string,
  externalProdIds: number[]
): Promise<number[]> {
  const uniqueExternalIds = Array.from(
    new Set(externalProdIds.filter((id) => Number.isFinite(id) && id > 0))
  );
  if (uniqueExternalIds.length === 0) return [];

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const db = getDb();
  const prods = await db
    .select({
      id: schema.productions.id,
      baserowId: schema.productions.baserowId,
    })
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, org.id));

  const internalToExternal = new Map<number, number>();
  for (const prod of prods) {
    const ext = extId(prod);
    if (uniqueExternalIds.includes(ext) || uniqueExternalIds.includes(prod.id)) {
      internalToExternal.set(prod.id, ext);
    }
  }

  if (internalToExternal.size === 0) return [];

  const sceneRows = await db
    .select({
      productionId: schema.scenes.productionId,
      blockingData: schema.scenes.blockingData,
    })
    .from(schema.scenes)
    .where(eq(schema.scenes.organizationId, org.id));

  const shared = new Set<number>();
  for (const row of sceneRows) {
    if (!row.productionId) continue;
    const ext = internalToExternal.get(row.productionId);
    if (!ext) continue;
    const raw = row.blockingData as { shareWithCast?: unknown } | null;
    if (raw && raw.shareWithCast === true) {
      shared.add(ext);
    }
  }

  return Array.from(shared);
}

async function resolveSceneRow(
  orgId: number,
  prodId: number,
  externalSceneId: number
) {
  const db = getDb();
  return resolveByPkThenBaserowId(
    async () => {
      const [row] = await db
        .select()
        .from(schema.scenes)
        .where(
          and(
            eq(schema.scenes.organizationId, orgId),
            eq(schema.scenes.productionId, prodId),
            eq(schema.scenes.id, externalSceneId)
          )
        )
        .limit(1);
      return row ?? null;
    },
    async () => {
      const [row] = await db
        .select()
        .from(schema.scenes)
        .where(
          and(
            eq(schema.scenes.organizationId, orgId),
            eq(schema.scenes.productionId, prodId),
            eq(schema.scenes.baserowId, externalSceneId)
          )
        )
        .limit(1);
      return row ?? null;
    }
  );
}

function mapScriptLineRow(
  row: typeof schema.sceneScriptLines.$inferSelect,
  externalSceneId: number
): SceneScriptLineDto {
  return {
    id: row.id,
    sceneId: externalSceneId,
    sortOrder: row.sortOrder,
    lineType: normalizeScriptLineType(row.lineType),
    characterName: row.characterName ?? null,
    lineText: row.lineText,
    blockingState: normalizeScriptLineBlockingState(row.blockingState),
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : undefined,
  };
}

export async function bulkImportSceneScriptPg(
  tenantSlug: string,
  externalProdId: number,
  externalSceneId: number,
  parsedLines: ParsedScriptLineInput[],
  mode: "replace" | "append" = "replace"
): Promise<{ ok: true; lines: SceneScriptLineDto[] } | { ok: false; error: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ok: false, error: "Organization not found." };

  const prod = await resolveProductionRow(org.id, externalProdId);
  if (!prod) return { ok: false, error: "Production not found." };

  const sceneRow = await resolveSceneRow(org.id, prod.id, externalSceneId);
  if (!sceneRow) return { ok: false, error: "Scene not found in this production." };

  const db = getDb();
  let startOrder = 1;

  if (mode === "replace") {
    await db
      .delete(schema.sceneScriptLines)
      .where(
        and(
          eq(schema.sceneScriptLines.organizationId, org.id),
          eq(schema.sceneScriptLines.sceneId, sceneRow.id)
        )
      );
  } else {
    const existing = await db
      .select({ sortOrder: schema.sceneScriptLines.sortOrder })
      .from(schema.sceneScriptLines)
      .where(
        and(
          eq(schema.sceneScriptLines.organizationId, org.id),
          eq(schema.sceneScriptLines.sceneId, sceneRow.id)
        )
      );
    const maxOrder = existing.reduce((acc, r) => Math.max(acc, r.sortOrder), 0);
    startOrder = maxOrder + 1;
  }

  if (parsedLines.length > 0) {
    const values = parsedLines.map((line, idx) => ({
      organizationId: org.id,
      sceneId: sceneRow.id,
      sortOrder: startOrder + idx,
      lineType: normalizeScriptLineType(line.lineType),
      characterName:
        line.lineType === "stage_direction"
          ? null
          : line.characterName?.trim().slice(0, 80) || null,
      lineText: line.lineText.trim().slice(0, 1200),
      blockingState: normalizeScriptLineBlockingState(line.blockingState),
    }));

    await db.insert(schema.sceneScriptLines).values(values);
  }

  const allRows = await db
    .select()
    .from(schema.sceneScriptLines)
    .where(
      and(
        eq(schema.sceneScriptLines.organizationId, org.id),
        eq(schema.sceneScriptLines.sceneId, sceneRow.id)
      )
    )
    .orderBy(asc(schema.sceneScriptLines.sortOrder), asc(schema.sceneScriptLines.id));

  const extScene = extId(sceneRow);
  return {
    ok: true,
    lines: allRows.map((row) => mapScriptLineRow(row, extScene)),
  };
}

export async function saveLineBlockingPg(
  tenantSlug: string,
  lineId: number,
  blockingState: ScriptLineBlockingState | null
): Promise<{ ok: true; line: SceneScriptLineDto } | { ok: false; error: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ok: false, error: "Organization not found." };

  const db = getDb();
  const [existing] = await db
    .select({
      line: schema.sceneScriptLines,
      sceneBaserowId: schema.scenes.baserowId,
      sceneId: schema.scenes.id,
    })
    .from(schema.sceneScriptLines)
    .innerJoin(schema.scenes, eq(schema.sceneScriptLines.sceneId, schema.scenes.id))
    .where(
      and(
        eq(schema.sceneScriptLines.organizationId, org.id),
        eq(schema.sceneScriptLines.id, lineId)
      )
    )
    .limit(1);

  if (!existing) {
    return { ok: false, error: "Script line not found." };
  }

  const normalized =
    blockingState === null ? null : normalizeScriptLineBlockingState(blockingState);

  const [updated] = await db
    .update(schema.sceneScriptLines)
    .set({
      blockingState: normalized,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.sceneScriptLines.organizationId, org.id),
        eq(schema.sceneScriptLines.id, lineId)
      )
    )
    .returning();

  if (!updated) {
    return { ok: false, error: "Failed to update script line." };
  }

  const extScene = existing.sceneBaserowId ?? existing.sceneId;
  return { ok: true, line: mapScriptLineRow(updated, extScene) };
}

export async function upsertScriptLinePg(
  tenantSlug: string,
  externalProdId: number,
  input: {
    id?: number;
    sceneId: number;
    sortOrder?: number;
    lineType?: ScriptLineType;
    characterName?: string | null;
    lineText: string;
    blockingState?: ScriptLineBlockingState | null;
  }
): Promise<{ ok: true; line: SceneScriptLineDto } | { ok: false; error: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ok: false, error: "Organization not found." };

  const prod = await resolveProductionRow(org.id, externalProdId);
  if (!prod) return { ok: false, error: "Production not found." };

  const sceneRow = await resolveSceneRow(org.id, prod.id, input.sceneId);
  if (!sceneRow) return { ok: false, error: "Scene not found in this production." };

  const trimmedText = input.lineText?.trim();
  if (!trimmedText) {
    return { ok: false, error: "Line text is required." };
  }

  const lineType = normalizeScriptLineType(input.lineType);
  const characterName =
    lineType === "stage_direction"
      ? null
      : input.characterName?.trim().slice(0, 80) || null;
  const db = getDb();
  const extScene = extId(sceneRow);

  if (input.id && Number.isFinite(input.id) && input.id > 0) {
    const updatePayload: Partial<typeof schema.sceneScriptLines.$inferInsert> = {
      lineType,
      characterName,
      lineText: trimmedText.slice(0, 1200),
      updatedAt: new Date(),
    };
    if (input.sortOrder !== undefined && Number.isFinite(input.sortOrder)) {
      updatePayload.sortOrder = Math.round(input.sortOrder);
    }
    if (input.blockingState !== undefined) {
      updatePayload.blockingState = normalizeScriptLineBlockingState(
        input.blockingState
      );
    }

    const [updated] = await db
      .update(schema.sceneScriptLines)
      .set(updatePayload)
      .where(
        and(
          eq(schema.sceneScriptLines.organizationId, org.id),
          eq(schema.sceneScriptLines.sceneId, sceneRow.id),
          eq(schema.sceneScriptLines.id, input.id)
        )
      )
      .returning();

    if (!updated) {
      return { ok: false, error: "Script line not found." };
    }
    return { ok: true, line: mapScriptLineRow(updated, extScene) };
  }

  // Insert new line
  let sortOrder = input.sortOrder;
  if (sortOrder === undefined || !Number.isFinite(sortOrder)) {
    const existing = await db
      .select({ sortOrder: schema.sceneScriptLines.sortOrder })
      .from(schema.sceneScriptLines)
      .where(
        and(
          eq(schema.sceneScriptLines.organizationId, org.id),
          eq(schema.sceneScriptLines.sceneId, sceneRow.id)
        )
      );
    sortOrder = existing.reduce((acc, r) => Math.max(acc, r.sortOrder), 0) + 1;
  }

  const [inserted] = await db
    .insert(schema.sceneScriptLines)
    .values({
      organizationId: org.id,
      sceneId: sceneRow.id,
      sortOrder: Math.round(sortOrder),
      lineType,
      characterName,
      lineText: trimmedText.slice(0, 1200),
      blockingState:
        input.blockingState !== undefined
          ? normalizeScriptLineBlockingState(input.blockingState)
          : null,
    })
    .returning();

  return { ok: true, line: mapScriptLineRow(inserted, extScene) };
}

export async function deleteScriptLinePg(
  tenantSlug: string,
  lineId: number
): Promise<{ ok: true } | { ok: false; error: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ok: false, error: "Organization not found." };

  const db = getDb();
  const deleted = await db
    .delete(schema.sceneScriptLines)
    .where(
      and(
        eq(schema.sceneScriptLines.organizationId, org.id),
        eq(schema.sceneScriptLines.id, lineId)
      )
    )
    .returning({ id: schema.sceneScriptLines.id });

  if (deleted.length === 0) {
    return { ok: false, error: "Script line not found." };
  }
  return { ok: true };
}

export async function reorderScriptLinesPg(
  tenantSlug: string,
  externalProdId: number,
  externalSceneId: number,
  orderedLineIds: number[]
): Promise<{ ok: true; lines: SceneScriptLineDto[] } | { ok: false; error: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ok: false, error: "Organization not found." };

  const prod = await resolveProductionRow(org.id, externalProdId);
  if (!prod) return { ok: false, error: "Production not found." };

  const sceneRow = await resolveSceneRow(org.id, prod.id, externalSceneId);
  if (!sceneRow) return { ok: false, error: "Scene not found in this production." };

  const db = getDb();
  const now = new Date();
  for (let i = 0; i < orderedLineIds.length; i += 1) {
    const lineId = orderedLineIds[i];
    if (!Number.isFinite(lineId) || lineId <= 0) continue;
    await db
      .update(schema.sceneScriptLines)
      .set({ sortOrder: i + 1, updatedAt: now })
      .where(
        and(
          eq(schema.sceneScriptLines.organizationId, org.id),
          eq(schema.sceneScriptLines.sceneId, sceneRow.id),
          eq(schema.sceneScriptLines.id, lineId)
        )
      );
  }

  const allRows = await db
    .select()
    .from(schema.sceneScriptLines)
    .where(
      and(
        eq(schema.sceneScriptLines.organizationId, org.id),
        eq(schema.sceneScriptLines.sceneId, sceneRow.id)
      )
    )
    .orderBy(asc(schema.sceneScriptLines.sortOrder), asc(schema.sceneScriptLines.id));

  const extScene = extId(sceneRow);
  return {
    ok: true,
    lines: allRows.map((row) => mapScriptLineRow(row, extScene)),
  };
}
