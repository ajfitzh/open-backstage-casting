import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "../../db/schema/index.ts";

const { Client } = pg;

describe("TASK-056 shift_grants Drizzle schema", () => {
  it("defines shiftGrants table matching operations schema conventions", () => {
    assert.equal(getTableName(schema.shiftGrants), "shift_grants");
    const cols = getTableColumns(schema.shiftGrants);
    const expectedCols = [
      "id",
      "organizationId",
      "personId",
      "eventId",
      "productionId",
      "role",
      "startsAt",
      "expiresAt",
      "acceptedAt",
      "droppedAt",
      "createdAt",
      "updatedAt",
    ];
    for (const name of expectedCols) {
      assert.ok(name in cols, `Missing expected column ${name}`);
    }
  });

  it("configures foreign keys to organizations, people, events, and productions", () => {
    const config = getTableConfig(schema.shiftGrants);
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

    assert.equal(fkMap.get("person_id")?.table, "people");
    assert.equal(fkMap.get("person_id")?.onDelete, "cascade");

    assert.equal(fkMap.get("event_id")?.table, "events");
    assert.equal(fkMap.get("event_id")?.onDelete, "set null");

    assert.equal(fkMap.get("production_id")?.table, "productions");
    assert.equal(fkMap.get("production_id")?.onDelete, "set null");
  });

  it("configures composite indexes for queries by person, event, and time window", () => {
    const config = getTableConfig(schema.shiftGrants);
    const indexNames = config.indexes.map((idx) => idx.config.name);
    assert.ok(indexNames.includes("shift_grants_org_person_idx"));
    assert.ok(indexNames.includes("shift_grants_org_event_idx"));
    assert.ok(indexNames.includes("shift_grants_org_window_idx"));
  });
});

describe("TASK-056 shift_grants migration and journal integrity", () => {
  it("registers 0019_shift_grants as idx 18 in _journal.json", () => {
    const journal = JSON.parse(
      readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")
    ) as {
      entries: Array<{ idx: number; tag: string; breakpoints: boolean }>;
    };

    const idx18 = journal.entries[18];
    assert.ok(idx18, "Index 18 must exist in _journal.json");
    assert.equal(idx18.idx, 18);
    assert.equal(idx18.tag, "0019_shift_grants");
    assert.equal(idx18.breakpoints, true);
  });

  it("validates SQL syntax and statement breakpoints in 0019_shift_grants.sql", () => {
    const sql = readFileSync(
      new URL("../../drizzle/0019_shift_grants.sql", import.meta.url),
      "utf8"
    );

    assert.match(sql, /CREATE TABLE IF NOT EXISTS "shift_grants"/);
    assert.match(sql, /REFERENCES "organizations"\("id"\) ON DELETE CASCADE/);
    assert.match(sql, /REFERENCES "people"\("id"\) ON DELETE CASCADE/);
    assert.match(sql, /REFERENCES "events"\("id"\) ON DELETE SET NULL/);
    assert.match(sql, /REFERENCES "productions"\("id"\) ON DELETE SET NULL/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "shift_grants_org_person_idx"/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "shift_grants_org_event_idx"/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "shift_grants_org_window_idx"/);

    const statements = sql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    assert.equal(statements.length, 4);
  });
});

describe("TASK-056 migration replay against disposable postgres", () => {
  const dbName = `ob_shift_grants_${process.pid}`;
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
        host: "/var/run/postgresql",
        user,
        database: "postgres",
        connectionTimeoutMillis: 1000,
      });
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

    db = new Client({
      host: "/var/run/postgresql",
      user,
      database: dbName,
      connectionTimeoutMillis: 1000,
    });
    await db.connect();

    const journal = JSON.parse(
      readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")
    ) as {
      entries: Array<{ tag: string }>;
    };

    for (const entry of journal.entries) {
      const source = readFileSync(
        new URL(`../../drizzle/${entry.tag}.sql`, import.meta.url),
        "utf8"
      );
      for (const chunk of source.split("--> statement-breakpoint")) {
        const stmt = chunk.trim();
        if (stmt) await db.query(stmt);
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

  it("verifies shift_grants table structure and relationships on disposable database", async (t) => {
    if (!available || !db) {
      t.skip("local postgres socket is not available");
      return;
    }

    const orgRes = await db.query(
      "INSERT INTO organizations (slug, name) VALUES ('shift-test', 'Shift Test') RETURNING id"
    );
    const orgId = orgRes.rows[0].id as number;

    const personRes = await db.query(
      `INSERT INTO people (organization_id, first_name, last_name, email)
       VALUES ($1, 'Stage', 'Runner', 'runner@example.com') RETURNING id`,
      [orgId]
    );
    const personId = personRes.rows[0].id as number;

    const insertRes = await db.query(
      `INSERT INTO shift_grants (
        organization_id,
        person_id,
        role,
        starts_at,
        expires_at
      ) VALUES ($1, $2, $3, NOW(), NOW() + interval '4 hours')
      RETURNING id, role, starts_at, expires_at, accepted_at, dropped_at`,
      [orgId, personId, "runner"]
    );

    assert.equal(insertRes.rows.length, 1);
    assert.equal(insertRes.rows[0].role, "runner");
    assert.equal(insertRes.rows[0].accepted_at, null);
    assert.equal(insertRes.rows[0].dropped_at, null);

    // Verify update for acceptance
    const grantId = insertRes.rows[0].id as number;
    const acceptRes = await db.query(
      `UPDATE shift_grants SET accepted_at = NOW() WHERE id = $1 RETURNING accepted_at`,
      [grantId]
    );
    assert.ok(acceptRes.rows[0].accepted_at);

    // Verify cascade deletion with organization
    await db.query("DELETE FROM organizations WHERE id = $1", [orgId]);
    const checkRes = await db.query("SELECT * FROM shift_grants WHERE id = $1", [grantId]);
    assert.equal(checkRes.rows.length, 0);
  });
});
