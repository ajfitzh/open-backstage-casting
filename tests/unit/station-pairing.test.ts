import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { after, before, describe, it } from "node:test";
import assert from "node:assert/strict";
import { getTableColumns, getTableName } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "../../db/schema/index.ts";
import {
  approvePendingStationPairing,
  createStationPairingRepo,
  findTenantRoomForStationPair,
  generateStationSecret,
  hasUnexpiredPendingStationCode,
  hashStationSecret,
  insertPendingStationPairing,
  normalizeStationCapabilities,
  verifyStationSecretConstantTime,
  type ClaimedStationEnrollment,
  type StationPairingCandidate,
  type StationPairingStatus,
  type StationPairingStore,
} from "../../app/lib/db/station-pairing-repo.ts";
import {
  checkRateLimit,
  recordFailedAttempt,
  resetMemoryRateLimits,
} from "../../app/lib/auth-rate-limit.ts";
import {
  handleStationPairApprove,
  handleStationPairPoll,
  handleStationPairStart,
  STATION_PAIRING_TTL_MS,
} from "../../app/lib/station-pairing.ts";

const { Client } = pg;

interface InMemoryPairingRow {
  id: number;
  code: string;
  pollTokenHash: string;
  organizationId: number | null;
  roomId: string | null;
  label: string | null;
  capabilities: string[] | null;
  overridePinHash: string | null;
  status: StationPairingStatus;
  stationDeviceId: number | null;
  approvedByEmail: string | null;
  expiresAt: Date;
  createdAt: Date;
}

interface InMemoryDeviceRow {
  id: number;
  organizationId: number;
  roomId: string;
  label: string;
  capabilities: string[];
  tokenHash: string;
  overridePinHash: string | null;
}

function createInMemoryStationPairingStore(orgs: Record<number, string>) {
  let nextPairingId = 1;
  let nextDeviceId = 1;
  const pairings: InMemoryPairingRow[] = [];
  const devices: InMemoryDeviceRow[] = [];

  const store: StationPairingStore = {
    async hasUnexpiredPendingCode(code: string, now: Date): Promise<boolean> {
      return pairings.some(
        (row) =>
          row.code === code &&
          row.status === "pending" &&
          row.expiresAt.getTime() > now.getTime()
      );
    },

    async insertPending(input) {
      const row: InMemoryPairingRow = {
        id: nextPairingId++,
        code: input.code,
        pollTokenHash: input.pollTokenHash,
        organizationId: input.organizationId,
        roomId: null,
        label: null,
        capabilities: null,
        overridePinHash: null,
        status: "pending",
        stationDeviceId: null,
        approvedByEmail: null,
        expiresAt: input.expiresAt,
        createdAt: new Date("2026-12-19T00:00:00.000Z"),
      };
      pairings.push(row);
      return {
        id: row.id,
        code: row.code,
        organizationId: row.organizationId,
        expiresAt: row.expiresAt,
      };
    },

    async findLatestPendingByCode(code: string, now: Date) {
      const candidates = pairings
        .filter(
          (row) =>
            row.code === code &&
            row.status === "pending" &&
            row.expiresAt.getTime() > now.getTime()
        )
        .sort((a, b) => b.id - a.id);
      const latest = candidates[0];
      return latest ? { id: latest.id, organizationId: latest.organizationId } : null;
    },

    async markApproved(input) {
      const row = pairings.find(
        (item) =>
          item.id === input.id &&
          item.status === "pending" &&
          item.expiresAt.getTime() > input.now.getTime() &&
          (item.organizationId === null || item.organizationId === input.organizationId)
      );
      if (!row) return false;
      row.organizationId = input.organizationId;
      row.roomId = input.roomId;
      row.label = input.label;
      row.capabilities = [...input.capabilities];
      row.overridePinHash = input.overridePinHash;
      row.approvedByEmail = input.approvedByEmail;
      row.status = "approved";
      return true;
    },

    async listCandidatesByCode(code: string, limit: number): Promise<StationPairingCandidate[]> {
      return pairings
        .filter((row) => row.code === code)
        .sort((a, b) => b.id - a.id)
        .slice(0, limit)
        .map((row) => ({
          ...row,
          tenantSlug: row.organizationId !== null ? (orgs[row.organizationId] ?? null) : null,
        }));
    },

    async claimAndEnrollApproved(input): Promise<ClaimedStationEnrollment | null> {
      // Yield once before synchronous claim check so Promise.all exercises concurrent races
      await Promise.resolve();
      const row = pairings.find(
        (item) =>
          item.id === input.pairingId &&
          item.status === "approved" &&
          item.expiresAt.getTime() > input.now.getTime()
      );
      if (!row || row.organizationId === null || !row.roomId || !row.label) {
        return null;
      }
      const tenantSlug = orgs[row.organizationId];
      if (!tenantSlug) {
        throw new Error("Missing organization slug in test store.");
      }
      row.status = "consumed";
      const device: InMemoryDeviceRow = {
        id: nextDeviceId++,
        organizationId: row.organizationId,
        roomId: row.roomId,
        label: row.label,
        capabilities: row.capabilities ? [...row.capabilities] : [],
        tokenHash: input.tokenHash,
        overridePinHash: row.overridePinHash,
      };
      devices.push(device);
      row.stationDeviceId = device.id;

      return {
        stationDeviceId: device.id,
        organizationId: row.organizationId,
        tenantSlug,
        roomId: row.roomId,
        label: row.label,
        capabilities: device.capabilities,
        approvedByEmail: row.approvedByEmail,
      };
    },
  };

  return { store, pairings, devices };
}

