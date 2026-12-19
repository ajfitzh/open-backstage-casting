import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import { POST as heartbeatRoute } from "../../app/api/v1/stations/heartbeat/route.ts";
import { POST as revokeRoute } from "../../app/api/v1/stations/[id]/revoke/route.ts";
import {
  createMobileAccessToken,
  createStationAccessToken,
  requireMobileBearer,
} from "../../app/lib/mobile-bearer.ts";
import type { ActiveStationDeviceRecord } from "../../app/lib/db/station-devices-repo.ts";

const TEST_SECRET = "test-station-lifecycle-secret-32b!!";
process.env.NEXTAUTH_SECRET = TEST_SECRET;

function makeStationBearer(
  stationDeviceId = 101,
  tenant = "broadway-demo",
  organizationId = 42
) {
  return createStationAccessToken(
    {
      stationDeviceId,
      organizationId,
      roomId: "stage-left",
      label: "Stage Left Kiosk",
      tenant,
      capabilities: ["checkin", "stage-clock"],
    },
    { secret: TEST_SECRET }
  );
}

function makeStaffBearer(
  tenant = "broadway-demo",
  email = "sarah@broadway-demo.com"
) {
  return createMobileAccessToken(
    {
      email,
      name: "Sarah Stage Manager",
      tenant,
      role: "Admin",
      productionId: null,
    },
    { secret: TEST_SECRET }
  );
}

const mockActiveStationDevice: ActiveStationDeviceRecord = {
  id: 101,
  organizationId: 42,
  roomId: "stage-left",
  label: "Stage Left Kiosk",
  capabilities: ["checkin", "stage-clock"],
  revokedAt: null,
  revokedByEmail: null,
  tenantSlug: "broadway-demo",
};

const defaultStationLookup = async (id: number, tenant: string) => {
  if (id === 101 && tenant === "broadway-demo") {
    return mockActiveStationDevice;
  }
  if (id === 999 && tenant === "broadway-demo") {
    return { ...mockActiveStationDevice, id: 999 };
  }
  return null;
};

describe("TASK-055 Station Heartbeat API Route", () => {
  it("rejects heartbeat request without bearer authorization header", async () => {
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      method: "POST",
    });

    const res = await heartbeatRoute(req);
    assert.equal(res.status, 401);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const data = await res.json();
    assert.match(data.error, /authorization header/i);
  });

  it("rejects heartbeat request with non-station bearer scope", async () => {
    const staffToken = makeStaffBearer();
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      method: "POST",
      headers: {
        authorization: `Bearer ${staffToken}`,
      },
    });

    const res = await heartbeatRoute(req);
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.match(data.error, /insufficient scope/i);
  });

  it("rejects heartbeat when host workspace does not match station token tenant", async () => {
    const token = makeStationBearer(101, "broadway-demo");
    const req = new NextRequest("http://other-tenant.localhost/api/v1/stations/heartbeat", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        host: "other-tenant.localhost",
      },
    });

    const res = await heartbeatRoute(req);
    assert.equal(res.status, 403);
    const data = await res.json();
    assert.match(data.error, /workspace/i);
  });

  it("rejects invalid JSON payload on heartbeat", async () => {
    const token = makeStationBearer();
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: "not-valid-json",
    });

    const res = await heartbeatRoute(req, {
      findStationDevice: defaultStationLookup,
    });
    assert.equal(res.status, 400);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const data = await res.json();
    assert.equal(data.error, "Invalid JSON payload");
  });

  it("rejects invalid enum status on heartbeat", async () => {
    const token = makeStationBearer();
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ status: "exploded" }),
    });

    const res = await heartbeatRoute(req, {
      findStationDevice: defaultStationLookup,
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error, "Invalid request payload");
    assert.ok(data.details.length > 0);
  });

  it("records heartbeat successfully and returns updated status and timestamp", async () => {
    const token = makeStationBearer(101, "broadway-demo", 42);
    const fixedNow = new Date("2026-12-19T11:56:35.000Z");

    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        status: "degraded",
        meta: { battery: 15 },
      }),
    });

    let recordedDeviceId: number | null = null;
    let recordedOrgId: number | null = null;
    let recordedStatus: string | null = null;

    const res = await heartbeatRoute(req, {
      findStationDevice: defaultStationLookup,
      recordStationHeartbeat: async (deviceId, orgId, input = {}) => {
        recordedDeviceId = deviceId;
        recordedOrgId = orgId;
        recordedStatus = input.status ?? null;
        return {
          ok: true,
          stationDeviceId: deviceId,
          lastHeartbeatAt: fixedNow,
          heartbeatStatus: input.status ?? "online",
        };
      },
    });

    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.station.id, 101);
    assert.equal(data.station.heartbeatStatus, "degraded");
    assert.equal(data.station.lastHeartbeatAt, fixedNow.toISOString());

    assert.equal(recordedDeviceId, 101);
    assert.equal(recordedOrgId, 42);
    assert.equal(recordedStatus, "degraded");
  });

  it("accepts empty heartbeat payload and defaults status to online", async () => {
    const token = makeStationBearer(101, "broadway-demo", 42);
    const fixedNow = new Date("2026-12-19T11:56:35.000Z");

    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    const res = await heartbeatRoute(req, {
      findStationDevice: defaultStationLookup,
      recordStationHeartbeat: async (deviceId, orgId, input = {}) => ({
        ok: true,
        stationDeviceId: deviceId,
        lastHeartbeatAt: fixedNow,
        heartbeatStatus: input.status ?? "online",
      }),
    });

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.station.heartbeatStatus, "online");
  });

  it("returns 404 if station device row is not found or inactive", async () => {
    const token = makeStationBearer(999, "broadway-demo", 42);

    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    const res = await heartbeatRoute(req, {
      findStationDevice: defaultStationLookup,
      recordStationHeartbeat: async () => null,
    });

    assert.equal(res.status, 404);
    const data = await res.json();
    assert.match(data.error, /not found/i);
  });
});

