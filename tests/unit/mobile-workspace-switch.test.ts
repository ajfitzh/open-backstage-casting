import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import {
  createDisplayToken,
  createMobileAccessToken,
  createMobileRefreshToken,
  verifyBearerToken,
} from "../../app/lib/mobile-bearer.ts";
import {
  handleSwitchWorkspaceExchange,
  isReservedWorkspaceTenant,
  listAuthorizedWorkspaces,
  sanitizeWorkspaceTenant,
  switchMobileWorkspace,
  type MobileWorkspaceDirectory,
  type MobileWorkspaceMember,
} from "../../app/lib/mobile-workspace.ts";
import { computeCredentialFingerprint } from "../../app/lib/workspace-handoff.ts";
import { GET as listWorkspacesRoute } from "../../app/api/v1/auth/workspaces/route.ts";
import { POST as exchangeRoute } from "../../app/api/v1/auth/exchange/route.ts";

const TEST_SECRET = "test-secret-key-at-least-32-chars-long!!";

type DirectoryOrg = {
  slug: string;
  name: string;
  hidden?: boolean;
  members: Record<string, MobileWorkspaceMember>;
};

function directoryFor(orgs: DirectoryOrg[]): MobileWorkspaceDirectory {
  return {
    async findWorkspacesForEmail(email: string) {
      const clean = email.trim().toLowerCase();
      const matched = orgs
        .filter((org) => Boolean(org.members[clean]))
        .map((org) => ({
          slug: org.slug,
          name: org.name,
          role: org.members[clean]?.role || "Member",
          userName: org.members[clean]?.name || clean,
        }));
      const otherTenants = orgs
        .filter((org) => !org.hidden && !org.members[clean])
        .map((org) => ({
          slug: org.slug,
          name: org.name,
          peopleTableId: null,
        }));
      return { matched, otherTenants };
    },
    async findUserByEmail(tenant: string, email: string) {
      const org = orgs.find((item) => item.slug === tenant.trim().toLowerCase());
      if (!org) return null;
      return org.members[email.trim().toLowerCase()] ?? null;
    },
  };
}

const ownerEmail = "owner@example.com";
const cytfredAdmin: MobileWorkspaceMember = {
  email: ownerEmail,
  name: "Fred Owner",
  role: "Admin",
  appPassword: "cytfred-hash",
};
const qaParent: MobileWorkspaceMember = {
  email: ownerEmail,
  name: "Fred Owner",
  role: "Parent/Guardian",
  appPassword: "qa-hash",
};
const hiddenStaff: MobileWorkspaceMember = {
  email: ownerEmail,
  name: "Fred Owner",
  role: "Staff",
  appPassword: "hidden-hash",
};

const twoOrgDirectory = directoryFor([
  {
    slug: "cytfred",
    name: "CYT Fredericksburg",
    members: { [ownerEmail]: cytfredAdmin },
  },
  {
    slug: "qa",
    name: "QA & Demo Theater",
    members: { [ownerEmail]: qaParent },
  },
  {
    slug: "secret-studio",
    name: "Secret Studio",
    hidden: true,
    members: { [ownerEmail]: hiddenStaff },
  },
  {
    slug: "hidden-other",
    name: "Hidden Other",
    hidden: true,
    members: {},
  },
  {
    slug: "riverbend",
    name: "Riverbend Stage",
    members: {},
  },
]);

