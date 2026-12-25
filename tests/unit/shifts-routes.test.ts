import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NextRequest } from "next/server";
import {
  createDisplayToken,
  createMobileAccessToken,
  createStationAccessToken,
} from "../../app/lib/mobile-bearer.ts";
import { GET as getShiftsRoute } from "../../app/api/v1/shifts/route.ts";
import { POST as acceptShiftRoute } from "../../app/api/v1/shifts/[grantId]/accept/route.ts";
import { POST as dropShiftRoute } from "../../app/api/v1/shifts/[grantId]/drop/route.ts";
import {
  computeShiftStatus,
  listPersonShiftGrants,
  resolveActiveShiftGrants,
  acceptShiftGrant,
  dropShiftGrant,
  ShiftNotFoundError,
  ShiftExpiredError,
  ShiftDroppedError,
} from "../../app/lib/db/shifts-repo.ts";
import type { OpenBackstageDb } from "../../db/index.ts";

const TEST_SECRET = "test-secret-key-at-least-32-chars-long!!";
process.env.NEXTAUTH_SECRET = TEST_SECRET;

function makeBearer(
  scope: "staff" | "actor" | "parent",
  tenant = "broadway-demo",
  email = "runner@example.com"
) {
  const role = scope === "staff" ? "Admin" : scope === "actor" ? "Student" : "Parent/Guardian";
  return createMobileAccessToken(
    {
      email,
      name: "Alex Runner",
      tenant,
      role,
      productionId: null,
    },
    { secret: TEST_SECRET }
  );
}