describe("Phase 1: station_device_pairings Drizzle schema & migration 0017", () => {
  it("defines stationDevicePairings table with expected columns, FKs, and indexes", () => {
    assert.equal(getTableName(schema.stationDevicePairings), "station_device_pairings");
    const cols = getTableColumns(schema.stationDevicePairings);
    const expectedCols = [
      "id",
      "code",
      "pollTokenHash",
      "organizationId",
      "roomId",
      "label",
      "capabilities",
      "overridePinHash",
      "status",
      "stationDeviceId",
      "approvedByEmail",
      "expiresAt",
      "createdAt",
    ];
    for (const name of expectedCols) {
      assert.ok(name in cols, `Missing expected column ${name}`);
    }

    const config = getTableConfig(schema.stationDevicePairings);
    const orgFk = config.foreignKeys.find((k) =>
      k.reference().columns.some((c) => c.name === "organization_id")
    );
    assert.ok(orgFk, "Expected organization_id foreign key");
    assert.equal(orgFk.onDelete, "cascade");

    const deviceFk = config.foreignKeys.find((k) =>
      k.reference().columns.some((c) => c.name === "station_device_id")
    );
    assert.ok(deviceFk, "Expected station_device_id foreign key");
    assert.equal(deviceFk.onDelete, "set null");

    const indexNames = config.indexes.map((idx) => idx.config.name);
    assert.ok(indexNames.includes("station_device_pairings_code_status_idx"));
    assert.ok(indexNames.includes("station_device_pairings_org_status_idx"));
  });

  it("registers 0017_station_device_pairings as idx 16 and keeps 0013 unjournaled", () => {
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

    const idx15 = journal.entries[15];
    assert.equal(idx15?.idx, 15);
    assert.equal(idx15?.tag, "0016_station_devices");

    const idx16 = journal.entries[16];
    assert.equal(idx16?.idx, 16);
    assert.equal(idx16?.tag, "0017_station_device_pairings");
    assert.equal(idx16?.breakpoints, true);
  });

  it("validates SQL statements and breakpoints in 0017_station_device_pairings.sql", () => {
    const sql = readFileSync(
      new URL("../../drizzle/0017_station_device_pairings.sql", import.meta.url),
      "utf8"
    );

    assert.match(sql, /CREATE TABLE IF NOT EXISTS "station_device_pairings"/);
    assert.match(sql, /REFERENCES "organizations"\("id"\) ON DELETE CASCADE/);
    assert.match(sql, /REFERENCES "station_devices"\("id"\) ON DELETE SET NULL/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "station_device_pairings_code_status_idx"/);
    assert.match(sql, /CREATE INDEX IF NOT EXISTS "station_device_pairings_org_status_idx"/);

    const statements = sql
      .split("--> statement-breakpoint")
      .map((s) => s.trim())
      .filter(Boolean);
    assert.equal(statements.length, 3);
  });
});

describe("Phase 1: disposable Postgres replay for 0017_station_device_pairings", () => {
  const dbName = `ob_station_pairings_${process.pid}`;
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

  it("verifies station_device_pairings foreign keys and lifecycle on disposable database", async (t) => {
    if (!available || !db) {
      t.skip("local postgres socket is not available");
      return;
    }

    const orgRes = await db.query(
      "INSERT INTO organizations (slug, name) VALUES ('pair-test', 'Pair Test') RETURNING id"
    );
    const orgId = orgRes.rows[0].id as number;

    const devRes = await db.query(
      `INSERT INTO station_devices (organization_id, room_id, label, capabilities, token_hash)
       VALUES ($1, 'green-room', 'Green Room Kiosk', '["check_in"]'::jsonb, $2) RETURNING id`,
      [orgId, "a".repeat(64)]
    );
    const devId = devRes.rows[0].id as number;

    const pairRes = await db.query(
      `INSERT INTO station_device_pairings (
        code, poll_token_hash, organization_id, room_id, label, status, station_device_id, expires_at
      ) VALUES ('123456', $1, $2, 'green-room', 'Green Room Kiosk', 'consumed', $3, now() + interval '10 minutes')
      RETURNING id, station_device_id`,
      ["b".repeat(64), orgId, devId]
    );
    assert.equal(pairRes.rows[0].station_device_id, devId);

    await db.query("DELETE FROM station_devices WHERE id = $1", [devId]);
    const afterDeviceDelete = await db.query(
      "SELECT station_device_id FROM station_device_pairings WHERE id = $1",
      [pairRes.rows[0].id]
    );
    assert.equal(afterDeviceDelete.rows[0].station_device_id, null);

    await db.query("DELETE FROM organizations WHERE id = $1", [orgId]);
    const afterOrgDelete = await db.query(
      "SELECT COUNT(*)::int AS cnt FROM station_device_pairings WHERE id = $1",
      [pairRes.rows[0].id]
    );
    assert.equal(afterOrgDelete.rows[0].cnt, 0);
  });
});

