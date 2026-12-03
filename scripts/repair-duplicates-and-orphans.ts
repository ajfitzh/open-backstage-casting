/**
 * Merge case/whitespace duplicate master shows, blueprint roles, venues, and
 * seats. Backfill an orphaned assignment only when its production or person
 * can be recovered from one unambiguous source.
 *
 * Dry-run is the default. --apply writes a single transaction. Each update
 * or delete matches the planned identity with IS NOT DISTINCT FROM, and a
 * duplicate is deleted only when no incoming reference remains. If any
 * planned write does not match, the transaction rolls back.
 *
 * Assignments that still have no production_id are always reported. They are
 * deleted only when --delete-orphans is passed together with --apply, and
 * only when nothing references them. An open casting slot (production set,
 * person empty) is never deleted.
 *
 * performances has no venue_id. Those rows stay with their production.
 *
 * Usage:
 *   npm run db:repair-duplicates-and-orphans -- --tenant=cytfred
 *   npm run db:repair-duplicates-and-orphans -- --tenant=cytfred --apply
 *   npm run db:repair-duplicates-and-orphans -- --tenant=qa --apply --delete-orphans
 */

import { config } from "dotenv";
config({ path: ".env.local" });
config();

import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import {
  ASSIGNMENT_REFERENCE_COLUMNS,
  BLUEPRINT_ROLE_REFERENCE_COLUMNS,
  MASTER_SHOW_REFERENCE_COLUMNS,
  SEAT_REFERENCE_COLUMNS,
  VENUE_REFERENCE_COLUMNS,
  planDuplicateHygiene,
  unexpectedReferenceColumns,
  type DuplicateHygieneInput,
  type DuplicateHygienePlan,
  type ReferenceColumn,
} from "../app/lib/duplicate-hygiene.ts";

interface CliArgs {
  tenant: string;
  apply: boolean;
  deleteOrphans: boolean;
}

interface SqlResult<T> {
  rows: T[];
  rowCount: number | null;
}

type SqlClient = Pick<ReturnType<typeof getDb>, "execute" | "select">;

type ParentTable = "master_shows" | "blueprint_roles" | "venues" | "seats" | "assignments";

interface LiveReference extends ReferenceColumn {
  parent: ParentTable;
  organizationScoped: boolean;
  counts: Map<number, number>;
}

const PARENT_TABLES: readonly ParentTable[] = [
  "master_shows",
  "blueprint_roles",
  "venues",
  "seats",
  "assignments",
];

const LOCK_TABLES = [
  "master_shows",
  "blueprint_roles",
  "venues",
  "spaces",
  "rental_rates",
  "seats",
  "productions",
  "assignments",
  "auditions",
  "scenes",
  "tickets",
  "ticket_orders",
  "scene_assignments",
] as const;

function parseArgs(): CliArgs {
  let tenant = "cytfred";
  let apply = false;
  let deleteOrphans = false;
  for (const arg of process.argv.slice(2)) {
    if (arg === "--apply") apply = true;
    else if (arg === "--dry-run") apply = false;
    else if (arg === "--delete-orphans") deleteOrphans = true;
    else if (arg.startsWith("--tenant=")) tenant = arg.slice("--tenant=".length).trim().toLowerCase();
    else {
      throw new Error(
        `Unknown argument "${arg}". Use --tenant=<slug>, optional --apply, and optional --delete-orphans.`
      );
    }
  }
  if (!tenant) throw new Error("Pass --tenant=<slug>.");
  return { tenant, apply, deleteOrphans };
}

function quoteIdent(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) {
    throw new Error(`Refusing unexpected SQL identifier "${name}".`);
  }
  return `"${name}"`;
}

function asResult<T>(result: unknown): SqlResult<T> {
  if (result && typeof result === "object" && "rows" in result && Array.isArray(result.rows)) {
    const rowCount =
      "rowCount" in result && (typeof result.rowCount === "number" || result.rowCount === null)
        ? result.rowCount
        : result.rows.length;
    return { rows: result.rows as T[], rowCount };
  }
  return { rows: [], rowCount: 0 };
}

function affected(result: unknown): number {
  const parsed = asResult(result);
  return parsed.rowCount ?? parsed.rows.length;
}

function mustAffect(result: unknown, expected: number, message: string): void {
  const count = affected(result);
  if (count !== expected) {
    throw new Error(`${message} Affected ${count}, expected ${expected}. The transaction will roll back.`);
  }
}

function textArray(values: readonly string[]) {
  if (values.length === 0) return sql`ARRAY[]::text[]`;
  return sql`ARRAY[${sql.join(
    values.map((value) => sql`${value}`),
    sql`, `
  )}]::text[]`;
}

