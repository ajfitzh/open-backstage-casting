import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import {
  canUseAdminOpsApi,
  createEventApiSchema,
  patchEventApiSchema,
  validateOrgScopedRefs,
} from "@/app/lib/admin-ops-validation";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

async function authorize(req: NextRequest) {
  if (hasValidAdminApiToken(req.headers.get("authorization"))) {
    return { ok: true as const };
  }
  const session = await auth();
  if (!session?.user?.email) {
    return { ok: false as const, status: 401, error: "Unauthorized." };
  }
  const role = (session.user as { role?: string } | undefined)?.role ?? null;
  if (!canUseAdminOpsApi({ tokenAuthorized: false, authenticated: true, sessionRole: role })) {
    return { ok: false as const, status: 403, error: "Forbidden: platform admin or API token required." };
  }
  return { ok: true as const };
}

export async function GET(req: NextRequest) {
  const authz = await authorize(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) return json({ ok: false, error: "Database is not enabled." }, 503);

  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ ok: false, error: "tenant is required (?tenant=slug)." }, 400);

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ ok: false, error: "Organization not found." }, 404);

  const rawProdId = req.nextUrl.searchParams.get("productionId");
  const prodId = rawProdId && /^\d+$/.test(rawProdId) ? Number(rawProdId) : null;
  const whereClause = prodId
    ? and(eq(schema.events.organizationId, org.id), eq(schema.events.productionId, prodId))
    : eq(schema.events.organizationId, org.id);

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.events)
    .where(whereClause)
    .orderBy(asc(schema.events.eventDate), asc(schema.events.startTime))
    .limit(500);

  return json({ ok: true, tenant, count: rows.length, events: rows });
}

export async function POST(req: NextRequest) {
  const authz = await authorize(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) return json({ ok: false, error: "Database is not enabled." }, 503);

  const rawBody = await req.json().catch(() => null);
  const parsed = createEventApiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ ok: false, error: "Organization not found." }, 404);

  const db = getDb();
  const findProduction = async (orgId: number, prodId: number) => {
    const [row] = await db
      .select({ id: schema.productions.id })
      .from(schema.productions)
      .where(and(eq(schema.productions.organizationId, orgId), eq(schema.productions.id, prodId)))
      .limit(1);
    return Boolean(row);
  };
  const refCheck = await validateOrgScopedRefs(
    org.id,
    { productionId: parsed.data.productionId },
    { findProduction }
  );
  if (!refCheck.ok) return json({ ok: false, error: refCheck.error }, 404);

  const [created] = await db
    .insert(schema.events)
    .values({
      organizationId: org.id,
      productionId: parsed.data.productionId,
      eventDate: parsed.data.eventDate,
      startTime: parsed.data.startTime ?? null,
      endTime: parsed.data.endTime ?? null,
      eventType: parsed.data.eventType,
      isRequired: parsed.data.isRequired,
      conflictAllowed: parsed.data.conflictAllowed,
      notes: parsed.data.notes ?? null,
    })
    .returning();

  return json({ ok: true, event: created }, 201);
}

export async function PATCH(req: NextRequest) {
  const authz = await authorize(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) return json({ ok: false, error: "Database is not enabled." }, 503);

  const rawBody = await req.json().catch(() => null);
  const parsed = patchEventApiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ ok: false, error: "Organization not found." }, 404);

  const db = getDb();
  if (parsed.data.productionId !== undefined) {
    const refCheck = await validateOrgScopedRefs(
      org.id,
      { productionId: parsed.data.productionId },
      {
        findProduction: async (orgId, prodId) => {
          const [row] = await db
            .select({ id: schema.productions.id })
            .from(schema.productions)
            .where(
              and(eq(schema.productions.organizationId, orgId), eq(schema.productions.id, prodId))
            )
            .limit(1);
          return Boolean(row);
        },
      }
    );
    if (!refCheck.ok) return json({ ok: false, error: refCheck.error }, 404);
  }

  const values: Partial<typeof schema.events.$inferInsert> = {};
  if (parsed.data.productionId !== undefined) values.productionId = parsed.data.productionId;
  if (parsed.data.eventDate !== undefined) values.eventDate = parsed.data.eventDate;
  if (parsed.data.startTime !== undefined) values.startTime = parsed.data.startTime;
  if (parsed.data.endTime !== undefined) values.endTime = parsed.data.endTime;
  if (parsed.data.eventType !== undefined) values.eventType = parsed.data.eventType;
  if (parsed.data.isRequired !== undefined) values.isRequired = parsed.data.isRequired;
  if (parsed.data.conflictAllowed !== undefined) values.conflictAllowed = parsed.data.conflictAllowed;
  if (parsed.data.notes !== undefined) values.notes = parsed.data.notes;

  const [updated] = await db
    .update(schema.events)
    .set(values)
    .where(and(eq(schema.events.organizationId, org.id), eq(schema.events.id, parsed.data.id)))
    .returning();

  if (!updated) return json({ ok: false, error: "Event not found." }, 404);
  return json({ ok: true, event: updated });
}

export async function DELETE(req: NextRequest) {
  const authz = await authorize(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) return json({ ok: false, error: "Database is not enabled." }, 503);

  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  const rawId = (req.nextUrl.searchParams.get("id") || "").trim();
  if (!tenant || !/^\d+$/.test(rawId)) {
    return json({ ok: false, error: "tenant and numeric id query params are required." }, 400);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ ok: false, error: "Organization not found." }, 404);

  const db = getDb();
  const [deleted] = await db
    .delete(schema.events)
    .where(and(eq(schema.events.organizationId, org.id), eq(schema.events.id, Number(rawId))))
    .returning({ id: schema.events.id });

  if (!deleted) return json({ ok: false, error: "Event not found." }, 404);
  return json({ ok: true, deletedId: deleted.id });
}
