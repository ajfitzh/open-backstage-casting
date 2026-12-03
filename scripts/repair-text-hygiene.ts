/**
 * Repair people names and production title / session_label text.
 *
 * People: trim and collapse whitespace, strip stray commas, and title-case a
 * name only when the whole field is all-caps or all-lowercase. Mixed-case
 * names (McDonald, DeVito, LaRue) are left alone. Parenthetical nicknames
 * are recased only in that same all-caps / all-lowercase case.
 *
 * Productions: curly quotes become straight ASCII quotes. All-caps titles are
 * title-cased, keeping short acronyms (CYT, MTI, NYC, …). A mixed-case
 * master_shows title is used when it matches ignoring case. A session_label
 * that is Fall/Winter/Spring/Summer plus a year becomes the season word.
 *
 * Junk people (test test, asdc, ".", ", .", non-alphabetic names) are always
 * reported with incoming foreign-key counts. Rows that anything references
 * are never deleted. Zero-reference junk is deleted only when both --apply
 * and --delete-unreferenced-junk are passed.
 *
 * Dry-run is the default. Apply runs in one transaction and updates a row
 * only when its current text still matches the planned value
 * (IS NOT DISTINCT FROM).
 *
 * Usage:
 *   npm run db:repair-text-hygiene -- --tenant=cytfred
 *   npm run db:repair-text-hygiene -- --tenant=cytfred --apply
 *   npm run db:repair-text-hygiene -- --tenant=qa --apply --delete-unreferenced-junk
 */

import { config } from "dotenv";
config({ path: ".env.local" });
config();

import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import {
  KNOWN_PERSON_REFERENCE_COLUMNS,
  assessJunkPersonRow,
  planPersonTextChanges,
  planProductionTextChanges,
  referenceKey,
  summarizePersonTextChanges,
  summarizeProductionTextChanges,
  totalReferenceCount,
  type JunkPersonFlag,
  type PersonReferenceColumn,
  type PersonTextChange,
  type ProductionTextChange,
} from "../app/lib/text-hygiene.ts";

interface CliArgs {
  tenant: string;
  apply: boolean;
  deleteUnreferencedJunk: boolean;
}

interface SqlResult<T> {
  rows: T[];
  rowCount: number | null;
}