describe("Phase 2: station-pairing-repo synthetic lifecycle & invariants", () => {
  it("stores only SHA-256 hashes and verifies secrets in constant time", () => {
    const secret = generateStationSecret();
    const digest = hashStationSecret(secret);
    assert.equal(digest.length, 64);
    assert.notEqual(digest, secret);
    assert.equal(verifyStationSecretConstantTime(digest, secret), true);
    assert.equal(verifyStationSecretConstantTime(digest, "wrong-secret"), false);
    assert.equal(verifyStationSecretConstantTime("malformed", secret), false);
  });

  it("normalizes and deduplicates capabilities while rejecting invalid inputs", () => {
    assert.deepEqual(normalizeStationCapabilities(undefined), []);
    assert.deepEqual(normalizeStationCapabilities([" check_in ", "paging", "check_in"]), [
      "check_in",
      "paging",
    ]);
    assert.equal(normalizeStationCapabilities([""]), null);
    assert.equal(normalizeStationCapabilities([123]), null);
  });

  it("completes authorized approval and one-time redemption without storing plaintext secrets", async () => {
    const { store, pairings, devices } = createInMemoryStationPairingStore({
      10: "cytfred",
    });
    const repo = createStationPairingRepo(store);
    const now = new Date("2026-12-19T12:00:00.000Z");
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    const pollToken = generateStationSecret();

    await repo.insertPendingStationPairing({
      code: "482910",
      pollTokenHash: hashStationSecret(pollToken),
      organizationId: 10,
      expiresAt,
    });

    const beforeApprove = await repo.redeemStationPairPoll({
      code: "482910",
      pollToken,
      now,
    });
    assert.deepEqual(beforeApprove, { outcome: "pending" });

    const approval = await repo.approvePendingStationPairing({
      code: "482910",
      organizationId: 10,
      roomId: "stage-left",
      label: "Stage Left Kiosk",
      capabilities: ["check_in", "runner_alerts"],
      approvedByEmail: "StageManager@Example.org",
      now,
    });
    assert.equal(approval.ok, true);

    const redeemed = await repo.redeemStationPairPoll({
      code: "482910",
      pollToken,
      expectedTenantSlug: "cytfred",
      now,
    });
    assert.equal(redeemed.outcome, "approved");
    if (redeemed.outcome === "approved") {
      assert.equal(redeemed.tenant, "cytfred");
      assert.equal(redeemed.roomId, "stage-left");
      assert.equal(redeemed.label, "Stage Left Kiosk");
      assert.deepEqual(redeemed.capabilities, ["check_in", "runner_alerts"]);
      assert.equal(redeemed.approvedByEmail, "stagemanager@example.org");
      assert.equal(devices.length, 1);
      assert.notEqual(devices[0].tokenHash, redeemed.stationToken);
      assert.equal(devices[0].tokenHash, hashStationSecret(redeemed.stationToken));
      assert.notEqual(pairings[0].pollTokenHash, pollToken);
    }

    const replay = await repo.redeemStationPairPoll({
      code: "482910",
      pollToken,
      now,
    });
    assert.deepEqual(replay, { outcome: "expired" });
  });

  it("enforces code expiry on both approval and poll redemption", async () => {
    const { store, devices } = createInMemoryStationPairingStore({ 10: "cytfred" });
    const repo = createStationPairingRepo(store);
    const start = new Date("2026-12-19T12:00:00.000Z");
    const expiresAt = new Date(start.getTime() + 10 * 60 * 1000);
    const afterExpiry = new Date(expiresAt.getTime() + 1);

    const pollToken1 = generateStationSecret();
    await repo.insertPendingStationPairing({
      code: "111222",
      pollTokenHash: hashStationSecret(pollToken1),
      expiresAt,
    });

    const lateApproval = await repo.approvePendingStationPairing({
      code: "111222",
      organizationId: 10,
      roomId: "lobby",
      label: "Lobby Kiosk",
      approvedByEmail: "staff@example.org",
      now: afterExpiry,
    });
    assert.deepEqual(lateApproval, { ok: false, reason: "not_found" });

    const pollExpiredPending = await repo.redeemStationPairPoll({
      code: "111222",
      pollToken: pollToken1,
      now: afterExpiry,
    });
    assert.deepEqual(pollExpiredPending, { outcome: "expired" });

    const pollToken2 = generateStationSecret();
    await repo.insertPendingStationPairing({
      code: "333444",
      pollTokenHash: hashStationSecret(pollToken2),
      expiresAt,
    });
    const onTimeApproval = await repo.approvePendingStationPairing({
      code: "333444",
      organizationId: 10,
      roomId: "lobby",
      label: "Lobby Kiosk",
      approvedByEmail: "staff@example.org",
      now: start,
    });
    assert.equal(onTimeApproval.ok, true);

    const latePoll = await repo.redeemStationPairPoll({
      code: "333444",
      pollToken: pollToken2,
      now: afterExpiry,
    });
    assert.deepEqual(latePoll, { outcome: "expired" });
    assert.equal(devices.length, 0);
  });

  it("denies cross-tenant approval and cross-tenant or invalid-credential polling without leaking existence", async () => {
    const { store, devices } = createInMemoryStationPairingStore({
      10: "tenant-alpha",
      20: "tenant-beta",
    });
    const repo = createStationPairingRepo(store);
    const now = new Date("2026-12-19T12:00:00.000Z");
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    const pollToken = generateStationSecret();

    await repo.insertPendingStationPairing({
      code: "777888",
      pollTokenHash: hashStationSecret(pollToken),
      organizationId: 10,
      expiresAt,
    });

    const wrongTenantApproval = await repo.approvePendingStationPairing({
      code: "777888",
      organizationId: 20,
      roomId: "main-stage",
      label: "Stolen Kiosk",
      approvedByEmail: "beta-staff@example.org",
      now,
    });
    assert.deepEqual(wrongTenantApproval, { ok: false, reason: "cross_tenant" });

    const validApproval = await repo.approvePendingStationPairing({
      code: "777888",
      organizationId: 10,
      roomId: "main-stage",
      label: "Alpha Kiosk",
      approvedByEmail: "alpha-staff@example.org",
      now,
    });
    assert.equal(validApproval.ok, true);

    // Wrong poll token returns "pending" identical to non-existent code
    const badTokenPoll = await repo.redeemStationPairPoll({
      code: "777888",
      pollToken: "wrong-poll-token",
      now,
    });
    const missingCodePoll = await repo.redeemStationPairPoll({
      code: "999999",
      pollToken: "wrong-poll-token",
      now,
    });
    assert.deepEqual(badTokenPoll, { outcome: "pending" });
    assert.deepEqual(missingCodePoll, { outcome: "pending" });

    // Polling from wrong tenant host does not reveal or consume the approval
    const wrongHostPoll = await repo.redeemStationPairPoll({
      code: "777888",
      pollToken,
      expectedTenantSlug: "tenant-beta",
      now,
    });
    assert.deepEqual(wrongHostPoll, { outcome: "pending" });
    assert.equal(devices.length, 0);
  });

  it("redeems an approved pairing at most once under concurrent polling", async () => {
    const { store, devices } = createInMemoryStationPairingStore({
      10: "cytfred",
    });
    const repo = createStationPairingRepo(store);
    const now = new Date("2026-12-19T12:00:00.000Z");
    const expiresAt = new Date(now.getTime() + 10 * 60 * 1000);
    const pollToken = generateStationSecret();

    await repo.insertPendingStationPairing({
      code: "654321",
      pollTokenHash: hashStationSecret(pollToken),
      organizationId: 10,
      expiresAt,
    });
    await repo.approvePendingStationPairing({
      code: "654321",
      organizationId: 10,
      roomId: "green-room",
      label: "Green Room Station",
      capabilities: ["check_in"],
      approvedByEmail: "sm@example.org",
      now,
    });

    const results = await Promise.all(
      Array.from({ length: 5 }, () =>
        repo.redeemStationPairPoll({
          code: "654321",
          pollToken,
          expectedTenantSlug: "cytfred",
          now,
        })
      )
    );

    const approvedResults = results.filter((r) => r.outcome === "approved");
    const expiredResults = results.filter((r) => r.outcome === "expired");
    assert.equal(approvedResults.length, 1);
    assert.equal(expiredResults.length, 4);
    assert.equal(devices.length, 1);
  });
});