function sqlIdList(ids: readonly number[]) {
  return sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `
  );
}

async function loadInput(db: SqlClient, orgId: number): Promise<DuplicateHygieneInput> {
  const [
    masterShows,
    productions,
    blueprintRoles,
    assignments,
    scenes,
    venues,
    spaces,
    rentalRates,
    seats,
    tickets,
    ticketOrders,
    auditions,
    sceneAssignments,
  ] = await Promise.all([
    db
      .select({
        id: schema.masterShows.id,
        title: schema.masterShows.title,
        licensor: schema.masterShows.licensor,
        minimumCast: schema.masterShows.minimumCast,
        maximumCast: schema.masterShows.maximumCast,
        vocalDifficulty: schema.masterShows.vocalDifficulty,
        royaltyEstimate: schema.masterShows.royaltyEstimate,
        brandStrength: schema.masterShows.brandStrength,
        staffingTier: schema.masterShows.staffingTier,
        contentTags: schema.masterShows.contentTags,
      })
      .from(schema.masterShows)
      .where(eq(schema.masterShows.organizationId, orgId)),
    db
      .select({
        id: schema.productions.id,
        masterShowId: schema.productions.masterShowId,
        venueId: schema.productions.venueId,
      })
      .from(schema.productions)
      .where(eq(schema.productions.organizationId, orgId)),
    db
      .select({
        id: schema.blueprintRoles.id,
        masterShowId: schema.blueprintRoles.masterShowId,
        roleName: schema.blueprintRoles.roleName,
      })
      .from(schema.blueprintRoles)
      .where(eq(schema.blueprintRoles.organizationId, orgId)),
    db
      .select({
        id: schema.assignments.id,
        productionId: schema.assignments.productionId,
        personId: schema.assignments.personId,
        roleId: schema.assignments.roleId,
        auditionId: schema.assignments.auditionId,
      })
      .from(schema.assignments)
      .where(eq(schema.assignments.organizationId, orgId)),
    db
      .select({
        id: schema.scenes.id,
        blueprintRoleIds: schema.scenes.blueprintRoleIds,
      })
      .from(schema.scenes)
      .where(eq(schema.scenes.organizationId, orgId)),
    db
      .select({
        id: schema.venues.id,
        name: schema.venues.name,
        marketingName: schema.venues.marketingName,
        chapters: schema.venues.chapters,
        seatingCapacity: schema.venues.seatingCapacity,
        locationNotes: schema.venues.locationNotes,
        address: schema.venues.address,
        seatingChartUrl: schema.venues.seatingChartUrl,
        type: schema.venues.type,
        contactName: schema.venues.contactName,
      })
      .from(schema.venues)
      .where(eq(schema.venues.organizationId, orgId)),
    db
      .select({ id: schema.spaces.id, venueId: schema.spaces.venueId })
      .from(schema.spaces)
      .where(eq(schema.spaces.organizationId, orgId)),
    db
      .select({ id: schema.rentalRates.id, venueId: schema.rentalRates.venueId })
      .from(schema.rentalRates)
      .where(eq(schema.rentalRates.organizationId, orgId)),
    db
      .select({
        id: schema.seats.id,
        venueId: schema.seats.venueId,
        section: schema.seats.section,
        rowLabel: schema.seats.rowLabel,
        seatNumber: schema.seats.seatNumber,
      })
      .from(schema.seats)
      .where(eq(schema.seats.organizationId, orgId)),
    db
      .select({ id: schema.tickets.id, seatId: schema.tickets.seatId })
      .from(schema.tickets)
      .where(eq(schema.tickets.organizationId, orgId)),
    db
      .select({ id: schema.ticketOrders.id, seatIds: schema.ticketOrders.seatIds })
      .from(schema.ticketOrders)
      .where(eq(schema.ticketOrders.organizationId, orgId)),
    db
      .select({
        id: schema.auditions.id,
        productionId: schema.auditions.productionId,
        performerId: schema.auditions.performerId,
      })
      .from(schema.auditions)
      .where(eq(schema.auditions.organizationId, orgId)),
    db
      .select({
        id: schema.sceneAssignments.id,
        assignmentId: schema.sceneAssignments.assignmentId,
        productionId: schema.sceneAssignments.productionId,
        personId: schema.sceneAssignments.personId,
      })
      .from(schema.sceneAssignments)
      .where(eq(schema.sceneAssignments.organizationId, orgId)),
  ]);

  return {
    masterShows,
    productions,
    blueprintRoles,
    assignments,
    scenes: scenes.map((scene) => ({
      id: scene.id,
      blueprintRoleIds: scene.blueprintRoleIds ?? [],
    })),
    venues,
    spaces,
    rentalRates,
    seats,
    tickets,
    ticketOrders: ticketOrders.map((order) => ({
      id: order.id,
      seatIds: order.seatIds ?? [],
    })),
    auditions,
    sceneAssignments,
  };
}

async function loadLiveReferences(db: SqlClient, orgId: number, plan: DuplicateHygienePlan): Promise<LiveReference[]> {
  const parents = sql.join(
    PARENT_TABLES.map((table) => sql`${table}`),
    sql`, `
  );
  const [foreignKeys, orgTables] = await Promise.all([
    db.execute(sql`
      SELECT ccu.table_name AS parent_table,
             kcu.table_name AS table_name,
             kcu.column_name AS column_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
       AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
       AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
        AND ccu.table_schema = 'public'
        AND ccu.column_name = 'id'
        AND ccu.table_name IN (${parents})
    `),
    db.execute(sql`
      SELECT table_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND column_name = 'organization_id'
    `),
  ]);
  const orgScoped = new Set(
    asResult<{ table_name: string }>(orgTables).rows.map((row) => row.table_name)
  );
  const knownByParent: Record<ParentTable, readonly ReferenceColumn[]> = {
    master_shows: MASTER_SHOW_REFERENCE_COLUMNS,
    blueprint_roles: BLUEPRINT_ROLE_REFERENCE_COLUMNS,
    venues: VENUE_REFERENCE_COLUMNS,
    seats: SEAT_REFERENCE_COLUMNS,
    assignments: ASSIGNMENT_REFERENCE_COLUMNS,
  };
  const idsByParent = new Map<ParentTable, number[]>([
    ["master_shows", plan.masterShows.flatMap((group) => group.duplicates.map((row) => row.id))],
    [
      "blueprint_roles",
      plan.blueprintRoles.flatMap((group) => group.duplicates.map((row) => row.id)),
    ],
    ["venues", plan.venues.flatMap((group) => group.duplicates.map((row) => row.id))],
    ["seats", plan.seats.flatMap((group) => group.duplicates.map((row) => row.id))],
    ["assignments", plan.orphans.filter((row) => row.deletable).map((row) => row.id)],
  ]);

  const live: LiveReference[] = [];
  const seen = new Set<string>();
  for (const row of asResult<{ parent_table: string; table_name: string; column_name: string }>(
    foreignKeys
  ).rows) {
    if (!PARENT_TABLES.includes(row.parent_table as ParentTable)) continue;
    const parent = row.parent_table as ParentTable;
    const key = `${parent}.${row.table_name}.${row.column_name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const known = knownByParent[parent];
    const extra = unexpectedReferenceColumns(known, [
      { table: row.table_name, column: row.column_name },
    ]);
    if (extra.length === 0) continue;
    const counts = await countReferences(
      db,
      orgId,
      row.table_name,
      row.column_name,
      orgScoped.has(row.table_name),
      idsByParent.get(parent) ?? []
    );
    live.push({
      parent,
      table: row.table_name,
      column: row.column_name,
      kind: "fk",
      organizationScoped: orgScoped.has(row.table_name),
      counts,
    });
  }
  return live.sort((a, b) =>
    `${a.parent}.${a.table}.${a.column}`.localeCompare(`${b.parent}.${b.table}.${b.column}`)
  );
}

