import { Pool } from "pg";
import {
  drizzle,
  type NodePgDatabase,
} from "drizzle-orm/node-postgres";
import * as schema from "./schema/index.ts";
import { resolvePgConnection } from "./ssl.ts";

export type OpenBackstageDb = NodePgDatabase<typeof schema>;

interface OpenBackstageDbCache {
  url: string;
  pool: Pool;
  db: OpenBackstageDb;
}

const globalForDatabase = globalThis as typeof globalThis & {
  __openBackstageDbCache?: OpenBackstageDbCache;
};

/**
 * Returns true when PostgreSQL is configured and not explicitly disabled via
 * DATA_BACKEND=baserow.
 */
export function isPostgresEnabled(): boolean {
  if (process.env.DATA_BACKEND?.trim().toLowerCase() === "baserow") {
    return false;
  }

  return Boolean(process.env.DATABASE_URL?.trim());
}

/**
 * Lazily initializes a standard PostgreSQL connection pool and Drizzle client.
 *
 * This adapter works with local PostgreSQL and PostgreSQL-compatible hosted
 * services. The cache prevents Next.js development hot reloads from creating a
 * new connection pool on every module evaluation.
 */
export function getDb(): OpenBackstageDb {
  const url = process.env.DATABASE_URL?.trim();

  if (!url) {
    throw new Error(
      "DATABASE_URL is not configured. Add a PostgreSQL connection string to .env.local."
    );
  }

  const existing = globalForDatabase.__openBackstageDbCache;
  if (existing?.url === url) {
    return existing.db;
  }

  if (existing && existing.url !== url) {
    void existing.pool.end().catch(() => {
      // Best-effort cleanup when the configured URL changes during development.
    });
  }

  const configuredMax = Number.parseInt(
    process.env.POSTGRES_POOL_MAX || "10",
    10
  );

  // TLS: opt-in verification against our private CA (see ./ssl.ts). A no-op
  // unless DATABASE_SSL_CA is set.
  const { connectionString, ssl } = resolvePgConnection(url);

  const pool = new Pool({
    connectionString,
    ...(ssl ? { ssl } : {}),
    max:
      Number.isFinite(configuredMax) && configuredMax > 0
        ? Math.min(configuredMax, 50)
        : 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout:
      Number.isFinite(Number.parseInt(process.env.POSTGRES_STATEMENT_TIMEOUT_MS || "", 10)) &&
      Number.parseInt(process.env.POSTGRES_STATEMENT_TIMEOUT_MS || "", 10) > 0
        ? Number.parseInt(process.env.POSTGRES_STATEMENT_TIMEOUT_MS || "", 10)
        : 15_000,
    allowExitOnIdle: process.env.NODE_ENV !== "production",
  });

  pool.on("error", (err) => {
    console.error("[PostgreSQL Pool] Unexpected error on idle client:", err);
  });

  const db = drizzle({
    client: pool,
    schema,
  });

  globalForDatabase.__openBackstageDbCache = {
    url,
    pool,
    db,
  };

  return db;
}

export { schema };
