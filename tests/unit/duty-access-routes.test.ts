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
import {
  featureAllowedByRole,
  listRoleDutyEntries,
  resolveDutyAccess,
} from "../../app/lib/duty-access.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";
import { toIsoDate } from "../../app/lib/scenario-clock-helpers.ts";

const TEST_SECRET = "test-secret-key-at-least-32-chars-long!!";
const TENANT = "broadway-demo";
const TODAY = toIsoDate(new Date());

function bearer(email: string, role: string, tenant = TENANT) {
  return createMobileAccessToken(
    { email, name: "Caller", tenant, role, productionId: null },
    { secret: TEST_SECRET }
  );
}

function orgRow(id = 1, slug = TENANT) {
  return { id, slug, name: "Broadway Demo", isHidden: false };
}

function personRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 5,
    organizationId: 1,
    email: "staff@example.com",
    secondaryEmail: null,
    fullName: "Staff Member",
    firstName: "Staff",
    lastName: "Member",
    roles: ["Admin"],
    passwordHash: "x",
    ...overrides,
  };
}

function eventRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 201,
    organizationId: 1,
    productionId: 301,
    eventDate: TODAY,
    startTime: "18:00",
    endTime: "22:00",
    eventType: "Performance",
    ...overrides,
  };
}

function productionRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 301,
    organizationId: 1,
    title: "She Stoops to Conquer",
    ...overrides,
  };
}

function joinedGrant(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    shift: {
      id: 101,
      organizationId: 1,
      personId: 5,
      eventId: 201,
      productionId: 301,
      role: "usher",
      startsAt: new Date(now - 60 * 60 * 1000),
      expiresAt: new Date(now + 60 * 60 * 1000),
      acceptedAt: new Date(now - 30 * 60 * 1000),
      droppedAt: null,
      createdAt: new Date(now - 2 * 60 * 60 * 1000),
      updatedAt: new Date(now - 30 * 60 * 1000),
      ...overrides,
    },
    event: eventRow(),
    production: productionRow(),
  };
}

describe("duty permission matrix helpers", () => {
  it("maps features onto existing intercom and check-in roles", () => {
    assert.equal(featureAllowedByRole("intercom", "Check In Team"), true);
    assert.equal(featureAllowedByRole("scan", "Check In Team"), true);
    assert.equal(featureAllowedByRole("checkin", "Director"), true);
    assert.equal(featureAllowedByRole("alerts", "Staff"), true);
    assert.equal(featureAllowedByRole("scan", "Parent/Guardian"), false);
    assert.equal(featureAllowedByRole("intercom", "Parent/Guardian"), false);
  });
});

