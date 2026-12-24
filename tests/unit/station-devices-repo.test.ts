import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  findStationDeviceForAuth,
  recordStationHeartbeat,
  revokeStationDevice,
} from "../../app/lib/db/station-devices-repo.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";

describe("station devices repo", () => {
  let restoreDb: (() => void) | undefined;
  const originalUrl = process.env.DATABASE_URL;

  afterEach(() => {
    restoreDb?.();
    restoreDb = undefined;
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });

  it("finds, heartbeats, and revokes station devices", async () => {
    const now = new Date("2026-12-01T12:00:00Z");
    restoreDb = installDbCache({
      station_devices: [
        {
          id: 7,
          organizationId: 1,
          roomId: "booth",
          label: "Booth iPad",
          capabilities: ["checkin"],
          revokedAt: null,
          revokedByEmail: null,
          tenantSlug: "demo",
          lastHeartbeatAt: now,
          heartbeatStatus: "online",
        },
      ],
    });

    const found = await findStationDeviceForAuth(7, "Demo");
    assert.equal(found?.label, "Booth iPad");

    const heartbeat = await recordStationHeartbeat(7, 1, {
      status: "degraded",
      meta: { battery: 0.4 },
      now,
    });
    assert.equal(heartbeat?.heartbeatStatus, "online");

    const revoked = await revokeStationDevice(7, 1, "Admin@Example.com", now);
    assert.equal(revoked?.alreadyRevoked, false);
    assert.equal(revoked?.revokedByEmail, "admin@example.com");
  });

  it("returns null or already-revoked results for missing and revoked devices", async () => {
    restoreDb = installDbCache({ station_devices: [] });
    assert.equal(await findStationDeviceForAuth(1, "demo"), null);
    assert.equal(await recordStationHeartbeat(1, 1), null);
    assert.equal(await revokeStationDevice(1, 1, "admin@example.com"), null);

    const revokedAt = new Date("2026-11-01T00:00:00Z");
    restoreDb();
    restoreDb = installDbCache({
      station_devices: [
        {
          id: 8,
          organizationId: 1,
          revokedAt,
          revokedByEmail: "owner@example.com",
        },
      ],
    });
    const again = await revokeStationDevice(8, 1, "admin@example.com");
    assert.equal(again?.alreadyRevoked, true);
    assert.equal(again?.revokedByEmail, "owner@example.com");
  });
});
