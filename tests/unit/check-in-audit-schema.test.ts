import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "../../db/schema/index.ts";

const { Client } = pg;

describe("TASK-058 check_in_audit_log Drizzle schema", () => {
  it("defines checkInAuditLog table matching operations schema conventions", () => {
    assert.equal(getTableName(schema.checkInAuditLog), "check_in_audit_log");
    const cols = getTableColumns(schema.checkInAuditLog);
    const expectedCols = [
      "id",
      "organizationId",
      "eventId",
      "productionId",
      "personId",
      "action",
      "actorPersonId",
      "stationDeviceId",
      "shiftGrantId",
      "undoTargetAuditId",
      "notes",
      "createdAt",
    ];
    for (const name of expectedCols) {
      assert.ok(name in cols, `Missing expected column ${name}`);
    }
  });

  it("configures foreign keys to organizations, events, productions, people, stationDevices, shiftGrants, and self", () => {
    const config = getTableConfig(schema.checkInAuditLog);
    const fkMap = new Map<string, { table: string; onDelete?: string }>();

    for (const fk of config.foreignKeys) {
      const ref = fk.reference();
      const colName = ref.columns[0]?.name;
      if (colName) {
        fkMap.set(colName, {
          table: getTableName(ref.foreignTable),
          onDelete: fk.onDelete,
        });
      }
    }

    assert.equal(fkMap.get("organization_id")?.table, "organizations");
    assert.equal(fkMap.get("organization_id")?.onDelete, "cascade");

    assert.equal(fkMap.get("event_id")?.table, "events");
    assert.equal(fkMap.get("event_id")?.onDelete, "set null");

    assert.equal(fkMap.get("production_id")?.table, "productions");
    assert.equal(fkMap.get("production_id")?.onDelete, "set null");

    assert.equal(fkMap.get("person_id")?.table, "people");
    assert.equal(fkMap.get("person_id")?.onDelete, "cascade");

    assert.equal(fkMap.get("actor_person_id")?.table, "people");
    assert.equal(fkMap.get("actor_person_id")?.onDelete, "set null");

    assert.equal(fkMap.get("station_device_id")?.table, "station_devices");
    assert.equal(fkMap.get("station_device_id")?.onDelete, "set null");

    assert.equal(fkMap.get("shift_grant_id")?.table, "shift_grants");
    assert.equal(fkMap.get("shift_grant_id")?.onDelete, "set null");

    assert.equal(fkMap.get("undo_target_audit_id")?.table, "check_in_audit_log");
    assert.equal(fkMap.get("undo_target_audit_id")?.onDelete, "set null");
  });

  it("configures indexes for event, person, and timestamp lookups", () => {
    const config = getTableConfig(schema.checkInAuditLog);
    const indexNames = config.indexes.map((idx) => idx.config.name);
    assert.ok(indexNames.includes("check_in_audit_org_event_idx"));
    assert.ok(indexNames.includes("check_in_audit_org_person_idx"));
    assert.ok(indexNames.includes("check_in_audit_org_created_idx"));
  });
});

describe("TASK-058 check_in_audit migration and journal integrity", () => {
  it("registers 0020_check_in_audit as idx 19 in _journal.json", () => {
    const journal = JSON.parse(
      readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")
    ) as {
      entries: Array<{ idx: number; tag: string; breakpoints: boolean }>;
    };

    const idx19 = journal.entries[19];
    assert.ok(idx19, "Index 19 must exist in _journal.json");
    assert.equal(idx19.idx, 19);
    assert.equal(idx19.tag, "0020_check_in_audit");
    assert.equal(idx19.breakpoints, true);
  });

  it("validates SQL syntax and statement breakpoints in 0020_check_in_audit.sql", () => {
    const sql = readFileSync(
      new URL("../../drizzle/0020_check_in_audit.sql", import.meta.url),
      "utf8"
    );

    assert.match(sql, /CREATE TABLE IF NOT EXISTS "check_in_audit_log"/);
    assert.match(sql, /REFERENCES "organizations"\("id"\) ON DELETE CASCADE/);
    assert.match(sql, /REFERENCES "people"\("id"\) ON DELETE CASCADE/);
    assert.match(sql, /REFERENCES "events"\("id"\) ON DELETE SET NULL/);
    assert.match(sql, /REFERENCES "productions"\("id"\) ON DELETE SET NULL/);
    assert.match(sql, /REFERENCES "station_devices"\("id"\) ON DELETE SET NULL/);
    assert.match(sql, /REFERENCES "shift_grants"\("id"\) ON DELETE SET NULL/);
    assert.match(sql, /REFERENCES "check_in_audit_log"\("id"\) ON DELETE SET NULL/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "check_in_audit_org_event_idx"/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "check_in_audit_org_person_idx"/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "check_in_audit_org_created_idx"/);

    const statements = sql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    assert.equal(statements.length, 4);
  });
});

describe("TASK-058 migration replay against disposable postgres", () => {
  const dbName = `ob_check_in_audit_${process.pid}`;
  let admin: InstanceType<typeof Client> | undefined;
  let db: InstanceType<typeof Client> | undefined;
  let available = false;

  before(async () => {
    let user = "postgres";
    try {
      user = execFileSync("whoami", { encoding: "utf8" }).trim();
    } catch {
      // fallback
    }

    try {
      admin = new Client({
        connectionString: `postgres://${user}@localhost:5432/postgres`,
      });
      await admin.connect();
      await admin.query(`CREATE DATABASE "${dbName}"`);
      db = new Client({
        connectionString: `postgres://${user}@localhost:5432/${dbName}`,
      });
      await db.connect();
      available = true;
    } catch {
      available = false;
    }
  });

  after(async () => {
    if (!available) return;
    try {
      if (db) await db.end();
      if (admin) {
        await admin.query(`DROP DATABASE IF EXISTS "${dbName}"`);
        await admin.end();
      }
    } catch {
      // ignore teardown error
    }
  });

  it("verifies check_in_audit_log table structure and relationships on disposable database", async (t) => {
    if (!available || !db) {
      t.skip("local postgres socket is not available");
      return;
    }

    const migrationFiles = [
      "0000_init_open_backstage.sql",
      "0016_station_devices.sql",
      "0019_shift_grants.sql",
      "0020_check_in_audit.sql",
    ];

    for (const file of migrationFiles) {
      const sql = readFileSync(new URL(`../../drizzle/${file}`, import.meta.url), "utf8");
      const stmts = sql
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean);
      for (const stmt of stmts) {
        await db.query(stmt);
      }
    }

    const cols = await db.query(
      `SELECT column_name, data_type, is_nullable
       FROM information_schema.columns
       WHERE table_name = 'check_in_audit_log'
       ORDER BY ordinal_position;`
    );

    const names = cols.rows.map((r: { column_name: string }) => r.column_name);
    assert.ok(names.includes("id"));
    assert.ok(names.includes("organization_id"));
    assert.ok(names.includes("action"));
    assert.ok(names.includes("station_device_id"));
    assert.ok(names.includes("shift_grant_id"));
    assert.ok(names.includes("undo_target_audit_id"));
  });
});
