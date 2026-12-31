import { NextRequest, NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  createShiftGrant,
  listOrgShiftGrants,
  ShiftError,
} from "@/app/lib/db/shifts-repo";
import { recordDutyAuditLogPg } from "@/app/lib/db/duty-audit-repo";
import {
  parseShiftGrantCreatePayload,
  requireShiftGrantManager,
  resolveGrantWindow,
} from "@/app/lib/shift-grant-admin";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ error: "tenant is required." }, 400);

  const guard = await requireShiftGrantManager(tenant);
  if (!guard.ok) {
    const status = /unauthorized|sign in/i.test(guard.error) ? 401 : 403;
    return json({ error: guard.error }, status);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const db = getDb();
  const [items, people, events] = await Promise.all([
    listOrgShiftGrants(org.id),
    db
      .select({
        id: schema.people.id,
        fullName: schema.people.fullName,
        email: schema.people.email,
        roles: schema.people.roles,
      })
      .from(schema.people)
      .where(eq(schema.people.organizationId, org.id))
      .orderBy(asc(schema.people.fullName)),
    db
      .select({
        id: schema.events.id,
        productionId: schema.events.productionId,
        eventDate: schema.events.eventDate,
        startTime: schema.events.startTime,
        endTime: schema.events.endTime,
        eventType: schema.events.eventType,
      })
      .from(schema.events)
      .where(eq(schema.events.organizationId, org.id))
      .orderBy(asc(schema.events.eventDate), asc(schema.events.startTime)),
  ]);

  return json({
    tenant,
    items,
    people: people.map((person) => ({
      id: person.id,
      name: person.fullName || person.email || `Person ${person.id}`,
      email: person.email || "",
      roles: person.roles || [],
    })),
    events,
  });
}

export async function POST(req: NextRequest) {
  const rawBody = await req.json().catch(() => null);
  const parsed = parseShiftGrantCreatePayload(rawBody);
  if (!parsed.ok) return json({ error: parsed.error }, 400);

  const guard = await requireShiftGrantManager(parsed.data.tenant);
  if (!guard.ok) {
    const status = /unauthorized|sign in/i.test(guard.error) ? 401 : 403;
    return json({ error: guard.error }, status);
  }

  const org = await getOrganizationBySlugPg(parsed.data.tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const db = getDb();
  const [event] = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.id, parsed.data.eventId))
    .limit(1);
  if (!event || event.organizationId !== org.id) {
    return json({ error: "Event not found in this organization." }, 404);
  }

  const window = resolveGrantWindow(
    event,
    parsed.data.startsAt,
    parsed.data.expiresAt
  );

  try {
    const grant = await createShiftGrant(org.id, {
      personId: parsed.data.personId,
      eventId: parsed.data.eventId,
      productionId: parsed.data.productionId,
      role: parsed.data.role,
      startsAt: window.startsAt,
      expiresAt: window.expiresAt,
    });

    await recordDutyAuditLogPg(parsed.data.tenant, {
      actorEmail: guard.user.email,
      actorName: guard.user.name,
      action: "shift_grant_created",
      entityType: "shift_grant",
      entityId: grant.id,
      details: {
        personId: grant.personId,
        eventId: grant.eventId,
        productionId: grant.productionId,
        role: grant.role,
        startsAt: grant.startsAt,
        expiresAt: grant.expiresAt,
      },
    });

    return json({ ok: true, grant }, 201);
  } catch (error) {
    if (error instanceof ShiftError) {
      return json({ error: error.message, code: error.code }, error.status);
    }
    console.error("Unable to create shift grant.", error);
    return json({ error: "Unable to create shift grant." }, 500);
  }
}