async function countReferences(
  db: SqlClient,
  orgId: number,
  table: string,
  column: string,
  organizationScoped: boolean,
  ids: readonly number[]
): Promise<Map<number, number>> {
  const counts = new Map<number, number>();
  if (ids.length === 0) return counts;
  const org = organizationScoped ? sql` AND organization_id = ${orgId}` : sql``;
  const result = await db.execute(sql`
    SELECT ${sql.raw(quoteIdent(column))} AS id, count(*)::int AS n
    FROM ${sql.raw(quoteIdent(table))}
    WHERE ${sql.raw(quoteIdent(column))} IN (${sqlIdList(ids)})
    ${org}
    GROUP BY 1
  `);
  for (const row of asResult<{ id: number | string; n: number | string }>(result).rows) {
    counts.set(Number(row.id), Number(row.n) || 0);
  }
  return counts;
}

function extraCount(live: readonly LiveReference[], parent: ParentTable, id: number): string {
  const parts = live
    .filter((column) => column.parent === parent && (column.counts.get(id) ?? 0) > 0)
    .map((column) => `${column.table}.${column.column}=${column.counts.get(id)}`);
  return parts.length === 0 ? "" : ` extra[${parts.join(", ")}]`;
}

function printPlan(plan: DuplicateHygienePlan, live: readonly LiveReference[], deleteOrphans: boolean) {
  const summary = plan.summary;
  console.log(`\nMaster show groups:              ${summary.masterShowGroups}`);
  console.log(`Master show rows to delete:      ${summary.masterShowDeletes}`);
  console.log(`Blueprint role groups:           ${summary.blueprintRoleGroups}`);
  console.log(`Blueprint role rows to delete:   ${summary.blueprintRoleDeletes}`);
  console.log(`Venue groups:                    ${summary.venueGroups}`);
  console.log(`Venue rows to delete:            ${summary.venueDeletes}`);
  console.log(`Seat groups:                     ${summary.seatGroups}`);
  console.log(`Seat rows to delete:             ${summary.seatDeletes}`);
  console.log(`Seat ticket rows to repoint:     ${summary.seatTicketsToRepoint}`);
  console.log(`Seat orders to rewrite:          ${summary.seatOrdersToRewrite}`);
  console.log(`Assignment backfills:            ${summary.assignmentBackfills}`);
  console.log(`Orphan groups:                   ${summary.orphanGroups}`);
  console.log(`Unrecoverable orphans:           ${summary.unrecoverableOrphans}`);
  console.log(`Deletable orphans:               ${summary.deletableOrphans}`);
  console.log(`Open casting slots kept:         ${summary.openSlots}`);
  console.log(
    deleteOrphans
      ? "Orphan delete: ON — zero-reference unrecoverable assignments will be deleted when --apply is set."
      : "Orphan delete: OFF — unrecoverable assignments are reported only. Pass --delete-orphans with --apply to delete zero-reference rows."
  );

  console.log("\nAdditional live foreign keys:");
  if (live.length === 0) console.log("  (none)");
  for (const column of live) {
    const total = [...column.counts.values()].reduce((sum, count) => sum + count, 0);
    console.log(
      `  ${column.table}.${column.column} -> ${column.parent} rows_on_planned_duplicates=${total}`
    );
  }

  console.log("\nMaster show merges:");
  if (plan.masterShows.length === 0) console.log("  (none)");
  for (const group of plan.masterShows) {
    console.log(
      `  keep master_shows id=${group.keeperId} ${JSON.stringify(group.keeperTitle)} productions=${group.keeperProductionCount} blueprint_roles=${group.keeperRoleCount}`
    );
    if (group.fieldPatch) console.log(`    fill empty keeper fields from duplicates`);
    for (const duplicate of group.duplicates) {
      console.log(
        `    drop id=${duplicate.id} ${JSON.stringify(duplicate.title)} productions=${duplicate.productionCount} [${duplicate.productionIds.join(", ")}] roles_to_move=${duplicate.roleIdsToMove.length} [${duplicate.roleIdsToMove.join(", ")}] roles_to_merge=${duplicate.roleIdsToMerge.length} [${duplicate.roleIdsToMerge.join(", ")}]${extraCount(live, "master_shows", duplicate.id)}`
      );
    }
  }

  console.log("\nBlueprint role merges:");
  if (plan.blueprintRoles.length === 0) console.log("  (none)");
  for (const group of plan.blueprintRoles) {
    console.log(
      `  keep blueprint_roles id=${group.keeperId} ${JSON.stringify(group.keeperName)} master_show_id=${group.destinationMasterShowId ?? "NULL"} assignments=${group.keeperAssignmentCount}`
    );
    for (const duplicate of group.duplicates) {
      console.log(
        `    drop id=${duplicate.id} ${JSON.stringify(duplicate.roleName)} master_show_id=${duplicate.masterShowId ?? "NULL"} origin=${duplicate.origin} assignments=${duplicate.assignmentIds.length} [${duplicate.assignmentIds.join(", ")}] scenes=${duplicate.sceneIds.length} [${duplicate.sceneIds.join(", ")}]${extraCount(live, "blueprint_roles", duplicate.id)}`
      );
    }
  }

  console.log("\nVenue merges:");
  if (plan.venues.length === 0) console.log("  (none)");
  for (const group of plan.venues) {
    console.log(
      `  keep venues id=${group.keeperId} ${JSON.stringify(group.keeperName)} productions=${group.keeperProductionCount} seats=${group.keeperSeatCount}`
    );
    for (const duplicate of group.duplicates) {
      console.log(
        `    drop id=${duplicate.id} ${JSON.stringify(duplicate.name)} productions=${duplicate.productionIds.length} [${duplicate.productionIds.join(", ")}] spaces=${duplicate.spaceIds.length} rental_rates=${duplicate.rentalRateIds.length} seats=${duplicate.seatIds.length} [${duplicate.seatIds.join(", ")}]${extraCount(live, "venues", duplicate.id)}`
      );
    }
  }

  console.log("\nSeat merges:");
  console.log("  performances have no venue_id; they stay attached to their production.");
  if (plan.seats.length === 0) console.log("  (none)");
  for (const group of plan.seats) {
    console.log(
      `  keep seats id=${group.keeperId} venue=${group.venueId} section=${JSON.stringify(group.section)} row=${JSON.stringify(group.rowLabel)} number=${group.seatNumber ?? "NULL"} tickets=${group.keeperTicketCount} orders=${group.keeperOrderCount}`
    );
    for (const duplicate of group.duplicates) {
      console.log(
        `    drop id=${duplicate.id} from_venue=${duplicate.fromVenueId ?? "NULL"} section=${JSON.stringify(duplicate.section)} row=${JSON.stringify(duplicate.rowLabel)} number=${duplicate.seatNumber ?? "NULL"} tickets=${duplicate.ticketIds.length} [${duplicate.ticketIds.join(", ")}] orders=${duplicate.orderIds.length} [${duplicate.orderIds.join(", ")}]${extraCount(live, "seats", duplicate.id)}`
      );
    }
  }

  console.log("\nAssignment backfills:");
  if (plan.assignmentBackfills.length === 0) console.log("  (none)");
  for (const row of plan.assignmentBackfills) {
    console.log(
      `  id=${row.id} production ${row.productionId ?? "NULL"} -> ${row.nextProductionId ?? "NULL"} via ${row.productionVia ?? "unchanged"}; person ${row.personId ?? "NULL"} -> ${row.nextPersonId ?? "NULL"} via ${row.personVia ?? "unchanged"}`
    );
  }

  console.log("\nOrphaned assignment groups:");
  if (plan.orphanGroups.length === 0) console.log("  (none)");
  for (const group of plan.orphanGroups) {
    console.log(
      `  ${group.reason} deletable=${group.deletable} count=${group.assignments.length}`
    );
    for (const row of group.assignments) {
      console.log(
        `    id=${row.id} production_id=${row.productionId ?? "NULL"} resolved_production_id=${row.resolvedProductionId ?? "NULL"} person_id=${row.personId ?? "NULL"} resolved_person_id=${row.resolvedPersonId ?? "NULL"} role_id=${row.roleId ?? "NULL"} audition_id=${row.auditionId ?? "NULL"} scene_assignments=${row.sceneAssignmentCount}${extraCount(live, "assignments", row.id)}`
      );
    }
  }
}

