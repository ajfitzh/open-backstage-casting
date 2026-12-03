/**
 * Recompute productions.historical_cast_size from assigned people.
 *
 * For each production that has at least one assignment with person_id set,
 * the stored value becomes COUNT(DISTINCT person_id). Productions with zero
 * filled assignments are left alone, so a legacy cast figure without an
 * imported roster is not wiped out.
 *
 * Dry-run is the default. Nothing is written unless --apply is passed.
 * Apply runs in one transaction and only updates rows whose
 * historical_cast_size still equals the planned before value.
 *
 * Usage:
 *   npm run db:repair-cast-sizes -- --tenant=cytfred
 *   npm run db:repair-cast-sizes -- --tenant=cytfred --apply
 */

import { config } from "dotenv";
config({ path: ".env.local" });
config();

import { eq } from "drizzle-orm";
import { getDb, schema } from "../db";
import {
  planHistoricalCastSizeBackfill,
  summarizeHistoricalCastSizeBackfill,
  type HistoricalCastSizeChange,
} from "../app/lib/cast-size.ts";
import {
  applyHistoricalCastSizeChanges,
  loadHistoricalCastSizeSources,
} from "../app/lib/db/cast-size-repo.ts";

interface CliArgs {
  tenant: string;
  apply: boolean;
}

function parseArgs(): CliArgs {
  let tenant = "cytfred";
  let apply = false;
  for (const arg of process.argv.slice(2)) {
    if (arg === "--apply") {
      apply = true;
    } else if (arg === "--dry-run") {
      apply = false;
    } else if (arg.startsWith("--tenant=")) {
      tenant = arg.slice("--tenant=".length).trim().toLowerCase();
    } else {
      throw new Error(`Unknown argument "${arg}". Use --tenant=<slug> and optional --apply.`);
    }
  }
  if (!tenant) throw new Error("Pass --tenant=<slug>.");
  return { tenant, apply };
}

function formatBefore(value: number | null): string {
  return value === null ? "NULL" : String(value);
}

async function main() {
  const { tenant, apply } = parseArgs();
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

  console.log(
    `\nRepair productions.historical_cast_size for ${org.name} (${org.slug}, organization_id=${org.id})`
  );
  console.log(
    apply
      ? "Mode: APPLY — one transaction. Rows change only when historical_cast_size still matches the planned value."
      : "Mode: DRY RUN — no rows will be updated. Re-run with --apply to write."
  );
  console.log(
    "Strategy: COUNT(DISTINCT person_id) WHERE person_id IS NOT NULL. Productions with 0 filled assignments are left unchanged."
  );

  const sources = await loadHistoricalCastSizeSources(org.id);
  const changes = planHistoricalCastSizeBackfill(sources);
  const summary = summarizeHistoricalCastSizeBackfill(sources);

  console.log(`\nScanned productions:                 ${summary.scanned}`);
  console.log(`With at least one filled assignment: ${summary.withFilledAssignments}`);
  console.log(`Untouched (no filled assignments):   ${summary.untouchedNoRoster}`);
  console.log(`Already equal to distinct people:    ${summary.alreadyDistinct}`);
  console.log(`Would update:                        ${summary.wouldUpdate}`);

  console.log("\nBefore -> after:");
  if (changes.length === 0) {
    console.log("  (none)");
  } else {
    console.table(
      changes.map((change: HistoricalCastSizeChange) => ({
        id: change.id,
        title: change.title,
        before: formatBefore(change.before),
        after: change.after,
      }))
    );
  }

  if (!apply) {
    console.log("\nDry run complete. No changes were written.");
    return;
  }

  if (changes.length === 0) {
    console.log("\nNothing to update.");
    return;
  }

  const updated = await applyHistoricalCastSizeChanges(org.id, changes);
  console.log(`\nApplied ${updated} of ${changes.length} planned update(s).`);
  if (updated !== changes.length) {
    console.log(
      "Some rows no longer matched the planned historical_cast_size and were left unchanged."
    );
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