describe("TASK-055 Staff Revoke API Route", () => {
  it("rejects non-numeric or negative ID parameter", async () => {
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/invalid-id/revoke", {
      method: "POST",
    });

    const res = await revokeRoute(req, {
      params: Promise.resolve({ id: "invalid-id" }),
    });

    assert.equal(res.status, 400);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const data = await res.json();
    assert.equal(data.error, "Invalid station device ID");
  });

  it("rejects revoke request when no staff session cookie exists", async () => {
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/101/revoke", {
      method: "POST",
    });

    const res = await revokeRoute(
      req,
      { params: Promise.resolve({ id: "101" }) },
      { auth: async () => null }
    );

    assert.equal(res.status, 401);
    const data = await res.json();
    assert.match(data.error, /staff session required/i);
  });

  it("rejects revoke request when session user has non-staff role", async () => {
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/101/revoke", {
      method: "POST",
    });

    const res = await revokeRoute(
      req,
      { params: Promise.resolve({ id: "101" }) },
      {
        auth: async () => ({
          user: {
            id: "5",
            email: "student@broadway-demo.com",
            role: "Student",
            tenant: "broadway-demo",
          },
        }),
      }
    );

    assert.equal(res.status, 403);
    const data = await res.json();
    assert.match(data.error, /staff access required/i);
  });

  it("rejects revoke request when host workspace differs from session tenant", async () => {
    const req = new NextRequest("http://other-tenant.localhost/api/v1/stations/101/revoke", {
      method: "POST",
      headers: {
        host: "other-tenant.localhost",
      },
    });

    const res = await revokeRoute(
      req,
      { params: Promise.resolve({ id: "101" }) },
      {
        auth: async () => ({
          user: {
            id: "1",
            email: "admin@broadway-demo.com",
            role: "Admin",
            tenant: "broadway-demo",
          },
        }),
      }
    );

    assert.equal(res.status, 403);
    const data = await res.json();
    assert.match(data.error, /cross-tenant/i);
  });

  it("returns 404 when station device does not exist in target organization", async () => {
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/999/revoke", {
      method: "POST",
      headers: { host: "broadway-demo.localhost" },
    });

    const res = await revokeRoute(
      req,
      { params: Promise.resolve({ id: "999" }) },
      {
        auth: async () => ({
          user: {
            id: "1",
            email: "admin@broadway-demo.com",
            role: "Admin",
            tenant: "broadway-demo",
          },
        }),
        getOrganizationBySlug: async () => ({ id: 42, slug: "broadway-demo", name: "Broadway Demo" } as any),
        revokeStationDevice: async () => null,
      }
    );

    assert.equal(res.status, 404);
    const data = await res.json();
    assert.match(data.error, /not found/i);
  });

  it("successfully revokes an active station device with alreadyRevoked: false", async () => {
    const fixedNow = new Date("2026-12-19T11:56:35.000Z");
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/101/revoke", {
      method: "POST",
      headers: { host: "broadway-demo.localhost" },
    });

    let passedEmail: string | null = null;
    let passedDeviceId: number | null = null;

    const res = await revokeRoute(
      req,
      { params: Promise.resolve({ id: "101" }) },
      {
        auth: async () => ({
          user: {
            id: "1",
            email: "admin@broadway-demo.com",
            role: "Admin",
            tenant: "broadway-demo",
          },
        }),
        getOrganizationBySlug: async () => ({ id: 42, slug: "broadway-demo", name: "Broadway Demo" } as any),
        revokeStationDevice: async (id, orgId, email) => {
          passedDeviceId = id;
          passedEmail = email;
          return {
            ok: true,
            stationDeviceId: id,
            organizationId: orgId,
            revokedAt: fixedNow,
            revokedByEmail: email,
            alreadyRevoked: false,
          };
        },
      }
    );

    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store");
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.stationDeviceId, 101);
    assert.equal(data.organizationId, 42);
    assert.equal(data.revokedAt, fixedNow.toISOString());
    assert.equal(data.revokedByEmail, "admin@broadway-demo.com");
    assert.equal(data.alreadyRevoked, false);

    assert.equal(passedDeviceId, 101);
    assert.equal(passedEmail, "admin@broadway-demo.com");
  });

  it("handles repeat revocation idempotently and preserves original revokedAt", async () => {
    const originalRevokedAt = new Date("2026-12-19T08:00:00.000Z");
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/stations/101/revoke", {
      method: "POST",
      headers: { host: "broadway-demo.localhost" },
    });

    const res = await revokeRoute(
      req,
      { params: Promise.resolve({ id: "101" }) },
      {
        auth: async () => ({
          user: {
            id: "2",
            email: "sarah@broadway-demo.com",
            role: "Staff",
            tenant: "broadway-demo",
          },
        }),
        getOrganizationBySlug: async () => ({ id: 42, slug: "broadway-demo", name: "Broadway Demo" } as any),
        revokeStationDevice: async (id, orgId) => ({
          ok: true,
          stationDeviceId: id,
          organizationId: orgId,
          revokedAt: originalRevokedAt,
          revokedByEmail: "first-admin@broadway-demo.com",
          alreadyRevoked: true,
        }),
      }
    );

    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.alreadyRevoked, true);
    assert.equal(data.revokedAt, originalRevokedAt.toISOString());
    assert.equal(data.revokedByEmail, "first-admin@broadway-demo.com");
  });
});

