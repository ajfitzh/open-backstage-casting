import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import { canUseAdminOpsApi } from "@/app/lib/admin-ops-validation";
import {
  buildSceneAssignmentNote,
  castImportPayloadSchema,
  classifySceneSlotType,
  findMatchingRoleKey,
  formatVocalRange,
  inferCastTrack,
  isOrgOwnedRow,
  isTentativeTrackLabel,
  resolveTargetSceneId,
} from "@/app/lib/admin-cast-import";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "Database is not enabled." }, 503);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const parsed = castImportPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json(
      {
        ok: false,
        error: "Invalid cast import payload.",
        details: parsed.error.issues.slice(0, 5).map((i) => i.message),
      },
      400
    );
  }

  const tenantSlug = (
    parsed.data.tenant ||
    req.nextUrl.searchParams.get("tenant") ||
    ""
  )
    .trim()
    .toLowerCase();
  if (!tenantSlug) {
    return json({ ok: false, error: "tenant is required (body.tenant or ?tenant=slug)." }, 400);
  }

  // Fail closed before hitting DB (prevents tenant/production enumeration)
  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));
  if (!tokenAuthorized) {
    const session = await auth();
    if (!session?.user?.email) {
      return json(
        { ok: false, error: "Unauthorized. Provide a valid Bearer token or sign in as platform admin." },
        401
      );
    }
    const role = (session.user as { role?: string } | undefined)?.role ?? null;
    if (!canUseAdminOpsApi({ tokenAuthorized: false, authenticated: true, sessionRole: role })) {
      return json({ ok: false, error: "Forbidden: platform admin or API token required." }, 403);
    }
  }

  try {
    const db = getDb();
    const [org] = await db
      .select()
      .from(schema.organizations)
      .where(eq(schema.organizations.slug, tenantSlug))
      .limit(1);
    if (!org) {
      return json({ ok: false, error: `Organization "${tenantSlug}" not found.` }, 404);
    }

    // Resolve production strictly inside org
    let [prod] = await db
      .select()
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.organizationId, org.id),
          eq(schema.productions.id, parsed.data.productionId)
        )
      )
      .limit(1);
    if (!prod) {
      [prod] = await db
        .select()
        .from(schema.productions)
        .where(
          and(
            eq(schema.productions.organizationId, org.id),
            eq(schema.productions.baserowId, parsed.data.productionId)
          )
        )
        .limit(1);
    }
    if (!prod) {
      return json({ ok: false, error: "Production not found in tenant." }, 404);
    }

    // Ensure masterShowId exists for blueprintRoles
    let masterShowId = prod.masterShowId;
    if (!masterShowId) {
      const existingShows = await db
        .select()
        .from(schema.masterShows)
        .where(eq(schema.masterShows.organizationId, org.id));
      const matched = existingShows.find(
        (ms) => ms.title.trim().toLowerCase() === prod.title.trim().toLowerCase()
      );
      if (matched) {
        masterShowId = matched.id;
      } else {
        const [insertedShow] = await db
          .insert(schema.masterShows)
          .values({
            organizationId: org.id,
            title: prod.title,
          })
          .returning({ id: schema.masterShows.id });
        masterShowId = insertedShow.id;
      }
      await db
        .update(schema.productions)
        .set({ masterShowId, updatedAt: new Date() })
        .where(
          and(
            eq(schema.productions.organizationId, org.id),
            eq(schema.productions.id, prod.id)
          )
        );
    }

    const [orgPeople, prodScenes, existingRoles, existingAssignments, existingSceneAssignments] =
      await Promise.all([
        db
          .select({
            id: schema.people.id,
            organizationId: schema.people.organizationId,
            email: schema.people.email,
            fullName: schema.people.fullName,
          })
          .from(schema.people)
          .where(eq(schema.people.organizationId, org.id)),
        db
          .select({
            id: schema.scenes.id,
            baserowId: schema.scenes.baserowId,
            act: schema.scenes.act,
            sceneName: schema.scenes.sceneName,
            sortOrder: schema.scenes.sortOrder,
          })
          .from(schema.scenes)
          .where(
            and(
              eq(schema.scenes.organizationId, org.id),
              eq(schema.scenes.productionId, prod.id)
            )
          )
          .orderBy(asc(schema.scenes.sortOrder), asc(schema.scenes.id)),
        db
          .select()
          .from(schema.blueprintRoles)
          .where(
            and(
              eq(schema.blueprintRoles.organizationId, org.id),
              eq(schema.blueprintRoles.masterShowId, masterShowId)
            )
          ),
        db
          .select()
          .from(schema.assignments)
          .where(
            and(
              eq(schema.assignments.organizationId, org.id),
              eq(schema.assignments.productionId, prod.id)
            )
          ),
        db
          .select()
          .from(schema.sceneAssignments)
          .where(
            and(
              eq(schema.sceneAssignments.organizationId, org.id),
              eq(schema.sceneAssignments.productionId, prod.id)
            )
          ),
      ]);

    const personById = new Map(orgPeople.map((p) => [p.id, p]));
    const personByEmail = new Map(
      orgPeople
        .filter((p) => Boolean(p.email))
        .map((p) => [p.email!.trim().toLowerCase(), p])
    );
    const roleIdByLowerName = new Map(
      existingRoles.map((r) => [r.roleName.trim().toLowerCase(), r.id])
    );
    const roleVocalRangeById = new Map(existingRoles.map((r) => [r.id, r.vocalRange]));
    const assignmentByPersonId = new Map(
      existingAssignments
        .filter((a) => a.personId !== null)
        .map((a) => [a.personId!, a])
    );
    const sceneAssignmentByKey = new Map(
      existingSceneAssignments
        .filter((sa) => sa.sceneId !== null && sa.personId !== null)
        .map((sa) => [`${sa.sceneId}:${sa.personId}`, sa])
    );

    const ensureRole = async (roleName: string, roleType = "Supporting"): Promise<number> => {
      const existingId = findMatchingRoleKey(roleName, roleIdByLowerName);
      if (existingId !== null) return existingId;
      const [created] = await db
        .insert(schema.blueprintRoles)
        .values({
          organizationId: org.id,
          masterShowId,
          roleName: roleName.trim(),
          roleType,
        })
        .returning({ id: schema.blueprintRoles.id });
      roleIdByLowerName.set(roleName.trim().toLowerCase(), created.id);
      roleVocalRangeById.set(created.id, null);
      return created.id;
    };

    let vocalRangesSaved = 0;
    const saveVocalRange = async (
      roleName: string,
      bottomRange?: string | null,
      topRange?: string | null
    ) => {
      const formatted = formatVocalRange(bottomRange, topRange);
      if (!formatted) return;
      const roleId = await ensureRole(roleName, "Lead");
      if (roleVocalRangeById.get(roleId) !== formatted) {
        await db
          .update(schema.blueprintRoles)
          .set({ vocalRange: formatted })
          .where(
            and(
              eq(schema.blueprintRoles.organizationId, org.id),
              eq(schema.blueprintRoles.id, roleId)
            )
          );
        roleVocalRangeById.set(roleId, formatted);
      }
      vocalRangesSaved += 1;
    };

    // 1. Save top-level principal vocalRanges (e.g. from newsies-character-tracks.json)
    for (const vr of parsed.data.vocalRanges ?? []) {
      await saveVocalRange(vr.character, vr.bottomRange, vr.topRange);
    }

    let assignmentsCreated = 0;
    let assignmentsUpdated = 0;
    let sceneAssignmentsCreated = 0;
    let sceneAssignmentsUpdated = 0;
    let tentativeCount = 0;
    const skippedPeople: string[] = [];
    const skippedScenes = new Set<string>();

    // Validate optional sceneKeyMap values belong to this production
    if (parsed.data.sceneKeyMap) {
      const validSceneIds = new Set(prodScenes.map((s) => s.id));
      for (const [key, targetId] of Object.entries(parsed.data.sceneKeyMap)) {
        if (!validSceneIds.has(targetId)) {
          return json(
            {
              ok: false,
              error: `sceneKeyMap["${key}"] references scene ${targetId}, which does not belong to production ${prod.id} in tenant "${tenantSlug}".`,
            },
            400
          );
        }
      }
    }

    // 2. Upsert assignments + scene_assignments per actor track
    for (const entry of parsed.data.tracks) {
      const person =
        entry.personId !== undefined
          ? personById.get(entry.personId)
          : personByEmail.get(entry.email!.trim().toLowerCase());

      if (!isOrgOwnedRow(person, org.id) || !person) {
        skippedPeople.push(entry.email || `personId:${entry.personId}`);
        continue;
      }

      if (entry.bottomRange || entry.topRange) {
        await saveVocalRange(entry.primaryCharacter, entry.bottomRange, entry.topRange);
      }

      const roleId = await ensureRole(entry.primaryCharacter);
      const castTrack = inferCastTrack(entry.castTrack, entry.tracks);
      const existingAssignment = assignmentByPersonId.get(person.id);

      let assignmentId: number;
      if (existingAssignment) {
        await db
          .update(schema.assignments)
          .set({
            roleId,
            castTrack,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(schema.assignments.organizationId, org.id),
              eq(schema.assignments.id, existingAssignment.id)
            )
          );
        assignmentId = existingAssignment.id;
        assignmentsUpdated += 1;
      } else {
        const [inserted] = await db
          .insert(schema.assignments)
          .values({
            organizationId: org.id,
            productionId: prod.id,
            personId: person.id,
            roleId,
            castTrack,
          })
          .returning();
        assignmentByPersonId.set(person.id, inserted);
        assignmentId = inserted.id;
        assignmentsCreated += 1;
      }

      for (const [sceneKey, roleLabel] of Object.entries(entry.tracks ?? {})) {
        const sceneId = resolveTargetSceneId(sceneKey, prodScenes, parsed.data.sceneKeyMap);
        if (!sceneId) {
          skippedScenes.add(sceneKey);
          continue;
        }
        const tentative = isTentativeTrackLabel(roleLabel);
        if (tentative) tentativeCount += 1;
        const slotType = classifySceneSlotType(roleLabel);
        const notes = buildSceneAssignmentNote(roleLabel, entry.notes);
        const countsTowardMinimum = slotType === "Assigned";
        const saKey = `${sceneId}:${person.id}`;
        const existingSa = sceneAssignmentByKey.get(saKey);

        if (existingSa) {
          await db
            .update(schema.sceneAssignments)
            .set({
              assignmentId,
              countsTowardMinimum,
              notes,
              slotType,
            })
            .where(
              and(
                eq(schema.sceneAssignments.organizationId, org.id),
                eq(schema.sceneAssignments.id, existingSa.id)
              )
            );
          sceneAssignmentsUpdated += 1;
        } else {
          const [insertedSa] = await db
            .insert(schema.sceneAssignments)
            .values({
              organizationId: org.id,
              productionId: prod.id,
              sceneId,
              personId: person.id,
              assignmentId,
              countsTowardMinimum,
              notes,
              slotType,
            })
            .returning();
          sceneAssignmentByKey.set(saKey, insertedSa);
          sceneAssignmentsCreated += 1;
        }
      }
    }

    const externalProdId = prod.baserowId ?? prod.id;
    revalidatePath(`/${tenantSlug}/production/${externalProdId}/blocking`);
    revalidatePath(`/${tenantSlug}/production/${externalProdId}/casting`);

    return json({
      ok: true,
      tenant: tenantSlug,
      productionId: externalProdId,
      productionTitle: prod.title,
      masterShowId,
      assignmentsCreated,
      assignmentsUpdated,
      sceneAssignmentsCreated,
      sceneAssignmentsUpdated,
      vocalRangesSaved,
      tentativeCount,
      skippedPeople,
      skippedScenes: [...skippedScenes],
    });
  } catch (error) {
    console.error(
      "POST /api/admin/cast/import failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return json({ ok: false, error: "Unable to import cast tracks right now." }, 500);
  }
}
