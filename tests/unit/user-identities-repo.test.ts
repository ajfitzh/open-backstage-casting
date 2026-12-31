import "./helpers/set-auth-secret.ts";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  findBestPersonForLogin,
  findUserByEmailPg,
  findWorkspacesForAppleSignInPg,
  findWorkspacesForEmailPg,
  getPeoplePg,
} from "../../app/lib/db/core-repo.ts";
import {
  captureIdentitySubject,
  findIdentitiesByLinkedEmailAnyProvider,
  findIdentityByLinkedEmail,
  findIdentityByProviderSubject,
  findPersonRowById,
  findWorkspaceRowsForLinkedEmail,
  getAppleIdentityForPerson,
  listAppleIdentitiesForOrg,
  recordAppleIdentityForPerson,
  setLinkedAppleEmailPg,
  touchIdentityLastUsed,
} from "../../app/lib/db/user-identities-repo.ts";
import { resolveAppleUserForTenant } from "../../app/lib/apple-identity.ts";
import {
  findWorkspacesForAppleSignIn,
  findWorkspacesForEmail,
} from "../../app/lib/tenant-directory.ts";
import { readFileSync } from "node:fs";
import { installDbCache } from "./helpers/db-cache-mock.ts";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalDataBackend = process.env.DATA_BACKEND;
let restoreCache: (() => void) | null = null;

afterEach(() => {
  restoreCache?.();
  restoreCache = null;
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalDataBackend === undefined) delete process.env.DATA_BACKEND;
  else process.env.DATA_BACKEND = originalDataBackend;
});

const org = { id: 1, slug: "demo-org", name: "Demo Org", isHidden: false };
const guest = {
  id: 11,
  baserowId: 110,
  organizationId: 1,
  firstName: "Pat",
  lastName: "Guest",
  fullName: "Pat Guest",
  email: "pat.google@example.com",
  secondaryEmail: "database@example.org",
  roles: ["Guest"],
  passwordHash: null,
  slug: "demo-org",
  orgName: "Demo Org",
  isHidden: false,
};
const admin = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  firstName: "Pat",
  lastName: "Admin",
  fullName: "Pat Admin",
  email: "pat.google@example.com",
  secondaryEmail: "database@example.org",
  roles: ["Admin"],
  passwordHash: "hash",
  slug: "demo-org",
  orgName: "Demo Org",
  isHidden: false,
};
const appleIdentity = {
  id: 7,
  organizationId: 1,
  personId: 11,
  provider: "apple",
  providerSubject: "apple-sub-1",
  linkedEmail: "pat.apple@icloud.com",
  createdAt: new Date("2026-12-01T00:00:00.000Z"),
  lastUsedAt: new Date("2026-12-02T00:00:00.000Z"),
};

function seed(handlers: Record<string, unknown[]>) {
  restoreCache?.();
  restoreCache = installDbCache(handlers);
}

