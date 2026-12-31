import "./helpers/set-auth-secret.ts";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { createMobileAccessToken } from "../../app/lib/mobile-bearer.ts";
import { POST as postIntercom } from "../../app/api/v1/intercom/mobile-token/route.ts";
import { POST as postScan } from "../../app/api/v1/tickets/scan/route.ts";
import { POST as postCheckIn } from "../../app/api/v1/shifts/check-in/route.ts";
import { GET as getRoster } from "../../app/api/v1/shifts/roster/route.ts";
import { GET as getAlerts, POST as postAlerts } from "../../app/api/v1/live-state/alerts/route.ts";
import { GET as getShifts } from "../../app/api/v1/shifts/route.ts";
import { GET as getGrants, POST as postGrant } from "../../app/api/shift-grants/route.ts";
import { POST as revokeGrant } from "../../app/api/shift-grants/[grantId]/revoke/route.ts";
import {
  eventDutyWindow,
  listRoleDutyEntries,
  personHasAnyDutyRole,
  personRoleList,
  resolveDutyAccess,
} from "../../app/lib/duty-access.ts";
import {
  parseShiftGrantCreatePayload,
  resolveGrantWindow,
} from "../../app/lib/shift-grant-admin.ts";
import {
  createShiftGrant,
  listOrgShiftGrants,
  revokeShiftGrant,
  ShiftError,
  ShiftNotFoundError,
} from "../../app/lib/db/shifts-repo.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";
import { sessionCookie, withRequestContext } from "./helpers/request-context.ts";
import { toIsoDate } from "../../app/lib/scenario-clock-helpers.ts";

const TEST_SECRET = "test-secret-key-at-least-32-chars-long!!";
const TENANT = "broadway-demo";
const TODAY = toIsoDate(new Date());

function bearer(email = "staff@example.com", role = "Admin") {
  return createMobileAccessToken(
    { email, name: "Caller", tenant: TENANT, role, productionId: null },
    { secret: TEST_SECRET }
  );
}

function headers(email?: string, role?: string) {
  return {
    authorization: `Bearer ${bearer(email, role)}`,
    host: `${TENANT}.localhost`,
    "content-type": "application/json",
  };
}

describe("duty access helper branches", () => {
  it("normalizes roles and event windows", () => {
    assert.equal(personRoleList(null), "");
    assert.equal(personRoleList([" Admin ", ""]), "Admin");
    assert.equal(personHasAnyDutyRole("Parent/Guardian", "Stage Manager", false), true);

    const overnight = eventDutyWindow({
      eventDate: "2026-12-19",
      startTime: "22:00",
      endTime: "21:00",
    });
    assert.ok(overnight.expiresAt.getTime() > overnight.startsAt.getTime());

    const invalid = eventDutyWindow({ eventDate: "not-a-date", startTime: "xx", endTime: "yy" });
    assert.ok(invalid.expiresAt.getTime() > invalid.startsAt.getTime());

    const withSeconds = eventDutyWindow({
      eventDate: "2026-12-19",
      startTime: "18:00:30",
      endTime: "22:00:00",
    });
    assert.equal(withSeconds.startsAt.toISOString(), "2026-12-19T18:00:30.000Z");
  });

  it("parses remaining admin payload branches", () => {
    assert.equal(
      parseShiftGrantCreatePayload({
        tenant: TENANT,
        personId: "5",
        eventId: "201",
        productionId: "301",
        role: "usher",
        startsAt: "2026-12-19T18:00:00.000Z",
        expiresAt: "2026-12-19T22:00:00.000Z",
      }).ok,
      true
    );
    assert.equal(
      parseShiftGrantCreatePayload({
        tenant: TENANT,
        personId: 5,
        eventId: 201,
        productionId: "nope",
        role: "usher",
      }).ok,
      false
    );
    assert.equal(
      parseShiftGrantCreatePayload({
        tenant: TENANT,
        personId: 5,
        eventId: 201,
        role: "usher",
        startsAt: "bad",
      }).ok,
      false
    );
    assert.equal(
      parseShiftGrantCreatePayload({
        tenant: TENANT,
        personId: 5,
        eventId: 201,
        role: "usher",
        expiresAt: "bad",
      }).ok,
      false
    );
    assert.equal(
      parseShiftGrantCreatePayload({
        tenant: TENANT,
        personId: 5,
        eventId: 201,
        role: "",
      }).ok,
      false
    );

    const custom = resolveGrantWindow(
      { eventDate: "2026-12-19", startTime: "18:00", endTime: "22:00" },
      new Date("2026-12-19T17:00:00.000Z"),
      new Date("2026-12-19T23:00:00.000Z")
    );
    assert.equal(custom.startsAt.toISOString(), "2026-12-19T17:00:00.000Z");
  });
});