describe("mobile workspace list and switch", () => {
  before(() => {
    process.env.NEXTAUTH_SECRET = TEST_SECRET;
    process.env.AUTH_SECRET = TEST_SECRET;
  });

  it("lists every membership, including a hidden org the email belongs to", async () => {
    const workspaces = await listAuthorizedWorkspaces(ownerEmail, twoOrgDirectory);
    assert.deepEqual(
      workspaces.map((item) => item.slug).sort(),
      ["cytfred", "qa", "secret-studio"]
    );
    assert.equal(
      workspaces.find((item) => item.slug === "qa")?.role,
      "Parent/Guardian"
    );
    assert.equal(
      workspaces.some((item) => item.slug === "hidden-other"),
      false
    );
    assert.equal(
      workspaces.some((item) => item.slug === "riverbend"),
      false
    );
  });

  it("switches with an access token and issues the target tenant role", async () => {
    const access = createMobileAccessToken({
      email: ownerEmail,
      name: "Fred Owner",
      tenant: "cytfred",
      role: "Admin",
      scope: "staff",
      pwdFingerprint: computeCredentialFingerprint(cytfredAdmin.appPassword),
    });

    const session = await switchMobileWorkspace(
      { token: access, tenant: "qa" },
      twoOrgDirectory
    );

    assert.equal(session.tenant, "qa");
    assert.equal(session.role, "Parent/Guardian");
    assert.equal(session.scope, "parent");
    assert.equal(session.email, ownerEmail);

    const nextAccess = verifyBearerToken(session.accessToken);
    const nextRefresh = verifyBearerToken(session.refreshToken);
    assert.equal(nextAccess?.tenant, "qa");
    assert.equal(nextAccess?.role, "Parent/Guardian");
    assert.equal(nextAccess?.scope, "parent");
    assert.equal(nextRefresh?.tenant, "qa");
    assert.equal(nextRefresh?.role, "Parent/Guardian");
    assert.notEqual(nextAccess?.role, "Admin");
    assert.equal(
      nextAccess?.pwdFingerprint,
      computeCredentialFingerprint(qaParent.appPassword)
    );
    assert.notEqual(
      nextAccess?.pwdFingerprint,
      computeCredentialFingerprint(cytfredAdmin.appPassword)
    );
  });

  it("switches with a refresh token and restores the original tenant role", async () => {
    const qaRefresh = createMobileRefreshToken({
      email: ownerEmail,
      name: "Fred Owner",
      tenant: "qa",
      role: "Parent/Guardian",
      scope: "parent",
      pwdFingerprint: computeCredentialFingerprint(qaParent.appPassword),
    });

    const session = await switchMobileWorkspace(
      { token: qaRefresh, tenant: "cytfred" },
      twoOrgDirectory
    );

    assert.equal(session.tenant, "cytfred");
    assert.equal(session.role, "Admin");
    assert.equal(session.scope, "staff");
    const payload = verifyBearerToken(session.accessToken);
    assert.equal(payload?.role, "Admin");
    assert.equal(payload?.tenant, "cytfred");
    assert.notEqual(payload?.role, "Parent/Guardian");
  });

  it("rejects a tenant the email does not belong to", async () => {
    const access = createMobileAccessToken({
      email: ownerEmail,
      name: "Fred Owner",
      tenant: "cytfred",
      role: "Admin",
      pwdFingerprint: computeCredentialFingerprint(cytfredAdmin.appPassword),
    });

    await assert.rejects(
      () => switchMobileWorkspace({ token: access, tenant: "riverbend" }, twoOrgDirectory),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 403);
        assert.match(String((error as Error).message), /not a member/i);
        return true;
      }
    );
  });

  it("rejects a hidden org the email is not a member of", async () => {
    const access = createMobileAccessToken({
      email: ownerEmail,
      name: "Fred Owner",
      tenant: "qa",
      role: "Parent/Guardian",
      pwdFingerprint: computeCredentialFingerprint(qaParent.appPassword),
    });

    await assert.rejects(
      () =>
        switchMobileWorkspace({ token: access, tenant: "hidden-other" }, twoOrgDirectory),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 403);
        return true;
      }
    );
  });

  it("rejects an invalid token, a display token, and a reserved tenant", async () => {
    await assert.rejects(
      () => switchMobileWorkspace({ token: "not-a-token", tenant: "qa" }, twoOrgDirectory),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 401);
        return true;
      }
    );

    const display = createDisplayToken({ tenant: "cytfred", productionId: 9 });
    await assert.rejects(
      () => switchMobileWorkspace({ token: display, tenant: "qa" }, twoOrgDirectory),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 401);
        return true;
      }
    );

    const access = createMobileAccessToken({
      email: ownerEmail,
      tenant: "cytfred",
      role: "Admin",
      pwdFingerprint: computeCredentialFingerprint(cytfredAdmin.appPassword),
    });
    await assert.rejects(
      () => switchMobileWorkspace({ token: access, tenant: "__main__" }, twoOrgDirectory),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 400);
        return true;
      }
    );
  });

  it("rejects a missing token or workspace and a session whose current membership is gone", async () => {
    await assert.rejects(
      () => switchMobileWorkspace({ token: "", tenant: "qa" }, twoOrgDirectory),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 400);
        return true;
      }
    );

    const access = createMobileAccessToken({
      email: ownerEmail,
      tenant: "cytfred",
      role: "Admin",
      pwdFingerprint: computeCredentialFingerprint(cytfredAdmin.appPassword),
    });
    await assert.rejects(
      () => switchMobileWorkspace({ token: access, tenant: "   " }, twoOrgDirectory),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 400);
        return true;
      }
    );

    const goneDirectory = directoryFor([
      {
        slug: "qa",
        name: "QA & Demo Theater",
        members: { [ownerEmail]: qaParent },
      },
    ]);
    await assert.rejects(
      () => switchMobileWorkspace({ token: access, tenant: "qa" }, goneDirectory),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 403);
        return true;
      }
    );
  });

  it("filters reserved directory rows and falls back when the target role is blank", async () => {
    assert.equal(sanitizeWorkspaceTenant(12), "");
    assert.equal(isReservedWorkspaceTenant(null), false);
    assert.equal(isReservedWorkspaceTenant("__main__"), true);

    const blankRoleDirectory = directoryFor([
      {
        slug: "cytfred",
        name: "CYT Fredericksburg",
        members: { [ownerEmail]: cytfredAdmin },
      },
      {
        slug: "qa",
        name: "QA & Demo Theater",
        members: {
          [ownerEmail]: { email: ownerEmail, name: "  ", role: "  ", appPassword: null },
        },
      },
      {
        slug: "__main__",
        name: "Reserved",
        members: { [ownerEmail]: qaParent },
      },
    ]);
    const listed = await listAuthorizedWorkspaces(ownerEmail, blankRoleDirectory);
    assert.equal(listed.some((item) => item.slug === "__main__"), false);

    const access = createMobileAccessToken({
      email: ownerEmail,
      name: "Fred Owner",
      tenant: "cytfred",
      role: "Admin",
    });
    const session = await switchMobileWorkspace(
      { token: access, tenant: "qa" },
      blankRoleDirectory
    );
    assert.equal(session.role, "Parent");
    assert.equal(session.name, "Fred Owner");
  });

  it("returns 403 when the directory lists a tenant whose person row is gone", async () => {
    const mismatched: MobileWorkspaceDirectory = {
      async findWorkspacesForEmail() {
        return {
          matched: [
            {
              slug: "cytfred",
              name: "CYT Fredericksburg",
              role: "Admin",
              userName: "Fred Owner",
            },
            { slug: "qa", name: "QA & Demo Theater", role: "Parent/Guardian", userName: "Fred Owner" },
          ],
          otherTenants: [],
        };
      },
      async findUserByEmail(tenant: string) {
        if (tenant === "cytfred") return cytfredAdmin;
        return null;
      },
    };
    const access = createMobileAccessToken({
      email: ownerEmail,
      tenant: "cytfred",
      role: "Admin",
      pwdFingerprint: computeCredentialFingerprint(cytfredAdmin.appPassword),
    });
    await assert.rejects(
      () => switchMobileWorkspace({ token: access, tenant: "qa" }, mismatched),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 403);
        return true;
      }
    );
  });

  it("rejects a revoked current-session fingerprint", async () => {
    const access = createMobileAccessToken({
      email: ownerEmail,
      tenant: "cytfred",
      role: "Admin",
      pwdFingerprint: "stale-fingerprint",
    });
    await assert.rejects(
      () => switchMobileWorkspace({ token: access, tenant: "qa" }, twoOrgDirectory),
      (error: unknown) => {
        assert.equal((error as { status?: number }).status, 401);
        return true;
      }
    );
  });
});