describe("Phase 3: TASK-053 HTTP route handlers & security boundaries", () => {
  let savedDatabaseUrl: string | undefined;

  before(() => {
    savedDatabaseUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    resetMemoryRateLimits();
  });

  after(() => {
    resetMemoryRateLimits();
    if (savedDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = savedDatabaseUrl;
    }
  });

  function buildHarness(nowRef: { current: Date }) {
    const orgById: Record<number, string> = {
      10: "cytfred",
      20: "otherorg",
    };
    const orgBySlug: Record<string, { id: number; slug: string }> = {
      cytfred: { id: 10, slug: "cytfred" },
      otherorg: { id: 20, slug: "otherorg" },
    };

    const { store, pairings, devices } = createInMemoryStationPairingStore(orgById);
    const repo = createStationPairingRepo(store);

    const resolveTenant = (host: string) => {
      const clean = (host || "").split(":")[0]?.trim().toLowerCase() || "";
      if (clean.endsWith(".localhost")) {
        return clean.slice(0, -".localhost".length) || null;
      }
      return null;
    };

    return {
      pairings,
      devices,
      startDeps: {
        now: () => nowRef.current,
        resolveTenant,
        findOrganizationBySlug: async (slug: string) => orgBySlug[slug] ?? null,
        hasUnexpiredPendingCode: repo.hasUnexpiredPendingStationCode,
        insertPending: repo.insertPendingStationPairing,
        recordAttempt: recordFailedAttempt,
      },
      approveDeps: (
        authOutcome:
          | { ok: true; user: { id: string; email: string; name: string; role: string } }
          | { ok: false; error: string }
      ) => ({
        now: () => nowRef.current,
        resolveTenant,
        requireStaff: async () => authOutcome,
        checkApproveRateLimit: checkRateLimit,
        recordApproveFailure: recordFailedAttempt,
        findTenantRoom: async (tenantSlug: string, roomId: string) => {
          const org = orgBySlug[tenantSlug.toLowerCase()];
          if (!org) return { ok: false as const, reason: "workspace" as const };
          const trimmed = roomId.trim();
          if (!trimmed) return { ok: false as const, reason: "room" as const };
          return {
            ok: true as const,
            organizationId: org.id,
            tenantSlug: org.slug,
            roomId: trimmed,
          };
        },
        approvePending: repo.approvePendingStationPairing,
      }),
      pollDeps: {
        now: () => nowRef.current,
        resolveTenant,
        recordPollAttempt: recordFailedAttempt,
        redeemPoll: repo.redeemStationPairPoll,
      },
    };
  }

  it("wires dynamic = 'force-dynamic' and HTTP methods in Next.js route modules", async () => {
    const startRoute = await import("../../app/api/v1/stations/pair/start/route.ts");
    const approveRoute = await import("../../app/api/v1/stations/pair/approve/route.ts");
    const pollRoute = await import("../../app/api/v1/stations/pair/poll/route.ts");

    assert.equal(startRoute.dynamic, "force-dynamic");
    assert.equal(typeof startRoute.POST, "function");

    assert.equal(approveRoute.dynamic, "force-dynamic");
    assert.equal(typeof approveRoute.POST, "function");

    assert.equal(pollRoute.dynamic, "force-dynamic");
    assert.equal(typeof pollRoute.GET, "function");
    assert.equal(typeof pollRoute.POST, "function");
  });

  it("executes full start -> staff approve -> one-time poll flow with Cache-Control: no-store", async () => {
    resetMemoryRateLimits();
    const nowRef = { current: new Date("2026-12-19T15:00:00.000Z") };
    const harness = buildHarness(nowRef);

    const startRes = await handleStationPairStart(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/start", {
        method: "POST",
        headers: {
          host: "cytfred.localhost:3001",
          "x-forwarded-for": "10.0.0.1",
        },
      }),
      harness.startDeps
    );
    assert.equal(startRes.status, 200);
    assert.equal(startRes.headers.get("Cache-Control"), "no-store");
    const startJson = (await startRes.json()) as {
      code: string;
      pollToken: string;
      expiresAt: string;
    };
    assert.match(startJson.code, /^\d{6}$/);
    assert.ok(startJson.pollToken.length >= 32);
    assert.equal(
      new Date(startJson.expiresAt).getTime(),
      nowRef.current.getTime() + STATION_PAIRING_TTL_MS
    );

    const pendingPollRes = await handleStationPairPoll(
      new Request(
        `http://cytfred.localhost:3001/api/v1/stations/pair/poll?code=${startJson.code}&pollToken=${encodeURIComponent(startJson.pollToken)}`,
        {
          method: "GET",
          headers: { host: "cytfred.localhost:3001", "x-forwarded-for": "10.0.0.1" },
        }
      ),
      harness.pollDeps
    );
    assert.equal(pendingPollRes.status, 200);
    assert.deepEqual(await pendingPollRes.json(), { status: "pending" });

    const approveRes = await handleStationPairApprove(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/approve", {
        method: "POST",
        headers: {
          host: "cytfred.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.0.2",
        },
        body: JSON.stringify({
          code: startJson.code,
          roomId: "rehearsal-a",
          label: "Rehearsal Studio A",
          capabilities: ["check_in", "runner_alerts"],
        }),
      }),
      harness.approveDeps({
        ok: true,
        user: {
          id: "42",
          email: "director@cytfred.org",
          name: "Director",
          role: "Admin",
        },
      })
    );
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.headers.get("Cache-Control"), "no-store");
    assert.deepEqual(await approveRes.json(), {
      ok: true,
      tenant: "cytfred",
      roomId: "rehearsal-a",
      label: "Rehearsal Studio A",
      capabilities: ["check_in", "runner_alerts"],
    });

    const approvedPollRes = await handleStationPairPoll(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/poll", {
        method: "POST",
        headers: {
          host: "cytfred.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.0.1",
        },
        body: JSON.stringify({
          code: startJson.code,
          pollToken: startJson.pollToken,
        }),
      }),
      harness.pollDeps
    );
    assert.equal(approvedPollRes.status, 200);
    const approvedJson = (await approvedPollRes.json()) as {
      status: string;
      accessToken: string;
      tokenType: string;
      scope: string;
      stationId: number;
      tenant: string;
      roomId: string;
      label: string;
      capabilities: string[];
    };
    assert.equal(approvedJson.status, "approved");
    assert.equal(approvedJson.tokenType, "Bearer");
    assert.equal(approvedJson.scope, "station");
    assert.equal(approvedJson.tenant, "cytfred");
    assert.equal(approvedJson.roomId, "rehearsal-a");
    assert.equal(approvedJson.label, "Rehearsal Studio A");
    assert.deepEqual(approvedJson.capabilities, ["check_in", "runner_alerts"]);
    assert.equal(harness.devices.length, 1);
    assert.equal(harness.devices[0].tokenHash, hashStationSecret(approvedJson.accessToken));
  });

  it("denies unauthenticated (401) and non-staff (403) callers without revealing whether a code exists", async () => {
    resetMemoryRateLimits();
    const nowRef = { current: new Date("2026-12-19T15:00:00.000Z") };
    const harness = buildHarness(nowRef);

    const startRes = await handleStationPairStart(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/start", {
        method: "POST",
        headers: { host: "cytfred.localhost:3001", "x-forwarded-for": "10.0.1.1" },
      }),
      harness.startDeps
    );
    const { code } = (await startRes.json()) as { code: string };

    const makeApproveReq = (targetCode: string) =>
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/approve", {
        method: "POST",
        headers: {
          host: "cytfred.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.1.2",
        },
        body: JSON.stringify({
          code: targetCode,
          roomId: "lobby",
          label: "Lobby Kiosk",
        }),
      });

    const unauthExisting = await handleStationPairApprove(
      makeApproveReq(code),
      harness.approveDeps({ ok: false, error: "Unauthorized: please sign in." })
    );
    const unauthMissing = await handleStationPairApprove(
      makeApproveReq("000000"),
      harness.approveDeps({ ok: false, error: "Unauthorized: please sign in." })
    );
    assert.equal(unauthExisting.status, 401);
    assert.equal(unauthMissing.status, 401);
    assert.deepEqual(await unauthExisting.json(), await unauthMissing.json());

    const parentExisting = await handleStationPairApprove(
      makeApproveReq(code),
      harness.approveDeps({ ok: false, error: "Forbidden: staff access required." })
    );
    const parentMissing = await handleStationPairApprove(
      makeApproveReq("000000"),
      harness.approveDeps({ ok: false, error: "Forbidden: staff access required." })
    );
    assert.equal(parentExisting.status, 403);
    assert.equal(parentMissing.status, 403);
    assert.deepEqual(await parentExisting.json(), await parentMissing.json());
    assert.equal(harness.pairings[0].status, "pending");
  });

  it("rejects cross-tenant host mismatches, cross-tenant approvals, and cross-tenant polls", async () => {
    resetMemoryRateLimits();
    const nowRef = { current: new Date("2026-12-19T15:00:00.000Z") };
    const harness = buildHarness(nowRef);

    // Host/body tenant mismatch on start -> 400
    const mismatchStart = await handleStationPairStart(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/start", {
        method: "POST",
        headers: {
          host: "cytfred.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.2.1",
        },
        body: JSON.stringify({ tenant: "otherorg" }),
      }),
      harness.startDeps
    );
    assert.equal(mismatchStart.status, 400);

    // Valid start on cytfred
    const startRes = await handleStationPairStart(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/start", {
        method: "POST",
        headers: { host: "cytfred.localhost:3001", "x-forwarded-for": "10.0.2.1" },
      }),
      harness.startDeps
    );
    const { code, pollToken } = (await startRes.json()) as { code: string; pollToken: string };

    // Staff in otherorg tries to approve cytfred's code -> identical 404 as unknown code
    const crossTenantApprove = await handleStationPairApprove(
      new Request("http://otherorg.localhost:3001/api/v1/stations/pair/approve", {
        method: "POST",
        headers: {
          host: "otherorg.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.2.2",
        },
        body: JSON.stringify({
          code,
          roomId: "stage",
          label: "Other Org Kiosk",
        }),
      }),
      harness.approveDeps({
        ok: true,
        user: { id: "99", email: "staff@otherorg.org", name: "Other Staff", role: "Staff" },
      })
    );
    const missingCodeApprove = await handleStationPairApprove(
      new Request("http://otherorg.localhost:3001/api/v1/stations/pair/approve", {
        method: "POST",
        headers: {
          host: "otherorg.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.2.2",
        },
        body: JSON.stringify({
          code: "000000",
          roomId: "stage",
          label: "Other Org Kiosk",
        }),
      }),
      harness.approveDeps({
        ok: true,
        user: { id: "99", email: "staff@otherorg.org", name: "Other Staff", role: "Staff" },
      })
    );
    assert.equal(crossTenantApprove.status, 404);
    assert.deepEqual(await crossTenantApprove.json(), await missingCodeApprove.json());

    // Approve properly on cytfred, then poll from otherorg host -> stays { status: "pending" }
    const validApprove = await handleStationPairApprove(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/approve", {
        method: "POST",
        headers: {
          host: "cytfred.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.2.3",
        },
        body: JSON.stringify({
          code,
          roomId: "stage",
          label: "Cytfred Kiosk",
        }),
      }),
      harness.approveDeps({
        ok: true,
        user: { id: "1", email: "staff@cytfred.org", name: "Cytfred Staff", role: "Staff" },
      })
    );
    assert.equal(validApprove.status, 200);

    const wrongHostPoll = await handleStationPairPoll(
      new Request("http://otherorg.localhost:3001/api/v1/stations/pair/poll", {
        method: "POST",
        headers: {
          host: "otherorg.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.2.1",
        },
        body: JSON.stringify({ code, pollToken }),
      }),
      harness.pollDeps
    );
    assert.equal(wrongHostPoll.status, 200);
    assert.deepEqual(await wrongHostPoll.json(), { status: "pending" });
    assert.equal(harness.devices.length, 0);
  });

  it("enforces expiry and rate limits (429) on start, approve failures, and poll", async () => {
    resetMemoryRateLimits();
    const nowRef = { current: new Date("2026-12-19T16:00:00.000Z") };
    const harness = buildHarness(nowRef);

    // Expiry check via HTTP handlers
    const startRes = await handleStationPairStart(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/start", {
        method: "POST",
        headers: { host: "cytfred.localhost:3001", "x-forwarded-for": "10.0.3.1" },
      }),
      harness.startDeps
    );
    const { code, pollToken } = (await startRes.json()) as { code: string; pollToken: string };

    nowRef.current = new Date(nowRef.current.getTime() + STATION_PAIRING_TTL_MS + 1000);

    const expiredApprove = await handleStationPairApprove(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/approve", {
        method: "POST",
        headers: {
          host: "cytfred.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.3.2",
        },
        body: JSON.stringify({ code, roomId: "lobby", label: "Lobby" }),
      }),
      harness.approveDeps({
        ok: true,
        user: { id: "1", email: "staff@cytfred.org", name: "Staff", role: "Staff" },
      })
    );
    assert.equal(expiredApprove.status, 404);

    const expiredPoll = await handleStationPairPoll(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/poll", {
        method: "POST",
        headers: {
          host: "cytfred.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.3.1",
        },
        body: JSON.stringify({ code, pollToken }),
      }),
      harness.pollDeps
    );
    assert.equal(expiredPoll.status, 200);
    assert.deepEqual(await expiredPoll.json(), { status: "expired" });

    // Start rate limiting (10th attempt triggers 429)
    resetMemoryRateLimits();
    let startStatuses: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      const res = await handleStationPairStart(
        new Request("http://cytfred.localhost:3001/api/v1/stations/pair/start", {
          method: "POST",
          headers: { host: "cytfred.localhost:3001", "x-forwarded-for": "10.0.3.50" },
        }),
        harness.startDeps
      );
      startStatuses.push(res.status);
    }
    assert.equal(startStatuses.slice(0, 9).every((s) => s === 200), true);
    assert.equal(startStatuses[9], 429);

    // Approve failed-code brute-force rate limiting (10th bad code triggers 429)
    resetMemoryRateLimits();
    let approveStatuses: number[] = [];
    for (let i = 0; i < 10; i += 1) {
      const res = await handleStationPairApprove(
        new Request("http://cytfred.localhost:3001/api/v1/stations/pair/approve", {
          method: "POST",
          headers: {
            host: "cytfred.localhost:3001",
            "content-type": "application/json",
            "x-forwarded-for": "10.0.3.60",
          },
          body: JSON.stringify({ code: "999999", roomId: "lobby", label: "Lobby" }),
        }),
        harness.approveDeps({
          ok: true,
          user: { id: "1", email: "brute@cytfred.org", name: "Staff", role: "Staff" },
        })
      );
      approveStatuses.push(res.status);
    }
    assert.equal(approveStatuses.slice(0, 9).every((s) => s === 404), true);
    assert.equal(approveStatuses[9], 429);

    // Poll rate limiting (120th poll in window triggers 429)
    resetMemoryRateLimits();
    let lastPollStatus = 200;
    for (let i = 0; i < 120; i += 1) {
      const res = await handleStationPairPoll(
        new Request(
          "http://cytfred.localhost:3001/api/v1/stations/pair/poll?code=123456&pollToken=invalid",
          {
            method: "GET",
            headers: { host: "cytfred.localhost:3001", "x-forwarded-for": "10.0.3.70" },
          }
        ),
        harness.pollDeps
      );
      lastPollStatus = res.status;
    }
    assert.equal(lastPollStatus, 429);
  });

  it("issues at most one station credential when concurrent HTTP poll requests race", async () => {
    resetMemoryRateLimits();
    const nowRef = { current: new Date("2026-12-19T17:00:00.000Z") };
    const harness = buildHarness(nowRef);

    const startRes = await handleStationPairStart(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/start", {
        method: "POST",
        headers: { host: "cytfred.localhost:3001", "x-forwarded-for": "10.0.4.1" },
      }),
      harness.startDeps
    );
    const { code, pollToken } = (await startRes.json()) as { code: string; pollToken: string };

    const approveRes = await handleStationPairApprove(
      new Request("http://cytfred.localhost:3001/api/v1/stations/pair/approve", {
        method: "POST",
        headers: {
          host: "cytfred.localhost:3001",
          "content-type": "application/json",
          "x-forwarded-for": "10.0.4.2",
        },
        body: JSON.stringify({
          code,
          roomId: "booth",
          label: "Sound Booth Station",
          capabilities: ["intercom"],
        }),
      }),
      harness.approveDeps({
        ok: true,
        user: { id: "7", email: "sm@cytfred.org", name: "Stage Manager", role: "Staff" },
      })
    );
    assert.equal(approveRes.status, 200);

    const responses = await Promise.all(
      Array.from({ length: 6 }, () =>
        handleStationPairPoll(
          new Request("http://cytfred.localhost:3001/api/v1/stations/pair/poll", {
            method: "POST",
            headers: {
              host: "cytfred.localhost:3001",
              "content-type": "application/json",
              "x-forwarded-for": "10.0.4.1",
            },
            body: JSON.stringify({ code, pollToken }),
          }),
          harness.pollDeps
        )
      )
    );

    const bodies = (await Promise.all(responses.map((r) => r.json()))) as Array<{
      status: string;
      accessToken?: string;
    }>;

    const winners = bodies.filter((b) => b.status === "approved");
    const losers = bodies.filter((b) => b.status === "expired");
    assert.equal(winners.length, 1);
    assert.equal(losers.length, 5);
    assert.ok(winners[0].accessToken);
    assert.equal(harness.devices.length, 1);
  });
});

