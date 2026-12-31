import { describe, it, before, afterEach } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { installDbCache } from "./helpers/db-cache-mock.ts";
import type { AppleJwk } from "../../app/lib/apple-auth.ts";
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
  MobileWorkspaceError,
  readSwitchWorkspaceToken,
  sanitizeWorkspaceTenant,
  switchMobileWorkspace,
  type MobileWorkspaceDirectory,
  type MobileWorkspaceMember,
} from "../../app/lib/mobile-workspace.ts";
import {
  computeCredentialFingerprint,
  createBiometricToken,
} from "../../app/lib/workspace-handoff.ts";
import { GET as listWorkspacesRoute } from "../../app/api/v1/auth/workspaces/route.ts";
import { POST as exchangeRoute } from "../../app/api/v1/auth/exchange/route.ts";

const TEST_SECRET = "test-secret-key-at-least-32-chars-long!!";

function signTestRs256Jwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject
): string {
  const h = Buffer.from(JSON.stringify(header), "utf8").toString("base64url");
  const p = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signingInput = `${h}.${p}`;
  const sig = crypto
    .sign("RSA-SHA256", Buffer.from(signingInput, "utf8"), privateKey)
    .toString("base64url");
  return `${signingInput}.${sig}`;
}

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

  it("lets a session signed in with a linked Apple email switch workspaces", async () => {
    const appleEmail = "pat.apple@icloud.com";
    const linkedDirectory = directoryFor([
      {
        slug: "cytfred",
        name: "CYT Fredericksburg",
        members: {
          [appleEmail]: {
            email: appleEmail,
            name: "Pat Admin",
            role: "Admin",
            appPassword: "cytfred-apple-hash",
          },
        },
      },
      {
        slug: "qa",
        name: "QA & Demo Theater",
        members: {
          [appleEmail]: {
            email: appleEmail,
            name: "Pat Parent",
            role: "Parent/Guardian",
            appPassword: "qa-apple-hash",
          },
        },
      },
    ]);

    const listed = await listAuthorizedWorkspaces(appleEmail, linkedDirectory);
    assert.deepEqual(
      listed.map((item) => item.slug).sort(),
      ["cytfred", "qa"]
    );

    const access = createMobileAccessToken({
      email: appleEmail,
      name: "Pat Admin",
      tenant: "cytfred",
      role: "Admin",
      scope: "staff",
      pwdFingerprint: computeCredentialFingerprint("cytfred-apple-hash"),
    });
    const session = await switchMobileWorkspace(
      { token: access, tenant: "qa" },
      linkedDirectory
    );
    assert.equal(session.tenant, "qa");
    assert.equal(session.email, appleEmail);
    assert.equal(session.role, "Parent/Guardian");
    assert.equal(session.scope, "parent");
    const payload = verifyBearerToken(session.accessToken);
    assert.equal(payload?.email, appleEmail);
    assert.equal(payload?.role, "Parent/Guardian");
    assert.notEqual(payload?.role, "Admin");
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

    assert.equal(new MobileWorkspaceError("nope").status, 400);
    const headerOnly = readSwitchWorkspaceToken(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        headers: { Authorization: "Bearer header-token" },
      }),
      {}
    );
    assert.equal(headerOnly, "header-token");
    assert.equal(
      readSwitchWorkspaceToken(
        new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
          headers: { authorization: "Basic nope" },
        }),
        { accessToken: 12 }
      ),
      ""
    );
  });
});