async function lockTenant(db: SqlClient, orgId: number) {
  for (const table of LOCK_TABLES) {
    await db.execute(sql`
      SELECT id
      FROM ${sql.raw(quoteIdent(table))}
      WHERE organization_id = ${orgId}
      FOR UPDATE
    `);
  }
}

function notExistsFk(
  table: string,
  column: string,
  idSql: ReturnType<typeof sql>,
  orgId: number,
  organizationScoped: boolean
) {
  const org = organizationScoped ? sql` AND ref.organization_id = ${orgId}` : sql``;
  return sql`NOT EXISTS (
    SELECT 1
    FROM ${sql.raw(quoteIdent(table))} AS ref
    WHERE ref.${sql.raw(quoteIdent(column))} IS NOT DISTINCT FROM ${idSql}
    ${org}
  )`;
}

async function repointExtra(
  db: SqlClient,
  orgId: number,
  live: readonly LiveReference[],
  parent: ParentTable,
  fromId: number,
  toId: number
) {
  for (const column of live.filter((entry) => entry.parent === parent)) {
    const expected = column.counts.get(fromId) ?? 0;
    if (expected === 0) continue;
    const org = column.organizationScoped ? sql` AND organization_id = ${orgId}` : sql``;
    const result = await db.execute(sql`
      UPDATE ${sql.raw(quoteIdent(column.table))}
      SET ${sql.raw(quoteIdent(column.column))} = ${toId}
      WHERE ${sql.raw(quoteIdent(column.column))} IS NOT DISTINCT FROM ${fromId}
      ${org}
    `);
    mustAffect(
      result,
      expected,
      `Could not repoint ${column.table}.${column.column} from ${parent} ${fromId} to ${toId}.`
    );
  }
}