describe("station pairing Postgres store", () => {
  it("reads and writes pairing rows through the shared DB cache", async () => {
    const { installDbCache } = await import("./helpers/db-cache-mock.ts");
    const expiresAt = new Date(Date.now() + 60_000);
    const restore = installDbCache({
      station_device_pairings: [
        {
          id: 21,
          code: "123456",
          pollTokenHash: hashStationSecret("poll-token"),
          organizationId: 1,
          tenantSlug: "demo",
          roomId: "booth",
          label: "Booth",
          capabilities: ["checkin"],
          overridePinHash: null,
          status: "pending",
          stationDeviceId: null,
          approvedByEmail: null,
          expiresAt,
          createdAt: new Date(),
        },
      ],
      organizations: [{ id: 1, slug: "demo" }],
      station_devices: [{ id: 55 }],
    });
    try {
      assert.equal(await hasUnexpiredPendingStationCode("123456"), true);
      const inserted = await insertPendingStationPairing({
        code: "654321",
        pollTokenHash: hashStationSecret("other"),
        organizationId: 1,
        expiresAt,
      });
      assert.equal(inserted.id, 21);

      const approved = await approvePendingStationPairing({
        code: "123456",
        organizationId: 1,
        roomId: "booth",
        label: "Booth iPad",
        approvedByEmail: "admin@example.com",
      });
      assert.equal(approved.ok, true);

      const missingRoom = await findTenantRoomForStationPair("demo", "");
      assert.equal(missingRoom.ok, false);
      const room = await findTenantRoomForStationPair("demo", "booth");
      assert.equal(room.ok, true);
    } finally {
      restore();
      if (!process.env.DATABASE_URL) {
        // installDbCache sets DATABASE_URL; leave cleanup to the helper restore.
      }
    }
  });
});
