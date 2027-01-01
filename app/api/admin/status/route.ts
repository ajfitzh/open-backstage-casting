import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import { canUseAdminOpsApi } from "@/app/lib/admin-ops-validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));
  if (!tokenAuthorized) {
    const session = await auth();
    if (!session?.user?.email) {
      return json({ ok: false, error: "Unauthorized." }, 401);
    }
    const role = (session.user as { role?: string } | undefined)?.role ?? null;
    if (!canUseAdminOpsApi({ tokenAuthorized: false, authenticated: true, sessionRole: role })) {
      return json({ ok: false, error: "Forbidden: platform admin or API token required." }, 403);
    }
  }

  const postgresEnabled = isPostgresEnabled();
  if (!postgresEnabled) {
    return json({
      ok: true,
      postgresEnabled: false,
      orgCount: 0,
      appliedMigrations: null,
      tokenConfigured: Boolean(
        (process.env.OPEN_BACKSTAGE_API_TOKEN || "").trim().length >= 16 ||
          (process.env.BLOCKING_IMPORT_TOKEN || "").trim().length >= 16
      ),
    });
  }

  try {
    const db = getDb();
    const [orgRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.organizations);

    let appliedMigrations: { count: number; latestCreatedAt: string | null } | null = null;
    try {
      const migResult = await db.execute<{ count: number; latest_ts: string | null }>(
        sql`SELECT count(*)::int AS count, max(created_at)::text AS latest_ts FROM drizzle.__drizzle_migrations`
      );
      const first = migResult.rows?.[0];
      if (first) {
        appliedMigrations = {
          count: Number(first.count || 0),
          latestCreatedAt: first.latest_ts ?? null,
        };
      }
    } catch {
      appliedMigrations = null;
    }

    let schemaChecks: Record<string, boolean> | null = null;
    try {
      const checkRes = await db.execute<{
        org_script_library: boolean;
        script_line_reports: boolean;
        script_scan_jobs: boolean;
        scan_edition_label: boolean;
        scan_content_hash: boolean;
      }>(sql`
        SELECT
          to_regclass('public.org_script_library') IS NOT NULL AS org_script_library,
          to_regclass('public.script_line_reports') IS NOT NULL AS script_line_reports,
          to_regclass('public.script_scan_jobs') IS NOT NULL AS script_scan_jobs,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'script_scan_jobs' AND column_name = 'edition_label'
          ) AS scan_edition_label,
          EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'script_scan_jobs' AND column_name = 'content_hash'
          ) AS scan_content_hash
      `);
      const row = checkRes.rows?.[0];
      if (row) {
        schemaChecks = {
          orgScriptLibrary: Boolean(row.org_script_library),
          scriptLineReports: Boolean(row.script_line_reports),
          scriptScanJobs: Boolean(row.script_scan_jobs),
          scanEditionLabel: Boolean(row.scan_edition_label),
          scanContentHash: Boolean(row.scan_content_hash),
        };
      }
    } catch {
      schemaChecks = null;
    }

    return json({
      ok: true,
      postgresEnabled: true,
      orgCount: Number(orgRow?.count ?? 0),
      appliedMigrations,
      schemaChecks,
      tokenConfigured: Boolean(
        (process.env.OPEN_BACKSTAGE_API_TOKEN || "").trim().length >= 16 ||
          (process.env.BLOCKING_IMPORT_TOKEN || "").trim().length >= 16
      ),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    console.error("GET /api/admin/status failed:", err instanceof Error ? err.message : "unknown");
    return json({ ok: false, error: "Database status check failed." }, 500);
  }
}