describe("mobile workspace routes against a mocked directory", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalDataBackend = process.env.DATA_BACKEND;
  let restoreCache: (() => void) | null = null;

  before(() => {
    process.env.NEXTAUTH_SECRET = TEST_SECRET;
    process.env.AUTH_SECRET = TEST_SECRET;
  });

  afterEach(() => {
    if (restoreCache) {
      restoreCache();
      restoreCache = null;
    }
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    if (originalDataBackend === undefined) delete process.env.DATA_BACKEND;
    else process.env.DATA_BACKEND = originalDataBackend;
  });

  it("lists, switches, and exchanges against mocked QA membership without production data", async () => {
    restoreCache = installDbCache({
      organizations: [
        {
          id: 1,
          slug: "qa",
          name: "QA & Demo Theater",
          isHidden: false,
        },
      ],
      people: [
        {
          id: 10,
          baserowId: 100,
          organizationId: 1,
          firstName: "Pat",
          lastName: "Parent",
          fullName: "Pat Parent",
          email: "parent@qa.test",
          roles: ["Parent/Guardian"],
          passwordHash: "qa-parent-hash",
          slug: "qa",
          orgName: "QA & Demo Theater",
          isHidden: false,
        },
      ],
    });

    const listed = await listAuthorizedWorkspaces("parent@qa.test");
    assert.equal(listed.length, 1);
    assert.equal(listed[0]?.slug, "qa");

    const access = createMobileAccessToken({
      email: "parent@qa.test",
      name: "Pat Parent",
      tenant: "qa",
      role: "Parent/Guardian",
      scope: "parent",
      pwdFingerprint: computeCredentialFingerprint("qa-parent-hash"),
    });
    const listResponse = await listWorkspacesRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/workspaces", {
        headers: { authorization: `Bearer ${access}` },
      })
    );
    assert.equal(listResponse.status, 200);
    const listBody = (await listResponse.json()) as {
      workspaces: Array<{ slug: string; role: string }>;
    };
    assert.equal(listBody.workspaces[0]?.slug, "qa");

    const switched = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${access}`,
        },
        body: JSON.stringify({ method: "switch-workspace", tenant: "qa" }),
      })
    );
    assert.equal(switched.status, 200);
    const switchedBody = (await switched.json()) as { tenant: string; role: string };
    assert.equal(switchedBody.tenant, "qa");
    assert.equal(switchedBody.role, "Parent/Guardian");

    const qaLogin = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          method: "qa-tester",
          email: "parent@qa.test",
          tenant: "qa",
        }),
      })
    );
    assert.equal(qaLogin.status, 200);

    const unknownQa = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          method: "qa-tester",
          email: "nobody@qa.test",
          tenant: "qa",
        }),
      })
    );
    assert.equal(unknownQa.status, 400);

    const biometric = createBiometricToken(
      { email: "parent@qa.test", name: "Pat Parent", tenant: "qa" },
      { passwordHash: "qa-parent-hash" }
    );
    const bioLogin = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          method: "biometric",
          biometricToken: biometric,
          tenant: "qa",
        }),
      })
    );
    assert.equal(bioLogin.status, 200);

    const staleBiometric = createBiometricToken(
      { email: "parent@qa.test", name: "Pat Parent", tenant: "qa" },
      { passwordHash: "old-hash" }
    );
    const revokedBio = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          method: "biometric",
          biometricToken: staleBiometric,
          tenant: "qa",
        }),
      })
    );
    assert.equal(revokedBio.status, 401);
  });

  it("returns 404 or 403 when the mocked QA member row is missing", async () => {
    restoreCache = installDbCache({
      organizations: [
        {
          id: 1,
          slug: "qa",
          name: "QA & Demo Theater",
          isHidden: false,
        },
      ],
      people: [],
    });

    const missingQa = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          method: "qa-tester",
          email: "parent@qa.test",
          tenant: "qa",
        }),
      })
    );
    assert.equal(missingQa.status, 404);

    const biometric = createBiometricToken(
      { email: "parent@qa.test", name: "Pat Parent", tenant: "qa" },
      { passwordHash: "qa-parent-hash" }
    );
    const missingBio = await exchangeRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          method: "biometric",
          biometricToken: biometric,
          tenant: "qa",
        }),
      })
    );
    assert.equal(missingBio.status, 403);
  });

  it("exchanges a verified Apple identity token for the mocked QA membership", async () => {
    restoreCache = installDbCache({
      organizations: [
        {
          id: 1,
          slug: "qa",
          name: "QA & Demo Theater",
          isHidden: false,
        },
      ],
      people: [
        {
          id: 10,
          baserowId: 100,
          organizationId: 1,
          firstName: "Pat",
          lastName: "Parent",
          fullName: "Pat Parent",
          email: "parent@qa.test",
          roles: ["Parent/Guardian"],
          passwordHash: "qa-parent-hash",
          slug: "qa",
          orgName: "QA & Demo Theater",
          isHidden: false,
        },
      ],
    });

    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const jwk = publicKey.export({ format: "jwk" }) as unknown as AppleJwk;
    jwk.kid = "workspace-switch-apple-key";
    jwk.alg = "RS256";
    jwk.use = "sig";

    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ keys: [jwk] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })) as typeof fetch;

    try {
      const nowSec = Math.floor(Date.now() / 1000);
      const identityToken = signTestRs256Jwt(
        { alg: "RS256", kid: "workspace-switch-apple-key", typ: "JWT" },
        {
          iss: "https://appleid.apple.com",
          aud: "org.openbackstage.ios",
          sub: "001234.workspace.7890",
          email: "parent@qa.test",
          email_verified: true,
          iat: nowSec - 10,
          exp: nowSec + 600,
        },
        privateKey
      );

      const explicit = await exchangeRoute(
        new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            method: "apple",
            identityToken,
            fullName: "Pat Parent",
            tenant: "qa",
          }),
        })
      );
      assert.equal(explicit.status, 200);
      const explicitBody = (await explicit.json()) as { tenant: string; role: string };
      assert.equal(explicitBody.tenant, "qa");
      assert.equal(explicitBody.role, "Parent/Guardian");

      const discovered = await exchangeRoute(
        new NextRequest("https://www.open-backstage.org/api/v1/auth/exchange", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            method: "apple",
            identityToken,
          }),
        })
      );
      assert.equal(discovered.status, 200);
      const discoveredBody = (await discovered.json()) as { tenant: string };
      assert.equal(discoveredBody.tenant, "qa");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("lists workspaces when the bearer email is a linked Apple ID email", async () => {
    restoreCache = installDbCache({
      organizations: [
        { id: 1, slug: "cytfred", name: "CYT Fredericksburg", isHidden: false },
        { id: 2, slug: "qa", name: "QA & Demo Theater", isHidden: false },
      ],
      people: [
        {
          id: 10,
          baserowId: 100,
          organizationId: 1,
          firstName: "Pat",
          lastName: "Admin",
          fullName: "Pat Admin",
          email: "pat.google@example.com",
          secondaryEmail: "database@example.org",
          roles: ["Admin"],
          passwordHash: "cytfred-apple-hash",
          slug: "cytfred",
          orgName: "CYT Fredericksburg",
          isHidden: false,
        },
        {
          id: 20,
          baserowId: 200,
          organizationId: 2,
          firstName: "Pat",
          lastName: "Parent",
          fullName: "Pat Parent",
          email: "pat.google@example.com",
          secondaryEmail: "database@example.org",
          roles: ["Parent/Guardian"],
          passwordHash: "qa-apple-hash",
          slug: "qa",
          orgName: "QA & Demo Theater",
          isHidden: false,
        },
      ],
      user_identities: [
        {
          id: 7,
          organizationId: 1,
          personId: 10,
          provider: "apple",
          providerSubject: "apple-sub-linked",
          linkedEmail: "pat.apple@icloud.com",
          slug: "cytfred",
          orgName: "CYT Fredericksburg",
          isHidden: false,
          email: "pat.google@example.com",
          secondaryEmail: "database@example.org",
          fullName: "Pat Admin",
          firstName: "Pat",
          lastName: "Admin",
          roles: ["Admin"],
        },
        {
          id: 8,
          organizationId: 2,
          personId: 20,
          provider: "apple",
          providerSubject: "apple-sub-linked",
          linkedEmail: "pat.apple@icloud.com",
          slug: "qa",
          orgName: "QA & Demo Theater",
          isHidden: false,
          email: "pat.google@example.com",
          secondaryEmail: "database@example.org",
          fullName: "Pat Parent",
          firstName: "Pat",
          lastName: "Parent",
          roles: ["Parent/Guardian"],
        },
      ],
    });

    const listed = await listAuthorizedWorkspaces("pat.apple@icloud.com");
    assert.ok(listed.some((item) => item.slug === "cytfred"));
    assert.ok(listed.some((item) => item.slug === "qa"));

    const access = createMobileAccessToken({
      email: "pat.apple@icloud.com",
      name: "Pat Admin",
      tenant: "cytfred",
      role: "Admin",
      scope: "staff",
      pwdFingerprint: computeCredentialFingerprint("cytfred-apple-hash"),
    });
    const listResponse = await listWorkspacesRoute(
      new NextRequest("https://www.open-backstage.org/api/v1/auth/workspaces", {
        headers: { authorization: `Bearer ${access}` },
      })
    );
    assert.equal(listResponse.status, 200);

    const listBody = (await listResponse.json()) as {
      workspaces: Array<{ slug: string }>;
    };
    assert.ok(listBody.workspaces.some((item) => item.slug === "qa"));
  });
});
