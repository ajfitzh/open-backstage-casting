import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import {
  canUseAdminOpsApi,
  createPersonApiSchema,
  mergeRoleArrays,
  patchPersonApiSchema,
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

function splitName(email: string, fullName?: string, firstName?: string, lastName?: string) {
  if (firstName || lastName) {
    const f = (firstName || "").trim();
    const l = (lastName || "").trim();
    return { firstName: f, lastName: l, fullName: (fullName || `${f} ${l}`).trim() };
  }
  const raw = (fullName || email.split("@")[0] || "Member").trim();
  const parts = raw.split(/\s+/);
  return { firstName: parts[0] || raw, lastName: parts.slice(1).join(" "), fullName: raw };
}

export async function GET(req: NextRequest) {
  const authz = await authorize(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) return json({ ok: false, error: "Database is not enabled." }, 503);

  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ ok: false, error: "tenant is required (?tenant=slug)." }, 400);

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ ok: false, error: "Organization not found." }, 404);

  const q = (req.nextUrl.searchParams.get("q") || "").trim().toLowerCase();
  const db = getDb();
  const rows = await db
    .select({
      id: schema.people.id,
      firstName: schema.people.firstName,
      lastName: schema.people.lastName,
      fullName: schema.people.fullName,
      email: schema.people.email,
      phone: schema.people.phone,
      roles: schema.people.roles,
      createdAt: schema.people.createdAt,
      updatedAt: schema.people.updatedAt,
    })
    .from(schema.people)
    .where(eq(schema.people.organizationId, org.id))
    .orderBy(asc(schema.people.fullName))
    .limit(500);

  const filtered = q
    ? rows.filter(
        (r) =>
          (r.fullName || "").toLowerCase().includes(q) ||
          (r.email || "").toLowerCase().includes(q) ||
          (r.roles || []).some((role) => role.toLowerCase().includes(q))
      )
    : rows;

  return json({ ok: true, tenant, count: filtered.length, people: filtered });
}

export async function POST(req: NextRequest) {
  const authz = await authorize(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) return json({ ok: false, error: "Database is not enabled." }, 503);

  const rawBody = await req.json().catch(() => null);
  const parsed = createPersonApiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ ok: false, error: "Organization not found." }, 404);

  const email = parsed.data.email.toLowerCase();
  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.people)
    .where(and(eq(schema.people.organizationId, org.id), eq(schema.people.email, email)))
    .limit(1);

  if (existing) {
    if (!parsed.data.upsert) {
      return json({ ok: false, error: `Person "${email}" already exists.` }, 409);
    }
    const mergedRoles = mergeRoleArrays(existing.roles || [], { addRoles: parsed.data.roles });
    const names =
      parsed.data.fullName || parsed.data.firstName || parsed.data.lastName
        ? splitName(email, parsed.data.fullName, parsed.data.firstName, parsed.data.lastName)
        : null;
    const [updated] = await db
      .update(schema.people)
      .set({
        ...(names ?? {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        roles: mergedRoles,
        updatedAt: new Date(),
      })
      .where(eq(schema.people.id, existing.id))
      .returning({
        id: schema.people.id,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        fullName: schema.people.fullName,
        email: schema.people.email,
        phone: schema.people.phone,
        roles: schema.people.roles,
      });
    return json({ ok: true, created: false, updated: true, person: updated });
  }

  const names = splitName(email, parsed.data.fullName, parsed.data.firstName, parsed.data.lastName);
  const [created] = await db
    .insert(schema.people)
    .values({
      organizationId: org.id,
      email,
      firstName: names.firstName,
      lastName: names.lastName,
      fullName: names.fullName,
      phone: parsed.data.phone ?? null,
      roles: parsed.data.roles,
    })
    .returning({
      id: schema.people.id,
      firstName: schema.people.firstName,
      lastName: schema.people.lastName,
      fullName: schema.people.fullName,
      email: schema.people.email,
      phone: schema.people.phone,
      roles: schema.people.roles,
    });

  return json({ ok: true, created: true, updated: false, person: created }, 201);
}

export async function PATCH(req: NextRequest) {
  const authz = await authorize(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) return json({ ok: false, error: "Database is not enabled." }, 503);

  const rawBody = await req.json().catch(() => null);
  const parsed = patchPersonApiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ ok: false, error: "Organization not found." }, 404);

  const db = getDb();
  const [existing] = parsed.data.id
    ? await db
        .select()
        .from(schema.people)
        .where(and(eq(schema.people.organizationId, org.id), eq(schema.people.id, parsed.data.id)))
        .limit(1)
    : await db
        .select()
        .from(schema.people)
        .where(
          and(
            eq(schema.people.organizationId, org.id),
            eq(schema.people.email, parsed.data.email!.toLowerCase())
          )
        )
        .limit(1);

  if (!existing) return json({ ok: false, error: "Person not found." }, 404);

  const values: Partial<typeof schema.people.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (parsed.data.firstName !== undefined) values.firstName = parsed.data.firstName;
  if (parsed.data.lastName !== undefined) values.lastName = parsed.data.lastName;
  if (parsed.data.fullName !== undefined) values.fullName = parsed.data.fullName;
  if (parsed.data.phone !== undefined) values.phone = parsed.data.phone;
  if (parsed.data.roles || parsed.data.addRoles || parsed.data.removeRoles) {
    values.roles = mergeRoleArrays(existing.roles || [], {
      roles: parsed.data.roles,
      addRoles: parsed.data.addRoles,
      removeRoles: parsed.data.removeRoles,
    });
  }

  const [updated] = await db
    .update(schema.people)
    .set(values)
    .where(eq(schema.people.id, existing.id))
    .returning({
      id: schema.people.id,
      firstName: schema.people.firstName,
      lastName: schema.people.lastName,
      fullName: schema.people.fullName,
      email: schema.people.email,
      phone: schema.people.phone,
      roles: schema.people.roles,
    });

  return json({ ok: true, person: updated });
}