async function rewriteRoleArrays(db: SqlClient, orgId: number, fromId: number, toId: number) {
  await db.execute(sql`
    UPDATE scenes AS child
    SET blueprint_role_ids = (
      SELECT COALESCE(array_agg(mapped ORDER BY ord), '{}'::int[])
      FROM (
        SELECT mapped, min(ord) AS ord
        FROM (
          SELECT CASE WHEN id = ${fromId} THEN ${toId} ELSE id END AS mapped,
                 ord
          FROM unnest(child.blueprint_role_ids) WITH ORDINALITY AS u(id, ord)
        ) replaced
        GROUP BY mapped
      ) deduped
    )
    WHERE child.organization_id = ${orgId}
      AND ${fromId} = ANY(child.blueprint_role_ids)
  `);
}

async function rewriteSeatArrays(db: SqlClient, orgId: number, fromId: number, toId: number) {
  await db.execute(sql`
    UPDATE ticket_orders AS child
    SET seat_ids = (
      SELECT COALESCE(array_agg(mapped ORDER BY ord), '{}'::int[])
      FROM (
        SELECT mapped, min(ord) AS ord
        FROM (
          SELECT CASE WHEN id = ${fromId} THEN ${toId} ELSE id END AS mapped,
                 ord
          FROM unnest(child.seat_ids) WITH ORDINALITY AS u(id, ord)
        ) replaced
        GROUP BY mapped
      ) deduped
    ),
        updated_at = NOW()
    WHERE child.organization_id = ${orgId}
      AND ${fromId} = ANY(child.seat_ids)
  `);
}