function parseArgs(): CliArgs {
  let tenant = "cytfred";
  let apply = false;
  let deleteUnreferencedJunk = false;
  for (const arg of process.argv.slice(2)) {
    if (arg === "--apply") {
      apply = true;
    } else if (arg === "--dry-run") {
      apply = false;
    } else if (arg === "--delete-unreferenced-junk") {
      deleteUnreferencedJunk = true;
    } else if (arg.startsWith("--tenant=")) {
      tenant = arg.slice("--tenant=".length).trim().toLowerCase();
    } else {
      throw new Error(
        `Unknown argument "${arg}". Use --tenant=<slug>, optional --apply, and optional --delete-unreferenced-junk.`
      );
    }
  }
  if (!tenant) throw new Error("Pass --tenant=<slug>.");
  return { tenant, apply, deleteUnreferencedJunk };
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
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

function formatValue(value: string | null): string {
  return value === null ? "NULL" : JSON.stringify(value);
}

function printPersonChange(change: PersonTextChange) {
  console.log(`people id=${change.id} (${change.category})`);
  if (change.fullName !== change.nextFullName) {
    console.log(
      `  full_name: ${formatValue(change.fullName)} -> ${formatValue(change.nextFullName)}`
    );
  }
  if (change.firstName !== change.nextFirstName) {
    console.log(
      `  first_name: ${formatValue(change.firstName)} -> ${formatValue(change.nextFirstName)}`
    );
  }
  if (change.lastName !== change.nextLastName) {
    console.log(
      `  last_name: ${formatValue(change.lastName)} -> ${formatValue(change.nextLastName)}`
    );
  }
}

function printProductionChange(change: ProductionTextChange) {
  if (change.title !== change.nextTitle) {
    console.log(
      `productions id=${change.id} title: ${formatValue(change.title)} -> ${formatValue(change.nextTitle)}`
    );
  }
  if (change.sessionLabel !== change.nextSessionLabel) {
    console.log(
      `productions id=${change.id} session_label: ${formatValue(change.sessionLabel)} -> ${formatValue(change.nextSessionLabel)}`
    );
  }
}

async function loadReferenceColumns(
  db: ReturnType<typeof getDb>
): Promise<PersonReferenceColumn[]> {
  const pairs = sql.join(
    KNOWN_PERSON_REFERENCE_COLUMNS.map((column) => sql`(${column.table}::text, ${column.column}::text)`),
    sql`, `
  );
  const [knownResult, foreignKeyResult] = await Promise.all([
    db.execute(sql`
      SELECT c.table_name, c.column_name
      FROM information_schema.columns c
      WHERE c.table_schema = 'public'
        AND (c.table_name, c.column_name) IN (VALUES ${pairs})
    `),
    db.execute(sql`
      SELECT kcu.table_name AS table_name, kcu.column_name AS column_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
       AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
       AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
        AND ccu.table_name = 'people'
        AND ccu.column_name = 'id'
    `),
  ]);

  const columns = new Map<string, PersonReferenceColumn>();
  for (const row of [
    ...asResult<{ table_name: string; column_name: string }>(knownResult).rows,
    ...asResult<{ table_name: string; column_name: string }>(foreignKeyResult).rows,
  ]) {
    const column = { table: row.table_name, column: row.column_name };
    columns.set(referenceKey(column), column);
  }
  return [...columns.values()].sort((a, b) => referenceKey(a).localeCompare(referenceKey(b)));
}

async function countReferences(
  db: ReturnType<typeof getDb>,
  columns: PersonReferenceColumn[],
  ids: number[]
): Promise<Map<number, Record<string, number>>> {
  const counts = new Map<number, Record<string, number>>();
  for (const id of ids) counts.set(id, {});
  if (ids.length === 0 || columns.length === 0) return counts;

  const idList = sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `
  );
  for (const column of columns) {
    const key = referenceKey(column);
    const result = await db.execute(sql`
      SELECT ${sql.raw(quoteIdent(column.column))} AS person_id, count(*)::int AS n
      FROM ${sql.raw(quoteIdent(column.table))}
      WHERE ${sql.raw(quoteIdent(column.column))} IN (${idList})
      GROUP BY 1
    `);
    for (const row of asResult<{ person_id: number | string; n: number | string }>(result).rows) {
      const personId = Number(row.person_id);
      const bucket = counts.get(personId);
      if (!bucket) continue;
      bucket[key] = Number(row.n) || 0;
    }
  }
  return counts;
}

function notExistsGuards(columns: PersonReferenceColumn[]) {
  return sql.join(
    columns.map(
      (column) => sql`NOT EXISTS (
        SELECT 1
        FROM ${sql.raw(quoteIdent(column.table))} AS ref
        WHERE ref.${sql.raw(quoteIdent(column.column))} = p.id
      )`
    ),
    sql` AND `
  );
}

async function main() {
  const { tenant, apply, deleteUnreferencedJunk } = parseArgs();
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

  if (!org) {
    throw new Error(`Organization "${tenant}" was not found.`);
  }

  console.log(`\nRepair text hygiene for ${org.name} (${org.slug}, organization_id=${org.id})`);
  console.log(
    apply
      ? "Mode: APPLY — one transaction. Rows change only when the planned text still matches."
      : "Mode: DRY RUN — no rows will be updated. Re-run with --apply to write."
  );
  if (deleteUnreferencedJunk && apply) {
    console.log("Junk deletes: ON for zero-reference rows only. Referenced people are never deleted.");
  } else if (deleteUnreferencedJunk) {
    console.log("Junk deletes: requested, but this is a dry run. Nothing will be deleted.");
  } else {
    console.log(
      "Junk deletes: OFF. --delete-unreferenced-junk is required in addition to --apply."
    );
  }

  const [people, productions, masterShows] = await Promise.all([
    db
      .select({
        id: schema.people.id,
        firstName: schema.people.firstName,
        lastName: schema.people.lastName,
        fullName: schema.people.fullName,
      })
      .from(schema.people)
      .where(eq(schema.people.organizationId, org.id)),
    db
      .select({
        id: schema.productions.id,
        title: schema.productions.title,
        sessionLabel: schema.productions.sessionLabel,
        masterShowId: schema.productions.masterShowId,
      })
      .from(schema.productions)
      .where(eq(schema.productions.organizationId, org.id)),
    db
      .select({ id: schema.masterShows.id, title: schema.masterShows.title })
      .from(schema.masterShows)
      .where(eq(schema.masterShows.organizationId, org.id)),
  ]);

  const masterTitleById = new Map(masterShows.map((show) => [show.id, show.title]));
  const personChanges = planPersonTextChanges(
    people.map((person) => ({
      id: person.id,
      firstName: person.firstName ?? "",
      lastName: person.lastName ?? "",
      fullName: person.fullName ?? "",
    }))
  );
  const personSummary = summarizePersonTextChanges(people.length, personChanges);
  const productionChanges = planProductionTextChanges(
    productions.map((production) => ({
      id: production.id,
      title: production.title,
      sessionLabel: production.sessionLabel,
      masterTitle: production.masterShowId ? masterTitleById.get(production.masterShowId) ?? null : null,
    }))
  );
  const productionSummary = summarizeProductionTextChanges(productions.length, productionChanges);

  const junkFlags = people
    .map((person) =>
      assessJunkPersonRow({
        id: person.id,
        firstName: person.firstName,
        lastName: person.lastName,
        fullName: person.fullName,
      })
    )
    .filter((flag): flag is JunkPersonFlag => flag !== null)
    .sort((a, b) => a.id - b.id);

  const referenceColumns =
    junkFlags.length === 0 ? [] : await loadReferenceColumns(db);
  if (junkFlags.length > 0 && referenceColumns.length === 0) {
    throw new Error(
      "Could not find foreign keys or known columns referencing people. Refusing to classify junk rows as deletable."
    );
  }
  const referenceCounts = await countReferences(
    db,
    referenceColumns,
    junkFlags.map((flag) => flag.id)
  );

  console.log(`\nPeople scanned:                  ${personSummary.scanned}`);
  console.log(`People unchanged:                ${personSummary.unchanged}`);
  console.log(`All-caps names to title-case:    ${personSummary.upper}`);
  console.log(`All-lowercase names to title-case: ${personSummary.lower}`);
  console.log(`Stray-comma cleanups:            ${personSummary.comma}`);
  console.log(`Whitespace-only cleanups:        ${personSummary.whitespace}`);
  console.log(`People updates:                  ${personSummary.wouldUpdate}`);
  console.log(`\nProductions scanned:             ${productionSummary.scanned}`);
  console.log(`Production titles to update:     ${productionSummary.titleUpdates}`);
  console.log(`Session labels to update:        ${productionSummary.sessionUpdates}`);
  console.log(`Production rows to update:       ${productionSummary.wouldUpdate}`);

  console.log("\nPeople diffs:");
  if (personChanges.length === 0) console.log("  (none)");
  for (const change of personChanges) printPersonChange(change);

  console.log("\nProduction diffs:");
  if (productionChanges.length === 0) console.log("  (none)");
  for (const change of productionChanges) printProductionChange(change);

  let unreferencedJunk = 0;
  console.log("\nJunk people:");
  if (junkFlags.length === 0) {
    console.log("  (none)");
  }
  for (const flag of junkFlags) {
    const counts = referenceCounts.get(flag.id) ?? {};
    const total = totalReferenceCount(counts);
    if (total === 0) unreferencedJunk += 1;
    console.log(
      `people id=${flag.id} ${formatValue(flag.displayName)} reason=${flag.reason} total_references=${total} deletable=${total === 0}`
    );
    const entries = Object.entries(counts).filter(([, count]) => count > 0);
    if (entries.length === 0) {
      console.log("  (no foreign-key references)");
    } else {
      for (const [key, count] of entries) console.log(`  ${key}=${count}`);
    }
  }
  console.log(`\nJunk rows flagged:               ${junkFlags.length}`);
  console.log(`Junk rows with references:       ${junkFlags.length - unreferencedJunk}`);
  console.log(`Junk rows with zero references:  ${unreferencedJunk}`);

  const deleteFlags = deleteUnreferencedJunk
    ? junkFlags.filter((flag) => totalReferenceCount(referenceCounts.get(flag.id) ?? {}) === 0)
    : [];
  const deleteIds = new Set(deleteFlags.map((flag) => flag.id));
  const personWrites = personChanges.filter((change) => !deleteIds.has(change.id));
  if (deleteUnreferencedJunk && personChanges.length !== personWrites.length) {
    console.log(
      `People name updates skipped in favor of delete: ${personChanges.length - personWrites.length}`
    );
  }

  if (!apply) {
    if (deleteUnreferencedJunk) {
      console.log(`\nDry run would delete ${deleteFlags.length} zero-reference junk row(s) once --apply is set.`);
    }
    console.log("\nDry run complete. No changes were written.");
    return;
  }

  if (personWrites.length === 0 && productionChanges.length === 0 && deleteFlags.length === 0) {
    console.log("\nNothing to update.");
    return;
  }

  let peopleUpdated = 0;
  let productionsUpdated = 0;
  let peopleDeleted = 0;
  await db.transaction(async (tx) => {
    for (const group of chunk(personWrites, 150)) {
      const values = sql.join(
        group.map(
          (change) =>
            sql`(${change.id}::int, ${change.firstName}::text, ${change.lastName}::text, ${change.fullName}::text, ${change.nextFirstName}::text, ${change.nextLastName}::text, ${change.nextFullName}::text)`
        ),
        sql`, `
      );
      const result = await tx.execute(sql`
        UPDATE people AS p
        SET first_name = v.next_first,
            last_name = v.next_last,
            full_name = v.next_full,
            updated_at = NOW()
        FROM (VALUES ${values}) AS v(id, prev_first, prev_last, prev_full, next_first, next_last, next_full)
        WHERE p.organization_id = ${org.id}
          AND p.id = v.id
          AND p.first_name IS NOT DISTINCT FROM v.prev_first
          AND p.last_name IS NOT DISTINCT FROM v.prev_last
          AND p.full_name IS NOT DISTINCT FROM v.prev_full
        RETURNING p.id
      `);
      peopleUpdated += asResult(result).rowCount ?? 0;
    }

    for (const group of chunk(productionChanges, 150)) {
      const values = sql.join(
        group.map(
          (change) =>
            sql`(${change.id}::int, ${change.title}::text, ${change.nextTitle}::text, ${change.sessionLabel}::text, ${change.nextSessionLabel}::text)`
        ),
        sql`, `
      );
      const result = await tx.execute(sql`
        UPDATE productions AS p
        SET title = v.next_title,
            session_label = v.next_session,
            updated_at = NOW()
        FROM (VALUES ${values}) AS v(id, prev_title, next_title, prev_session, next_session)
        WHERE p.organization_id = ${org.id}
          AND p.id = v.id
          AND p.title IS NOT DISTINCT FROM v.prev_title
          AND p.session_label IS NOT DISTINCT FROM v.prev_session
        RETURNING p.id
      `);
      productionsUpdated += asResult(result).rowCount ?? 0;
    }

    if (deleteFlags.length > 0) {
      const guards = notExistsGuards(referenceColumns);
      for (const group of chunk(deleteFlags, 150)) {
        const values = sql.join(
          group.map(
            (flag) =>
              sql`(${flag.id}::int, ${flag.firstName}::text, ${flag.lastName}::text, ${flag.fullName}::text)`
          ),
          sql`, `
        );
        const result = await tx.execute(sql`
          DELETE FROM people AS p
          USING (VALUES ${values}) AS v(id, prev_first, prev_last, prev_full)
          WHERE p.organization_id = ${org.id}
            AND p.id = v.id
            AND p.first_name IS NOT DISTINCT FROM v.prev_first
            AND p.last_name IS NOT DISTINCT FROM v.prev_last
            AND p.full_name IS NOT DISTINCT FROM v.prev_full
            AND ${guards}
          RETURNING p.id
        `);
        peopleDeleted += asResult(result).rowCount ?? 0;
      }
    }
  });

  console.log(`\nApplied ${peopleUpdated} of ${personWrites.length} people update(s).`);
  console.log(`Applied ${productionsUpdated} of ${productionChanges.length} production update(s).`);
  if (deleteUnreferencedJunk) {
    console.log(`Deleted ${peopleDeleted} of ${deleteFlags.length} zero-reference junk row(s).`);
  }
  if (peopleUpdated !== personWrites.length || productionsUpdated !== productionChanges.length) {
    console.log("Some rows no longer matched the planned text and were left unchanged.");
  }
  if (deleteUnreferencedJunk && peopleDeleted !== deleteFlags.length) {
    console.log("Some junk rows were no longer unreferenced, or their text had changed, and were kept.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
