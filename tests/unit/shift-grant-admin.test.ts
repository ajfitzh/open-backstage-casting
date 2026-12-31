import "./helpers/set-auth-secret.ts";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET as getGrants, POST as postGrant } from "../../app/api/shift-grants/route.ts";
import { POST as revokeGrant } from "../../app/api/shift-grants/[grantId]/revoke/route.ts";
import {
  parseShiftGrantCreatePayload,
  resolveGrantWindow,
} from "../../app/lib/shift-grant-admin.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";
import { sessionCookie, withRequestContext } from "./helpers/request-context.ts";

const TENANT = "broadway-demo";

describe("shift grant admin payload helpers", () => {
  it("parses create payloads and defaults the event window", () => {
    const parsed = parseShiftGrantCreatePayload({
      tenant: "Broadway-Demo",
      personId: 5,
      eventId: 201,
      role: "usher",
    });
    assert.equal(parsed.ok, true);
    if (parsed.ok) {
      assert.equal(parsed.data.tenant, "broadway-demo");
      assert.equal(parsed.data.startsAt, null);
    }

    assert.equal(parseShiftGrantCreatePayload(null).ok, false);
    assert.equal(parseShiftGrantCreatePayload({ tenant: "x" }).ok, false);

    const window = resolveGrantWindow(
      { eventDate: "2026-12-19", startTime: "18:00", endTime: "22:00" },
      null,
      null
    );
    assert.equal(window.startsAt.toISOString(), "2026-12-19T18:00:00.000Z");
    assert.equal(window.expiresAt.toISOString(), "2026-12-19T22:00:00.000Z");
  });
});

describe("shift grant admin routes", () => {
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

  function installAdminDb(roles: string[]) {
    const now = new Date();
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: TENANT, name: "Broadway Demo" }],
      people: [
        {
          id: 5,
          organizationId: 1,
          email: "admin@example.com",
          fullName: "Ada Admin",
          firstName: "Ada",
          lastName: "Admin",
          roles,
        },
      ],
      user_identities: [],
      events: [
        {
          id: 201,
          organizationId: 1,
          productionId: 301,
          eventDate: "2026-12-19",
          startTime: "18:00",
          endTime: "22:00",
          eventType: "Performance",
        },
      ],
      productions: [{ id: 301, organizationId: 1, title: "She Stoops to Conquer" }],
      shift_grants: [
        {
          shift: {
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
          },
          event: {
            id: 201,
            organizationId: 1,
            eventDate: "2026-12-19",
            startTime: "18:00",
            endTime: "22:00",
            eventType: "Performance",
          },
          production: { id: 301, organizationId: 1, title: "She Stoops to Conquer" },
        },
      ],
      audit_logs: [{ id: 1 }],
    });
  }

  async function authed(
    roles: string[],
    fn: () => Promise<Response>
  ): Promise<Response> {
    installAdminDb(roles);
    const token = await sessionCookie({
      email: "admin@example.com",
      role: roles[0] || "Guest",
    });
    return withRequestContext(
      {
        headers: { host: "localhost:3001" },
        cookies: { "authjs.session-token": token },
      },
      fn
    );
  }

  it("rejects unauthenticated grant listing", async () => {
    const req = new NextRequest(`http://localhost:3001/api/shift-grants?tenant=${TENANT}`);
    const res = await withRequestContext({ headers: { host: "localhost:3001" } }, () =>
      getGrants(req)
    );
    assert.equal(res.status, 401);
  });

  it("lets an admin list, create, and revoke grants", async () => {
    const listed = await authed(["Admin"], () =>
      getGrants(new NextRequest(`http://localhost:3001/api/shift-grants?tenant=${TENANT}`))
    );
    assert.equal(listed.status, 200);
    const listBody = await listed.json();
    assert.equal(listBody.items.length, 1);

    const created = await authed(["Admin"], () =>
      postGrant(
        new NextRequest("http://localhost:3001/api/shift-grants", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            tenant: TENANT,
            personId: 5,
            eventId: 201,
            role: "runner",
          }),
        })
      )
    );
    assert.equal(created.status, 201);

    const revoked = await authed(["Director"], () =>
      revokeGrant(
        new NextRequest("http://localhost:3001/api/shift-grants/44/revoke", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tenant: TENANT }),
        }),
        { params: Promise.resolve({ grantId: "44" }) }
      )
    );
    assert.equal(revoked.status, 200);
  });

  it("denies staff who are not admins or directors", async () => {
    const listed = await authed(["Staff"], () =>
      getGrants(new NextRequest(`http://localhost:3001/api/shift-grants?tenant=${TENANT}`))
    );
    assert.equal(listed.status, 403);
  });
});
