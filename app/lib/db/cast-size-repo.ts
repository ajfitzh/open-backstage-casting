// Shared read and repair for productions.historical_cast_size.
// The number written and displayed is COUNT(DISTINCT person_id) WHERE person_id IS NOT NULL.
// Productions with no filled assignment are not updated.

import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  planHistoricalCastSizeBackfill,
  summarizeHistoricalCastSizeBackfill,
  type HistoricalCastSizeBackfillSummary,
  type HistoricalCastSizeChange,
  type HistoricalCastSizeSource,
} from "@/app/lib/cast-size";

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/** Distinct assigned people keyed by production id. Unfilled roles are excluded. */
export async function getDistinctCastCountsByProductionPg(
  organizationId: number
): Promise<Map<number, number>> {
  const db = getDb();
  const rows = await db
    .select({
      productionId: schema.assignments.productionId,
      count: sql<number>`count(distinct ${schema.assignments.personId})::int`,
    })
    .from(schema.assignments)
    .where(
      and(
        eq(schema.assignments.organizationId, organizationId),
        isNotNull(schema.assignments.personId),
        isNotNull(schema.assignments.productionId)
      )
    )
    .groupBy(schema.assignments.productionId);

  const counts = new Map<number, number>();
  for (const row of rows) {
    if (row.productionId == null) continue;
    counts.set(row.productionId, Number(row.count) || 0);
  }
  return counts;
}

export async function loadHistoricalCastSizeSources(
  organizationId: number
): Promise<HistoricalCastSizeSource[]> {
  const db = getDb();
  const [productions, counts] = await Promise.all([
    db
      .select({
        id: schema.productions.id,
        title: schema.productions.title,
        historicalCastSize: schema.productions.historicalCastSize,
      })
      .from(schema.productions)
      .where(eq(schema.productions.organizationId, organizationId))
      .orderBy(asc(schema.productions.id)),
    getDistinctCastCountsByProductionPg(organizationId),
  ]);

  return productions.map((prod) => ({
    id: prod.id,
    title: prod.title,
    historicalCastSize: prod.historicalCastSize ?? null,
    distinctAssignedPeople: counts.get(prod.id) ?? 0,
  }));
}

/**
 * One transaction. A row is updated only when historical_cast_size still
 * equals the planned `before` value (NULL matches NULL).
 */
export async function applyHistoricalCastSizeChanges(
  organizationId: number,
  changes: HistoricalCastSizeChange[]
): Promise<number> {
  if (changes.length === 0) return 0;

  const db = getDb();
  let updated = 0;
  await db.transaction(async (tx) => {
    for (const group of chunk(changes, 200)) {
      const values = sql.join(
        group.map(
          (plan) => sql`(${plan.id}::int, ${plan.before}::int, ${plan.after}::int)`
        ),
        sql`, `
      );
      const result = await tx.execute(sql`
        UPDATE productions AS p
        SET historical_cast_size = v.next_size,
            updated_at = NOW()
        FROM (VALUES ${values}) AS v(id, previous_size, next_size)
        WHERE p.organization_id = ${organizationId}
          AND p.id = v.id
          AND p.historical_cast_size IS NOT DISTINCT FROM v.previous_size
        RETURNING p.id
      `);
      updated += result.rowCount ?? 0;
    }
  });
  return updated;
}

export async function reconcileHistoricalCastSizes(organizationId: number): Promise<{
  sources: HistoricalCastSizeSource[];
  changes: HistoricalCastSizeChange[];
  summary: HistoricalCastSizeBackfillSummary;
  updated: number;
}> {
  const sources = await loadHistoricalCastSizeSources(organizationId);
  const changes = planHistoricalCastSizeBackfill(sources);
  const summary = summarizeHistoricalCastSizeBackfill(sources);
  const updated = await applyHistoricalCastSizeChanges(organizationId, changes);
  return { sources, changes, summary, updated };
}
