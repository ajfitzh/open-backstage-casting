import { and, asc, eq, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type {
  BlockingBeat,
  BlockingSetPiece,
  BlockingStageConfig,
  SceneBlockingData,
  StageZoneKey,
} from "@/db/schema/operations";
import { getOrganizationBySlugPg } from "./core-repo";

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
}

export interface BlockingCastMember {
  personId: number;
  name: string;
  roleName: string;
  allRoles: string[];
  headshot: string | null;
}

export interface BlockingBoardData {
  productionId: number;
  productionTitle: string;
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
  };

  const rawPieces = Array.isArray(obj.setPieces) ? obj.setPieces : [];
  const setPieces: BlockingSetPiece[] = rawPieces
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === "object"))
    .map((p, idx) => {
      const shape =
        p.shape === "circle" || p.shape === "block" || p.shape === "rect"
          ? p.shape
          : "rect";
      return {
        id: typeof p.id === "string" && p.id.trim() ? p.id.trim() : `piece-${idx + 1}`,
        label:
          typeof p.label === "string" && p.label.trim()
            ? p.label.trim().slice(0, 60)
            : "Set Piece",
        shape,
        x: clamp(Number(p.x ?? 50), 0, 100),
        y: clamp(Number(p.y ?? 30), 0, 100),
        w: clamp(Number(p.w ?? 14), 3, 60),
        h: clamp(Number(p.h ?? 8), 3, 60),
        rotation:
          typeof p.rotation === "number" && Number.isFinite(p.rotation)
            ? p.rotation % 360
            : 0,
        color: typeof p.color === "string" && p.color.trim() ? p.color.trim() : undefined,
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
      const positions: Record<string, { x: number; y: number }> = {};
      for (const [key, value] of Object.entries(rawPositions)) {
        if (!key || !value || typeof value !== "object") continue;
        const pos = value as Record<string, unknown>;
        const x = Number(pos.x);
        const y = Number(pos.y);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          positions[String(key)] = {
            x: Math.round(clamp(x, 0, 100) * 10) / 10,
            y: Math.round(clamp(y, 0, 100) * 10) / 10,
          };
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

      return {
        id: typeof b.id === "string" && b.id.trim() ? b.id.trim() : `beat-${idx + 1}`,
        order:
          typeof b.order === "number" && Number.isFinite(b.order) ? b.order : idx + 1,
        label:
          typeof b.label === "string" && b.label.trim()
            ? b.label.trim().slice(0, 120)
            : `Beat ${idx + 1}`,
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

  return {
    shareWithCast: Boolean(obj.shareWithCast),
    stageConfig,
    setPieces,
    beats,
    micAssignments,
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
  externalProdId: number
): Promise<BlockingBoardData | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const prod = await resolveProductionRow(org.id, externalProdId);
  if (!prod) return null;

  const db = getDb();
  const [sceneRows, assignmentRows] = await Promise.all([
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
  ]);

  const scenes: BlockingSceneItem[] = sceneRows
    .map((row) => {
      const normalized = normalizeBlockingData(row.blockingData);
      return {
        id: extId(row),
        name: row.sceneName || `Scene ${extId(row)}`,
        act: row.act || "Act 1",
        type: row.sceneType || "Scene",
        order: row.sortOrder ?? extId(row),
        pages: row.pages || "",
        shareWithCast: Boolean(normalized.shareWithCast),
        blockingData: normalized,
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
        existing.headshot = row.headshotUrl;
      }
    } else {
      castMap.set(pid, {
        personId: pid,
        name: displayName,
        roleName: roleLabel,
        allRoles: roleLabel ? [roleLabel] : [],
        headshot: row.headshotUrl || null,
      });
    }
  }

  const cast = Array.from(castMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  return {
    productionId: extId(prod),
    productionTitle: prod.title || "Active Production",
    scenes,
    cast,
  };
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
  const [sceneRow] = await db
    .select()
    .from(schema.scenes)
    .where(
      and(
        eq(schema.scenes.organizationId, org.id),
        eq(schema.scenes.productionId, prod.id),
        or(
          eq(schema.scenes.baserowId, externalSceneId),
          eq(schema.scenes.id, externalSceneId)
        )
      )
    )
    .limit(1);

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
