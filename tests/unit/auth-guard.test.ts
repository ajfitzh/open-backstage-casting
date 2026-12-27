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

  it("denies anonymous callers on requirePermission, requireStaffAccess, and requireAdminAccess", async () => {
    await withRequestContext({ headers: { host: "localhost:3001" } }, async () => {
      const perm = await requirePermission("demo", "view_financials");
      assert.deepEqual(perm, { ok: false, error: "Unauthorized: please sign in." });
      const staff = await requireStaffAccess("demo");
      assert.deepEqual(staff, { ok: false, error: "Unauthorized: please sign in." });
      const admin = await requireAdminAccess("demo");
      assert.deepEqual(admin, { ok: false, error: "Unauthorized: please sign in." });
    });
  });

  it("grants production-scoped permission via show_team lookup and enforces tenant/role isolation matrix", async () => {
    // 1. Parent granted manage_casting on production 4 via show_team roleName=Director
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      people: [
        {
          id: 21,
          baserowId: 210,
          organizationId: 1,
          email: "parent-dir@qa.test",
          roles: ["Parent/Guardian"],
          fullName: "Parent Director",
        },
      ],
      productions: [{ id: 4, baserowId: 40, organizationId: 1, title: "Show" }],
      show_team: [{ id: 1, organizationId: 1, personId: 21, productionId: 4, roleName: "Director" }],
    });
    const parentDirToken = await sessionCookie({
      email: "parent-dir@qa.test",
      role: "Parent/Guardian",
    });
    await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": parentDirToken } },
      async () => {
        const allowed = await requirePermission("demo", "manage_casting", 4);
        assert.equal(allowed.ok, true);
        const deniedNoProd = await requirePermission("demo", "manage_casting");
        assert.equal(deniedNoProd.ok, false);
        const deniedStaff = await requireStaffAccess("demo");
        assert.equal(deniedStaff.ok, false);
        const deniedAdmin = await requireAdminAccess("demo");
        assert.equal(deniedAdmin.ok, false);
      }
    );
    restoreDb();

    // 2. checkin@qa.test (Check In Team): allowed view_checkin, denied financials & admin
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "qa", name: "QA" }],
      people: [
        {
          id: 31,
          organizationId: 1,
          email: "checkin@qa.test",
          roles: ["Check In Team"],
          fullName: "Checkin Volunteer",
        },
      ],
    });
    const checkinToken = await sessionCookie({
      email: "checkin@qa.test",
      role: "Check In Team",
    });
    await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": checkinToken } },
      async () => {
        assert.equal((await requirePermission("qa", "view_checkin")).ok, true);
        assert.equal((await requirePermission("qa", "view_financials")).ok, false);
        assert.equal((await requireAdminAccess("qa")).ok, false);
      }
    );
    restoreDb();

    // 3. Tenant A admin session hitting Tenant B (no profile in Tenant B) -> denied
    restoreDb = installDbCache({
      organizations: [{ id: 2, slug: "tenant-b", name: "Tenant B" }],
      people: [],
    });
    const tenantAAdminToken = await sessionCookie({
      email: "admin-a@qa.test",
      role: "Admin",
    });
    await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": tenantAAdminToken } },
      async () => {
        assert.equal((await requireAdminAccess("tenant-b")).ok, false);
        assert.equal((await requireStaffAccess("tenant-b")).ok, false);
        assert.equal((await requirePermission("tenant-b", "manage_casting")).ok, false);
      }
    );

    // 4. Platform SuperAdmin hitting Tenant B (no profile in Tenant B) -> allowed
    const superAdminToken = await sessionCookie({
      email: "super@qa.test",
      role: "SuperAdmin",
    });
    await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": superAdminToken } },
      async () => {
        const perm = await requirePermission("tenant-b", "view_financials");
        assert.equal(perm.ok, true);
        if (perm.ok) assert.equal(perm.user.role, "SuperAdmin");
        assert.equal((await requireStaffAccess("tenant-b")).ok, true);
        assert.equal((await requireAdminAccess("tenant-b")).ok, true);
      }
    );
  });
});
