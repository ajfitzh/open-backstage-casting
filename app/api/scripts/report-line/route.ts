import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import {
  SCRIPT_LINE_REPORT_STATUSES,
  canListScriptLineReports,
  canSubmitScriptLineReport,
  createScriptLineReportSchema,
  patchScriptLineReportSchema,
  type ScriptLineReportStatus,
} from "@/app/lib/script-line-report-validation";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  const userEmail = session?.user?.email?.trim().toLowerCase() || null;
  if (!userEmail) {
    return json({ ok: false, error: "Sign in to report a script issue." }, 401);
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = createScriptLineReportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json(
      { ok: false, error: parsed.error.issues[0]?.message || "Invalid report payload." },
      400
    );
  }

  const tenantSlug = parsed.data.tenant.toLowerCase();
  const sessionRole = (session?.user as { role?: string } | undefined)?.role ?? null;
  const profile = await getTenantAccessProfilePg(tenantSlug, userEmail);

  if (
    !canSubmitScriptLineReport({
      authenticated: true,
      isOrgMember: Boolean(profile),
      sessionRole,
    })
  ) {
    return json({ ok: false, error: "You do not have access to this organization." }, 403);
  }

  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "Database is not enabled." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    return json({ ok: false, error: "Organization not found." }, 404);
  }

  try {
    const db = getDb();
    let resolvedProductionId: number | null = null;
    if (parsed.data.productionId) {
      const prod = await resolveOrgRowByPkThenBaserowId(
        db,
        schema.productions,
        org.id,
        parsed.data.productionId
      );
      resolvedProductionId = prod?.id ?? null;
    }

    const [personRow] = await db
      .select({ id: schema.people.id })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, org.id),
          eq(schema.people.email, userEmail)
        )
      )
      .limit(1);

    const reporterRole =
      Array.isArray(profile?.roles) && profile.roles.length > 0
        ? profile.roles.join(", ").slice(0, 120)
        : sessionRole || null;

    const [inserted] = await db
      .insert(schema.scriptLineReports)
      .values({
        organizationId: org.id,
        productionId: resolvedProductionId,
        scriptSlug: parsed.data.scriptSlug,
        showTitle: parsed.data.showTitle,
        sceneId: parsed.data.sceneId || null,
        sceneName: parsed.data.sceneName || null,
        lineId: parsed.data.lineId,
        lineSnippet: parsed.data.lineSnippet,
        reporterPersonId: personRow?.id ?? null,
        reporterEmail: userEmail,
        reporterRole,
        issueType: parsed.data.issueType,
        note: parsed.data.note || null,
        status: "open",
      })
      .returning({ id: schema.scriptLineReports.id });

    return json({ ok: true, id: inserted.id }, 201);
  } catch (error) {
    console.error(
      "POST /api/scripts/report-line failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return json({ ok: false, error: "Unable to save report right now." }, 500);
  }
}

export async function GET(req: NextRequest) {
  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));
  const tenantSlug = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenantSlug) {
    return json({ ok: false, error: "tenant is required (?tenant=slug)." }, 400);
  }

  let authenticated = false;
  let sessionRole: string | null = null;
  let tenantRoles: string[] | null = null;

  if (!tokenAuthorized) {
    const session = await auth();
    const userEmail = session?.user?.email?.trim().toLowerCase() || null;
    if (!userEmail) {
      return json({ ok: false, error: "Unauthorized." }, 401);
    }
    authenticated = true;
    sessionRole = (session?.user as { role?: string } | undefined)?.role ?? null;
    const profile = await getTenantAccessProfilePg(tenantSlug, userEmail);
    tenantRoles = profile?.roles ?? null;
  }

  if (
    !canListScriptLineReports({
      tokenAuthorized,
      authenticated,
      sessionRole,
      tenantRoles,
    })
  ) {
    return json({ ok: false, error: "Forbidden: staff or admin access required." }, 403);
  }

  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "Database is not enabled." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    return json({ ok: false, error: "Organization not found." }, 404);
  }

  const rawStatus = (req.nextUrl.searchParams.get("status") || "open").trim().toLowerCase();
  const statusFilter = (SCRIPT_LINE_REPORT_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as ScriptLineReportStatus)
    : rawStatus === "all"
    ? null
    : null;

  if (rawStatus !== "all" && !statusFilter) {
    return json({ ok: false, error: "Invalid status filter. Use open, resolved, dismissed, or all." }, 400);
  }

  const rawLimit = Number.parseInt(req.nextUrl.searchParams.get("limit") || "100", 10);
  const limit = Number.isFinite(rawLimit) ? Math.max(1, Math.min(250, rawLimit)) : 100;

  try {
    const db = getDb();
    const whereClause = statusFilter
      ? and(
          eq(schema.scriptLineReports.organizationId, org.id),
          eq(schema.scriptLineReports.status, statusFilter)
        )
      : eq(schema.scriptLineReports.organizationId, org.id);

    const reports = await db
      .select()
      .from(schema.scriptLineReports)
      .where(whereClause)
      .orderBy(desc(schema.scriptLineReports.createdAt), desc(schema.scriptLineReports.id))
      .limit(limit);

    return json({
      ok: true,
      tenant: tenantSlug,
      count: reports.length,
      reports,
    });
  } catch (error) {
    console.error(
      "GET /api/scripts/report-line failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return json({ ok: false, error: "Unable to load reports right now." }, 500);
  }
}

export async function PATCH(req: NextRequest) {
  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));

  let authenticated = false;
  let sessionRole: string | null = null;
  let userEmail: string | null = null;
  if (!tokenAuthorized) {
    const session = await auth();
    userEmail = session?.user?.email?.trim().toLowerCase() || null;
    if (!userEmail) {
      return json({ ok: false, error: "Unauthorized." }, 401);
    }
    authenticated = true;
    sessionRole = (session?.user as { role?: string } | undefined)?.role ?? null;
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = patchScriptLineReportSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json(
      { ok: false, error: parsed.error.issues[0]?.message || "Invalid update payload." },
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

  let tenantRoles: string[] | null = null;
  if (!tokenAuthorized && userEmail) {
    const profile = await getTenantAccessProfilePg(tenantSlug, userEmail);
    tenantRoles = profile?.roles ?? null;
  }

  if (
    !canListScriptLineReports({
      tokenAuthorized,
      authenticated,
      sessionRole,
      tenantRoles,
    })
  ) {
    return json({ ok: false, error: "Forbidden: staff or admin access required." }, 403);
  }

  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "Database is not enabled." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    return json({ ok: false, error: "Organization not found." }, 404);
  }

  const targetIds = Array.from(
    new Set([
      ...(parsed.data.id !== undefined ? [parsed.data.id] : []),
      ...(parsed.data.ids ?? []),
    ])
  );

  try {
    const db = getDb();
    const updatedRows = await db
      .update(schema.scriptLineReports)
      .set({ status: parsed.data.status })
      .where(
        and(
          eq(schema.scriptLineReports.organizationId, org.id),
          inArray(schema.scriptLineReports.id, targetIds)
        )
      )
      .returning({
        id: schema.scriptLineReports.id,
        status: schema.scriptLineReports.status,
      });

    return json({
      ok: true,
      updated: updatedRows.length,
      ids: updatedRows.map((row) => row.id),
    });
  } catch (error) {
    console.error(
      "PATCH /api/scripts/report-line failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return json({ ok: false, error: "Unable to update report status right now." }, 500);
  }
}
