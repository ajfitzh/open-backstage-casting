import { NextRequest, NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, isPostgresEnabled, schema } from "@/db";
import type { OrganizationSettings } from "@/db/schema/core";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import {
  canManageOrganizationsViaApi,
  createOrganizationApiSchema,
  patchOrganizationApiSchema,
  type PatchOrganizationApiInput,
} from "@/app/lib/admin-organizations-validation";
import { getOrganizationBySlugPg, provisionOrganizationPg } from "@/app/lib/db/core-repo";
import { normalizeAndValidateOrgSlug } from "@/app/lib/db/role-helpers";
import { normalizeOrgModules } from "@/app/lib/org-modules";
import {
  extractGoogleSheetId,
  type MasterCallboardConfig,
} from "@/app/lib/rehearsal-sheet-importer";
import { buildTenantUrl } from "@/app/lib/tenant-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

async function authorizeAdminOrToken(req: NextRequest) {
  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));
  if (tokenAuthorized) {
    return { ok: true as const, actorEmail: null as string | null };
  }
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase() || null;
  if (!email) {
    return { ok: false as const, status: 401, error: "Unauthorized." };
  }
  const sessionRole = (session?.user as { role?: string } | undefined)?.role ?? null;
  if (!canManageOrganizationsViaApi({ tokenAuthorized: false, authenticated: true, sessionRole })) {
    return { ok: false as const, status: 403, error: "Forbidden: platform admin or API token required." };
  }
  return { ok: true as const, actorEmail: email };
}

function toSafeSummary(row: typeof schema.organizations.$inferSelect, req: NextRequest) {
  const s = row.settings ?? {};
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "open-backstage.org";
  const proto = req.headers.get("x-forwarded-proto") || "https";
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    organizationType: row.organizationType ?? "Theater",
    plan: row.plan,
    isHidden: row.isHidden,
    enabledModules: normalizeOrgModules(row.enabledModules),
    settings: {
      contactEmail: s.contactEmail ?? null,
      primaryColor: s.primaryColor ?? null,
      websiteUrl: s.websiteUrl ?? null,
      logoUrl: s.logoUrl ?? null,
      timezone: s.timezone ?? null,
      masterCallboard: s.masterCallboard ?? null,
    },
    url: buildTenantUrl(row.slug, host, proto, "/"),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mergeSettings(
  current: OrganizationSettings | null | undefined,
  patch: PatchOrganizationApiInput["settings"],
  actorEmail: string | null
): OrganizationSettings {
  const next: OrganizationSettings = { ...(current ?? {}) };
  if (!patch) return next;
  if (patch.primaryColor !== undefined) next.primaryColor = patch.primaryColor;
  if (patch.contactEmail !== undefined) next.contactEmail = patch.contactEmail.toLowerCase();
  if (patch.websiteUrl !== undefined) next.websiteUrl = patch.websiteUrl || undefined;
  if (patch.logoUrl !== undefined) next.logoUrl = patch.logoUrl || undefined;
  if (patch.timezone !== undefined) next.timezone = patch.timezone;
  if (patch.waiverText !== undefined) next.waiverText = patch.waiverText;
  if (patch.masterCallboard !== undefined) {
    if (patch.masterCallboard === null || !patch.masterCallboard.url.trim()) {
      next.masterCallboard = null;
    } else {
      const url = patch.masterCallboard.url.trim();
      const cb: MasterCallboardConfig = {
        label: patch.masterCallboard.label || "Master Rehearsal Schedule",
        url,
        googleSheetId: extractGoogleSheetId(url)?.sheetId ?? null,
        notes: patch.masterCallboard.notes?.trim() || null,
        updatedAt: new Date().toISOString(),
        updatedByEmail: actorEmail,
      };
      next.masterCallboard = cb;
    }
  }
  return next;
}

async function ensureOrgAdmin(
  organizationId: number,
  email: string,
  name?: string
) {
  const db = getDb();
  const cleanEmail = email.trim().toLowerCase();
  const [existing] = await db
    .select()
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, organizationId),
        eq(schema.people.email, cleanEmail)
      )
    )
    .limit(1);

  if (existing) {
    const currentRoles = Array.isArray(existing.roles) ? existing.roles : [];
    if (!currentRoles.includes("Admin")) {
      await db
        .update(schema.people)
        .set({ roles: [...currentRoles, "Admin"], updatedAt: new Date() })
        .where(eq(schema.people.id, existing.id));
    }
    return { action: "promoted" as const, email: cleanEmail };
  }

  const displayName = (name || cleanEmail.split("@")[0] || "Admin").trim();
  const parts = displayName.split(/\s+/);
  await db.insert(schema.people).values({
    organizationId,
    firstName: parts[0] || displayName,
    lastName: parts.slice(1).join(" "),
    fullName: displayName,
    email: cleanEmail,
    roles: ["Admin"],
  });
  return { action: "added" as const, email: cleanEmail };
}

