/**
 * Repair people.email values that are datetimes or other non-email strings.
 *
 * people.email is the login, password-reset, workspace, and outbound-mail
 * address. secondary_email is the CYT national individual email and is already
 * accepted at login. family_email is a shared household address and is NOT a
 * login key, so this script never copies it into people.email.
 *
 * For each non-email people.email:
 *   - if secondary_email is a real email, copy it into people.email
 *   - otherwise set people.email to NULL
 * Valid emails and existing NULLs are left alone. Running twice is a no-op.
 *
 * Dry-run is the default. Nothing is written unless --apply is passed.
 * Apply runs in one transaction and only updates rows whose email still
 * equals the value that was planned.
 *
 * Usage:
 *   npm run db:repair-person-emails -- --tenant=cytfred
 *   npm run db:repair-person-emails -- --tenant=cytfred --apply
 */

import { config } from "dotenv";
config({ path: ".env.local" });
config();

import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "../db";
import {
  planPersonEmailRepair,
  summarizePersonEmailRepairs,
  type PersonEmailRepairPlan,
} from "../app/lib/person-email.ts";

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

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

function formatSample(plan: PersonEmailRepairPlan): string {
  const next = plan.nextEmail === null ? "NULL" : `"${plan.nextEmail}"`;
  return `  id=${plan.id ?? "?"}  ${plan.action}  "${plan.previousEmail}" -> ${next}`;
}

async function main() {
  const { tenant, apply } = parseArgs();
  const db = getDb();
  const [org] = await db
    .select({ id: schema.organizations.id, slug: schema.organizations.slug, name: schema.organizations.name })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, tenant))
    .limit(1);

  if (!org) {
    throw new Error(`Organization "${tenant}" was not found.`);
  }

  console.log(`\nRepair people.email for ${org.name} (${org.slug}, organization_id=${org.id})`);
  console.log(
    apply
      ? "Mode: APPLY — one transaction. Rows change only when email still matches the planned value."
      : "Mode: DRY RUN — no rows will be updated. Re-run with --apply to write."
  );
  console.log(
    "Strategy: replace a non-email people.email with secondary_email when that is a real address; otherwise NULL it. family_email is not copied."
  );

  const rows = await db
    .select({
      id: schema.people.id,
      email: schema.people.email,
      secondaryEmail: schema.people.secondaryEmail,
      familyEmail: schema.people.familyEmail,
    })
    .from(schema.people)
    .where(eq(schema.people.organizationId, org.id));

  const plans = rows.map((row) =>
    planPersonEmailRepair({
      id: row.id,
      email: row.email,
      secondaryEmail: row.secondaryEmail,
      familyEmail: row.familyEmail,
    })
  );
  const summary = summarizePersonEmailRepairs(plans);
  const changes = plans.filter(
    (plan): plan is PersonEmailRepairPlan & { id: number; previousEmail: string } =>
      plan.action !== "unchanged" && typeof plan.id === "number" && plan.previousEmail !== null
  );

  console.log(`\nScanned:                         ${summary.scanned}`);
  console.log(`Unchanged (valid or NULL):       ${summary.unchanged}`);
  console.log(`Backfill from secondary_email:   ${summary.backfillSecondary}`);
  console.log(`  of which share that address:   ${summary.backfillSharedSecondary}`);
  console.log(`NULL invalid email:              ${summary.nulled}`);
  console.log(`  of which still have family_email: ${summary.nulledWithFamilyEmail}`);
  console.log("\nSample diffs:");
  if (summary.samples.length === 0) {
    console.log("  (none)");
  } else {
    for (const sample of summary.samples) console.log(formatSample(sample));
    if (changes.length > summary.samples.length) {
      console.log(`  … ${changes.length - summary.samples.length} more`);
    }
  }

  if (!apply) {
    console.log("\nDry run complete. No changes were written.");
    return;
  }

  if (changes.length === 0) {
    console.log("\nNothing to update.");
    return;
  }

  let updated = 0;
  await db.transaction(async (tx) => {
    for (const group of chunk(changes, 200)) {
      const values = sql.join(
        group.map((plan) => sql`(${plan.id}::int, ${plan.previousEmail}::text, ${plan.nextEmail}::text)`),
        sql`, `
      );
      const result = await tx.execute(sql`
        UPDATE people AS p
        SET email = v.next_email,
            updated_at = NOW()
        FROM (VALUES ${values}) AS v(id, previous_email, next_email)
        WHERE p.organization_id = ${org.id}
          AND p.id = v.id
          AND p.email = v.previous_email
        RETURNING p.id
      `);
      updated += result.rowCount ?? 0;
    }
  });

  console.log(`\nApplied ${updated} of ${changes.length} planned update(s).`);
  if (updated !== changes.length) {
    console.log("Some rows no longer matched the planned email and were left unchanged.");
  }
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