describe("mobile workspace routes", () => {
  before(() => {
    process.env.NEXTAUTH_SECRET = TEST_SECRET;
    process.env.AUTH_SECRET = TEST_SECRET;
    delete process.env.DATABASE_URL;
  });

  it("requires a mobile bearer to list workspaces", async () => {
    const unauth = await listWorkspacesRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/workspaces")
    );
    assert.equal(unauth.status, 401);

    const token = createMobileAccessToken({
      email: ownerEmail,
      tenant: "cytfred",
      role: "Admin",
      scope: "staff",
    });
    const listed = await listWorkspacesRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/workspaces", {
        headers: { authorization: `Bearer ${token}` },
      })
    );
    assert.equal(listed.status, 200);
    const body = (await listed.json()) as { workspaces: unknown[] };
    assert.deepEqual(body.workspaces, []);
  });

  it("rejects switch-workspace without a token or membership", async () => {
    const missing = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "switch-workspace", tenant: "qa" }),
      })
    );
    assert.equal(missing.status, 400);

    const token = createMobileAccessToken({
      email: ownerEmail,
      tenant: "cytfred",
      role: "Admin",
      scope: "staff",
    });
    const denied = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ method: "switch-workspace", tenant: "qa" }),
      })
    );
    assert.equal(denied.status, 403);

    const invalidJson = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      })
    );
    assert.equal(invalidJson.status, 400);

    const invalidMethod = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "nope" }),
      })
    );
    assert.equal(invalidMethod.status, 400);

    const reserved = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "switch-workspace", tenant: "__main__" }),
      })
    );
    assert.equal(reserved.status, 400);
  });

  it("handles switch-workspace allow, body tokens, and unexpected directory failures", async () => {
    const access = createMobileAccessToken({
      email: ownerEmail,
      name: "Fred Owner",
      tenant: "cytfred",
      role: "Admin",
      scope: "staff",
      pwdFingerprint: computeCredentialFingerprint(cytfredAdmin.appPassword),
    });
    const allowed = await handleSwitchWorkspaceExchange(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
      }),
      { tenant: "qa", accessToken: access },
      twoOrgDirectory
    );
    assert.equal(allowed.status, 200);
    const session = (await allowed.json()) as { tenant: string; role: string; scope: string };
    assert.equal(session.tenant, "qa");
    assert.equal(session.role, "Parent/Guardian");
    assert.equal(session.scope, "parent");

    const refresh = createMobileRefreshToken({
      email: ownerEmail,
      tenant: "qa",
      role: "Parent/Guardian",
      pwdFingerprint: computeCredentialFingerprint(qaParent.appPassword),
    });
    const fromRefresh = await handleSwitchWorkspaceExchange(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
      }),
      { tenant: "cytfred", refreshToken: refresh },
      twoOrgDirectory
    );
    assert.equal(fromRefresh.status, 200);
    const back = (await fromRefresh.json()) as { role: string; tenant: string };
    assert.equal(back.tenant, "cytfred");
    assert.equal(back.role, "Admin");

    const exploding: MobileWorkspaceDirectory = {
      async findWorkspacesForEmail() {
        throw new Error("directory unavailable");
      },
      async findUserByEmail() {
        return cytfredAdmin;
      },
    };
    await assert.rejects(
      () =>
        handleSwitchWorkspaceExchange(
          new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
            method: "POST",
            headers: { authorization: `Bearer ${access}` },
          }),
          { tenant: "qa" },
          exploding
        ),
      /directory unavailable/
    );

    const previousUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    assert.deepEqual(await listAuthorizedWorkspaces(ownerEmail), []);
    const defaultDenied = await handleSwitchWorkspaceExchange(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { authorization: `Bearer ${access}` },
      }),
      { tenant: "qa" }
    );
    assert.equal(defaultDenied.status, 403);
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
  });

  it("rejects incomplete Apple, biometric, and QA exchange payloads", async () => {
    const missingApple = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "apple" }),
      })
    );
    assert.equal(missingApple.status, 400);

    const badApple = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "apple", identityToken: "not-a-jwt" }),
      })
    );
    assert.equal(badApple.status, 401);

    const missingBio = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "biometric" }),
      })
    );
    assert.equal(missingBio.status, 400);

    const badBio = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          method: "biometric",
          biometricToken: "expired",
          tenant: "qa",
        }),
      })
    );
    assert.equal(badBio.status, 401);

    const emptyBody = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "null",
      })
    );
    assert.equal(emptyBody.status, 400);

    const originalNodeEnv = process.env.NODE_ENV;
    const originalQaFlag = process.env.ENABLE_QA_TESTER_LOGIN;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.ENABLE_QA_TESTER_LOGIN = "false";
    const qaDisabled = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ method: "qa-tester", email: "parent@qa.test", tenant: "qa" }),
      })
    );
    assert.equal(qaDisabled.status, 403);
    if (originalNodeEnv === undefined) {
      delete (process.env as Record<string, string | undefined>).NODE_ENV;
    } else {
      (process.env as Record<string, string | undefined>).NODE_ENV = originalNodeEnv;
    }
    if (originalQaFlag === undefined) delete process.env.ENABLE_QA_TESTER_LOGIN;
    else process.env.ENABLE_QA_TESTER_LOGIN = originalQaFlag;

    const emptySlugDirectory: MobileWorkspaceDirectory = {
      async findWorkspacesForEmail() {
        return {
          matched: [
            { slug: "!!!", name: "Broken", role: "Member", userName: "x" },
            { slug: "qa", name: "QA & Demo Theater", role: "Parent/Guardian", userName: "Fred" },
          ],
          otherTenants: [],
        };
      },
      async findUserByEmail() {
        return qaParent;
      },
    };
    const listed = await listAuthorizedWorkspaces(ownerEmail, emptySlugDirectory);
    assert.deepEqual(listed.map((item) => item.slug), ["qa"]);
  });
});
