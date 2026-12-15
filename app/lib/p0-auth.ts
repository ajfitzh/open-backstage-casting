// Pure authorization decisions for the P0 auth and tenant-isolation fixes.
// Server actions apply these results; unit tests cover the decisions directly.

import {
  hasPermission,
  isAdminRole,
  isPlatformAdminRole,
  isStaffRole,
  type Permission,
} from "./permissions.ts";

export type PasswordTokenPurpose = "reset" | "invite" | "setup";
export type PasswordChangeIntent = "set_password" | "upgrade_guest";
export type AccountSetupState = "passwordless" | "has_password" | "unavailable";

export function isPasswordResetCompletionPurpose(
  purpose: unknown
): purpose is "reset" | "invite" {
  return purpose === "reset" || purpose === "invite";
}

export interface PasswordTokenProof {
  valid: boolean;
  purpose: PasswordTokenPurpose | null;
  email: string | null;
  expired: boolean;
  used: boolean;
}

export type AuthDecision =
  | { ok: true }
  | { ok: false; error: string };

export interface PasswordChangeDecision {
  ok: true;
  allowOverwrite: boolean;
  upgradeGuest: boolean;
  consumeToken: boolean;
}

export function normalizeAccountEmail(email: string | null | undefined): string {
  return (email || "").trim().toLowerCase();
}

export function emailsMatch(
  left: string | null | undefined,
  right: string | null | undefined
): boolean {
  const a = normalizeAccountEmail(left);
  const b = normalizeAccountEmail(right);
  return Boolean(a) && a === b;
}

export function isGuestOnlyAccount(roles: string[] | null | undefined): boolean {
  const cleaned = (roles || []).map((role) => role.trim()).filter(Boolean);
  return cleaned.length > 0 && cleaned.every((role) => role === "Guest");
}

function tokenMatchesTarget(token: PasswordTokenProof | null, targetEmail: string): boolean {
  if (!token?.valid || token.expired || token.used) return false;
  if (!token.purpose) return false;
  return emailsMatch(token.email, targetEmail);
}

export function decidePasswordChange(input: {
  intent: PasswordChangeIntent;
  accountExists: boolean;
  hasPassword: boolean;
  roles: string[];
  targetEmail: string;
  sessionEmail: string | null;
  token: PasswordTokenProof | null;
}): PasswordChangeDecision | { ok: false; error: string } {
  const targetEmail = normalizeAccountEmail(input.targetEmail);
  if (!input.accountExists || !targetEmail) {
    return { ok: false, error: "Account not found." };
  }

  const sessionMatches = emailsMatch(input.sessionEmail, targetEmail);
  const tokenMatches = tokenMatchesTarget(input.token, targetEmail);
  const purpose = tokenMatches ? input.token?.purpose ?? null : null;

  // Reset and invite links belong to completePasswordResetAction only.
  if (tokenMatches && purpose !== "setup") {
    return {
      ok: false,
      error: "This link cannot be used to set up an account.",
    };
  }

  if (!sessionMatches && !tokenMatches) {
    return {
      ok: false,
      error: "Unauthorized: a valid setup link or signed-in account is required.",
    };
  }

  if (purpose === "setup" && input.hasPassword && !sessionMatches) {
    return {
      ok: false,
      error: "This account already has a password. Sign in or reset your password.",
    };
  }

  if (input.intent === "upgrade_guest" && !isGuestOnlyAccount(input.roles)) {
    return { ok: false, error: "Only Guest accounts can be upgraded to User." };
  }

  const allowOverwrite = input.hasPassword && sessionMatches;

  return {
    ok: true,
    allowOverwrite,
    upgradeGuest: input.intent === "upgrade_guest",
    consumeToken: tokenMatches,
  };
}

