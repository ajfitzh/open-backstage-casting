import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { auth } from "@/auth";
import { getDb } from "@/db";
import { canRunQaReseed } from "@/app/lib/qa-reseed-guard";
import { seedQaTenant } from "@/scripts/seed-qa-tenant";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  const session = await auth();
  const body = (await req.json().catch(() => ({}))) as { tenant?: string };
  const tenantSlug = body?.tenant || req.nextUrl.searchParams.get("tenant") || "";
  const userEmail = session?.user?.email || null;
  const userRole = (session?.user as { role?: string } | undefined)?.role || null;

  const guard = canRunQaReseed({
    enableQaTesterLogin: process.env.ENABLE_QA_TESTER_LOGIN === "true",
    tenantSlug,
    userEmail,
    userRole,
  });

  if (!guard.ok) {
    return json({ ok: false, error: guard.error }, guard.status);
  }

  let migrated = false;
  let migrateNote: string | null = null;

  try {
    try {
      const migrationsFolder = path.join(process.cwd(), "drizzle");
      await migrate(getDb(), { migrationsFolder });
      migrated = true;
    } catch (migrateError) {
      const err = migrateError as { message?: string; code?: string; cause?: { code?: string; message?: string } };
      const code = err?.cause?.code || err?.code || "unknown";
      console.warn(
        "POST /api/qa/reseed migrate skipped:",
        err instanceof Error ? err.message : "unknown",
        `code=${code}`
      );
      migrateNote = "Migrations skipped (DB role lacks schema permissions); run migrations with admin credentials.";
    }

    await seedQaTenant();
    return json({
      ok: true,
      migrated,
      seededAt: new Date().toISOString(),
      summary: migrated
        ? "Database migrated and QA tenant data re-seeded successfully."
        : `QA tenant data re-seeded successfully. ${migrateNote}`,
    });
  } catch (error) {
    console.error("POST /api/qa/reseed failed:", error instanceof Error ? error.message : "unknown");
    return json(
      { ok: false, error: "Unable to re-seed QA data right now." },
      500
    );
  }
}