describe("TASK-055 End-to-End Revocation and Heartbeat Denial", () => {
  it("denies subsequent heartbeat request once device is revoked", async () => {
    let isRevoked = false;
    const token = makeStationBearer(101, "broadway-demo", 42);

    const mockDevice: ActiveStationDeviceRecord = {
      id: 101,
      organizationId: 42,
      roomId: "stage-left",
      label: "Stage Left Kiosk",
      capabilities: ["checkin"],
      revokedAt: null,
      revokedByEmail: null,
      tenantSlug: "broadway-demo",
    };

    // 1. Initial heartbeat succeeds
    const req1 = new NextRequest("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    const principal1 = await requireMobileBearer(req1, ["station"], {
      findStationDevice: async () => (isRevoked ? { ...mockDevice, revokedAt: new Date() } : mockDevice),
    });
    assert.equal(principal1.stationDeviceId, 101);

    // 2. Staff revokes device
    isRevoked = true;

    // 3. Subsequent heartbeat fails closed with 401 Unauthorized
    const req2 = new NextRequest("http://broadway-demo.localhost/api/v1/stations/heartbeat", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    await assert.rejects(
      () =>
        requireMobileBearer(req2, ["station"], {
          findStationDevice: async () => ({ ...mockDevice, revokedAt: new Date() }),
        }),
      (err: any) => {
        assert.equal(err.status, 401);
        assert.match(err.message, /revoked/i);
        return true;
      }
    );
  });
});

describe("TASK-055 API Contract Fixture Integrity", () => {
  it("validates docs/api-contracts/v1-station-lifecycle.json structure", () => {
    const raw = readFileSync(
      new URL("../../docs/api-contracts/v1-station-lifecycle.json", import.meta.url),
      "utf8"
    );
    const contract = JSON.parse(raw);

    assert.ok(contract.heartbeat);
    assert.equal(contract.heartbeat.path, "/api/v1/stations/heartbeat");
    assert.equal(contract.heartbeat.method, "POST");
    assert.equal(contract.heartbeat.auth, "bearer");
    assert.deepEqual(contract.heartbeat.scopes, ["station"]);
    assert.equal(contract.heartbeat.response.ok, true);
    assert.equal(contract.heartbeat.denialRevokedResponse.status, 401);
    assert.equal(contract.heartbeat.denialScopeResponse.status, 403);

    assert.ok(contract.revoke);
    assert.equal(contract.revoke.path, "/api/v1/stations/{id}/revoke");
    assert.equal(contract.revoke.method, "POST");
    assert.equal(contract.revoke.auth, "cookie");
    assert.deepEqual(contract.revoke.roles, ["Admin", "Staff"]);
    assert.equal(contract.revoke.response.alreadyRevoked, false);
    assert.equal(contract.revoke.repeatRevokeResponse.alreadyRevoked, true);
    assert.equal(contract.revoke.denialUnauthorizedResponse.status, 401);
    assert.equal(contract.revoke.denialForbiddenResponse.status, 403);
    assert.equal(contract.revoke.notFoundResponse.status, 404);
  });
});
