import { NextRequest, NextResponse } from "next/server";
import { getBlockingBoardDataPg } from "@/app/lib/db/blocking-repo";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { getUserProductionRolePg } from "@/app/lib/db/productions-repo";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { canAccessShowScript } from "@/app/lib/permissions";
import { isPostgresEnabled, getDb, schema } from "@/db";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import { and, eq, inArray } from "drizzle-orm";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  return Number.isInteger(value) && value > 0 ? value : null;
}

async function isCastForProduction(
  organizationId: number,
  personExternalId: number,
  productionExternalId: number
): Promise<boolean> {
  const db = getDb();
  const [person, production] = await Promise.all([
    resolveOrgRowByPkThenBaserowId(db, schema.people, organizationId, personExternalId),
    resolveOrgRowByPkThenBaserowId(db, schema.productions, organizationId, productionExternalId),
  ]);
  if (!person || !production) return false;

  const candidatePersonIds: number[] = [person.id];
  if (person.familyId != null) {
    const familyRows = await db
      .select({ id: schema.people.id })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, organizationId),
          eq(schema.people.familyId, person.familyId)
        )
      );
    for (const row of familyRows) {
      if (!candidatePersonIds.includes(row.id)) candidatePersonIds.push(row.id);
    }
  }

  const [assignment] = await db
    .select({ id: schema.assignments.id })
    .from(schema.assignments)
    .where(
      and(
        eq(schema.assignments.organizationId, organizationId),
        inArray(schema.assignments.personId, candidatePersonIds),
        eq(schema.assignments.productionId, production.id)
      )
    )
    .limit(1);

  return Boolean(assignment);
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ productionId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
    const { productionId: rawId } = await context.params;
    const productionId = parsePositiveInt(rawId);
    if (productionId == null) {
      return json({ error: "Valid productionId is required." }, 400);
    }

    if (!isPostgresEnabled()) {
      return json({ productionId, stageWidthFt: 36, stageDepthFt: 24, beats: [] });
    }

    const profile = await getTenantAccessProfilePg(bearer.tenant, bearer.email);
    const personId = Number(profile?.id);
    const hasPerson = Boolean(profile) && Number.isInteger(personId) && personId > 0;
    const org = await getOrganizationBySlugPg(bearer.tenant);

    const [productionRole, castMember] = await Promise.all([
      hasPerson ? getUserProductionRolePg(bearer.tenant, personId, productionId) : Promise.resolve(null),
      hasPerson && org
        ? isCastForProduction(org.id, personId, productionId)
        : Promise.resolve(false),
    ]);

    const allowed = canAccessShowScript({
      isAuthenticated: Boolean(profile),
      globalRole: profile?.roles ?? null,
      productionRole,
      isOnShowTeam: Boolean(productionRole),
      isCastForProduction: castMember,
    });

    if (!allowed) {
      return json({ error: "You do not have access to this production's blocking." }, 403);
    }

    const isStaffViewer = bearer.scope === "staff" || Boolean(productionRole);
    const board = await getBlockingBoardDataPg(bearer.tenant, productionId, {
      sharedOnly: !isStaffViewer,
    });

    if (!board) {
      return json({ productionId, stageWidthFt: 36, stageDepthFt: 24, beats: [] });
    }

    const castNameById = new Map<string, string>();
    for (const member of board.cast) {
      const displayName = member.roleName
        ? `${member.name} (${member.roleName})`
        : member.name;
      castNameById.set(String(member.personId), displayName);
      castNameById.set(member.name.toLowerCase(), displayName);
      if (member.roleName) {
        castNameById.set(member.roleName.toLowerCase(), displayName);
      }
    }

    const beats: Array<{
      id: number;
      sceneName: string | null;
      label: string;
      cueLine: string | null;
      notes: string | null;
      bpm: number | null;
      countNotes: string | null;
      timestampSec: number;
      setPieceStates?: Record<
        string,
        {
          x?: number;
          y?: number;
          rotation?: number;
          visibility?: string;
          attachedToId?: string | null;
          transition?: {
            rotateDeltaDeg?: number;
            direction?: "cw" | "ccw";
            durationSec?: number;
          };
        }
      >;
      positions: Array<{
        actorName: string;
        x: number;
        y: number;
        facingDeg: number | null;
        choreoMove: string | null;
        choreoDirection: string | null;
        choreoRippleOffset: number | null;
      }>;
    }> = [];

    const setPieces: Array<{
      id: string;
      sceneName: string | null;
      label: string;
      shape: string;
      x: number;
      y: number;
      w: number;
      h: number;
      rotation: number;
      color: string | null;
      visibility?: string;
      attachedToId?: string;
      widthFt?: number;
      depthFt?: number;
      heightFt?: number;
      transition?: {
        rotateDeltaDeg?: number;
        direction?: "cw" | "ccw";
        durationSec?: number;
      };
    }> = [];

    let nextId = 1;
    let cumulativeSec = 0;
    let stageWidthFt = 36;
    let stageDepthFt = 24;

    const sortedScenes = [...board.scenes].sort((a, b) => a.order - b.order);
    for (const scene of sortedScenes) {
      const cfg = scene.blockingData?.stageConfig;
      if (cfg && Number.isFinite(cfg.widthFt) && cfg.widthFt > 0) {
        stageWidthFt = cfg.widthFt;
      }
      if (cfg && Number.isFinite(cfg.depthFt) && cfg.depthFt > 0) {
        stageDepthFt = cfg.depthFt;
      }
      const rawSetPieces = Array.isArray(scene.blockingData?.setPieces)
        ? scene.blockingData.setPieces
        : [];
      for (const piece of rawSetPieces) {
        if (!piece || !Number.isFinite(piece.x) || !Number.isFinite(piece.y)) continue;
        setPieces.push({
          id: `${scene.id}-${piece.id}`,
          sceneName: scene.name || null,
          label: piece.label || "Set Piece",
          shape: piece.shape || "rect",
          x: piece.x,
          y: piece.y,
          w: Number.isFinite(piece.w) && piece.w > 0 ? piece.w : 8,
          h: Number.isFinite(piece.h) && piece.h > 0 ? piece.h : 6,
          rotation: Number.isFinite(piece.rotation) ? Number(piece.rotation) : 0,
          color: piece.color ?? null,
          ...(piece.visibility ? { visibility: piece.visibility } : {}),
          ...(piece.attachedToId ? { attachedToId: `${scene.id}-${piece.attachedToId}` } : {}),
          ...(typeof piece.widthFt === "number" && Number.isFinite(piece.widthFt) ? { widthFt: piece.widthFt } : {}),
          ...(typeof piece.depthFt === "number" && Number.isFinite(piece.depthFt) ? { depthFt: piece.depthFt } : {}),
          ...(typeof piece.heightFt === "number" && Number.isFinite(piece.heightFt) ? { heightFt: piece.heightFt } : {}),
          ...(piece.transition ? { transition: piece.transition } : {}),
        });
      }
      const rawBeats = Array.isArray(scene.blockingData?.beats)
        ? [...scene.blockingData.beats].sort((a, b) => a.order - b.order)
        : [];
      for (const beat of rawBeats) {
        const positions = Object.entries(beat.positions ?? {})
          .filter(([, pos]) => pos && Number.isFinite(pos.x) && Number.isFinite(pos.y))
          .map(([actorKey, pos]) => ({
            actorName:
              castNameById.get(actorKey) ??
              castNameById.get(actorKey.toLowerCase()) ??
              actorKey,
            x: pos.x,
            y: pos.y,
            facingDeg: typeof pos.facingDeg === "number" && Number.isFinite(pos.facingDeg) ? pos.facingDeg : null,
            choreoMove: typeof pos.choreoMove === "string" ? pos.choreoMove : null,
            choreoDirection: typeof pos.choreoDirection === "string" ? pos.choreoDirection : null,
            choreoRippleOffset:
              typeof pos.choreoRippleOffset === "number" && Number.isFinite(pos.choreoRippleOffset)
                ? pos.choreoRippleOffset
                : null,
          }));
        let setPieceStates:
          | Record<
              string,
              {
                x?: number;
                y?: number;
                rotation?: number;
                visibility?: string;
                attachedToId?: string | null;
                transition?: {
                  rotateDeltaDeg?: number;
                  direction?: "cw" | "ccw";
                  durationSec?: number;
                };
              }
            >
          | undefined;
        if (beat.setPieceStates && typeof beat.setPieceStates === "object") {
          const prefixed: NonNullable<typeof setPieceStates> = {};
          for (const [pieceId, ov] of Object.entries(beat.setPieceStates)) {
            if (!ov || typeof ov !== "object") continue;
            prefixed[`${scene.id}-${pieceId}`] = {
              ...(typeof ov.x === "number" && Number.isFinite(ov.x) ? { x: ov.x } : {}),
              ...(typeof ov.y === "number" && Number.isFinite(ov.y) ? { y: ov.y } : {}),
              ...(typeof ov.rotation === "number" && Number.isFinite(ov.rotation) ? { rotation: ov.rotation } : {}),
              ...(typeof ov.visibility === "string" ? { visibility: ov.visibility } : {}),
              ...(ov.attachedToId === null
                ? { attachedToId: null }
                : typeof ov.attachedToId === "string"
                  ? { attachedToId: `${scene.id}-${ov.attachedToId}` }
                  : {}),
              ...(ov.transition ? { transition: ov.transition } : {}),
            };
          }
          if (Object.keys(prefixed).length > 0) {
            setPieceStates = prefixed;
          }
        }
        beats.push({
          id: nextId++,
          sceneName: scene.name || null,
          label: beat.label || `Beat ${beat.order + 1}`,
          cueLine: beat.cueLine?.trim() || null,
          notes: beat.notes?.trim() || null,
          bpm: typeof beat.bpm === "number" && Number.isFinite(beat.bpm) ? beat.bpm : null,
          countNotes: beat.countNotes?.trim() || null,
          timestampSec: cumulativeSec,
          ...(setPieceStates ? { setPieceStates } : {}),
          positions,
        });
        cumulativeSec +=
          typeof beat.durationSec === "number" && beat.durationSec > 0
            ? beat.durationSec
            : 4;
      }
    }

    return json({
      productionId: board.productionId,
      stageWidthFt,
      stageDepthFt,
      beats,
      setPieces,
    });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("GET /api/v1/scripts/[productionId]/blocking failed:", error);
    return json({ error: "Unable to load blocking beats." }, 500);
  }
}
