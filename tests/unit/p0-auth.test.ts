import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isPlatformAdminRole } from "../../app/lib/permissions.ts";
import {
  authorizeFamilyRead,
  authorizeFamilyWrite,
  authorizeLiveStateReader,
  authorizeOwnedOrCasting,
  authorizeTenantAdmin,
  authorizeTenantPermission,
  authorizeTenantStaff,
  canAccessOtherHouseholds,
  decidePasswordChange,
  emailsMatch,
  isGuestOnlyAccount,
  resolveActorEmail,
  resolveIntercomTenantRole,
  resolveTenantScopedRole,
  resolveTenantWorkspaceAdmission,
  isPasswordResetCompletionPurpose,
  type PasswordTokenProof,
} from "../../app/lib/p0-auth.ts";

const target = "parent@example.com";

function token(overrides: Partial<PasswordTokenProof> = {}): PasswordTokenProof {
  return {
    valid: true,
    purpose: "setup",
    email: target,
    expired: false,
    used: false,
    ...overrides,
  };
}

describe("password reset completion purpose", () => {
  it("allows only reset and invite tokens to complete password reset", () => {
    assert.equal(isPasswordResetCompletionPurpose("reset"), true);
    assert.equal(isPasswordResetCompletionPurpose("invite"), true);
    assert.equal(isPasswordResetCompletionPurpose("setup"), false);
    assert.equal(isPasswordResetCompletionPurpose("handoff"), false);
    assert.equal(isPasswordResetCompletionPurpose(null), false);
  });
});

describe("platform admin role", () => {
  it("treats only SuperAdmin as a platform admin", () => {
    assert.equal(isPlatformAdminRole("SuperAdmin"), true);
    assert.equal(isPlatformAdminRole("Parent/Guardian, SuperAdmin"), true);
    assert.equal(isPlatformAdminRole("Admin"), false);
    assert.equal(isPlatformAdminRole("Executive Director"), false);
    assert.equal(isPlatformAdminRole("Staff"), false);
    assert.equal(isPlatformAdminRole("Teacher"), false);
    assert.equal(isPlatformAdminRole(null), false);
  });
});