describe("mobile duty routes allow/deny matrix", () => {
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

  function installDutyDb(input: {
    person?: Record<string, unknown>;
    events?: unknown[];
    productions?: unknown[];
    grants?: unknown[];
    showTeam?: unknown[];
    organizations?: unknown[];
  }) {
    restoreDb = installDbCache({
      organizations: input.organizations ?? [orgRow()],
      people: [input.person ?? personRow()],
      user_identities: [],
      events: input.events ?? [eventRow()],
      productions: input.productions ?? [productionRow()],
      shift_grants: input.grants ?? [],
      show_team: input.showTeam ?? [],
      staff_positions: [],
      attendance: [],
      check_in_audit_log: [{ id: 77 }],
      production_live_state: [],
    });
  }

  async function scan(email: string, role: string, eventId = 201, tenant = TENANT) {
    const req = new NextRequest(`http://${tenant}.localhost/api/v1/tickets/scan`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${bearer(email, role, tenant)}`,
        host: `${tenant}.localhost`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ eventId, qrCode: "ABC" }),
    });
    return postScan(req);
  }

  async function intercom(email: string, role: string, eventId = 201) {
    process.env.LIVEKIT_URL = "wss://livekit.example";
    process.env.LIVEKIT_API_KEY = "devkey";
    process.env.LIVEKIT_API_SECRET = "secretsecretsecretsecretsecret12";
    const req = new NextRequest(`http://${TENANT}.localhost/api/v1/intercom/mobile-token`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${bearer(email, role)}`,
        host: `${TENANT}.localhost`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ eventId, channel: "crew" }),
    });
    return postIntercom(req);
  }

  async function checkIn(email: string, role: string, eventId = 201) {
    const req = new NextRequest(`http://${TENANT}.localhost/api/v1/shifts/check-in`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${bearer(email, role)}`,
        host: `${TENANT}.localhost`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        eventId,
        subjectPersonId: 9,
        action: "check_in",
      }),
    });
    return postCheckIn(req);
  }

  async function roster(email: string, role: string, eventId = 201) {
    const req = new NextRequest(
      `http://${TENANT}.localhost/api/v1/shifts/roster?eventId=${eventId}`,
      {
        method: "GET",
        headers: {
          authorization: `Bearer ${bearer(email, role)}`,
          host: `${TENANT}.localhost`,
        },
      }
    );
    return getRoster(req);
  }

  async function alerts(email: string, role: string, eventId = 201) {
    const req = new NextRequest(
      `http://${TENANT}.localhost/api/v1/live-state/alerts?eventId=${eventId}`,
      {
        method: "GET",
        headers: {
          authorization: `Bearer ${bearer(email, role)}`,
          host: `${TENANT}.localhost`,
        },
      }
    );
    return getAlerts(req);
  }

  it("allows a staff role to scan, check in, use intercom, and read alerts without a grant", async () => {
    installDutyDb({ person: personRow({ roles: ["Admin"] }) });

    const scanRes = await scan("staff@example.com", "Admin");
    assert.equal(scanRes.status, 404);
    assert.equal((await scanRes.json()).eventId, 201);

    const checkRes = await checkIn("staff@example.com", "Admin");
    assert.equal(checkRes.status, 200);
    const checkBody = await checkRes.json();
    assert.equal(checkBody.eventId, 201);
    assert.equal(checkBody.action, "check_in");

    const rosterRes = await roster("staff@example.com", "Admin");
    assert.equal(rosterRes.status, 200);
    assert.equal((await rosterRes.json()).shiftGrantId, 0);

    const alertRes = await alerts("staff@example.com", "Admin");
    assert.equal(alertRes.status, 200);
    assert.equal((await alertRes.json()).productionId, 301);

    const intercomRes = await intercom("staff@example.com", "Admin");
    assert.equal(intercomRes.status, 200);
    const tokenBody = await intercomRes.json();
    assert.equal(tokenBody.productionId, 301);
    assert.equal(tokenBody.eventId, 201);
    assert.ok(tokenBody.token);
  });

  it("allows a volunteer with an accepted grant for the same event", async () => {
    installDutyDb({
      person: personRow({
        email: "volunteer@example.com",
        roles: ["Parent/Guardian"],
      }),
      grants: [joinedGrant()],
    });

    const scanRes = await scan("volunteer@example.com", "Parent/Guardian");
    assert.equal(scanRes.status, 404);

    const checkRes = await checkIn("volunteer@example.com", "Parent/Guardian");
    assert.equal(checkRes.status, 200);

    const rosterRes = await roster("volunteer@example.com", "Parent/Guardian");
    assert.equal(rosterRes.status, 200);
    assert.equal((await rosterRes.json()).shiftGrantId, 101);

    const intercomRes = await intercom("volunteer@example.com", "Parent/Guardian");
    assert.equal(intercomRes.status, 200);
  });

  it("denies a caller with no role and no grant", async () => {
    installDutyDb({
      person: personRow({
        email: "parent@example.com",
        roles: ["Parent/Guardian"],
      }),
    });

    for (const res of [
      await scan("parent@example.com", "Parent/Guardian"),
      await checkIn("parent@example.com", "Parent/Guardian"),
      await roster("parent@example.com", "Parent/Guardian"),
      await alerts("parent@example.com", "Parent/Guardian"),
      await intercom("parent@example.com", "Parent/Guardian"),
    ]) {
      assert.equal(res.status, 403);
      assert.equal((await res.json()).error, "No active accepted shift grant for this event.");
    }
  });

  it("denies access to an event that belongs to another tenant", async () => {
    installDutyDb({
      person: personRow({ roles: ["Admin"] }),
      events: [eventRow({ organizationId: 99 })],
      productions: [productionRow({ organizationId: 99 })],
    });

    const scanRes = await scan("staff@example.com", "Admin");
    assert.equal(scanRes.status, 403);

    const access = await resolveDutyAccess({
      orgId: 1,
      person: { id: 5, roles: ["Admin"] },
      eventId: 201,
      feature: "scan",
    });
    assert.equal(access.ok, false);
  });

  it("denies a volunteer whose grant is for a different event", async () => {
    installDutyDb({
      person: personRow({
        email: "volunteer@example.com",
        roles: ["Parent/Guardian"],
      }),
      events: [eventRow({ id: 202 })],
      grants: [joinedGrant({ eventId: 201 })],
    });

    const scanRes = await scan("volunteer@example.com", "Parent/Guardian", 202);
    assert.equal(scanRes.status, 403);

    const checkRes = await checkIn("volunteer@example.com", "Parent/Guardian", 202);
    assert.equal(checkRes.status, 403);
  });

  it("lists role-derived duty entries for today's events", async () => {
    installDutyDb({ person: personRow({ roles: ["Staff"] }) });
    const req = new NextRequest(`http://${TENANT}.localhost/api/v1/shifts`, {
      method: "GET",
      headers: {
        authorization: `Bearer ${bearer("staff@example.com", "Staff")}`,
        host: `${TENANT}.localhost`,
      },
    });
    const res = await getShifts(req);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.items.length, 1);
    assert.equal(body.items[0].eventId, 201);
    assert.equal(body.items[0].id, -201);
    assert.ok(body.items[0].acceptedAt);
  });

  it("does not invent duty entries for parents without a grant", async () => {
    installDutyDb({
      person: personRow({
        email: "parent@example.com",
        roles: ["Parent/Guardian"],
      }),
    });
    const items = await listRoleDutyEntries({
      orgId: 1,
      person: { id: 5, roles: ["Parent/Guardian"] },
      existingGrants: [],
    });
    assert.deepEqual(items, []);
  });

  it("acknowledges runner alerts for staff without a grant", async () => {
    installDutyDb({ person: personRow({ roles: ["Director"] }) });
    const req = new NextRequest(`http://${TENANT}.localhost/api/v1/live-state/alerts`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${bearer("staff@example.com", "Director")}`,
        host: `${TENANT}.localhost`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ eventId: 201, alertId: "alert-1" }),
    });
    const res = await postAlerts(req);
    assert.equal(res.status, 200);
  });
});