describe("duty access repository and resolver coverage", () => {
  const original = {
    DATABASE_URL: process.env.DATABASE_URL,
    DATA_BACKEND: process.env.DATA_BACKEND,
  };
  let restoreDb: (() => void) | undefined;

  afterEach(() => {
    restoreDb?.();
    restoreDb = undefined;
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  const now = new Date();
  const grantRow = {
    id: 44,
    organizationId: 1,
    personId: 5,
    eventId: 201,
    productionId: 301,
    role: "usher",
    startsAt: now,
    expiresAt: new Date(now.getTime() + 3600000),
    acceptedAt: null,
    droppedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  function install(overrides: Record<string, unknown> = {}) {
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: TENANT, name: "Broadway Demo" }],
      people: [
        {
          id: 5,
          organizationId: 1,
          email: "staff@example.com",
          fullName: "Ada Admin",
          roles: ["Admin"],
        },
      ],
      user_identities: [],
      events: [
        {
          id: 201,
          organizationId: 1,
          productionId: 301,
          eventDate: TODAY,
          startTime: "18:00",
          endTime: "22:00",
          eventType: "Performance",
        },
      ],
      productions: [{ id: 301, organizationId: 1, title: "Show" }],
      shift_grants: [
        {
          shift: grantRow,
          event: {
            id: 201,
            organizationId: 1,
            eventDate: TODAY,
            startTime: "18:00",
            endTime: "22:00",
            eventType: "Performance",
          },
          production: { id: 301, organizationId: 1, title: "Show" },
        },
      ],
      show_team: [
        {
          roleName: "Stage Manager",
          personId: 5,
          organizationId: 1,
          productionId: 301,
        },
      ],
      staff_positions: [],
      ...overrides,
    });
  }

  it("covers grant create/list/revoke validation and show-team duty listing", async () => {
    install();
    await assert.rejects(
      () =>
        createShiftGrant(1, {
          personId: 5,
          eventId: 201,
          role: "  ",
          startsAt: now,
          expiresAt: new Date(now.getTime() + 1000),
        }),
      ShiftError
    );
    await assert.rejects(
      () =>
        createShiftGrant(1, {
          personId: 5,
          eventId: 201,
          role: "usher",
          startsAt: now,
          expiresAt: now,
        }),
      ShiftError
    );

    install({ people: [{ id: 9, organizationId: 1, roles: ["Admin"] }] });
    await assert.rejects(
      () =>
        createShiftGrant(1, {
          personId: 5,
          eventId: 201,
          role: "usher",
          startsAt: now,
          expiresAt: new Date(now.getTime() + 1000),
        }),
      ShiftError
    );

    install({ events: [{ id: 999, organizationId: 1, productionId: 301 }] });
    await assert.rejects(
      () =>
        createShiftGrant(1, {
          personId: 5,
          eventId: 201,
          role: "usher",
          startsAt: now,
          expiresAt: new Date(now.getTime() + 1000),
        }),
      ShiftError
    );

    install({ productions: [{ id: 999, organizationId: 1, title: "Other" }] });
    await assert.rejects(
      () =>
        createShiftGrant(1, {
          personId: 5,
          eventId: 201,
          productionId: 301,
          role: "usher",
          startsAt: now,
          expiresAt: new Date(now.getTime() + 1000),
        }),
      ShiftError
    );

    install();
    const listed = await listOrgShiftGrants(1, { eventId: 201, includeDropped: false });
    assert.equal(listed.length, 1);

    install({
      shift_grants: [
        {
          shift: { ...grantRow, organizationId: 99 },
          event: null,
          production: null,
        },
      ],
    });
    await assert.rejects(() => revokeShiftGrant(1, 44), ShiftNotFoundError);

    install({
      shift_grants: [
        {
          shift: { ...grantRow, droppedAt: now },
          event: null,
          production: null,
        },
      ],
    });
    const already = await revokeShiftGrant(1, 44);
    assert.ok(already.droppedAt);

    install({
      people: [
        {
          id: 5,
          organizationId: 1,
          email: "crew@example.com",
          roles: ["Parent/Guardian"],
        },
      ],
      shift_grants: [],
    });
    const access = await resolveDutyAccess({
      orgId: 1,
      person: { id: 5, roles: ["Parent/Guardian"] },
      eventId: 201,
      feature: "checkin",
    });
    assert.equal(access.ok, true);
    if (access.ok) assert.equal(access.source, "role");

    const duty = await listRoleDutyEntries({
      orgId: 1,
      person: { id: 5, roles: ["Parent/Guardian"] },
      existingGrants: [],
      now,
    });
    assert.equal(duty.length, 1);

    install({
      productions: [{ id: 301, organizationId: 99, title: "Other org" }],
    });
    const denied = await resolveDutyAccess({
      orgId: 1,
      person: { id: 5, roles: ["Admin"] },
      eventId: 201,
      feature: "scan",
    });
    assert.equal(denied.ok, false);

    const skipped = await listRoleDutyEntries({
      orgId: 1,
      person: { id: 5, roles: ["Admin"] },
      existingGrants: [
        {
          id: 1,
          organizationId: 1,
          personId: 5,
          eventId: 201,
          productionId: 301,
          productionTitle: "Show",
          eventDate: TODAY,
          startTime: "18:00",
          endTime: "22:00",
          eventType: "Performance",
          role: "usher",
          startsAt: now.toISOString(),
          expiresAt: now.toISOString(),
          acceptedAt: now.toISOString(),
          droppedAt: null,
          status: "active",
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        },
      ],
      now,
    });
    assert.deepEqual(skipped, []);
  });
});