describe("password changes", () => {
  it("blocks an unauthenticated overwrite when no token is presented", () => {
    const decision = decidePasswordChange({
      intent: "set_password",
      accountExists: true,
      hasPassword: true,
      roles: ["Parent/Guardian"],
      targetEmail: target,
      sessionEmail: null,
      token: null,
    });
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.match(decision.error, /setup link or signed-in account/i);
    }
  });

  it("blocks a setup token from replacing an existing password", () => {
    const decision = decidePasswordChange({
      intent: "set_password",
      accountExists: true,
      hasPassword: true,
      roles: ["Guest"],
      targetEmail: target,
      sessionEmail: null,
      token: token({ purpose: "setup" }),
    });
    assert.equal(decision.ok, false);
    if (!decision.ok) {
      assert.match(decision.error, /already has a password/i);
    }
  });

  it("rejects an expired, used, or mismatched token", () => {
    for (const proof of [
      token({ expired: true, valid: false }),
      token({ used: true, valid: false }),
      token({ email: "other@example.com" }),
      token({ purpose: null, valid: false }),
    ]) {
      const decision = decidePasswordChange({
        intent: "set_password",
        accountExists: true,
        hasPassword: false,
        roles: ["Guest"],
        targetEmail: target,
        sessionEmail: null,
        token: proof,
      });
      assert.equal(decision.ok, false);
    }
  });

  it("lets a passwordless guest set a password with a one-time setup token", () => {
    const decision = decidePasswordChange({
      intent: "set_password",
      accountExists: true,
      hasPassword: false,
      roles: ["Guest"],
      targetEmail: ` ${target.toUpperCase()} `,
      sessionEmail: null,
      token: token(),
    });
    assert.equal(decision.ok, true);
    if (decision.ok) {
      assert.equal(decision.allowOverwrite, false);
      assert.equal(decision.upgradeGuest, false);
      assert.equal(decision.consumeToken, true);
    }
  });

  it("rejects reset and invite tokens in the account setup flow", () => {
    for (const purpose of ["reset", "invite"] as const) {
      const decision = decidePasswordChange({
        intent: "set_password",
        accountExists: true,
        hasPassword: true,
        roles: ["Parent/Guardian"],
        targetEmail: target,
        sessionEmail: null,
        token: token({ purpose }),
      });
      assert.equal(decision.ok, false);
      if (!decision.ok) {
        assert.match(decision.error, /cannot be used to set up an account/i);
      }
    }
  });

  it("lets a signed-in user change only their own password", () => {
    const own = decidePasswordChange({
      intent: "set_password",
      accountExists: true,
      hasPassword: true,
      roles: ["Parent/Guardian"],
      targetEmail: target,
      sessionEmail: target,
      token: null,
    });
    assert.equal(own.ok, true);
    if (own.ok) {
      assert.equal(own.allowOverwrite, true);
      assert.equal(own.consumeToken, false);
    }

    const other = decidePasswordChange({
      intent: "set_password",
      accountExists: true,
      hasPassword: true,
      roles: ["Parent/Guardian"],
      targetEmail: "director@example.com",
      sessionEmail: target,
      token: null,
    });
    assert.equal(other.ok, false);
  });

  it("upgrades only a Guest account, and only for the matching session or token", () => {
    assert.equal(isGuestOnlyAccount(["Guest"]), true);
    assert.equal(isGuestOnlyAccount(["Guest", "Admin"]), false);

    const allowed = decidePasswordChange({
      intent: "upgrade_guest",
      accountExists: true,
      hasPassword: false,
      roles: ["Guest"],
      targetEmail: target,
      sessionEmail: null,
      token: token({ purpose: "setup" }),
    });
    assert.equal(allowed.ok, true);
    if (allowed.ok) assert.equal(allowed.upgradeGuest, true);

    const invite = decidePasswordChange({
      intent: "upgrade_guest",
      accountExists: true,
      hasPassword: false,
      roles: ["Guest"],
      targetEmail: target,
      sessionEmail: null,
      token: token({ purpose: "invite" }),
    });
    assert.equal(invite.ok, false);
    if (!invite.ok) {
      assert.match(invite.error, /cannot be used to set up an account/i);
    }

    const staff = decidePasswordChange({
      intent: "upgrade_guest",
      accountExists: true,
      hasPassword: false,
      roles: ["Guest", "Staff"],
      targetEmail: target,
      sessionEmail: target,
      token: null,
    });
    assert.equal(staff.ok, false);
    if (!staff.ok) assert.match(staff.error, /Only Guest accounts/);

    const anonymous = decidePasswordChange({
      intent: "upgrade_guest",
      accountExists: true,
      hasPassword: false,
      roles: ["Guest"],
      targetEmail: target,
      sessionEmail: null,
      token: null,
    });
    assert.equal(anonymous.ok, false);
  });
});

describe("family medical profiles", () => {
  it("denies unauthenticated reads and writes", () => {
    const read = authorizeFamilyRead({
      authenticated: false,
      sessionEmail: null,
      requestedEmail: target,
      tenantCanViewOtherHouseholds: false,
    });
    assert.equal(read.ok, false);

    const write = authorizeFamilyWrite({
      authenticated: false,
      tenantCanEditProfiles: false,
      personInHousehold: true,
    });
    assert.equal(write.ok, false);
  });

  it("lets a parent read and update only their own household", () => {
    const read = authorizeFamilyRead({
      authenticated: true,
      sessionEmail: target,
      requestedEmail: target,
      tenantCanViewOtherHouseholds: false,
    });
    assert.equal(read.ok, true);
    if (read.ok) assert.equal(read.email, target);

    const other = authorizeFamilyRead({
      authenticated: true,
      sessionEmail: target,
      requestedEmail: "other@example.com",
      tenantCanViewOtherHouseholds: false,
    });
    assert.equal(other.ok, false);

    assert.equal(
      authorizeFamilyWrite({
        authenticated: true,
        tenantCanEditProfiles: false,
        personInHousehold: true,
      }).ok,
      true
    );
    assert.equal(
      authorizeFamilyWrite({
        authenticated: true,
        tenantCanEditProfiles: false,
        personInHousehold: false,
      }).ok,
      false
    );
  });

  it("lets tenant casting or sensitive-report staff read another household, not a foreign Admin session", () => {
    assert.equal(
      canAccessOtherHouseholds({ sessionRole: "Admin", tenantRoles: null }),
      false
    );
    assert.equal(
      canAccessOtherHouseholds({ sessionRole: "Parent/Guardian", tenantRoles: ["Director"] }),
      true
    );
    assert.equal(
      canAccessOtherHouseholds({ sessionRole: "Guest", tenantRoles: ["Check In Team"] }),
      false
    );

    const staffRead = authorizeFamilyRead({
      authenticated: true,
      sessionEmail: "director@example.com",
      requestedEmail: target,
      tenantCanViewOtherHouseholds: true,
    });
    assert.equal(staffRead.ok, true);
    if (staffRead.ok) assert.equal(staffRead.email, target);
  });
});