interface MockShiftRecord {
  id: number;
  organizationId: number;
  personId: number;
  eventId: number | null;
  productionId: number | null;
  role: string;
  startsAt: Date;
  expiresAt: Date;
  acceptedAt: Date | null;
  droppedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function createMockDatabase(initialGrants: MockShiftRecord[] = []) {
  const shifts = initialGrants.map((g) => ({ ...g }));

  const mockDb = {
    select: () => ({
      from: () => ({
        leftJoin: () => ({
          leftJoin: () => ({
            where: () => {
              const execute = () => {
                return shifts.map((shift) => ({
                  shift: { ...shift },
                  event: shift.eventId
                    ? {
                        id: shift.eventId,
                        organizationId: shift.organizationId,
                        eventDate: "2026-12-19",
                        startTime: "18:00",
                        endTime: "22:00",
                        eventType: "Performance",
                      }
                    : null,
                  production: shift.productionId
                    ? {
                        id: shift.productionId,
                        organizationId: shift.organizationId,
                        title: "She Stoops to Conquer",
                      }
                    : null,
                }));
              };

              return {
                orderBy: () => Promise.resolve(execute()),
                limit: () => Promise.resolve(execute()),
                then: (onfulfilled: (value: unknown) => unknown) =>
                  Promise.resolve(execute()).then(onfulfilled),
              };
            },
          }),
        }),
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => ({
        where: () => ({
          returning: () => {
            if (shifts.length > 0) {
              Object.assign(shifts[0], values);
              return Promise.resolve([{ ...shifts[0] }]);
            }
            return Promise.resolve([]);
          },
        }),
      }),
    }),
  } as unknown as OpenBackstageDb;

  return { mockDb, shifts };
}

describe("TASK-057 API Routes auth & validation", () => {
  it("rejects GET /api/v1/shifts without authorization header", async () => {
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/shifts", {
      method: "GET",
    });
    const res = await getShiftsRoute(req);
    assert.equal(res.status, 401);
  });

  it("rejects GET /api/v1/shifts with wrong token scope (e.g. station)", async () => {
    const token = createStationAccessToken(
      {
        tenant: "broadway-demo",
        stationDeviceId: 1,
        organizationId: 1,
        roomId: "backstage",
        label: "Station",
      },
      { secret: TEST_SECRET }
    );

    const req = new NextRequest("http://broadway-demo.localhost/api/v1/shifts", {
      method: "GET",
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    const res = await getShiftsRoute(req);
    assert.equal(res.status, 403);
  });

  it("rejects GET /api/v1/shifts when host tenant does not match bearer tenant", async () => {
    const token = makeBearer("staff", "other-tenant");
    const req = new NextRequest("http://broadway-demo.localhost/api/v1/shifts", {
      method: "GET",
      headers: {
        authorization: `Bearer ${token}`,
        host: "broadway-demo.localhost",
      },
    });
    const res = await getShiftsRoute(req);
    assert.equal(res.status, 403);
  });

  it("validates invalid grantId on POST /api/v1/shifts/[grantId]/accept", async () => {
    const token = makeBearer("staff", "broadway-demo");
    const req = new NextRequest(
      "http://broadway-demo.localhost/api/v1/shifts/not-a-number/accept",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
        },
      }
    );
    const res = await acceptShiftRoute(req, {
      params: Promise.resolve({ grantId: "not-a-number" }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error, "Invalid grantId parameter");
  });

  it("validates invalid grantId on POST /api/v1/shifts/[grantId]/drop", async () => {
    const token = makeBearer("staff", "broadway-demo");
    const req = new NextRequest(
      "http://broadway-demo.localhost/api/v1/shifts/-5/drop",
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
        },
      }
    );
    const res = await dropShiftRoute(req, {
      params: Promise.resolve({ grantId: "-5" }),
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.error, "Invalid grantId parameter");
  });
});

describe("TASK-057 computeShiftStatus pure logic", () => {
  const fixedNow = new Date("2026-12-19T18:00:00.000Z");

  it("marks dropped grant as dropped regardless of time window", () => {
    const status = computeShiftStatus(
      {
        startsAt: new Date("2026-12-19T17:00:00.000Z"),
        expiresAt: new Date("2026-12-19T21:00:00.000Z"),
        droppedAt: new Date("2026-12-19T17:30:00.000Z"),
      },
      fixedNow
    );
    assert.equal(status, "dropped");
  });

  it("marks active when now is within startsAt and expiresAt", () => {
    const status = computeShiftStatus(
      {
        startsAt: new Date("2026-12-19T17:00:00.000Z"),
        expiresAt: new Date("2026-12-19T21:00:00.000Z"),
        droppedAt: null,
      },
      fixedNow
    );
    assert.equal(status, "active");
  });

  it("marks upcoming when startsAt is in the future", () => {
    const status = computeShiftStatus(
      {
        startsAt: new Date("2026-12-19T19:00:00.000Z"),
        expiresAt: new Date("2026-12-19T22:00:00.000Z"),
        droppedAt: null,
      },
      fixedNow
    );
    assert.equal(status, "upcoming");
  });

  it("marks expired when expiresAt is in the past", () => {
    const status = computeShiftStatus(
      {
        startsAt: new Date("2026-12-19T12:00:00.000Z"),
        expiresAt: new Date("2026-12-19T16:00:00.000Z"),
        droppedAt: null,
      },
      fixedNow
    );
    assert.equal(status, "expired");
  });
});

describe("TASK-057 acceptShiftGrant & dropShiftGrant transitions", () => {
  const fixedNow = new Date("2026-12-19T18:00:00.000Z");

  it("successfully accepts an unaccepted, active shift grant", async () => {
    const { mockDb } = createMockDatabase([
      {
        id: 101,
        organizationId: 1,
        personId: 5,
        eventId: 201,
        productionId: 301,
        role: "usher",
        startsAt: new Date("2026-12-19T17:00:00.000Z"),
        expiresAt: new Date("2026-12-19T21:00:00.000Z"),
        acceptedAt: null,
        droppedAt: null,
        createdAt: new Date("2026-12-15T10:00:00.000Z"),
        updatedAt: new Date("2026-12-15T10:00:00.000Z"),
      },
    ]);

    const result = await acceptShiftGrant(1, 5, 101, { db: mockDb, now: fixedNow });
    assert.equal(result.id, 101);
    assert.equal(result.acceptedAt, fixedNow.toISOString());
    assert.equal(result.status, "active");
    assert.equal(result.productionTitle, "She Stoops to Conquer");
  });

  it("is idempotent when accepting an already accepted grant", async () => {
    const originalAcceptedAt = new Date("2026-12-18T10:00:00.000Z");
    const { mockDb } = createMockDatabase([
      {
        id: 102,
        organizationId: 1,
        personId: 5,
        eventId: 201,
        productionId: 301,
        role: "runner",
        startsAt: new Date("2026-12-19T17:00:00.000Z"),
        expiresAt: new Date("2026-12-19T21:00:00.000Z"),
        acceptedAt: originalAcceptedAt,
        droppedAt: null,
        createdAt: new Date("2026-12-15T10:00:00.000Z"),
        updatedAt: originalAcceptedAt,
      },
    ]);

    const result = await acceptShiftGrant(1, 5, 102, { db: mockDb, now: fixedNow });
    assert.equal(result.acceptedAt, originalAcceptedAt.toISOString());
  });

  it("rejects acceptance of an expired shift grant", async () => {
    const { mockDb } = createMockDatabase([
      {
        id: 103,
        organizationId: 1,
        personId: 5,
        eventId: 201,
        productionId: 301,
        role: "usher",
        startsAt: new Date("2026-12-19T12:00:00.000Z"),
        expiresAt: new Date("2026-12-19T16:00:00.000Z"),
        acceptedAt: null,
        droppedAt: null,
        createdAt: new Date("2026-12-15T10:00:00.000Z"),
        updatedAt: new Date("2026-12-15T10:00:00.000Z"),
      },
    ]);

    await assert.rejects(
      () => acceptShiftGrant(1, 5, 103, { db: mockDb, now: fixedNow }),
      ShiftExpiredError
    );
  });

  it("rejects acceptance of a dropped shift grant", async () => {
    const { mockDb } = createMockDatabase([
      {
        id: 104,
        organizationId: 1,
        personId: 5,
        eventId: 201,
        productionId: 301,
        role: "runner",
        startsAt: new Date("2026-12-19T17:00:00.000Z"),
        expiresAt: new Date("2026-12-19T21:00:00.000Z"),
        acceptedAt: null,
        droppedAt: new Date("2026-12-19T17:30:00.000Z"),
        createdAt: new Date("2026-12-15T10:00:00.000Z"),
        updatedAt: new Date("2026-12-15T10:00:00.000Z"),
      },
    ]);

    await assert.rejects(
      () => acceptShiftGrant(1, 5, 104, { db: mockDb, now: fixedNow }),
      ShiftDroppedError
    );
  });

  it("denies access and throws ShiftNotFoundError if caller does not own the grant", async () => {
    const { mockDb } = createMockDatabase([
      {
        id: 105,
        organizationId: 1,
        personId: 999, // Different person
        eventId: 201,
        productionId: 301,
        role: "runner",
        startsAt: new Date("2026-12-19T17:00:00.000Z"),
        expiresAt: new Date("2026-12-19T21:00:00.000Z"),
        acceptedAt: null,
        droppedAt: null,
        createdAt: new Date("2026-12-15T10:00:00.000Z"),
        updatedAt: new Date("2026-12-15T10:00:00.000Z"),
      },
    ]);

    await assert.rejects(
      () => acceptShiftGrant(1, 5, 105, { db: mockDb, now: fixedNow }),
      ShiftNotFoundError
    );
    await assert.rejects(
      () => dropShiftGrant(1, 5, 105, { db: mockDb, now: fixedNow }),
      ShiftNotFoundError
    );
  });

  it("successfully drops an active shift grant", async () => {
    const { mockDb } = createMockDatabase([
      {
        id: 106,
        organizationId: 1,
        personId: 5,
        eventId: 201,
        productionId: 301,
        role: "usher",
        startsAt: new Date("2026-12-19T17:00:00.000Z"),
        expiresAt: new Date("2026-12-19T21:00:00.000Z"),
        acceptedAt: new Date("2026-12-19T12:00:00.000Z"),
        droppedAt: null,
        createdAt: new Date("2026-12-15T10:00:00.000Z"),
        updatedAt: new Date("2026-12-15T10:00:00.000Z"),
      },
    ]);

    const result = await dropShiftGrant(1, 5, 106, { db: mockDb, now: fixedNow });
    assert.equal(result.id, 106);
    assert.equal(result.droppedAt, fixedNow.toISOString());
    assert.equal(result.status, "dropped");
  });

  it("is idempotent when dropping an already dropped grant", async () => {
    const originalDroppedAt = new Date("2026-12-19T16:00:00.000Z");
    const { mockDb } = createMockDatabase([
      {
        id: 107,
        organizationId: 1,
        personId: 5,
        eventId: 201,
        productionId: 301,
        role: "usher",
        startsAt: new Date("2026-12-19T17:00:00.000Z"),
        expiresAt: new Date("2026-12-19T21:00:00.000Z"),
        acceptedAt: null,
        droppedAt: originalDroppedAt,
        createdAt: new Date("2026-12-15T10:00:00.000Z"),
        updatedAt: originalDroppedAt,
      },
    ]);

    const result = await dropShiftGrant(1, 5, 107, { db: mockDb, now: fixedNow });
    assert.equal(result.droppedAt, originalDroppedAt.toISOString());
  });

  it("lists and resolves grants through the scenario clock when now is omitted", async () => {
    const { mockDb } = createMockDatabase([
      {
        id: 108,
        organizationId: 1,
        personId: 5,
        eventId: 201,
        productionId: 301,
        role: "usher",
        startsAt: new Date("2020-01-01T00:00:00.000Z"),
        expiresAt: new Date("2099-01-01T00:00:00.000Z"),
        acceptedAt: new Date("2020-01-01T00:00:00.000Z"),
        droppedAt: null,
        createdAt: new Date("2020-01-01T00:00:00.000Z"),
        updatedAt: new Date("2020-01-01T00:00:00.000Z"),
      },
    ]);

    const listed = await listPersonShiftGrants(1, 5, { db: mockDb, includeDropped: false });
    assert.equal(listed.length, 1);
    const active = await resolveActiveShiftGrants(1, 5, { db: mockDb, eventId: 201 });
    assert.equal(active[0]?.status, "active");

    const accepted = await acceptShiftGrant(1, 5, 108, { db: mockDb });
    assert.equal(accepted.id, 108);
    const dropped = await dropShiftGrant(1, 5, 108, { db: mockDb });
    assert.equal(dropped.status, "dropped");
  });
});

describe("TASK-057 API contract fixture integrity", () => {
  it("validates docs/api-contracts/v1-shifts.json against expected contract shape", () => {
    const contract = JSON.parse(
      readFileSync(new URL("../../docs/api-contracts/v1-shifts.json", import.meta.url), "utf8")
    );

    assert.equal(contract.path, "/api/v1/shifts");
    assert.equal(contract.method, "GET");
    assert.equal(contract.auth, "bearer");
    assert.deepEqual(contract.scopes, ["parent", "actor", "staff"]);
    assert.equal(contract.acceptEndpoint.path, "/api/v1/shifts/{grantId}/accept");
    assert.equal(contract.acceptEndpoint.method, "POST");
    assert.equal(contract.dropEndpoint.path, "/api/v1/shifts/{grantId}/drop");
    assert.equal(contract.dropEndpoint.method, "POST");
    assert.ok(contract.response.items.length >= 1);
    assert.ok(contract.acceptResponse.ok);
    assert.ok(contract.dropResponse.ok);
  });
});
