// Deterministic primary-key-first ID resolution helpers.
// Prevents primary-key / legacy baserowId collisions by always checking `table.id`
// before falling back to `table.baserowId` on read/migration-compat paths.

import { and, eq } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import type { OpenBackstageDb } from "@/db";

/**
 * Deterministic two-step resolver:
 * 1. Looks up by primary key first.
 * 2. Only falls back to legacy `baserowId` if no primary-key match exists.
 */
export async function resolveByPkThenBaserowId<T>(
  lookupByPk: () => Promise<T | null | undefined>,
  lookupByBaserowId: () => Promise<T | null | undefined>
): Promise<T | null> {
  const byPk = await lookupByPk();
  if (byPk != null) return byPk;
  const byBaserow = await lookupByBaserowId();
  return byBaserow ?? null;
}

type OrgTableWithBaserowId = PgTable & {
  id: AnyPgColumn;
  organizationId: AnyPgColumn;
  baserowId: AnyPgColumn;
};

/**
 * Resolves a single row scoped to `orgId` by primary key (`id`) first,
 * falling back to `baserowId` only if no primary-key row exists.
 */
export async function resolveOrgRowByPkThenBaserowId<TTable extends OrgTableWithBaserowId>(
  db: OpenBackstageDb,
  table: TTable,
  orgId: number,
  numericId: number
): Promise<TTable["$inferSelect"] | null> {
  if (!Number.isInteger(numericId) || numericId <= 0) return null;

  return resolveByPkThenBaserowId(
    async () => {
      const [row] = await db
        .select()
        .from(table as PgTable)
        .where(and(eq(table.organizationId, orgId), eq(table.id, numericId)))
        .limit(1);
      return (row as TTable["$inferSelect"] | undefined) ?? null;
    },
    async () => {
      const [row] = await db
        .select()
        .from(table as PgTable)
        .where(and(eq(table.organizationId, orgId), eq(table.baserowId, numericId)))
        .limit(1);
      return (row as TTable["$inferSelect"] | undefined) ?? null;
    }
  );
}