describe("audition ownership", () => {
  it("uses the session email for signed-in callers and the claimed email only for guests", () => {
    const signedIn = resolveActorEmail({
      authenticated: true,
      sessionEmail: target,
      claimedOwnerEmail: "other@example.com",
      allowClaimedEmailWithoutSession: true,
    });
    assert.deepEqual(signedIn, { ok: true, email: target });

    const guest = resolveActorEmail({
      authenticated: false,
      sessionEmail: null,
      claimedOwnerEmail: target,
      allowClaimedEmailWithoutSession: true,
    });
    assert.deepEqual(guest, { ok: true, email: target });

    const stranger = resolveActorEmail({
      authenticated: false,
      sessionEmail: null,
      claimedOwnerEmail: target,
      allowClaimedEmailWithoutSession: false,
    });
    assert.equal(stranger.ok, false);
  });

  it("allows casting staff or the owning household and denies everyone else", () => {
    assert.equal(authorizeOwnedOrCasting({ hasStaffCasting: true, ownsRecord: false }).ok, true);
    assert.equal(authorizeOwnedOrCasting({ hasStaffCasting: false, ownsRecord: true }).ok, true);
    assert.equal(authorizeOwnedOrCasting({ hasStaffCasting: false, ownsRecord: false }).ok, false);
  });
});

describe("tenant-scoped permission guards", () => {
  it("does not grant an organization Admin session access to a tenant they do not belong to", () => {
    const permission = authorizeTenantPermission({
      sessionRole: "Admin",
      tenantRoles: null,
      productionRole: null,
      permission: "manage_casting",
    });
    assert.equal(permission.ok, false);

    const staff = authorizeTenantStaff({ sessionRole: "Staff", tenantRoles: null });
    assert.equal(staff.ok, false);

    const admin = authorizeTenantAdmin({ sessionRole: "Admin", tenantRoles: null });
    assert.equal(admin.ok, false);

    const executive = authorizeTenantAdmin({
      sessionRole: "Executive Director",
      tenantRoles: ["Parent/Guardian"],
    });
    assert.equal(executive.ok, false);
  });

  it("authorizes the target tenant profile, including a production assignment", () => {
    const deniedParent = authorizeTenantPermission({
      sessionRole: "Admin",
      tenantRoles: ["Parent/Guardian"],
      productionRole: null,
      permission: "manage_casting",
    });
    assert.equal(deniedParent.ok, false);

    const showDirector = authorizeTenantPermission({
      sessionRole: "Parent/Guardian",
      tenantRoles: ["Parent/Guardian"],
      productionRole: "Director",
      permission: "manage_casting",
    });
    assert.equal(showDirector.ok, true);
    if (showDirector.ok) assert.equal(showDirector.role, "Parent/Guardian");

    const tenantAdmin = authorizeTenantAdmin({
      sessionRole: "Guest",
      tenantRoles: ["Admin"],
    });
    assert.equal(tenantAdmin.ok, true);

    const tenantStaff = authorizeTenantStaff({
      sessionRole: "Guest",
      tenantRoles: ["Production Coordinator"],
    });
    assert.equal(tenantStaff.ok, true);
  });

  it("keeps a SuperAdmin bypass and withholds it from ordinary admins", () => {
    const platform = authorizeTenantPermission({
      sessionRole: "SuperAdmin",
      tenantRoles: null,
      productionRole: null,
      permission: "view_financials",
    });
    assert.equal(platform.ok, true);

    const tenantPlatform = authorizeTenantAdmin({
      sessionRole: "Guest",
      tenantRoles: ["SuperAdmin"],
    });
    assert.equal(tenantPlatform.ok, true);

    const live = authorizeLiveStateReader({
      sessionRole: "Admin",
      tenantRoles: null,
    });
    assert.equal(live.ok, false);

    const member = authorizeLiveStateReader({
      sessionRole: "Admin",
      tenantRoles: ["Parent/Guardian"],
    });
    assert.equal(member.ok, true);
    if (member.ok) assert.equal(member.role, "Parent/Guardian");
  });
});

