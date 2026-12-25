import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  approvePendingStationPairing,
  hasUnexpiredPendingStationCode,
  insertPendingStationPairing,
} from "../../app/lib/db/station-pairing-repo";
import { installDbCache } from "./helpers/db-cache-mock";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalDataBackend = process.env.DATA_BACKEND;
let restoreCache: (() => void) | null = null;

afterEach(() => {
  if (restoreCache) {
    restoreCache();
    restoreCache = null;
  }
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalDataBackend === undefined) delete process.env.DATA_BACKEND;
  else process.env.DATA_BACKEND = originalDataBackend;
});

test("station-pairing-repo default exports with installDbCache", async () => {
  const now = new Date("2026-06-01T12:00:00Z");
  const expiresAt = new Date("2026-06-01T12:15:00Z");

  restoreCache = installDbCache({
    station_device_pairings: [
      {
        id: 1,
        code: "123456",
        pollTokenHash: "a".repeat(64),
        organizationId: 10,
        tenantSlug: "demo-org",
        roomId: "room-1",
        label: "Lobby iPad",
        capabilities: ["check_in"],
        overridePinHash: null,
        status: "pending",
        stationDeviceId: null,
        approvedByEmail: null,
        expiresAt,
        createdAt: now,
      },
    ],
  });

  const hasCode = await hasUnexpiredPendingStationCode("123456", now);
  assert.equal(hasCode, true);

  const inserted = await insertPendingStationPairing({
    code: "123456",
    pollTokenHash: "a".repeat(64),
    organizationId: 10,
    expiresAt,
  });
  assert.equal(inserted.id, 1);

  const approved = await approvePendingStationPairing({
    code: "123456",
    organizationId: 10,
    roomId: "room-1",
    label: "Lobby iPad",
    capabilities: ["check_in"],
    overridePinHash: null,
    approvedByEmail: "admin@example.com",
    now,
  });
  assert.equal(approved.ok, true);
});
