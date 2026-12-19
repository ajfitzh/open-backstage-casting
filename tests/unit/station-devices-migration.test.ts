import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "../../db/schema/index.ts";

const { Client } = pg;

describe("TASK-052 station_devices Drizzle schema", () => {
  it("defines stationDevices table matching operations schema conventions", () => {
    assert.equal(getTableName(schema.stationDevices), "station_devices");
    const cols = getTableColumns(schema.stationDevices);
    const expectedCols = [
      "id",
      "organizationId",
      "roomId",
      "label",
      "capabilities",
      "tokenHash",
      "overridePinHash",
      "lastHeartbeatAt",
      "heartbeatStatus",
      "heartbeatMeta",
      "createdAt",
      "updatedAt",
    ];
    for (const name of expectedCols) {
      assert.ok(name in cols, `Missing expected column ${name}`);
    }
  });

  it("configures cascade delete foreign key to organizations", () => {
    const config = getTableConfig(schema.stationDevices);
    const fk = config.foreignKeys.find((k) =>
      k.reference().columns.some((c) => c.name === "organization_id")
    );
    assert.ok(fk, "Expected organization_id foreign key");
    assert.equal(fk.onDelete, "cascade");
  });

  it("configures unique and secondary indexes", () => {
    const config = getTableConfig(schema.stationDevices);
    const indexNames = config.indexes.map((idx) => idx.config.name);
    assert.ok(indexNames.includes("station_devices_token_hash_uidx"));
    assert.ok(indexNames.includes("station_devices_org_room_idx"));
    assert.ok(indexNames.includes("station_devices_org_heartbeat_idx"));
  });
});

describe("TASK-052 station_devices migration and journal integrity", () => {
  it("preserves unjournaled 0013 and registers 0016 as idx 15 in _journal.json", () => {
    const journal = JSON.parse(
      readFileSync(new URL("../../drizzle/meta/_journal.json", import.meta.url), "utf8")
    ) as {
      entries: Array<{ idx: number; tag: string; breakpoints: boolean }>;
    };

    assert.equal(
      journal.entries.some((e) => e.tag.includes("0013_auth_rate_limits")),
      false,
      "0013_auth_rate_limits must remain unjournaled"
    );

    const idx14 = journal.entries[14];
    assert.equal(idx14?.idx, 14);
    assert.equal(idx14?.tag, "0015_apns_device_tokens");

    const idx15 = journal.entries[15];
    assert.equal(idx15?.idx, 15);
    assert.equal(idx15?.tag, "0016_station_devices");
    assert.equal(idx15?.breakpoints, true);
  });

  it("validates SQL syntax and statement breakpoints in 0016_station_devices.sql", () => {
    const sql = readFileSync(
      new URL("../../drizzle/0016_station_devices.sql", import.meta.url),
      "utf8"
    );

    assert.match(sql, /CREATE TABLE IF NOT EXISTS "station_devices"/);
    assert.match(sql, /REFERENCES "organizations"\("id"\) ON DELETE CASCADE/);
    assert.match(sql, /CREATE UNIQUE INDEX IF NOT EXISTS "station_devices_token_hash_uidx"/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "station_devices_org_room_idx"/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "station_devices_org_heartbeat_idx"/);

    const statements = sql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    assert.equal(statements.length, 4);
  });
});

describe("TASK-052 migration replay against disposable postgres", () => {
  const dbName = `ob_station_devices_${process.pid}`;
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

  it("verifies station_devices table structure and operations on disposable database", async (t) => {
    if (!available || !db) {
      t.skip("local postgres socket is not available");
      return;
    }

    const orgRes = await db.query(
      "INSERT INTO organizations (slug, name) VALUES ('station-test', 'Station Test') RETURNING id"
    );
    const orgId = orgRes.rows[0].id as number;

    const insertRes = await db.query(
      `INSERT INTO station_devices (
        organization_id, room_id, label, capabilities, token_hash, heartbeat_status
      ) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, heartbeat_status, created_at`,
      [orgId, "stage-left", "Stage Left Kiosk", JSON.stringify(["paging", "kiosk"]), "hash_12345", "online"]
    );

    assert.equal(insertRes.rowCount, 1);
    assert.equal(insertRes.rows[0].heartbeat_status, "online");

    // Test unique index on token_hash
    await assert.rejects(async () => {
      await db!.query(
        `INSERT INTO station_devices (
          organization_id, room_id, label, capabilities, token_hash
        ) VALUES ($1, $2, $3, $4, $5)`,
        [orgId, "stage-right", "Stage Right Kiosk", JSON.stringify([]), "hash_12345"]
      );
    }, /unique|duplicate key/i);

    // Test cascade delete
    await db.query("DELETE FROM organizations WHERE id = $1", [orgId]);
    const checkRes = await db.query("SELECT COUNT(*)::int AS cnt FROM station_devices WHERE id = $1", [
      insertRes.rows[0].id,
    ]);
    assert.equal(checkRes.rows[0].cnt, 0);
  });
});