async function applyPlan(
  db: SqlClient,
  orgId: number,
  input: DuplicateHygieneInput,
  plan: DuplicateHygienePlan,
  live: readonly LiveReference[],
  deleteOrphans: boolean
) {
  const roleName = new Map(input.blueprintRoles.map((role) => [role.id, role.roleName]));

  for (const group of plan.blueprintRoles) {
    for (const duplicate of group.duplicates) {
      if (duplicate.assignmentIds.length > 0) {
        const result = await db.execute(sql`
          UPDATE assignments AS child
          SET role_id = ${group.keeperId},
              updated_at = NOW()
          FROM blueprint_roles AS dup
          WHERE child.organization_id = ${orgId}
            AND dup.organization_id = ${orgId}
            AND dup.id = ${duplicate.id}
            AND dup.role_name IS NOT DISTINCT FROM ${duplicate.roleName}
            AND dup.master_show_id IS NOT DISTINCT FROM ${duplicate.masterShowId}
            AND child.role_id IS NOT DISTINCT FROM dup.id
        `);
        mustAffect(
          result,
          duplicate.assignmentIds.length,
          `Could not repoint assignments off blueprint role ${duplicate.id}.`
        );
      }
      await rewriteRoleArrays(db, orgId, duplicate.id, group.keeperId);
      await repointExtra(db, orgId, live, "blueprint_roles", duplicate.id, group.keeperId);
      const guards = sql.join(
        [
          sql`NOT EXISTS (SELECT 1 FROM assignments AS ref WHERE ref.role_id IS NOT DISTINCT FROM dup.id)`,
          sql`NOT EXISTS (
            SELECT 1 FROM scenes AS ref
            WHERE ref.organization_id = ${orgId}
              AND dup.id = ANY(ref.blueprint_role_ids)
          )`,
          ...live
            .filter((column) => column.parent === "blueprint_roles")
            .map((column) =>
              notExistsFk(column.table, column.column, sql`dup.id`, orgId, column.organizationScoped)
            ),
        ],
        sql` AND `
      );
      const deleted = await db.execute(sql`
        DELETE FROM blueprint_roles AS dup
        WHERE dup.organization_id = ${orgId}
          AND dup.id = ${duplicate.id}
          AND dup.role_name IS NOT DISTINCT FROM ${duplicate.roleName}
          AND dup.master_show_id IS NOT DISTINCT FROM ${duplicate.masterShowId}
          AND ${guards}
      `);
      mustAffect(deleted, 1, `Refusing to delete blueprint role ${duplicate.id}; it still has references or its name changed.`);
    }
  }

  for (const group of plan.masterShows) {
    for (const duplicate of group.duplicates) {
      for (const roleId of duplicate.roleIdsToMove) {
        const moved = await db.execute(sql`
          UPDATE blueprint_roles
          SET master_show_id = ${group.keeperId}
          WHERE organization_id = ${orgId}
            AND id = ${roleId}
            AND master_show_id IS NOT DISTINCT FROM ${duplicate.id}
            AND role_name IS NOT DISTINCT FROM ${roleName.get(roleId) ?? null}
        `);
        mustAffect(moved, 1, `Could not move blueprint role ${roleId} onto master show ${group.keeperId}.`);
      }
    }
    if (group.fieldPatch) {
      const previous = group.fieldPatch.previous;
      const next = group.fieldPatch.next;
      const filled = await db.execute(sql`
        UPDATE master_shows
        SET licensor = ${next.licensor},
            minimum_cast = ${next.minimumCast},
            maximum_cast = ${next.maximumCast},
            vocal_difficulty = ${next.vocalDifficulty},
            royalty_estimate = ${next.royaltyEstimate},
            brand_strength = ${next.brandStrength},
            staffing_tier = ${next.staffingTier},
            content_tags = ${textArray(next.contentTags)},
            updated_at = NOW()
        WHERE organization_id = ${orgId}
          AND id = ${group.keeperId}
          AND title IS NOT DISTINCT FROM ${group.keeperTitle}
          AND licensor IS NOT DISTINCT FROM ${previous.licensor}
          AND minimum_cast IS NOT DISTINCT FROM ${previous.minimumCast}
          AND maximum_cast IS NOT DISTINCT FROM ${previous.maximumCast}
          AND vocal_difficulty IS NOT DISTINCT FROM ${previous.vocalDifficulty}
          AND royalty_estimate IS NOT DISTINCT FROM ${previous.royaltyEstimate}
          AND brand_strength IS NOT DISTINCT FROM ${previous.brandStrength}
          AND staffing_tier IS NOT DISTINCT FROM ${previous.staffingTier}
          AND content_tags IS NOT DISTINCT FROM ${textArray(previous.contentTags)}
      `);
      mustAffect(filled, 1, `Could not fill empty fields on master show ${group.keeperId}.`);
    }
    for (const duplicate of group.duplicates) {
      if (duplicate.productionIds.length > 0) {
        const repointed = await db.execute(sql`
          UPDATE productions AS child
          SET master_show_id = ${group.keeperId},
              updated_at = NOW()
          FROM master_shows AS dup
          WHERE child.organization_id = ${orgId}
            AND dup.organization_id = ${orgId}
            AND dup.id = ${duplicate.id}
            AND dup.title IS NOT DISTINCT FROM ${duplicate.title}
            AND child.master_show_id IS NOT DISTINCT FROM dup.id
        `);
        mustAffect(
          repointed,
          duplicate.productionIds.length,
          `Could not repoint productions off master show ${duplicate.id}.`
        );
      }
      await repointExtra(db, orgId, live, "master_shows", duplicate.id, group.keeperId);
      const guards = sql.join(
        [
          sql`NOT EXISTS (SELECT 1 FROM productions AS ref WHERE ref.master_show_id IS NOT DISTINCT FROM dup.id)`,
          sql`NOT EXISTS (SELECT 1 FROM blueprint_roles AS ref WHERE ref.master_show_id IS NOT DISTINCT FROM dup.id)`,
          ...live
            .filter((column) => column.parent === "master_shows")
            .map((column) =>
              notExistsFk(column.table, column.column, sql`dup.id`, orgId, column.organizationScoped)
            ),
        ],
        sql` AND `
      );
      const deleted = await db.execute(sql`
        DELETE FROM master_shows AS dup
        WHERE dup.organization_id = ${orgId}
          AND dup.id = ${duplicate.id}
          AND dup.title IS NOT DISTINCT FROM ${duplicate.title}
          AND ${guards}
      `);
      mustAffect(deleted, 1, `Refusing to delete master show ${duplicate.id}; it still has references or its title changed.`);
    }
  }

  for (const group of plan.venues) {
    if (group.fieldPatch) {
      const previous = group.fieldPatch.previous;
      const next = group.fieldPatch.next;
      const filled = await db.execute(sql`
        UPDATE venues
        SET marketing_name = ${next.marketingName},
            chapters = ${next.chapters},
            seating_capacity = ${next.seatingCapacity},
            location_notes = ${next.locationNotes},
            address = ${next.address},
            seating_chart_url = ${next.seatingChartUrl},
            type = ${next.type},
            contact_name = ${next.contactName},
            updated_at = NOW()
        WHERE organization_id = ${orgId}
          AND id = ${group.keeperId}
          AND name IS NOT DISTINCT FROM ${group.keeperName}
          AND marketing_name IS NOT DISTINCT FROM ${previous.marketingName}
          AND chapters IS NOT DISTINCT FROM ${previous.chapters}
          AND seating_capacity IS NOT DISTINCT FROM ${previous.seatingCapacity}
          AND location_notes IS NOT DISTINCT FROM ${previous.locationNotes}
          AND address IS NOT DISTINCT FROM ${previous.address}
          AND seating_chart_url IS NOT DISTINCT FROM ${previous.seatingChartUrl}
          AND type IS NOT DISTINCT FROM ${previous.type}
          AND contact_name IS NOT DISTINCT FROM ${previous.contactName}
      `);
      mustAffect(filled, 1, `Could not fill empty fields on venue ${group.keeperId}.`);
    }
    for (const duplicate of group.duplicates) {
      await repointCounted(db, orgId, "productions", "venue_id", duplicate.id, group.keeperId, duplicate.productionIds.length, duplicate.name, "venues", "name");
      await repointCounted(db, orgId, "spaces", "venue_id", duplicate.id, group.keeperId, duplicate.spaceIds.length, duplicate.name, "venues", "name");
      await repointCounted(db, orgId, "rental_rates", "venue_id", duplicate.id, group.keeperId, duplicate.rentalRateIds.length, duplicate.name, "venues", "name");
      await repointCounted(db, orgId, "seats", "venue_id", duplicate.id, group.keeperId, duplicate.seatIds.length, duplicate.name, "venues", "name");
    }
  }

  for (const group of plan.seats) {
    for (const duplicate of group.duplicates) {
      if (duplicate.ticketIds.length > 0) {
        const tickets = await db.execute(sql`
          UPDATE tickets
          SET seat_id = ${group.keeperId}
          WHERE organization_id = ${orgId}
            AND seat_id IS NOT DISTINCT FROM ${duplicate.id}
        `);
        mustAffect(tickets, duplicate.ticketIds.length, `Could not repoint tickets off seat ${duplicate.id}.`);
      }
      if (duplicate.orderIds.length > 0) {
        await rewriteSeatArrays(db, orgId, duplicate.id, group.keeperId);
      }
      await repointExtra(db, orgId, live, "seats", duplicate.id, group.keeperId);
      const guards = sql.join(
        [
          sql`NOT EXISTS (SELECT 1 FROM tickets AS ref WHERE ref.seat_id IS NOT DISTINCT FROM dup.id)`,
          sql`NOT EXISTS (
            SELECT 1 FROM ticket_orders AS ref
            WHERE ref.organization_id = ${orgId}
              AND dup.id = ANY(ref.seat_ids)
          )`,
          ...live
            .filter((column) => column.parent === "seats")
            .map((column) =>
              notExistsFk(column.table, column.column, sql`dup.id`, orgId, column.organizationScoped)
            ),
        ],
        sql` AND `
      );
      const deleted = await db.execute(sql`
        DELETE FROM seats AS dup
        WHERE dup.organization_id = ${orgId}
          AND dup.id = ${duplicate.id}
          AND dup.section IS NOT DISTINCT FROM ${duplicate.section}
          AND dup.row_label IS NOT DISTINCT FROM ${duplicate.rowLabel}
          AND dup.seat_number IS NOT DISTINCT FROM ${duplicate.seatNumber}
          AND ${guards}
      `);
      mustAffect(deleted, 1, `Refusing to delete seat ${duplicate.id}; it still has references or its label changed.`);
    }
  }

  for (const group of plan.venues) {
    for (const duplicate of group.duplicates) {
      await repointExtra(db, orgId, live, "venues", duplicate.id, group.keeperId);
      const guards = sql.join(
        [
          sql`NOT EXISTS (SELECT 1 FROM productions AS ref WHERE ref.venue_id IS NOT DISTINCT FROM dup.id)`,
          sql`NOT EXISTS (SELECT 1 FROM spaces AS ref WHERE ref.venue_id IS NOT DISTINCT FROM dup.id)`,
          sql`NOT EXISTS (SELECT 1 FROM rental_rates AS ref WHERE ref.venue_id IS NOT DISTINCT FROM dup.id)`,
          sql`NOT EXISTS (SELECT 1 FROM seats AS ref WHERE ref.venue_id IS NOT DISTINCT FROM dup.id)`,
          ...live
            .filter((column) => column.parent === "venues")
            .map((column) =>
              notExistsFk(column.table, column.column, sql`dup.id`, orgId, column.organizationScoped)
            ),
        ],
        sql` AND `
      );
      const deleted = await db.execute(sql`
        DELETE FROM venues AS dup
        WHERE dup.organization_id = ${orgId}
          AND dup.id = ${duplicate.id}
          AND dup.name IS NOT DISTINCT FROM ${duplicate.name}
          AND ${guards}
      `);
      mustAffect(deleted, 1, `Refusing to delete venue ${duplicate.id}; it still has references or its name changed.`);
    }
  }

  const orphanIdsToDelete = new Set(
    deleteOrphans ? plan.orphans.filter((row) => row.deletable).map((row) => row.id) : []
  );
  for (const row of plan.assignmentBackfills) {
    if (orphanIdsToDelete.has(row.id)) continue;
    const updated = await db.execute(sql`
      UPDATE assignments
      SET production_id = ${row.nextProductionId},
          person_id = ${row.nextPersonId},
          updated_at = NOW()
      WHERE organization_id = ${orgId}
        AND id = ${row.id}
        AND production_id IS NOT DISTINCT FROM ${row.productionId}
        AND person_id IS NOT DISTINCT FROM ${row.personId}
        AND audition_id IS NOT DISTINCT FROM ${row.auditionId}
    `);
    mustAffect(updated, 1, `Could not backfill assignment ${row.id}.`);
  }

  if (deleteOrphans) {
    for (const row of plan.orphans) {
      if (!row.deletable) continue;
      const guards = sql.join(
        [
          sql`NOT EXISTS (
            SELECT 1 FROM scene_assignments AS ref
            WHERE ref.assignment_id IS NOT DISTINCT FROM a.id
          )`,
          ...live
            .filter((column) => column.parent === "assignments")
            .map((column) =>
              notExistsFk(column.table, column.column, sql`a.id`, orgId, column.organizationScoped)
            ),
        ],
        sql` AND `
      );
      const deleted = await db.execute(sql`
        DELETE FROM assignments AS a
        WHERE a.organization_id = ${orgId}
          AND a.id = ${row.id}
          AND a.production_id IS NOT DISTINCT FROM ${row.productionId}
          AND a.person_id IS NOT DISTINCT FROM ${row.personId}
          AND a.audition_id IS NOT DISTINCT FROM ${row.auditionId}
          AND ${guards}
      `);
      mustAffect(
        deleted,
        1,
        `Refusing to delete orphaned assignment ${row.id}; it changed or still has references.`
      );
    }
  }
}