describe("intercom and route wiring", () => {
  it("ignores a foreign Admin session when the tenant profile is missing or is a parent", () => {
    assert.deepEqual(
      resolveIntercomTenantRole({ sessionRole: "Admin", profileRole: null }),
      { ok: false }
    );
    assert.deepEqual(
      resolveIntercomTenantRole({ sessionRole: "Admin", profileRole: "Parent/Guardian" }),
      { ok: true, role: "Parent/Guardian" }
    );
    assert.deepEqual(
      resolveIntercomTenantRole({ sessionRole: "Parent/Guardian", profileRole: "Admin" }),
      { ok: true, role: "Admin" }
    );
    assert.deepEqual(
      resolveIntercomTenantRole({ sessionRole: "SuperAdmin", profileRole: null }),
      { ok: true, role: "SuperAdmin" }
    );
  });

  it("checks roster, label, and live-state routes against the target tenant before data access", () => {
    const roster = readFileSync(
      fileURLToPath(
        new URL("../../app/[tenant]/(main)/production/[id]/roster/page.tsx", import.meta.url)
      ),
      "utf8"
    );
    const rosterGuard = roster.indexOf('requirePermission(tenant, "manage_casting", showId)');
    const directoryRead = roster.indexOf("getPeople(tenant)");
    assert.ok(rosterGuard > -1);
    assert.ok(directoryRead > rosterGuard);

    const labels = readFileSync(
      fileURLToPath(new URL("../../app/api/inventory/labels/pdf/route.ts", import.meta.url)),
      "utf8"
    );
    const handler = labels.slice(labels.indexOf("export async function GET"));
    assert.ok(handler.indexOf("requireStaffAccess(tenant)") < handler.indexOf("isPostgresEnabled()"));

    const liveState = readFileSync(
      fileURLToPath(
        new URL("../../app/api/productions/[productionId]/live-state/route.ts", import.meta.url)
      ),
      "utf8"
    );
    assert.equal(liveState.includes("isAdminRole"), false);
    assert.match(liveState, /authorizeLiveStateReader/);

    const guard = readFileSync(
      fileURLToPath(new URL("../../app/lib/auth-guard.ts", import.meta.url)),
      "utf8"
    );
    assert.equal(guard.includes("hasPermission(user.role"), false);
    assert.match(guard, /getTenantAccessProfilePg/);
    assert.match(guard, /requireStaffAccess\(\s*tenant: string/);
    assert.match(guard, /requireAdminAccess\(\s*tenant: string/);
  });

  it("enforces session and authorization checks in daily-call, script-revisions, actions, and /api/checkout", () => {
    const dailyCall = readFileSync(
      fileURLToPath(new URL("../../app/actions/daily-call.ts", import.meta.url)),
      "utf8"
    );
    const dailyCallFn = dailyCall.slice(dailyCall.indexOf("export async function loadDailyCallBundleInternal"));
    const dailyCallPermIdx = dailyCallFn.indexOf('requirePermission(');
    const dailyCallOrgIdx = dailyCallFn.indexOf("getOrganizationBySlugPg(");
    assert.ok(dailyCallPermIdx > -1 && dailyCallOrgIdx > dailyCallPermIdx);
    assert.match(dailyCallFn, /"view_cast_list"/);

    const scriptRevisions = readFileSync(
      fileURLToPath(new URL("../../app/actions/script-revisions.ts", import.meta.url)),
      "utf8"
    );
    const revFn = scriptRevisions.slice(
      scriptRevisions.indexOf("export async function getScriptRevisionsPg"),
      scriptRevisions.indexOf("export async function publishScriptRevisionAction")
    );
    assert.ok(revFn.indexOf("requireAuthenticatedUser()") > -1);
    assert.ok(revFn.indexOf("authorizeLiveStateReader(") > -1);
    assert.ok(revFn.indexOf("authorizeLiveStateReader(") < revFn.indexOf("getOrganizationBySlugPg("));

    const libActions = readFileSync(
      fileURLToPath(new URL("../../app/lib/actions.ts", import.meta.url)),
      "utf8"
    );
    const seasonFn = libActions.slice(
      libActions.indexOf("export async function getSeasonBoard"),
      libActions.indexOf("export async function submitProposalAction")
    );
    assert.ok(seasonFn.indexOf("requireStaffAccess(tenant)") > -1);
    assert.ok(seasonFn.indexOf("requireStaffAccess(tenant)") < seasonFn.indexOf("getSeasonBoardPg("));

    const libSwitchFn = libActions.slice(
      libActions.indexOf("export async function switchProduction"),
      libActions.indexOf("export async function markStepComplete")
    );
    assert.ok(libSwitchFn.indexOf("requireAuthenticatedUser()") > -1);
    assert.match(libSwitchFn, /sanitizeRelativeRedirectPath/);

    const rootActions = readFileSync(
      fileURLToPath(new URL("../../app/actions.ts", import.meta.url)),
      "utf8"
    );
    const rootSwitch = rootActions.slice(
      rootActions.indexOf("export async function switchProduction"),
      rootActions.indexOf("export async function switchProductionDirect")
    );
    const rootSwitchDirect = rootActions.slice(
      rootActions.indexOf("export async function switchProductionDirect")
    );
    assert.ok(rootSwitch.indexOf("requireAuthenticatedUser()") > -1);
    assert.ok(rootSwitchDirect.indexOf("requireAuthenticatedUser()") > -1);

    const checkout = readFileSync(
      fileURLToPath(new URL("../../app/api/checkout/route.ts", import.meta.url)),
      "utf8"
    );
    assert.ok(checkout.indexOf("getAuditionGuardContextPg(") < checkout.indexOf("getCheckoutDetailsPg("));
    assert.ok(checkout.indexOf("requirePermission(tenant, 'manage_casting'") < checkout.indexOf("getCheckoutDetailsPg("));
    assert.ok(checkout.indexOf("householdOwnsExternalPersonPg(") < checkout.indexOf("getCheckoutDetailsPg("));
    assert.ok(checkout.indexOf("authorizeOwnedOrCasting(") < checkout.indexOf("getCheckoutDetailsPg("));
  });
});

describe("tenant workspace admission", () => {
  it("denies an ordinary signed-in user when the tenant profile is missing", () => {
    for (const sessionRole of ["Parent/Guardian", "Student", "User", "Guest", null, ""]) {
      assert.deepEqual(
        resolveTenantWorkspaceAdmission({
          sessionRole,
          profileRole: null,
        }),
        { ok: false }
      );
    }
  });

  it("denies a Staff-like or Admin session role from another tenant when the tenant profile is missing", () => {
    for (const sessionRole of [
      "Staff",
      "Director",
      "Production Coordinator",
      "Stage Manager",
      "Teacher",
      "Volunteer",
      "Admin",
      "Executive Director",
    ]) {
      assert.deepEqual(
        resolveTenantWorkspaceAdmission({
          sessionRole,
          profileRole: null,
        }),
        { ok: false }
      );
    }
  });

  it("admits a user with a requested-tenant profile using the tenant profile role, including Guest", () => {
    assert.deepEqual(
      resolveTenantWorkspaceAdmission({
        sessionRole: "Staff",
        profileRole: "Parent/Guardian",
      }),
      { ok: true, role: "Parent/Guardian" }
    );
    assert.deepEqual(
      resolveTenantWorkspaceAdmission({
        sessionRole: "Admin",
        profileRole: "Guest",
      }),
      { ok: true, role: "Guest" }
    );
    assert.deepEqual(
      resolveTenantWorkspaceAdmission({
        sessionRole: "Parent/Guardian",
        profileRole: "Director",
      }),
      { ok: true, role: "Director" }
    );
  });

  it("admits a legitimate platform SuperAdmin even when the tenant profile is missing", () => {
    assert.deepEqual(
      resolveTenantWorkspaceAdmission({
        sessionRole: "SuperAdmin",
        profileRole: null,
      }),
      { ok: true, role: "SuperAdmin" }
    );
    assert.deepEqual(
      resolveTenantWorkspaceAdmission({
        sessionRole: ["Parent/Guardian", "SuperAdmin"],
        profileRole: null,
      }),
      { ok: true, role: "SuperAdmin" }
    );
  });

  it("enforces tenant admission in MainLayout before loading tenant mailbox or production data", () => {
    const layout = readFileSync(
      fileURLToPath(new URL("../../app/[tenant]/(main)/layout.tsx", import.meta.url)),
      "utf8"
    );
    const loginIdx = layout.indexOf('redirect("/login")');
    const orgNotFoundIdx = layout.indexOf("notFound()");
    const profileIdx = layout.indexOf("getUserProfile(currentTenant, email)");
    const admissionIdx = layout.indexOf("resolveTenantWorkspaceAdmission(");
    const deniedIdx = layout.indexOf("<PermissionDenied");
    const mailboxIdx = layout.indexOf("getUnreadMailboxCountPg(currentTenant, email)");
    const prodIdx = layout.indexOf("getSelectedProduction(currentTenant)");

    assert.ok(loginIdx > -1);
    assert.ok(orgNotFoundIdx > loginIdx);
    assert.ok(profileIdx > orgNotFoundIdx);
    assert.ok(admissionIdx > profileIdx);
    assert.ok(deniedIdx > admissionIdx);
    assert.ok(mailboxIdx > deniedIdx);
    assert.ok(prodIdx > deniedIdx);
    assert.equal(layout.includes("preserveNonAdminSessionRole"), false);
  });
});

describe("p0-auth helper edge cases", () => {
  it("normalizes and compares emails safely in emailsMatch", () => {
    assert.equal(emailsMatch(null, "a@qa.test"), false);
    assert.equal(emailsMatch(undefined, undefined), false);
    assert.equal(emailsMatch("", ""), false);
    assert.equal(emailsMatch("  Alice@QA.TEST ", "alice@qa.test"), true);
    assert.equal(emailsMatch("alice@qa.test", "bob@qa.test"), false);
  });

  it("denies missing account and empty sessionEmail in decidePasswordChange and authorizeFamilyRead", () => {
    const missing = decidePasswordChange({
      intent: "set_password",
      accountExists: false,
      hasPassword: false,
      roles: ["Guest"],
      targetEmail: "nobody@qa.test",
      sessionEmail: null,
      token: null,
    });
    assert.equal(missing.ok, false);

    const emptyEmail = authorizeFamilyRead({
      authenticated: true,
      sessionEmail: "   ",
      requestedEmail: "parent@qa.test",
      tenantCanViewOtherHouseholds: true,
    });
    assert.equal(emptyEmail.ok, false);
  });

  it("resolves tenant-scoped roles without leaking foreign admin sessions", () => {
    assert.equal(
      resolveTenantScopedRole({ sessionRole: "Guest", profileRole: "SuperAdmin" }),
      "SuperAdmin"
    );
    assert.equal(
      resolveTenantScopedRole({ sessionRole: "Guest", profileRole: ["Director", "Staff"] }),
      "Director, Staff"
    );
    assert.equal(
      resolveTenantScopedRole({ sessionRole: "SuperAdmin", profileRole: null }),
      "SuperAdmin"
    );
    assert.equal(
      resolveTenantScopedRole({
        sessionRole: "Parent/Guardian",
        profileRole: null,
        preserveNonAdminSessionRole: true,
      }),
      "Parent/Guardian"
    );
    assert.equal(
      resolveTenantScopedRole({
        sessionRole: "Admin",
        profileRole: null,
        preserveNonAdminSessionRole: true,
        fallback: "Guest",
      }),
      "Guest"
    );
    assert.equal(
      resolveTenantScopedRole({
        sessionRole: "Admin",
        profileRole: null,
      }),
      ""
    );
  });
});