async function applyOrgPatch(
  existing: typeof schema.organizations.$inferSelect,
  patch: PatchOrganizationApiInput,
  actorEmail: string | null
) {
  const db = getDb();
  const values: Partial<typeof schema.organizations.$inferInsert> = {
    updatedAt: new Date(),
  };
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.organizationType !== undefined) values.organizationType = patch.organizationType;
  if (patch.plan !== undefined) values.plan = patch.plan;
  if (patch.isHidden !== undefined) values.isHidden = patch.isHidden;
  if (patch.enabledModules !== undefined) {
    values.enabledModules = normalizeOrgModules({
      ...normalizeOrgModules(existing.enabledModules),
      ...patch.enabledModules,
    });
  }
  if (patch.settings !== undefined) {
    values.settings = mergeSettings(existing.settings, patch.settings, actorEmail);
  }

  const [updated] = await db
    .update(schema.organizations)
    .set(values)
    .where(eq(schema.organizations.id, existing.id))
    .returning();

  let adminResult: { action: "added" | "promoted"; email: string } | null = null;
  if (patch.addAdminEmail) {
    adminResult = await ensureOrgAdmin(existing.id, patch.addAdminEmail, patch.addAdminName);
  }

  return { updated, adminResult };
}

export async function GET(req: NextRequest) {
  const authz = await authorizeAdminOrToken(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "PostgreSQL (DATABASE_URL) is required." }, 503);
  }

  const slug = (req.nextUrl.searchParams.get("slug") || "").trim().toLowerCase();
  try {
    const db = getDb();
    const rows = slug
      ? await db
          .select()
          .from(schema.organizations)
          .where(eq(schema.organizations.slug, slug))
          .limit(1)
      : await db
          .select()
          .from(schema.organizations)
          .orderBy(asc(schema.organizations.name));

    const organizations = rows.map((row) => toSafeSummary(row, req));
    return json({ ok: true, count: organizations.length, organizations });
  } catch (err) {
    console.error("GET /api/admin/organizations failed:", err instanceof Error ? err.message : "unknown");
    return json({ ok: false, error: "Unable to list organizations." }, 500);
  }
}

export async function POST(req: NextRequest) {
  const authz = await authorizeAdminOrToken(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "PostgreSQL (DATABASE_URL) is required." }, 503);
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = createOrganizationApiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  const slugCheck = normalizeAndValidateOrgSlug(parsed.data.slug, parsed.data.name);
  if (!slugCheck.valid) {
    return json({ ok: false, error: slugCheck.error }, 400);
  }

  try {
    const existing = await getOrganizationBySlugPg(slugCheck.slug);
    if (existing) {
      if (!parsed.data.upsert) {
        return json(
          { ok: false, error: `Organization "${slugCheck.slug}" already exists.` },
          409
        );
      }
      const { updated, adminResult } = await applyOrgPatch(
        existing,
        {
          slug: slugCheck.slug,
          name: parsed.data.name,
          organizationType: parsed.data.organizationType,
          plan: parsed.data.plan,
          isHidden: parsed.data.isHidden,
          enabledModules: parsed.data.enabledModules,
          settings: parsed.data.settings,
          addAdminEmail: parsed.data.creatorEmail,
          addAdminName: parsed.data.creatorName,
        },
        authz.actorEmail
      );
      return json({
        ok: true,
        created: false,
        updated: true,
        admin: adminResult,
        organization: toSafeSummary(updated, req),
      });
    }

    const provisioned = await provisionOrganizationPg({
      organizationName: parsed.data.name,
      slug: slugCheck.slug,
      organizationType: parsed.data.organizationType,
      creatorEmail: parsed.data.creatorEmail,
      creatorName: parsed.data.creatorName || parsed.data.creatorEmail,
      notes: parsed.data.notes,
      isHidden: parsed.data.isHidden,
    });
    if (!provisioned.success) {
      return json({ ok: false, error: provisioned.error }, 400);
    }

    let org = provisioned.organization;
    if (
      parsed.data.plan !== "starter" ||
      parsed.data.enabledModules !== undefined ||
      parsed.data.settings !== undefined
    ) {
      const { updated } = await applyOrgPatch(
        org,
        {
          slug: org.slug,
          plan: parsed.data.plan,
          enabledModules: parsed.data.enabledModules,
          settings: parsed.data.settings,
        },
        authz.actorEmail
      );
      org = updated;
    }

    return json(
      {
        ok: true,
        created: true,
        updated: false,
        organization: toSafeSummary(org, req),
      },
      201
    );
  } catch (err) {
    console.error("POST /api/admin/organizations failed:", err instanceof Error ? err.message : "unknown");
    return json({ ok: false, error: "Unable to create organization." }, 500);
  }
}

export async function PATCH(req: NextRequest) {
  const authz = await authorizeAdminOrToken(req);
  if (!authz.ok) return json({ ok: false, error: authz.error }, authz.status);
  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "PostgreSQL (DATABASE_URL) is required." }, 503);
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = patchOrganizationApiSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  try {
    const db = getDb();
    const [existing] = parsed.data.id
      ? await db
          .select()
          .from(schema.organizations)
          .where(eq(schema.organizations.id, parsed.data.id))
          .limit(1)
      : await db
          .select()
          .from(schema.organizations)
          .where(eq(schema.organizations.slug, parsed.data.slug!.trim().toLowerCase()))
          .limit(1);

    if (!existing) {
      return json({ ok: false, error: "Organization not found." }, 404);
    }

    const { updated, adminResult } = await applyOrgPatch(existing, parsed.data, authz.actorEmail);
    return json({
      ok: true,
      admin: adminResult,
      organization: toSafeSummary(updated, req),
    });
  } catch (err) {
    console.error("PATCH /api/admin/organizations failed:", err instanceof Error ? err.message : "unknown");
    return json({ ok: false, error: "Unable to update organization." }, 500);
  }
}
