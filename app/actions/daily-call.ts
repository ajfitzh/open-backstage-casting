"use server";
import {
  tenantProductionSchema,
} from "@/app/lib/action-input-schemas";

import { Resend } from "resend";
import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import { requirePermission } from "@/app/lib/auth-guard";
import {
  formatZodError,
  sendDailyCallEmailSchema,
} from "@/app/lib/action-schemas";
import {
  formatDailyCallEmailHtml,
  resolveCalledCastWithConflicts,
  type DailyCallCastMember,
  type DailyCallConflictRecord,
  type DailyCallEventOption,
  type DailyCallSceneOption,
} from "@/app/lib/daily-call-helpers";

export interface DailyCallBundleDto {
  productionId: number;
  productionTitle: string;
  orgName: string;
  events: DailyCallEventOption[];
  scenes: DailyCallSceneOption[];
  cast: DailyCallCastMember[];
  conflicts: DailyCallConflictRecord[];
}

export async function loadDailyCallBundleInternal(
  tenant: string,
  productionId: number
): Promise<{
  bundle: DailyCallBundleDto;
  orgId: number;
  internalProdId: number;
} | null> {
  const parsed = tenantProductionSchema.safeParse({ tenant, productionId });
  if (!parsed.success) return null;

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return null;

  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return null;
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return null;

  const db = getDb();
  const prod = await resolveOrgRowByPkThenBaserowId(
    db,
    schema.productions,
    org.id,
    productionId
  );
  if (!prod) return null;

  const [eventRows, slotRows, sceneRows, sceneAssignRows, assignmentRows, conflictRows] =
    await Promise.all([
      db
        .select()
        .from(schema.events)
        .where(
          and(
            eq(schema.events.organizationId, org.id),
            eq(schema.events.productionId, prod.id)
          )
        )
        .orderBy(asc(schema.events.eventDate), asc(schema.events.startTime)),
      db
        .select({
          eventId: schema.scheduleSlots.eventId,
          sceneId: schema.scheduleSlots.sceneId,
          active: schema.scheduleSlots.active,
        })
        .from(schema.scheduleSlots)
        .where(
          and(
            eq(schema.scheduleSlots.organizationId, org.id),
            eq(schema.scheduleSlots.productionId, prod.id)
          )
        ),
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
          sceneId: schema.sceneAssignments.sceneId,
          personId: schema.sceneAssignments.personId,
        })
        .from(schema.sceneAssignments)
        .where(
          and(
            eq(schema.sceneAssignments.organizationId, org.id),
            eq(schema.sceneAssignments.productionId, prod.id)
          )
        ),
      db
        .select({
          personId: schema.assignments.personId,
          roleId: schema.assignments.roleId,
          roleName: schema.blueprintRoles.roleName,
          roleBaserowId: schema.blueprintRoles.baserowId,
          fullName: schema.people.fullName,
          firstName: schema.people.firstName,
          lastName: schema.people.lastName,
          email: schema.people.email,
          secondaryEmail: schema.people.secondaryEmail,
          familyEmail: schema.people.familyEmail,
        })
        .from(schema.assignments)
        .leftJoin(
          schema.blueprintRoles,
          eq(schema.assignments.roleId, schema.blueprintRoles.id)
        )
        .leftJoin(schema.people, eq(schema.assignments.personId, schema.people.id))
        .where(
          and(
            eq(schema.assignments.organizationId, org.id),
            eq(schema.assignments.productionId, prod.id)
          )
        ),
      db
        .select()
        .from(schema.conflicts)
        .where(
          and(
            eq(schema.conflicts.organizationId, org.id),
            eq(schema.conflicts.productionId, prod.id)
          )
        ),
    ]);

  // Map eventId -> linked scene IDs via active schedule slots
  const linkedScenesByEvent = new Map<number, Set<number>>();
  for (const slot of slotRows) {
    if (slot.active === false || !slot.eventId || !slot.sceneId) continue;
    let set = linkedScenesByEvent.get(slot.eventId);
    if (!set) {
      set = new Set<number>();
      linkedScenesByEvent.set(slot.eventId, set);
    }
    set.add(slot.sceneId);
  }

  const eventDateById = new Map<number, string>();
  const events: DailyCallEventOption[] = eventRows.map((e) => {
    const dateStr = (e.eventDate || "").trim();
    if (dateStr) eventDateById.set(e.id, dateStr);
    return {
      id: e.id,
      eventDate: dateStr,
      startTime: (e.startTime || "").trim(),
      endTime: (e.endTime || "").trim(),
      eventType: (e.eventType || "Rehearsal").trim(),
      notes: (e.notes || "").trim(),
      linkedSceneIds: Array.from(linkedScenesByEvent.get(e.id) ?? []),
    };
  });

  // Map sceneId -> cast personIds
  const castByScene = new Map<number, Set<number>>();
  for (const sa of sceneAssignRows) {
    if (!sa.sceneId || !sa.personId) continue;
    let set = castByScene.get(sa.sceneId);
    if (!set) {
      set = new Set<number>();
      castByScene.set(sa.sceneId, set);
    }
    set.add(sa.personId);
  }

  const scenes: DailyCallSceneOption[] = sceneRows.map((s) => ({
    id: s.id,
    sceneName: s.sceneName,
    act: (s.act || "").trim(),
    sortOrder: s.sortOrder ?? 0,
    castPersonIds: Array.from(castByScene.get(s.id) ?? []),
    roleIds: Array.isArray(s.blueprintRoleIds) ? s.blueprintRoleIds : [],
  }));

  // Deduplicate cast by internal personId
  const castMap = new Map<
    number,
    {
      name: string;
      roles: Set<string>;
      roleIds: Set<number>;
      hasEmail: boolean;
    }
  >();

  for (const row of assignmentRows) {
    if (!row.personId) continue;
    const displayName =
      row.fullName?.trim() ||
      `${row.firstName || ""} ${row.lastName || ""}`.trim() ||
      `Cast #${row.personId}`;
    const hasEmail = Boolean(
      row.email?.trim() || row.secondaryEmail?.trim() || row.familyEmail?.trim()
    );

    let entry = castMap.get(row.personId);
    if (!entry) {
      entry = {
        name: displayName,
        roles: new Set<string>(),
        roleIds: new Set<number>(),
        hasEmail,
      };
      castMap.set(row.personId, entry);
    } else if (hasEmail) {
      entry.hasEmail = true;
    }

    if (row.roleName?.trim()) entry.roles.add(row.roleName.trim());
    if (row.roleId != null) entry.roleIds.add(row.roleId);
    if (row.roleBaserowId != null) entry.roleIds.add(row.roleBaserowId);
  }

  const cast: DailyCallCastMember[] = Array.from(castMap.entries())
    .map(([personId, info]) => ({
      personId,
      name: info.name,
      roles: Array.from(info.roles),
      roleIds: Array.from(info.roleIds),
      hasEmail: info.hasEmail,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const conflicts: DailyCallConflictRecord[] = conflictRows
    .filter((c): c is typeof c & { personId: number } => c.personId != null)
    .map((c) => ({
      id: c.id,
      personId: c.personId,
      eventId: c.eventId ?? null,
      eventDate: c.eventId ? eventDateById.get(c.eventId) ?? null : null,
      conflictType: c.conflictType ?? null,
      minutesLateEarly: c.minutesLateEarly ?? null,
      notes: c.notes ?? null,
    }));

  return {
    orgId: org.id,
    internalProdId: prod.id,
    bundle: {
      productionId,
      productionTitle: prod.title || `Production #${productionId}`,
      orgName: org.name,
      events,
      scenes,
      cast,
      conflicts,
    },
  };
}

export async function getDailyCallBundleAction(
  tenant: string,
  productionId: number
): Promise<{ success: boolean; bundle?: DailyCallBundleDto; error?: string }> {
  const parsed = tenantProductionSchema.safeParse({ tenant, productionId });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  const guard = await requirePermission(tenant, "view_cast_list", productionId);
  if (!guard.ok) return { success: false, error: guard.error };

  const loaded = await loadDailyCallBundleInternal(tenant, productionId);
  if (!loaded) {
    return { success: false, error: "Production not found or Postgres unavailable." };
  }
  return { success: true, bundle: loaded.bundle };
}

export async function sendDailyCallEmailAction(input: {
  tenant: string;
  productionId: number;
  eventId?: number | null;
  eventTitle: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  location?: string;
  notes?: string;
  selectedSceneIds: number[];
  confirmWithConflicts?: boolean;
}): Promise<{
  success: boolean;
  recipientCount?: number;
  requiresConflictConfirmation?: boolean;
  fullConflictCount?: number;
  error?: string;
}> {
  const parsed = sendDailyCallEmailSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_casting",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  const loaded = await loadDailyCallBundleInternal(
    parsed.data.tenant,
    parsed.data.productionId
  );
  if (!loaded) {
    return { success: false, error: "Could not load production data." };
  }

  const { bundle, orgId } = loaded;
  const crossCheck = resolveCalledCastWithConflicts({
    selectedSceneIds: parsed.data.selectedSceneIds,
    scenes: bundle.scenes,
    cast: bundle.cast,
    conflicts: bundle.conflicts,
    eventId: parsed.data.eventId ?? null,
    eventDate: parsed.data.eventDate,
    callStartTime: parsed.data.startTime,
    callEndTime: parsed.data.endTime,
  });

  if (crossCheck.summary.totalCalled === 0) {
    return {
      success: false,
      error: "No cast members are assigned to the selected scenes.",
    };
  }

  if (crossCheck.summary.fullCount > 0 && !parsed.data.confirmWithConflicts) {
    return {
      success: false,
      requiresConflictConfirmation: true,
      fullConflictCount: crossCheck.summary.fullCount,
      error: `${crossCheck.summary.fullCount} called actor(s) have a full conflict. Confirm before sending.`,
    };
  }

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      success: false,
      error: "Email delivery is not configured (missing RESEND_API_KEY).",
    };
  }

  // Resolve verified student + guardian emails strictly from Postgres
  const calledPersonIds = crossCheck.entries.map((e) => e.personId);
  const db = getDb();
  const calledPeopleRows = await db
    .select({
      id: schema.people.id,
      email: schema.people.email,
      secondaryEmail: schema.people.secondaryEmail,
      familyEmail: schema.people.familyEmail,
      parent1Id: schema.people.parent1Id,
      parent2Id: schema.people.parent2Id,
      parent3Id: schema.people.parent3Id,
    })
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, orgId),
        inArray(schema.people.id, calledPersonIds)
      )
    );

  const parentIds = Array.from(
    new Set(
      calledPeopleRows
        .flatMap((p) => [p.parent1Id, p.parent2Id, p.parent3Id])
        .filter((id): id is number => id != null)
    )
  );

  const parentRows =
    parentIds.length > 0
      ? await db
          .select({
            email: schema.people.email,
            secondaryEmail: schema.people.secondaryEmail,
          })
          .from(schema.people)
          .where(
            and(
              eq(schema.people.organizationId, orgId),
              inArray(schema.people.id, parentIds)
            )
          )
      : [];

  const emailSet = new Set<string>();
  const addEmail = (raw: string | null | undefined) => {
    const clean = (raw || "").trim().toLowerCase();
    if (clean && clean.includes("@")) emailSet.add(clean);
  };

  for (const row of calledPeopleRows) {
    addEmail(row.email);
    addEmail(row.secondaryEmail);
    addEmail(row.familyEmail);
  }
  for (const row of parentRows) {
    addEmail(row.email);
    addEmail(row.secondaryEmail);
  }

  const recipients = Array.from(emailSet);
  if (recipients.length === 0) {
    return {
      success: false,
      error: "No verified student or guardian email addresses found for the called cast.",
    };
  }

  const selectedSceneSet = new Set(parsed.data.selectedSceneIds);
  const selectedSceneNames = bundle.scenes
    .filter((s) => selectedSceneSet.has(s.id))
    .map((s) => (s.act ? `${s.act}: ${s.sceneName}` : s.sceneName));

  const html = formatDailyCallEmailHtml({
    orgName: bundle.orgName,
    productionTitle: bundle.productionTitle,
    eventTitle: parsed.data.eventTitle,
    eventDate: parsed.data.eventDate,
    startTime: parsed.data.startTime,
    endTime: parsed.data.endTime,
    location: parsed.data.location,
    notes: parsed.data.notes,
    selectedSceneNames,
    result: crossCheck,
  });

  const fromAddress =
    process.env.EMAIL_FROM_ADDRESS || "Stage Management <stage@open-backstage.org>";

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: fromAddress,
      to: [fromAddress],
      bcc: recipients,
      subject: `Daily Call — ${bundle.productionTitle} (${parsed.data.eventDate})`,
      html,
    });
    if (error) {
      return { success: false, error: error.message || "Resend delivery failed." };
    }
    return { success: true, recipientCount: recipients.length };
  } catch (err) {
    console.error("sendDailyCallEmailAction error:", err);
    return { success: false, error: "Failed to send Daily Call email." };
  }
}
