import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";

const { Client } = pg;
const user = execFileSync("whoami", { encoding: "utf8" }).trim();
const dbName = `ob_rentals_phase1_${process.pid}`;
const migrationFiles = [
  "0000_init_open_backstage.sql",
  "0001_schema_sync_20261201.sql",
  "0002_promo_code_and_attendance_updated_at.sql",
  "0003_ticketing_seating_constraints.sql",
  "0004_rentals_phase1.sql",
];

function socketClient(database: string) {
  return new Client({
    host: "/var/run/postgresql",
    user,
    database,
    connectionTimeoutMillis: 1000,
  });
}

type Db = InstanceType<typeof Client>;

describe("phase 1 rental migration against local postgres", () => {
  let admin: Db | undefined;
  let db: Db | undefined;
  let available = false;

  before(async () => {
    if (!/^ob_rentals_phase1_\d+$/.test(dbName)) {
      throw new Error("Refusing to create an unexpected database name");
    }
    try {
      admin = socketClient("postgres");
      await admin.connect();
    } catch {
      admin = undefined;
      return;
    }
    try {
      await admin.query(`CREATE DATABASE "${dbName}"`);
    } catch {
      await admin.end();
      admin = undefined;
      return;
    }
    db = socketClient(dbName);
    await db.connect();
    for (const file of migrationFiles) {
      const source = readFileSync(new URL(`../../drizzle/${file}`, import.meta.url), "utf8");
      for (const chunk of source.split("--> statement-breakpoint")) {
        const statement = chunk.trim();
        if (statement) await db.query(statement);
      }
    }
    available = true;
  });

  after(async () => {
    if (db) await db.end().catch(() => undefined);
    if (admin) {
      await admin.query(`DROP DATABASE IF EXISTS "${dbName}"`).catch(() => undefined);
      await admin.end().catch(() => undefined);
    }
  });

  it("enforces checks, exclusion, generated holds, and bulk quantity", async (t) => {
    if (!available || !db) {
      t.skip("local postgres socket is not available");
      return;
    }
    const extension = await db.query(
      "SELECT 1 FROM pg_extension WHERE extname = 'btree_gist'"
    );
    assert.equal(extension.rowCount, 1);
    const trigger = await db.query(
      "SELECT 1 FROM pg_trigger WHERE tgname = 'rental_order_items_bulk_qty' AND NOT tgisinternal"
    );
    assert.equal(trigger.rowCount, 1);

    await db.query("BEGIN");
    const org = (
      await db.query(
        "INSERT INTO organizations (slug, name) VALUES ('rentals-phase1', 'Rentals Phase 1') RETURNING id"
      )
    ).rows[0].id as number;
    const person = (
      await db.query(
        "INSERT INTO people (organization_id, first_name) VALUES ($1, 'Ada') RETURNING id",
        [org]
      )
    ).rows[0].id as number;
    const production = (
      await db.query(
        "INSERT INTO productions (organization_id, title) VALUES ($1, 'Nutcracker') RETURNING id",
        [org]
      )
    ).rows[0].id as number;
    const customer = (
      await db.query(
        "INSERT INTO rental_customers (organization_id, name, customer_type) VALUES ($1, 'West High', 'school') RETURNING id",
        [org]
      )
    ).rows[0].id as number;
    const garment = (
      await db.query(
        "INSERT INTO garment_inventory (organization_id, sku) VALUES ($1, 'GOWN') RETURNING id, is_rentable",
        [org]
      )
    ).rows[0] as { id: number; is_rentable: boolean };
    assert.equal(garment.is_rentable, true);
    const tech = (
      await db.query(
        "INSERT INTO tech_equipment (organization_id, sku, name) VALUES ($1, 'MIC', 'Handheld') RETURNING id",
        [org]
      )
    ).rows[0].id as number;
    const serializedProp = (
      await db.query(
        "INSERT INTO prop_inventory (organization_id, sku, name) VALUES ($1, 'SWORD', 'Sword') RETURNING id, is_serialized, quantity_total",
        [org]
      )
    ).rows[0] as { id: number; is_serialized: boolean; quantity_total: number };
    assert.equal(serializedProp.is_serialized, true);
    assert.equal(serializedProp.quantity_total, 1);
    const bulkProp = (
      await db.query(
        "INSERT INTO prop_inventory (organization_id, sku, name, is_serialized, quantity_total) VALUES ($1, 'CHAIR', 'Chair', false, 20) RETURNING id",
        [org]
      )
    ).rows[0].id as number;
    const external = (
      await db.query(
        "INSERT INTO rental_orders (organization_id, order_number, order_kind, customer_id, created_by) VALUES ($1, 'EXT-1', 'external', $2, $3) RETURNING id",
        [org, customer, person]
      )
    ).rows[0].id as number;
    const externalTwo = (
      await db.query(
        "INSERT INTO rental_orders (organization_id, order_number, order_kind, customer_id) VALUES ($1, 'EXT-2', 'external', $2) RETURNING id",
        [org, customer]
      )
    ).rows[0].id as number;
    const internal = (
      await db.query(
        "INSERT INTO rental_orders (organization_id, order_number, order_kind, production_id, borrower_person_id) VALUES ($1, 'INT-1', 'internal', $2, $3) RETURNING id",
        [org, production, person]
      )
    ).rows[0].id as number;

    async function expectCode(sql: string, params: unknown[], code: string) {
      await db!.query("SAVEPOINT probe");
      try {
        await db!.query(sql, params);
        await db!.query("ROLLBACK TO SAVEPOINT probe");
        assert.fail(`expected SQLSTATE ${code}`);
      } catch (error) {
        await db!.query("ROLLBACK TO SAVEPOINT probe");
        assert.equal((error as { code?: string }).code, code);
      }
    }

    await expectCode(
      "INSERT INTO prop_inventory (organization_id, sku, name, is_serialized, quantity_total) VALUES ($1, 'BAD', 'Bad', true, 5)",
      [org],
      "23514"
    );
    await expectCode(
      "INSERT INTO rental_customers (organization_id, name, customer_type, tax_exempt) VALUES ($1, 'Chapel', 'church', true)",
      [org],
      "23514"
    );
    await expectCode(
      "INSERT INTO rental_item_rates (organization_id, item_type) VALUES ($1, 'garment')",
      [org],
      "23514"
    );
    await expectCode(
      "INSERT INTO rental_orders (organization_id, order_number, order_kind, customer_id, production_id) VALUES ($1, 'BOTH', 'external', $2, $3)",
      [org, customer, production],
      "23514"
    );
    await expectCode(
      "INSERT INTO rental_order_items (organization_id, order_id, garment_id, tech_id, rate_basis, start_on, end_on) VALUES ($1, $2, $3, $4, 'daily', '2026-12-01', '2026-12-02')",
      [org, external, garment.id, tech],
      "23514"
    );
    await expectCode(
      "INSERT INTO rental_order_items (organization_id, order_id, garment_id, quantity, rate_basis, start_on, end_on) VALUES ($1, $2, $3, 2, 'daily', '2026-12-01', '2026-12-02')",
      [org, external, garment.id],
      "23514"
    );
    await expectCode(
      "INSERT INTO rental_order_items (organization_id, order_id, garment_id, rate_basis, start_on, end_on, buffer_days) VALUES ($1, $2, $3, 'daily', '2026-12-10', '2026-12-01', 20)",
      [org, external, garment.id],
      "23514"
    );

    const held = await db.query(
      `INSERT INTO rental_order_items (
         organization_id, order_id, garment_id, rate_basis, unit_rate_cents, line_total_cents,
         start_on, end_on, buffer_days
       ) VALUES ($1, $2, $3, 'daily', 1500, 7500, '2026-12-01', '2026-12-05', 1)
       RETURNING hold_range::text`,
      [org, external, garment.id]
    );
    assert.equal(held.rows[0].hold_range, "[2026-12-01,2026-12-07)");
    await expectCode(
      "INSERT INTO rental_order_items (organization_id, order_id, garment_id, rate_basis, start_on, end_on) VALUES ($1, $2, $3, 'flat', '2026-12-06', '2026-12-06')",
      [org, externalTwo, garment.id],
      "23P01"
    );
    await db.query(
      "INSERT INTO rental_order_items (organization_id, order_id, garment_id, rate_basis, start_on, end_on) VALUES ($1, $2, $3, 'flat', '2026-12-07', '2026-12-08')",
      [org, externalTwo, garment.id]
    );

    await db.query(
      "INSERT INTO rental_order_items (organization_id, order_id, tech_id, rate_basis, start_on, end_on, buffer_days) VALUES ($1, $2, $3, 'internal', '2026-12-01', '2026-12-02', 1)",
      [org, internal, tech]
    );
    await expectCode(
      "INSERT INTO rental_order_items (organization_id, order_id, tech_id, rate_basis, unit_rate_cents, line_total_cents, start_on, end_on) VALUES ($1, $2, $3, 'daily', 100, 100, '2026-12-03', '2026-12-03')",
      [org, external, tech],
      "23P01"
    );

    await expectCode(
      "INSERT INTO rental_order_items (organization_id, order_id, prop_id, quantity, rate_basis, start_on, end_on) VALUES ($1, $2, $3, 2, 'flat', '2026-12-01', '2026-12-02')",
      [org, external, serializedProp.id],
      "23514"
    );
    await db.query(
      "INSERT INTO rental_order_items (organization_id, order_id, prop_id, quantity, rate_basis, start_on, end_on) VALUES ($1, $2, $3, 1, 'flat', '2026-12-01', '2026-12-04')",
      [org, external, serializedProp.id]
    );
    await expectCode(
      "INSERT INTO rental_order_items (organization_id, order_id, prop_id, quantity, rate_basis, start_on, end_on) VALUES ($1, $2, $3, 1, 'flat', '2026-12-04', '2026-12-04')",
      [org, externalTwo, serializedProp.id],
      "23P01"
    );

    await db.query(
      "INSERT INTO rental_order_items (organization_id, order_id, prop_id, quantity, rate_basis, start_on, end_on) VALUES ($1, $2, $3, 1, 'flat', '2026-08-01', '2026-08-04')",
      [org, external, bulkProp]
    );
    await db.query(
      "INSERT INTO rental_order_items (organization_id, order_id, prop_id, quantity, rate_basis, start_on, end_on) VALUES ($1, $2, $3, 1, 'flat', '2026-08-02', '2026-08-05')",
      [org, externalTwo, bulkProp]
    );
    await expectCode(
      "INSERT INTO rental_order_items (organization_id, order_id, prop_id, quantity, rate_basis, unit_rate_cents, line_total_cents, start_on, end_on) VALUES ($1, $2, $3, 19, 'internal', 0, 0, '2026-08-03', '2026-08-03')",
      [org, internal, bulkProp],
      "23P01"
    );
    await db.query(
      "INSERT INTO rental_order_items (organization_id, order_id, prop_id, quantity, rate_basis, unit_rate_cents, line_total_cents, start_on, end_on) VALUES ($1, $2, $3, 18, 'internal', 0, 0, '2026-08-03', '2026-08-03')",
      [org, internal, bulkProp]
    );

    await expectCode("DELETE FROM garment_inventory WHERE id = $1", [garment.id], "23503");
    await expectCode("DELETE FROM rental_customers WHERE id = $1", [customer], "23503");
    const propColumns = await db.query(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'prop_inventory'"
    );
    const names = propColumns.rows.map((row) => row.column_name as string);
    for (const forbidden of ["scene_id", "script_id", "production_id"]) {
      assert.equal(names.includes(forbidden), false, forbidden);
    }
    await db.query("ROLLBACK");
  });
});