export function authorizeFamilyRead(input: {
  authenticated: boolean;
  sessionEmail: string | null;
  requestedEmail: string;
  tenantCanViewOtherHouseholds: boolean;
}): { ok: true; email: string } | { ok: false; error: string } {
  if (!input.authenticated) {
    return { ok: false, error: "Unauthorized: please sign in." };
  }

  const sessionEmail = normalizeAccountEmail(input.sessionEmail);
  const requestedEmail = normalizeAccountEmail(input.requestedEmail);
  if (!sessionEmail) {
    return { ok: false, error: "Unauthorized: please sign in." };
  }

  if (input.tenantCanViewOtherHouseholds && requestedEmail) {
    return { ok: true, email: requestedEmail };
  }

  if (emailsMatch(sessionEmail, requestedEmail)) {
    return { ok: true, email: sessionEmail };
  }

  return { ok: false, error: "Forbidden: you can only view your own household." };
}

export function authorizeFamilyWrite(input: {
  authenticated: boolean;
  tenantCanEditProfiles: boolean;
  personInHousehold: boolean;
}): AuthDecision {
  if (!input.authenticated) {
    return { ok: false, error: "Unauthorized: please sign in." };
  }
  if (input.tenantCanEditProfiles || input.personInHousehold) {
    return { ok: true };
  }
  return { ok: false, error: "Forbidden: you can only update profiles in your household." };
}

export function canAccessOtherHouseholds(input: {
  sessionRole: string | null;
  tenantRoles: string[] | null;
}): boolean {
  if (isPlatformAdminRole(input.sessionRole) || isPlatformAdminRole(input.tenantRoles)) {
    return true;
  }
  if (!input.tenantRoles || input.tenantRoles.length === 0) return false;
  const role = input.tenantRoles.join(", ");
  return (
    isAdminRole(role) ||
    hasPermission(role, null, "view_sensitive_reports") ||
    hasPermission(role, null, "manage_casting")
  );
}

export function resolveActorEmail(input: {
  authenticated: boolean;
  sessionEmail: string | null;
  claimedOwnerEmail?: string | null;
  allowClaimedEmailWithoutSession: boolean;
}): { ok: true; email: string } | { ok: false; error: string } {
  const sessionEmail = normalizeAccountEmail(input.sessionEmail);
  if (input.authenticated) {
    if (!sessionEmail) return { ok: false, error: "Unauthorized: please sign in." };
    return { ok: true, email: sessionEmail };
  }

  if (input.allowClaimedEmailWithoutSession) {
    const claimed = normalizeAccountEmail(input.claimedOwnerEmail);
    if (claimed) return { ok: true, email: claimed };
  }

  return { ok: false, error: "Unauthorized: please sign in." };
}

export function authorizeOwnedOrCasting(input: {
  hasStaffCasting: boolean;
  ownsRecord: boolean;
}): AuthDecision {
  if (input.hasStaffCasting || input.ownsRecord) return { ok: true };
  return { ok: false, error: "Forbidden: you can only update records in your household." };
}

function roleList(roles: string[] | null | undefined): string {
  return (roles || []).map((role) => role.trim()).filter(Boolean).join(", ");
}

function platformBypass(sessionRole: string | null, tenantRoles: string[] | null): boolean {
  return isPlatformAdminRole(sessionRole) || isPlatformAdminRole(tenantRoles);
}

export function authorizeTenantPermission(input: {
  sessionRole: string | null;
  tenantRoles: string[] | null;
  productionRole: string | null;
  permission: Permission;
}): { ok: true; role: string } | { ok: false; error: string } {
  if (platformBypass(input.sessionRole, input.tenantRoles)) {
    return { ok: true, role: "SuperAdmin" };
  }

  const role = roleList(input.tenantRoles);
  if (!role) {
    return { ok: false, error: `Forbidden: missing "${input.permission}" permission.` };
  }

  if (hasPermission(role, input.productionRole, input.permission)) {
    return { ok: true, role };
  }

  return { ok: false, error: `Forbidden: missing "${input.permission}" permission.` };
}

