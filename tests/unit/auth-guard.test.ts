import "./helpers/set-auth-secret.ts";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getAuthenticatedUser,
  requireAdminAccess,
  requireAuthenticatedUser,
  requirePermission,
  requireStaffAccess,
} from "../../app/lib/auth-guard.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";
import { sessionCookie, withRequestContext } from "./helpers/request-context.ts";

const SECRET = "test-secret-key-at-least-32-chars-long!!";

describe("auth guard runtime", () => {
  const original = {
    DATABASE_URL: process.env.DATABASE_URL,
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

  it("returns null or unauthorized when no session is present", async () => {
    await withRequestContext({ headers: { host: "localhost:3001" } }, async () => {
      assert.equal(await getAuthenticatedUser(), null);
      const required = await requireAuthenticatedUser();
      assert.equal(required.ok, false);
    });
  });

  it("allows tenant admins and denies missing permissions", async () => {
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      people: [
        {
          id: 9,
          organizationId: 1,
          email: "admin@example.com",
          roles: ["Admin"],
          fullName: "Admin User",
          firstName: "Admin",
          lastName: "User",
        },
      ],
    });
    const token = await sessionCookie({
      email: "admin@example.com",
      role: "Admin",
      name: "Admin User",
    });

    await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": token } },
      async () => {
        const user = await getAuthenticatedUser();
        assert.equal(user?.email, "admin@example.com");
        const allowed = await requirePermission("demo", "manage_casting");
        assert.equal(allowed.ok, true);
        const staff = await requireStaffAccess("demo");
        assert.equal(staff.ok, true);
        const admin = await requireAdminAccess("demo");
        assert.equal(admin.ok, true);
      }
    );

    restoreDb();
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      people: [
        {
          id: 11,
          organizationId: 1,
          email: "student@example.com",
          roles: ["Student"],
          fullName: "Student",
        },
      ],
    });
    const studentToken = await sessionCookie({
      email: "student@example.com",
      role: "Student",
    });
    await withRequestContext(
      {
        headers: { host: "localhost:3001" },
        cookies: { "authjs.session-token": studentToken },
      },
      async () => {
        const denied = await requirePermission("demo", "manage_casting", 4);
        assert.equal(denied.ok, false);
      }
    );
  });
});