async function repointCounted(
  db: SqlClient,
  orgId: number,
  table: string,
  column: string,
  fromId: number,
  toId: number,
  expected: number,
  parentName: string,
  parentTable: string,
  parentNameColumn: string
) {
  if (expected === 0) return;
  const touchUpdatedAt = table !== "seats";
  const result = await db.execute(sql`
    UPDATE ${sql.raw(quoteIdent(table))} AS child
    SET ${sql.raw(quoteIdent(column))} = ${toId}
        ${touchUpdatedAt ? sql`, updated_at = NOW()` : sql``}
    FROM ${sql.raw(quoteIdent(parentTable))} AS parent
    WHERE child.organization_id = ${orgId}
      AND parent.organization_id = ${orgId}
      AND parent.id = ${fromId}
      AND parent.${sql.raw(quoteIdent(parentNameColumn))} IS NOT DISTINCT FROM ${parentName}
      AND child.${sql.raw(quoteIdent(column))} IS NOT DISTINCT FROM parent.id
  `);
  mustAffect(result, expected, `Could not repoint ${table}.${column} off ${parentTable} ${fromId}.`);
}

async function main() {
  const { tenant, apply, deleteOrphans } = parseArgs();
  const db = getDb();
  const [org] = await db
    .select({
      id: schema.organizations.id,
      slug: schema.organizations.slug,
      name: schema.organizations.name,
    })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, tenant))
    .limit(1);

  if (!org) throw new Error(`Organization "${tenant}" was not found.`);

  console.log(
    `\nRepair duplicate rows and orphaned assignments for ${org.name} (${org.slug}, organization_id=${org.id})`
  );
  console.log(
    apply
      ? "Mode: APPLY — one transaction. Rows change only when the planned identity still matches."
      : "Mode: DRY RUN — no rows will be updated. Re-run with --apply to write."
  );
  console.log(
    "Strategy: case/whitespace duplicates keep the row with more usage, then the lowest id. Foreign keys are repointed before a duplicate is deleted. Conflicting blueprint roles are merged; other roles move with their show."
  );

  if (!apply) {
    const input = await loadInput(db, org.id);
    const plan = planDuplicateHygiene(input);
    const live = await loadLiveReferences(db, org.id, plan);
    printPlan(plan, live, deleteOrphans);
    if (deleteOrphans) {
      console.log(
        `\nDry run would delete ${plan.summary.deletableOrphans} zero-reference orphan assignment(s) once --apply is set.`
      );
    }
    console.log("\nDry run complete. No changes were written.");
    return;
  }

  await db.transaction(async (tx) => {
    await lockTenant(tx, org.id);
    const input = await loadInput(tx, org.id);
    const plan = planDuplicateHygiene(input);
    const live = await loadLiveReferences(tx, org.id, plan);
    printPlan(plan, live, deleteOrphans);
    const writes =
      plan.summary.masterShowDeletes +
      plan.summary.blueprintRoleDeletes +
      plan.summary.venueDeletes +
      plan.summary.seatDeletes +
      plan.summary.assignmentBackfills +
      (deleteOrphans ? plan.summary.deletableOrphans : 0);
    if (writes === 0) {
      console.log("\nNothing to update.");
      return;
    }
    await applyPlan(tx, org.id, input, plan, live, deleteOrphans);
    console.log("\nApplied the duplicate and orphan plan.");
    if (!deleteOrphans && plan.summary.deletableOrphans > 0) {
      console.log(
        `${plan.summary.deletableOrphans} deletable orphan assignment(s) were left in place.`
      );
    }
  });
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
