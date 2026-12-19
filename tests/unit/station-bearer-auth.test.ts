import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createDisplayToken,
  createMobileAccessToken,
  createStationAccessToken,
  MobileAuthError,
  requireMobileBearer,
  STATION_TOKEN_TTL_SECONDS,
  verifyBearerToken,
} from "../../app/lib/mobile-bearer.ts";
import type { ActiveStationDeviceRecord } from "../../app/lib/db/station-devices-repo.ts";

describe("TASK-054 Station Bearer Auth & Revocation", () => {
  const originalSecret = process.env.NEXTAUTH_SECRET;
  process.env.NEXTAUTH_SECRET = "test-station-secret-key-32bytes!!";

  it("mints a valid station bearer token with default 30-day TTL and station claims", () => {
    const token = createStationAccessToken({
      tenant: "broadway-demo",
      stationDeviceId: 101,
      organizationId: 42,
      roomId: "stage-left",
      label: "Stage Left Kiosk",
      capabilities: ["kiosk", "intercom"],
    });

    const payload = verifyBearerToken(token);
    assert.ok(payload);
    assert.equal(payload.purpose, "station-access");
    assert.equal(payload.role, "Station");
    assert.equal(payload.scope, "station");
    assert.equal(payload.tenant, "broadway-demo");
    assert.equal(payload.stationDeviceId, 101);
    assert.equal(payload.organizationId, 42);
    assert.equal(payload.roomId, "stage-left");
    assert.deepEqual(payload.capabilities, ["kiosk", "intercom"]);
    assert.equal(payload.email, "station-101@broadway-demo");
    assert.equal(payload.name, "Stage Left Kiosk");
    assert.equal(payload.exp - payload.iat, STATION_TOKEN_TTL_SECONDS);
  });

  it("accepts an active station device with valid token and matching workspace", async () => {
    const token = createStationAccessToken({
      tenant: "broadway-demo",
      stationDeviceId: 101,
      organizationId: 42,
      roomId: "stage-left",
      label: "Stage Left Kiosk",
      capabilities: ["kiosk"],
    });

    const mockDevice: ActiveStationDeviceRecord = {
      id: 101,
      organizationId: 42,
      roomId: "stage-left",
      label: "Stage Left Kiosk",
      capabilities: ["kiosk"],
      revokedAt: null,
      revokedByEmail: null,
      tenantSlug: "broadway-demo",
    };

    const req = new Request("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    const principal = await requireMobileBearer(req, ["station"], {
      findStationDevice: async (id, tenant) => {
        if (id === 101 && tenant === "broadway-demo") {
          return mockDevice;
        }
        return null;
      },
    });

    assert.equal(principal.stationDeviceId, 101);
    assert.equal(principal.organizationId, 42);
    assert.equal(principal.roomId, "stage-left");
    assert.deepEqual(principal.capabilities, ["kiosk"]);
    assert.equal(principal.scope, "station");
    assert.equal(principal.purpose, "station-access");
  });

  it("rejects a revoked station device with 401 Unauthorized", async () => {
    const token = createStationAccessToken({
      tenant: "broadway-demo",
      stationDeviceId: 102,
    });

    const revokedDevice: ActiveStationDeviceRecord = {
      id: 102,
      organizationId: 42,
      roomId: "green-room",
      label: "Green Room Kiosk",
      capabilities: ["kiosk"],
      revokedAt: new Date(),
      revokedByEmail: "admin@broadway-demo.com",
      tenantSlug: "broadway-demo",
    };

    const req = new Request("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    await assert.rejects(
      () =>
        requireMobileBearer(req, ["station"], {
          findStationDevice: async () => revokedDevice,
        }),
      (err: unknown) => {
        assert.ok(err instanceof MobileAuthError);
        assert.equal(err.status, 401);
        assert.equal(err.message, "Station device credential has been revoked");
        return true;
      }
    );
  });

  it("rejects a station device not found in database with 401 Unauthorized", async () => {
    const token = createStationAccessToken({
      tenant: "broadway-demo",
      stationDeviceId: 999,
    });

    const req = new Request("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    await assert.rejects(
      () =>
        requireMobileBearer(req, ["station"], {
          findStationDevice: async () => null,
        }),
      (err: unknown) => {
        assert.ok(err instanceof MobileAuthError);
        assert.equal(err.status, 401);
        assert.equal(err.message, "Station device not found or inactive");
        return true;
      }
    );
  });

  it("fails closed with 500 when database lookup throws an error", async () => {
    const token = createStationAccessToken({
      tenant: "broadway-demo",
      stationDeviceId: 101,
    });

    const req = new Request("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    await assert.rejects(
      () =>
        requireMobileBearer(req, ["station"], {
          findStationDevice: async () => {
            throw new Error("DB connection failure");
          },
        }),
      (err: unknown) => {
        assert.ok(err instanceof MobileAuthError);
        assert.equal(err.status, 500);
        assert.equal(err.message, "Failed to verify station device status");
        return true;
      }
    );
  });

  it("rejects station token when host workspace does not match token tenant", async () => {
    const token = createStationAccessToken({
      tenant: "broadway-demo",
      stationDeviceId: 101,
    });

    const req = new Request("http://other-tenant.localhost/api/v1/stations/heartbeat", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    await assert.rejects(
      () => requireMobileBearer(req, ["station"]),
      (err: unknown) => {
        assert.ok(err instanceof MobileAuthError);
        assert.equal(err.status, 403);
        assert.equal(err.message, "Forbidden: token workspace does not match host workspace");
        return true;
      }
    );
  });

  it("rejects station token when endpoint does not permit station scope", async () => {
    const token = createStationAccessToken({
      tenant: "broadway-demo",
      stationDeviceId: 101,
    });

    const req = new Request("http://broadway-demo.localhost/api/v1/schedule", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    await assert.rejects(
      () => requireMobileBearer(req, ["parent", "actor", "staff"]),
      (err: unknown) => {
        assert.ok(err instanceof MobileAuthError);
        assert.equal(err.status, 403);
        assert.equal(err.message, "Forbidden: station token not permitted for this endpoint");
        return true;
      }
    );
  });

  it("rejects non-station tokens when station scope is required", async () => {
    const parentToken = createMobileAccessToken({
      email: "parent@example.com",
      tenant: "broadway-demo",
      scope: "parent",
    });

    const req = new Request("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      headers: {
        Authorization: `Bearer ${parentToken}`,
      },
    });

    await assert.rejects(
      () => requireMobileBearer(req, ["station"]),
      (err: unknown) => {
        assert.ok(err instanceof MobileAuthError);
        assert.equal(err.status, 403);
        assert.equal(err.message, "Forbidden: insufficient scope");
        return true;
      }
    );
  });

  it("preserves standard parent/actor/display token auth without performing station DB queries", async () => {
    const displayToken = createDisplayToken({
      tenant: "broadway-demo",
      productionId: 77,
    });

    const req = new Request("http://broadway-demo.localhost/api/v1/tv/green-room", {
      headers: {
        Authorization: `Bearer ${displayToken}`,
      },
    });

    let dbCalled = false;
    const principal = await requireMobileBearer(req, ["display", "staff"], {
      findStationDevice: async () => {
        dbCalled = true;
        return null;
      },
    });

    assert.equal(dbCalled, false, "Station DB lookup must not be called for non-station tokens");
    assert.equal(principal.role, "Display");
    assert.equal(principal.scope, "display");
    assert.equal(principal.productionId, 77);
  });
});
