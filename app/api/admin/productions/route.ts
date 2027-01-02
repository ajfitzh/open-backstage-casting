import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import {
  canUseAdminOpsApi,
  createProductionApiSchema,
  patchProductionApiSchema,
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

  const db = getDb();
  const rows = await db
    .select({
      id: schema.productions.id,
      title: schema.productions.title,
      sessionLabel: schema.productions.sessionLabel,
      type: schema.productions.type,
      status: schema.productions.status,
      location: schema.productions.location,
      seasonId: schema.productions.seasonId,
      venueId: schema.productions.venueId,
      firstRehearsalDate: schema.productions.firstRehearsalDate,
      techWeekStart: schema.productions.techWeekStart,
      openingNight: schema.productions.openingNight,
      closingNight: schema.productions.closingNight,
      createdAt: schema.productions.createdAt,
      updatedAt: schema.productions.updatedAt,
    })
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, org.id))
    .orderBy(asc(schema.productions.title));

  return json({ ok: true, tenant, count: rows.length, productions: rows });
}

export async function POST(req: NextRequest) {
  const authz = await authorize(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) return json({ ok: false, error: "Database is not enabled." }, 503);

  const rawBody = await req.json().catch(() => null);
  const parsed = createProductionApiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ ok: false, error: "Organization not found." }, 404);

  const db = getDb();
  const refCheck = await validateOrgScopedRefs(
    org.id,
    { seasonId: parsed.data.seasonId, venueId: parsed.data.venueId },
    {
      findSeason: async (orgId, seasonId) => {
        const [row] = await db
          .select({ id: schema.seasons.id })
          .from(schema.seasons)
          .where(and(eq(schema.seasons.organizationId, orgId), eq(schema.seasons.id, seasonId)))
          .limit(1);
        return Boolean(row);
      },
      findVenue: async (orgId, venueId) => {
        const [row] = await db
          .select({ id: schema.venues.id })
          .from(schema.venues)
          .where(and(eq(schema.venues.organizationId, orgId), eq(schema.venues.id, venueId)))
          .limit(1);
        return Boolean(row);
      },
    }
  );
  if (!refCheck.ok) return json({ ok: false, error: refCheck.error }, 404);

  const existingRows = await db
    .select()
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, org.id));
  const titleKey = parsed.data.title.toLowerCase();
  const match = existingRows.find((r) => r.title.trim().toLowerCase() === titleKey);

  if (match) {
    if (!parsed.data.upsert) {
      return json({ ok: false, error: `Production "${parsed.data.title}" already exists.` }, 409);
    }
    const [updated] = await db
      .update(schema.productions)
      .set({
        sessionLabel: parsed.data.sessionLabel ?? match.sessionLabel,
        type: parsed.data.type ?? match.type,
        status: parsed.data.status ?? match.status,
        location: parsed.data.location ?? match.location,
        seasonId: parsed.data.seasonId ?? match.seasonId,
        venueId: parsed.data.venueId ?? match.venueId,
        firstRehearsalDate: parsed.data.firstRehearsalDate ?? match.firstRehearsalDate,
        techWeekStart: parsed.data.techWeekStart ?? match.techWeekStart,
        openingNight: parsed.data.openingNight ?? match.openingNight,
        closingNight: parsed.data.closingNight ?? match.closingNight,
        updatedAt: new Date(),
      })
      .where(and(eq(schema.productions.organizationId, org.id), eq(schema.productions.id, match.id)))
      .returning();
    return json({ ok: true, created: false, updated: true, production: updated });
  }

  const [created] = await db
    .insert(schema.productions)
    .values({
      organizationId: org.id,
      title: parsed.data.title,
      sessionLabel: parsed.data.sessionLabel ?? null,
      type: parsed.data.type ?? null,
      status: parsed.data.status,
      location: parsed.data.location ?? null,
      seasonId: parsed.data.seasonId ?? null,
      venueId: parsed.data.venueId ?? null,
      firstRehearsalDate: parsed.data.firstRehearsalDate ?? null,
      techWeekStart: parsed.data.techWeekStart ?? null,
      openingNight: parsed.data.openingNight ?? null,
      closingNight: parsed.data.closingNight ?? null,
    })
    .returning();

  return json({ ok: true, created: true, updated: false, production: created }, 201);
}

export async function PATCH(req: NextRequest) {
  const authz = await authorize(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) return json({ ok: false, error: "Database is not enabled." }, 503);

  const rawBody = await req.json().catch(() => null);
  const parsed = patchProductionApiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ ok: false, error: "Organization not found." }, 404);

  const db = getDb();
  const refCheck = await validateOrgScopedRefs(
    org.id,
    { seasonId: parsed.data.seasonId, venueId: parsed.data.venueId },
    {
      findSeason: async (orgId, seasonId) => {
        const [row] = await db
          .select({ id: schema.seasons.id })
          .from(schema.seasons)
          .where(and(eq(schema.seasons.organizationId, orgId), eq(schema.seasons.id, seasonId)))
          .limit(1);
        return Boolean(row);
      },
      findVenue: async (orgId, venueId) => {
        const [row] = await db
          .select({ id: schema.venues.id })
          .from(schema.venues)
          .where(and(eq(schema.venues.organizationId, orgId), eq(schema.venues.id, venueId)))
          .limit(1);
        return Boolean(row);
      },
    }
  );
  if (!refCheck.ok) return json({ ok: false, error: refCheck.error }, 404);

  const values: Partial<typeof schema.productions.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (parsed.data.title !== undefined) values.title = parsed.data.title;
  if (parsed.data.sessionLabel !== undefined) values.sessionLabel = parsed.data.sessionLabel;
  if (parsed.data.type !== undefined) values.type = parsed.data.type;
  if (parsed.data.status !== undefined) values.status = parsed.data.status;
  if (parsed.data.location !== undefined) values.location = parsed.data.location;
  if (parsed.data.seasonId !== undefined) values.seasonId = parsed.data.seasonId;
  if (parsed.data.venueId !== undefined) values.venueId = parsed.data.venueId;
  if (parsed.data.firstRehearsalDate !== undefined) values.firstRehearsalDate = parsed.data.firstRehearsalDate;
  if (parsed.data.techWeekStart !== undefined) values.techWeekStart = parsed.data.techWeekStart;
  if (parsed.data.openingNight !== undefined) values.openingNight = parsed.data.openingNight;
  if (parsed.data.closingNight !== undefined) values.closingNight = parsed.data.closingNight;

  const [updated] = await db
    .update(schema.productions)
    .set(values)
    .where(
      and(
        eq(schema.productions.organizationId, org.id),
        eq(schema.productions.id, parsed.data.id)
      )
    )
    .returning();

  if (!updated) return json({ ok: false, error: "Production not found." }, 404);
  return json({ ok: true, production: updated });
}
