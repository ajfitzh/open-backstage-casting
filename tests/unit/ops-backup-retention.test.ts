import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_PREFIX,
  buildBackupObjectKey,
  parseBackupKeyTimestamp,
  selectExpiredBackupKeys,
  selectTieredBackupKeys,
} from "../../scripts/ops/backup-retention.ts";

describe("Milestone Ops-2 — Postgres Backup Key & Retention Helpers", () => {
  it("formats UTC timestamped S3 backup object keys deterministically", () => {
    const dt = new Date(Date.UTC(2026, 11, 6, 8, 5, 0)); // 2026-12-06 08:05 UTC
    assert.equal(
      buildBackupObjectKey(dt),
      `${BACKUP_PREFIX}staged-pg-2026-12-06-0805.sql.gz`
    );
  });

  it("parses valid backup timestamps and rejects non-backup or invalid calendar keys", () => {
    const parsed = parseBackupKeyTimestamp(
      "backups/postgres/staged-pg-2026-12-06-0800.sql.gz"
    );
    assert.ok(parsed);
    assert.equal(parsed.toISOString(), "2026-12-06T08:00:00.000Z");

    // Non-backup keys and invalid dates return null
    assert.equal(parseBackupKeyTimestamp("backups/postgres/"), null);
    assert.equal(parseBackupKeyTimestamp("backups/postgres/notes.txt"), null);
    assert.equal(
      parseBackupKeyTimestamp("backups/postgres/staged-pg-2026-02-30-0800.sql.gz"),
      null
    );
    assert.equal(
      parseBackupKeyTimestamp("tenants/qa/headshot.png"),
      null
    );
  });

  it("prunes backups older than 30 days while ignoring non-backup keys", () => {
    const now = new Date(Date.UTC(2026, 11, 6, 12, 0, 0)); // Dec 6, 2026
    const objects = [
      { key: "backups/postgres/staged-pg-2026-12-06-0800.sql.gz" }, // 0d
      { key: "backups/postgres/staged-pg-2026-12-05-0800.sql.gz" }, // 1d
      { key: "backups/postgres/staged-pg-2026-11-20-0800.sql.gz" }, // 16d
      { key: "backups/postgres/staged-pg-2026-11-05-0800.sql.gz" }, // 31d -> prune
      { key: "backups/postgres/staged-pg-2026-10-15-0800.sql.gz" }, // 52d -> prune
      { key: "backups/postgres/README.md" }, // non-backup -> ignored
    ];

    const plan = selectExpiredBackupKeys(objects, {
      now,
      retentionDays: 30,
      minKeep: 3,
    });

    assert.deepEqual(plan.keep, [
      "backups/postgres/staged-pg-2026-12-06-0800.sql.gz",
      "backups/postgres/staged-pg-2026-12-05-0800.sql.gz",
      "backups/postgres/staged-pg-2026-11-20-0800.sql.gz",
    ]);
    assert.deepEqual(plan.prune, [
      "backups/postgres/staged-pg-2026-11-05-0800.sql.gz",
      "backups/postgres/staged-pg-2026-10-15-0800.sql.gz",
    ]);
    assert.deepEqual(plan.ignored, ["backups/postgres/README.md"]);
  });

  it("enforces the minKeep safety floor even when all backups are older than retentionDays", () => {
    const now = new Date(Date.UTC(2026, 11, 6, 12, 0, 0));
    const oldBackups = [
      { key: "backups/postgres/staged-pg-2026-09-01-0800.sql.gz" },
      { key: "backups/postgres/staged-pg-2026-10-01-0800.sql.gz" },
      { key: "backups/postgres/staged-pg-2026-10-10-0800.sql.gz" },
      { key: "backups/postgres/staged-pg-2026-10-20-0800.sql.gz" },
    ];

    const plan = selectExpiredBackupKeys(oldBackups, {
      now,
      retentionDays: 30,
      minKeep: 3,
    });

    // Keeps the 3 newest despite being >30d old; prunes only the oldest
    assert.deepEqual(plan.keep, [
      "backups/postgres/staged-pg-2026-10-20-0800.sql.gz",
      "backups/postgres/staged-pg-2026-10-10-0800.sql.gz",
      "backups/postgres/staged-pg-2026-10-01-0800.sql.gz",
    ]);
    assert.deepEqual(plan.prune, [
      "backups/postgres/staged-pg-2026-09-01-0800.sql.gz",
    ]);
  });
});

describe("Encrypted backups + tiered retention (7 daily + 4 weekly)", () => {
  const key = (iso: string, gpg = false) =>
    `backups/postgres/staged-pg-${iso}.sql.gz${gpg ? ".gpg" : ""}`;

  it("parses .gpg backup keys the same as plain .sql.gz keys", () => {
    const parsed = parseBackupKeyTimestamp(key("2026-12-09-0800", true));
    assert.ok(parsed);
    assert.equal(parsed.toISOString(), "2026-12-09T08:00:00.000Z");
  });

  it("keeps the newest backup of each of the last 7 days plus the earliest of each of the last 4 weeks", () => {
    const keys: string[] = [];
    // 70 daily 08:00 UTC backups starting 2026-10-01, plus a second run on the newest day, plus a non-backup object
    for (let i = 0; i < 70; i++) {
      const d = new Date(Date.UTC(2026, 9, 1, 8, 0) + i * 86_400_000);
      keys.push(key(`${d.toISOString().slice(0, 10)}-0800`, i > 40));
    }
    keys.push(key("2026-12-09-0211", true), "backups/postgres/README.txt");

    const plan = selectTieredBackupKeys(keys.map((k) => ({ key: k })));

    assert.equal(plan.keep.length, 11); // 7 daily + 4 weekly (newest daily is also newest weekly-bucket member, but distinct weekly weeks)
    assert.ok(plan.keep.includes(key("2026-12-09-0800", true)));
    // The extra 02:11 run on the newest day is only retained because of the newest-3 safety floor.
    assert.ok(plan.keep.includes(key("2026-12-09-0211", true)));

    const noFloor = selectTieredBackupKeys(keys.map((k) => ({ key: k })), { minKeep: 0 });
    assert.equal(noFloor.keep.length, 10); // 7 daily + 4 weekly, minus the overlap on the newest day
    assert.ok(!noFloor.keep.includes(key("2026-12-09-0211", true)));
    assert.deepEqual(plan.ignored, ["backups/postgres/README.txt"]);
    assert.equal(plan.keep.length + plan.prune.length + plan.ignored.length, keys.length);
  });
});
