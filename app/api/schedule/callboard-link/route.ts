import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import { requirePermission } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  extractGoogleSheetId,
  masterCallboardInputSchema,
  type MasterCallboardConfig,
} from "@/app/lib/rehearsal-sheet-importer";
import { getDb, isPostgresEnabled, schema } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ error: "tenant is required." }, 400);

  if (!isPostgresEnabled()) {
    return json({ tenant, callboard: null });
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const callboard = org.settings?.masterCallboard ?? null;
  return json({ tenant, callboard });
}

export async function PUT(req: NextRequest) {
  const rawBody = await req.json().catch(() => null);
  const parsed = masterCallboardInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));
  let updatedByEmail: string | null = null;
  if (!tokenAuthorized) {
    const authz = await requirePermission(tenant, "manage_casting");
    if (!authz.ok) {
      const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
      return json({ error: authz.error }, status);
    }
    updatedByEmail = authz.user?.email ?? null;
  }

  if (!isPostgresEnabled()) {
    return json({ error: "PostgreSQL (DATABASE_URL) is required." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const nextUrl = parsed.data.url.trim();
  const nextCallboard: MasterCallboardConfig | null = nextUrl
    ? {
        label: parsed.data.label,
        url: nextUrl,
        googleSheetId: extractGoogleSheetId(nextUrl)?.sheetId ?? null,
        notes: parsed.data.notes?.trim() || null,
        updatedAt: new Date().toISOString(),
        updatedByEmail,
      }
    : null;

  const db = getDb();
  const nextSettings = {
    ...(org.settings ?? {}),
    masterCallboard: nextCallboard,
  };

  await db
    .update(schema.organizations)
    .set({
      settings: nextSettings,
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  return json({ tenant, callboard: nextCallboard });
}