describe("duty route error and remaining branches", () => {
  const original = {
    DATABASE_URL: process.env.DATABASE_URL,
    DATA_BACKEND: process.env.DATA_BACKEND,
    LIVEKIT_URL: process.env.LIVEKIT_URL,
    LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET,
  };
  let restoreDb: (() => void) | undefined;

  afterEach(() => {
    restoreDb?.();
    restoreDb = undefined;
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  function install(overrides: Record<string, unknown> = {}) {
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: TENANT, name: "Broadway Demo" }],
      people: [
        {
          id: 5,
          organizationId: 1,
          email: "staff@example.com",
          fullName: "Ada Admin",
          roles: ["Admin"],
        },
      ],
      user_identities: [],
      events: [
        {
          id: 201,
          organizationId: 1,
          productionId: 301,
          eventDate: TODAY,
          startTime: "18:00",
          endTime: "22:00",
          eventType: "Performance",
        },
      ],
      productions: [{ id: 301, organizationId: 1, title: "Show" }],
      shift_grants: [],
      show_team: [],
      attendance: [],
      check_in_audit_log: [],
      production_live_state: [],
      ...overrides,
    });
  }

  it("returns 404s, 400s, and intercom configuration errors", async () => {
    install({ organizations: [] });
    assert.equal(
      (
        await postScan(
          new NextRequest(`http://${TENANT}.localhost/api/v1/tickets/scan`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({ eventId: 201, qrCode: "ABC" }),
          })
        )
      ).status,
      404
    );

    install({ people: [] });
    assert.equal(
      (
        await getShifts(
          new NextRequest(`http://${TENANT}.localhost/api/v1/shifts`, {
            headers: headers(),
          })
        )
      ).status,
      404
    );

    install({ organizations: [] });
    assert.equal(
      (
        await getAlerts(
          new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts?eventId=201`, {
            headers: headers(),
          })
        )
      ).status,
      404
    );
    assert.equal(
      (
        await postAlerts(
          new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({ eventId: 201, alertId: "a1" }),
          })
        )
      ).status,
      404
    );

    install();
    assert.equal(
      (
        await postScan(
          new NextRequest(`http://${TENANT}.localhost/api/v1/tickets/scan`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({ eventId: 0 }),
          })
        )
      ).status,
      400
    );
    assert.equal(
      (
        await getRoster(
          new NextRequest(`http://${TENANT}.localhost/api/v1/shifts/roster`, {
            headers: headers(),
          })
        )
      ).status,
      400
    );
    assert.equal(
      (
        await getAlerts(
          new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts`, {
            headers: headers(),
          })
        )
      ).status,
      400
    );
    assert.equal(
      (
        await postCheckIn(
          new NextRequest(`http://${TENANT}.localhost/api/v1/shifts/check-in`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({}),
          })
        )
      ).status,
      400
    );
    assert.equal(
      (
        await postAlerts(
          new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({}),
          })
        )
      ).status,
      400
    );
    assert.equal(
      (
        await postIntercom(
          new NextRequest(`http://${TENANT}.localhost/api/v1/intercom/mobile-token`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({}),
          })
        )
      ).status,
      400
    );

    install({
      events: [
        {
          id: 201,
          organizationId: 1,
          productionId: null,
          eventDate: TODAY,
          startTime: "18:00",
          endTime: "22:00",
          eventType: "Performance",
        },
      ],
    });
    process.env.LIVEKIT_URL = "wss://livekit.example";
    process.env.LIVEKIT_API_KEY = "devkey";
    process.env.LIVEKIT_API_SECRET = "secretsecretsecretsecretsecret12";
    assert.equal(
      (
        await postIntercom(
          new NextRequest(`http://${TENANT}.localhost/api/v1/intercom/mobile-token`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({ eventId: 201 }),
          })
        )
      ).status,
      400
    );

    install();
    delete process.env.LIVEKIT_URL;
    delete process.env.LIVEKIT_API_KEY;
    delete process.env.LIVEKIT_API_SECRET;
    assert.equal(
      (
        await postIntercom(
          new NextRequest(`http://${TENANT}.localhost/api/v1/intercom/mobile-token`, {
            method: "POST",
            headers: headers(),
            body: JSON.stringify({ eventId: 201 }),
          })
        )
      ).status,
      503
    );
  });

  it("covers check-in undo, checkout, and alerts without a production", async () => {
    install({
      attendance: [
        {
          id: 3,
          organizationId: 1,
          eventId: 201,
          personId: 9,
          status: "checked_in",
          checkInTime: "2026-12-19T18:00:00.000Z",
          checkOutTime: null,
        },
      ],
      check_in_audit_log: [
        {
          id: 12,
          organizationId: 1,
          eventId: 201,
          subjectPersonId: 9,
          action: "check_in",
        },
      ],
    });

    const checkout = await postCheckIn(
      new NextRequest(`http://${TENANT}.localhost/api/v1/shifts/check-in`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ eventId: 201, subjectPersonId: 9, action: "check_out" }),
      })
    );
    assert.equal(checkout.status, 200);

    const undo = await postCheckIn(
      new NextRequest(`http://${TENANT}.localhost/api/v1/shifts/check-in`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          eventId: 201,
          subjectPersonId: 9,
          action: "undo",
          reversesAuditId: 12,
        }),
      })
    );
    assert.equal(undo.status, 200);

    install({ check_in_audit_log: [] });
    const missingUndo = await postCheckIn(
      new NextRequest(`http://${TENANT}.localhost/api/v1/shifts/check-in`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          eventId: 201,
          subjectPersonId: 9,
          action: "undo",
          reversesAuditId: 99,
        }),
      })
    );
    assert.equal(missingUndo.status, 404);

    install({
      check_in_audit_log: [
        { id: 13, organizationId: 1, eventId: 201, subjectPersonId: 9, action: "undo" },
      ],
    });
    const undoUndo = await postCheckIn(
      new NextRequest(`http://${TENANT}.localhost/api/v1/shifts/check-in`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          eventId: 201,
          subjectPersonId: 9,
          action: "undo",
          reversesAuditId: 13,
        }),
      })
    );
    assert.equal(undoUndo.status, 400);

    install({
      events: [
        {
          id: 201,
          organizationId: 1,
          productionId: null,
          eventDate: TODAY,
          startTime: "18:00",
          endTime: "22:00",
          eventType: "Meeting",
        },
      ],
    });
    const alerts = await getAlerts(
      new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts?eventId=201`, {
        headers: headers(),
      })
    );
    assert.equal(alerts.status, 200);
    assert.equal(
      (
        await getAlerts(
          new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts?eventId=abc`, {
            headers: headers(),
          })
        )
      ).status,
      400
    );
    const ack = await postAlerts(
      new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ eventId: 201, alertId: "a1" }),
      })
    );
    assert.equal(ack.status, 200);

    install({
      production_live_state: [
        {
          id: 4,
          organizationId: 1,
          productionId: 301,
          activeRunnerAlerts: [
            {
              id: "a1",
              actorName: "Ada",
              location: "Deck",
              createdAt: "2026-12-19T18:00:00.000Z",
              createdBy: "SM",
            },
          ],
        },
      ],
    });
    const listed = await getAlerts(
      new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts?eventId=201`, {
        headers: headers(),
      })
    );
    assert.equal(listed.status, 200);
    assert.equal((await listed.json()).alerts.length, 1);

    const acknowledged = await postAlerts(
      new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ eventId: 201, alertId: "a1" }),
      })
    );
    assert.equal(acknowledged.status, 200);
    assert.equal((await acknowledged.json()).alreadyAcknowledged, false);

    const again = await postAlerts(
      new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ eventId: 201, alertId: "missing" }),
      })
    );
    assert.equal(again.status, 200);
  });

  it("covers remaining admin route validation", async () => {
    const token = await sessionCookie({ email: "admin@example.com", role: "Admin" });
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: TENANT, name: "Broadway Demo" }],
      people: [
        {
          id: 5,
          organizationId: 1,
          email: "admin@example.com",
          fullName: "Ada Admin",
          roles: ["Admin"],
        },
      ],
      user_identities: [],
      events: [],
      productions: [],
      shift_grants: [],
    });

    const missingTenant = await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": token } },
      () => getGrants(new NextRequest("http://localhost:3001/api/shift-grants"))
    );
    assert.equal(missingTenant.status, 400);

    const badCreate = await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": token } },
      () =>
        postGrant(
          new NextRequest("http://localhost:3001/api/shift-grants", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ tenant: TENANT }),
          })
        )
    );
    assert.equal(badCreate.status, 400);

    const missingEvent = await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": token } },
      () =>
        postGrant(
          new NextRequest("http://localhost:3001/api/shift-grants", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              tenant: TENANT,
              personId: 5,
              eventId: 201,
              role: "usher",
            }),
          })
        )
    );
    assert.equal(missingEvent.status, 404);

    const badRevoke = await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": token } },
      () =>
        revokeGrant(
          new NextRequest("http://localhost:3001/api/shift-grants/nope/revoke", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ tenant: TENANT }),
          }),
          { params: Promise.resolve({ grantId: "nope" }) }
        )
    );
    assert.equal(badRevoke.status, 400);

    const missingRevokeTenant = await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": token } },
      () =>
        revokeGrant(
          new NextRequest("http://localhost:3001/api/shift-grants/44/revoke", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({}),
          }),
          { params: Promise.resolve({ grantId: "44" }) }
        )
    );
    assert.equal(missingRevokeTenant.status, 400);
  });
});
