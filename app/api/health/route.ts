import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb, isPostgresEnabled } from "@/db";

export const dynamic = "force-dynamic";

const HEALTH_DB_TIMEOUT_MS = 3_000;

async function pingPostgresWithTimeout(timeoutMs: number): Promise<void> {
  const db = getDb();
  const queryPromise = db.execute(sql`SELECT 1`);
  // Prevent unhandled rejection if the timeout wins the race
  queryPromise.catch(() => {});

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      queryPromise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("Database health check timed out"));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

export async function GET() {
  const startedAt = Date.now();
  const uptimeSec = Math.floor(process.uptime());
  const timestamp = new Date().toISOString();
  const headers = { "Cache-Control": "no-store" };

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      {
        status: "degraded",
        ok: false,
        db: "down",
        backend: "postgres",
        uptimeSec,
        timestamp,
      },
      { status: 503, headers }
    );
  }

  try {
    await pingPostgresWithTimeout(HEALTH_DB_TIMEOUT_MS);
    return NextResponse.json(
      {
        status: "ok",
        ok: true,
        db: "up",
        backend: "postgres",
        dbLatencyMs: Date.now() - startedAt,
        uptimeSec,
        timestamp,
      },
      { status: 200, headers }
    );
  } catch (error: unknown) {
    console.error("[Health Check] Postgres ping failed:", error);
    return NextResponse.json(
      {
        status: "degraded",
        ok: false,
        db: "down",
        backend: "postgres",
        uptimeSec,
        timestamp,
      },
      { status: 503, headers }
    );
  }
}