export function authorizeTenantStaff(input: {
  sessionRole: string | null;
  tenantRoles: string[] | null;
}): { ok: true; role: string } | { ok: false; error: string } {
  if (platformBypass(input.sessionRole, input.tenantRoles)) {
    return { ok: true, role: "SuperAdmin" };
  }

  const role = roleList(input.tenantRoles);
  if (!role || !isStaffRole(role, null)) {
    return { ok: false, error: "Forbidden: staff access required." };
  }
  return { ok: true, role };
}

export function authorizeTenantAdmin(input: {
  sessionRole: string | null;
  tenantRoles: string[] | null;
}): { ok: true; role: string } | { ok: false; error: string } {
  if (platformBypass(input.sessionRole, input.tenantRoles)) {
    return { ok: true, role: "SuperAdmin" };
  }

  const role = roleList(input.tenantRoles);
  if (!role || !isAdminRole(role)) {
    return { ok: false, error: "Forbidden: administrator access required." };
  }
  return { ok: true, role };
}

export function authorizeLiveStateReader(input: {
  sessionRole: string | null;
  tenantRoles: string[] | null;
}): { ok: true; role: string } | { ok: false; error: string } {
  if (platformBypass(input.sessionRole, input.tenantRoles)) {
    return { ok: true, role: "SuperAdmin" };
  }
  const role = roleList(input.tenantRoles);
  if (!role) return { ok: false, error: "Forbidden" };
  return { ok: true, role };
}

function cleanRole(role: string | string[] | null | undefined): string {
  if (Array.isArray(role)) return role.map((part) => part.trim()).filter(Boolean).join(", ");
  return (role || "").trim();
}

/**
 * Role used inside a tenant. A profile in that tenant wins. SuperAdmin is the
 * only session role that applies when the profile is missing. An organization
 * Admin or Executive Director session is never copied into another tenant.
 * Other session roles are kept only when the caller still needs the previous
 * non-admin fallback (family hub, sidebar) and the profile lookup is empty.
 */
export function resolveTenantScopedRole(input: {
  sessionRole: string | string[] | null | undefined;
  profileRole: string | string[] | null | undefined;
  preserveNonAdminSessionRole?: boolean;
  fallback?: string;
}): string {
  const profileRole = cleanRole(input.profileRole);
  if (profileRole) {
    return isPlatformAdminRole(profileRole) ? "SuperAdmin" : profileRole;
  }
  if (isPlatformAdminRole(input.sessionRole)) return "SuperAdmin";

  const sessionRole = cleanRole(input.sessionRole);
  if (input.preserveNonAdminSessionRole && sessionRole && !isAdminRole(sessionRole)) {
    return sessionRole;
  }
  return input.fallback ?? "";
}

/** Simulation is a tenant-admin or platform privilege, never a foreign Admin cookie. */
export function canSimulateInTenant(input: {
  sessionRole: string | string[] | null | undefined;
  profileRole: string | string[] | null | undefined;
}): boolean {
  if (isPlatformAdminRole(input.sessionRole) || isPlatformAdminRole(input.profileRole)) {
    return true;
  }
  const profileRole = cleanRole(input.profileRole);
  if (!profileRole) return false;
  return isAdminRole(profileRole);
}

export function resolveIntercomTenantRole(input: {
  sessionRole: string | null;
  profileRole: string | null | undefined;
}): { ok: true; role: string } | { ok: false } {
  const role = resolveTenantScopedRole({
    sessionRole: input.sessionRole,
    profileRole: input.profileRole,
  });
  if (!role) return { ok: false };
  return { ok: true, role };
}

/**
 * Workspace admission decision for a tenant layout.
 * Requires a profile in the requested tenant unless the caller is a platform
 * SuperAdmin. Never preserves a non-admin session role from another tenant.
 */
export function resolveTenantWorkspaceAdmission(input: {
  sessionRole: string | string[] | null | undefined;
  profileRole: string | string[] | null | undefined;
}): { ok: true; role: string } | { ok: false } {
  const role = resolveTenantScopedRole({
    sessionRole: input.sessionRole,
    profileRole: input.profileRole,
  });
  if (!role) return { ok: false };
  return { ok: true, role };
}
