import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import * as schema from "../../db/schema/index.ts";

describe("TASK-058 check_in_audit_log Drizzle schema", () => {
  it("defines checkInAuditLog table matching operations schema conventions", () => {
    assert.equal(getTableName(schema.checkInAuditLog), "check_in_audit_log");
    const cols = getTableColumns(schema.checkInAuditLog);
    const expectedCols = [
      "id",
      "organizationId",
      "productionId",
      "eventId",
      "subjectPersonId",
      "action",
      "actorPersonId",
      "stationDeviceId",
      "shiftGrantId",
      "reversesAuditId",
      "metadata",
      "createdAt",
    ];
    for (const name of expectedCols) {
      assert.ok(name in cols, `Missing expected column ${name}`);
    }
  });

  it("configures foreign keys to organizations, productions, events, people, station_devices, and shift_grants", () => {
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

    assert.deepEqual(fkMap.get("organization_id"), { table: "organizations", onDelete: "cascade" });
    assert.deepEqual(fkMap.get("production_id"), { table: "productions", onDelete: "set null" });
    assert.deepEqual(fkMap.get("event_id"), { table: "events", onDelete: "cascade" });
    assert.deepEqual(fkMap.get("subject_person_id"), { table: "people", onDelete: "cascade" });
    assert.deepEqual(fkMap.get("actor_person_id"), { table: "people", onDelete: "set null" });
    assert.deepEqual(fkMap.get("station_device_id"), { table: "station_devices", onDelete: "set null" });
    assert.deepEqual(fkMap.get("shift_grant_id"), { table: "shift_grants", onDelete: "set null" });
  });

  it("declares expected indexes", () => {
    const config = getTableConfig(schema.checkInAuditLog);
    const indexNames = config.indexes.map((idx) => idx.config.name).sort();
    assert.deepEqual(indexNames, [
      "check_in_audit_log_org_event_idx",
      "check_in_audit_log_org_subject_idx",
      "check_in_audit_log_reverses_idx",
    ]);
  });

  it("ships additive SQL migration 0020 registered in drizzle journal", () => {
    const sql = readFileSync("drizzle/0020_check_in_audit_log.sql", "utf8");
    assert.match(sql, /CREATE TABLE IF NOT EXISTS "check_in_audit_log"/);
    assert.match(sql, /CHECK \("action" IN \('check_in', 'check_out', 'undo'\)\)/);
    assert.match(sql, /"reverses_audit_id" integer REFERENCES "check_in_audit_log"\("id"\) ON DELETE RESTRICT/);

    const journal = JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")) as {
      entries: Array<{ idx: number; tag: string }>;
    };
    const entry = journal.entries.find((e) => e.tag === "0020_check_in_audit_log");
    assert.ok(entry, "Expected 0020_check_in_audit_log in drizzle/meta/_journal.json");
    assert.equal(entry.idx, 19);
  });
});