describe("linked Apple identity lookups", () => {
  it("returns empty results for blank identity queries", async () => {
    seed({ organizations: [org], people: [admin], user_identities: [] });
    assert.equal(await findIdentityByProviderSubject(0, "apple", "sub"), null);
    assert.equal(await findIdentityByProviderSubject(1, "apple", "  "), null);
    assert.equal(await findIdentityByLinkedEmail(1, "apple", "not-an-email"), null);
    assert.deepEqual(await findIdentitiesByLinkedEmailAnyProvider(1, ""), []);
    assert.deepEqual(await listAppleIdentitiesForOrg(0), []);
    assert.equal(await findPersonRowById(0, 10), null);
    assert.equal(await captureIdentitySubject({ identityId: 0, organizationId: 1, providerSubject: "x" }), null);
    await touchIdentityLastUsed(0, 1);
    assert.equal(
      await recordAppleIdentityForPerson({ organizationId: 1, personId: 10, providerSubject: "" }),
      null
    );
    assert.deepEqual(await findWorkspaceRowsForLinkedEmail(""), []);
    assert.equal(await getAppleIdentityForPerson("missing", 10), null);
  });

  it("finds a user and workspace by linked Apple email or sub and prefers Admin", async () => {
    seed({
      organizations: [org],
      people: [guest, admin],
      user_identities: [appleIdentity],
    });

    const byEmail = await findUserByEmailPg("demo-org", "Pat.Apple@iCloud.com");
    assert.ok(byEmail);
    assert.equal(byEmail.role, "Admin");

    const bySub = await findBestPersonForLogin(1, "", "apple-sub-1");
    assert.equal(bySub?.id, 10);

    const workspaces = await findWorkspacesForEmailPg("pat.apple@icloud.com");
    assert.ok(workspaces.matched.length >= 1);

    const appleWorkspaces = await findWorkspacesForAppleSignInPg({
      sub: "apple-sub-1",
      email: "",
    });
    assert.ok(appleWorkspaces.matched.length >= 1);

    const people = await getPeoplePg("demo-org");
    assert.equal(people.find((person) => person.id === 110)?.linkedAppleEmail, "pat.apple@icloud.com");
    assert.equal(people.find((person) => person.id === 110)?.appleSubjectCaptured, true);
  });

  it("reads, captures, records, and updates identity rows through the repository", async () => {
    seed({
      organizations: [org],
      people: [guest, admin],
      user_identities: [appleIdentity],
      audit_logs: [{ id: 1 }],
    });

    const bySub = await findIdentityByProviderSubject(1, "apple", "apple-sub-1");
    assert.equal(bySub?.linkedEmail, "pat.apple@icloud.com");
    const byEmail = await findIdentityByLinkedEmail(1, "apple", "pat.apple@icloud.com");
    assert.equal(byEmail?.personId, 11);
    assert.equal((await findIdentitiesByLinkedEmailAnyProvider(1, "pat.apple@icloud.com")).length, 1);
    assert.equal((await listAppleIdentitiesForOrg(1)).length, 1);
    assert.equal((await getAppleIdentityForPerson("demo-org", 11))?.id, 7);
    assert.equal((await findPersonRowById(1, 11))?.id, 11);
    assert.ok(await captureIdentitySubject({
      identityId: 7,
      organizationId: 1,
      providerSubject: "apple-sub-1",
      linkedEmail: "pat.apple@icloud.com",
    }));
    await touchIdentityLastUsed(7, 1);
    assert.ok(
      await recordAppleIdentityForPerson({
        organizationId: 1,
        personId: 11,
        providerSubject: "apple-sub-1",
        linkedEmail: "pat.apple@icloud.com",
      })
    );
    assert.equal((await findWorkspaceRowsForLinkedEmail("pat.apple@icloud.com")).length, 1);

    const invalid = await setLinkedAppleEmailPg("demo-org", 11, "not-an-email");
    assert.equal(invalid.success, false);

    const updated = await setLinkedAppleEmailPg("demo-org", 11, "other.apple@icloud.com");
    assert.equal(updated.success, true);
    const cleared = await setLinkedAppleEmailPg("demo-org", 11, "");
    assert.equal(cleared.success, true);
  });

  it("inserts a linked Apple email when the person has no identity yet", async () => {
    seed({
      organizations: [org],
      people: [admin],
      user_identities: [],
    });
    const created = await setLinkedAppleEmailPg("demo-org", 10, "new.apple@icloud.com");
    assert.equal(created.success, true);
    const recorded = await recordAppleIdentityForPerson({
      organizationId: 1,
      personId: 10,
      providerSubject: "fresh-sub",
      linkedEmail: "new.apple@icloud.com",
    });
    assert.ok(recorded === null || recorded.provider === "apple");
  });

  it("resolves Apple sign-in through the default database lookups", async () => {
    seed({
      organizations: [org],
      people: [guest, admin],
      user_identities: [appleIdentity],
    });

    assert.equal(await resolveAppleUserForTenant("demo-org", { sub: "" }), null);
    await resolveAppleUserForTenant("missing", { sub: "apple-sub-1" });

    const bySub = await resolveAppleUserForTenant("demo-org", {
      sub: "apple-sub-1",
      email: "relay@privaterelay.appleid.com",
    });
    assert.equal(bySub?.role, "Admin");
    assert.equal(bySub?.email, "pat.google@example.com");

    const byLinked = await resolveAppleUserForTenant("demo-org", {
      sub: "apple-sub-1",
      email: "pat.apple@icloud.com",
    });
    assert.equal(byLinked?.personId, 10);

    const created = await resolveAppleUserForTenant(
      "demo-org",
      { sub: "brand-new", email: "brand.new@icloud.com", name: "Brand New" },
      { autoCreate: true }
    );
    assert.ok(created);
  });

  it("lists workspaces through the tenant directory helpers", async () => {
    seed({
      organizations: [org],
      people: [guest, admin],
      user_identities: [appleIdentity],
    });
    const emailMatches = await findWorkspacesForEmail("pat.apple@icloud.com");
    assert.ok(emailMatches.matched.length >= 1);
    const appleMatches = await findWorkspacesForAppleSignIn({ sub: "apple-sub-1" });
    assert.ok(appleMatches.matched.length >= 1);
  });

  it("authorizes linked Apple email updates for staff on the server", () => {
    const source = readFileSync("app/actions/admin-crud.ts", "utf8");
    const start = source.indexOf("export async function setLinkedAppleEmail");
    const next = source.indexOf("export async function deletePersonAdmin");
    const fn = source.slice(start, next);
    assert.match(fn, /requireStaffAccess\(tenant\)/);
    assert.match(fn, /recordAuditLogPg/);
    assert.match(fn, /setLinkedAppleEmailPg/);
  });
});
