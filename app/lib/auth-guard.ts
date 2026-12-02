import { auth } from "@/auth";
import { hasPermission, isPlatformAdminRole, type Permission } from "@/app/lib/permissions";
import { getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { getUserProductionRolePg } from "@/app/lib/db/productions-repo";
import {
  authorizeTenantAdmin,
  authorizeTenantPermission,
  authorizeTenantStaff,
} from "@/app/lib/p0-auth";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export async function getAuthenticatedUser(): Promise<AuthenticatedUser | null> {
  const session = await auth();
  if (!session?.user?.email) return null;

  const user = session.user as { id?: string; email?: string | null; name?: string | null; role?: string };
  return {
    id: String(user.id || ""),
    email: user.email || "",
    name: user.name || "",
    role: user.role || "Guest",
  };
}

export async function requireAuthenticatedUser(): Promise<
  { ok: true; user: AuthenticatedUser } | { ok: false; error: string }
> {
  const user = await getAuthenticatedUser();
  if (!user) {
    return { ok: false, error: "Unauthorized: please sign in." };
  }
  return { ok: true, user };
}

async function loadTenantRoles(tenant: string, email: string) {
  if (!email) return null;
  return getTenantAccessProfilePg(tenant, email).catch(() => null);
}

export async function requirePermission(
  tenant: string,
  permission: Permission,
  productionId?: number
): Promise<{ ok: true; user: AuthenticatedUser } | { ok: false; error: string }> {
  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return authResult;

  const { user } = authResult;
  const profile = await loadTenantRoles(tenant, user.email);
  const tenantRoles = profile?.roles ?? null;

  let productionRole: string | null = null;
  const needsProductionRole =
    Boolean(productionId) &&
    profile &&
    !isPlatformAdminRole(user.role) &&
    !isPlatformAdminRole(tenantRoles) &&
    !hasPermission((tenantRoles || []).join(", "), null, permission);

  if (needsProductionRole && profile) {
    const personId = Number(profile.id);
    if (Number.isFinite(personId) && personId > 0) {
      productionRole =
        (await getUserProductionRolePg(tenant, personId, productionId as number).catch(() => null)) ??
        null;
    }
  }

  const decision = authorizeTenantPermission({
    sessionRole: user.role,
    tenantRoles,
    productionRole,
    permission,
  });
  if (!decision.ok) return decision;
  return { ok: true, user: { ...user, role: decision.role } };
}

export async function requireStaffAccess(
  tenant: string
): Promise<{ ok: true; user: AuthenticatedUser } | { ok: false; error: string }> {
  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return authResult;

  const profile = await loadTenantRoles(tenant, authResult.user.email);
  const decision = authorizeTenantStaff({
    sessionRole: authResult.user.role,
    tenantRoles: profile?.roles ?? null,
  });
  if (!decision.ok) return decision;
  return { ok: true, user: { ...authResult.user, role: decision.role } };
}

export async function requireAdminAccess(
  tenant: string
): Promise<{ ok: true; user: AuthenticatedUser } | { ok: false; error: string }> {
  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return authResult;

  const profile = await loadTenantRoles(tenant, authResult.user.email);
  const decision = authorizeTenantAdmin({
    sessionRole: authResult.user.role,
    tenantRoles: profile?.roles ?? null,
  });
  if (!decision.ok) return decision;
  return { ok: true, user: { ...authResult.user, role: decision.role } };
}
