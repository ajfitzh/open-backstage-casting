"use server";
import {
  personProfileLookupSchema,
} from "@/app/lib/action-input-schemas";
import { formatZodError } from "@/app/lib/action-schemas";

import { cookies } from "next/headers";
import { auth } from "@/auth";
import { isPostgresEnabled } from "@/db";
import { canViewContactInfo } from "@/app/lib/permissions";
import { canSimulateInTenant, resolveTenantScopedRole } from "@/app/lib/p0-auth";
import { getUserProductionRole, getUserProfile } from "@/app/lib/baserow";
import { SIM_GLOBAL_ROLE_COOKIE, SIM_PROD_ROLE_COOKIE } from "@/app/lib/simulation-cookies";
import {
  getPersonProfilePg,
  type PersonProfileData,
} from "@/app/lib/db/person-profile-repo";

export async function getPersonProfileAction(
  tenant: string,
  lookup: {
    personId?: number | null;
    name?: string | null;
    email?: string | null;
    productionId?: number | null;
  },
  productionId?: number | null
): Promise<{ ok: boolean; profile?: PersonProfileData | null; error?: string }> {
  const parsed = personProfileLookupSchema.safeParse({ tenant, lookup, productionId });
  if (!parsed.success) return { ok: false, error: formatZodError(parsed.error) };

  const session = await auth();
  if (!session?.user) {
    return { ok: false, error: "Sign in required to view person details." };
  }

  if (!isPostgresEnabled()) {
    return { ok: true, profile: null };
  }

  const sessionUser = session.user as { id?: string | number; role?: string; email?: string | null };
  const realSessionRole = sessionUser.role || "Student";
  const userProfile = sessionUser.email
    ? await getUserProfile(tenant, sessionUser.email).catch(() => null)
    : null;
  const realGlobalRole = resolveTenantScopedRole({
    sessionRole: realSessionRole,
    profileRole: userProfile?.role,
    preserveNonAdminSessionRole: true,
    fallback: "Student",
  });

  const canSimulate = canSimulateInTenant({
    sessionRole: realSessionRole,
    profileRole: userProfile?.role,
  });
  const cookieStore = await cookies();
  const simGlobalCookie = canSimulate ? cookieStore.get(SIM_GLOBAL_ROLE_COOKIE)?.value || null : null;
  const simProdCookie = canSimulate ? cookieStore.get(SIM_PROD_ROLE_COOKIE)?.value || null : null;

  const effectiveGlobalRole = simGlobalCookie || realGlobalRole;

  const resolvedProdId = productionId ?? lookup.productionId ?? null;
  let effectiveProductionRole: string | null = null;

  if (simProdCookie !== null) {
    effectiveProductionRole = simProdCookie === "None" ? null : simProdCookie;
  } else if (!simGlobalCookie && !canViewContactInfo(effectiveGlobalRole)) {
    const numericUserId = Number(userProfile?.id || sessionUser.id);
    if (resolvedProdId && Number.isFinite(resolvedProdId) && resolvedProdId > 0 && Number.isFinite(numericUserId) && numericUserId > 0) {
      effectiveProductionRole = await getUserProductionRole(tenant, numericUserId, resolvedProdId).catch(() => null);
    }
  }

  const includePrivateFields = canViewContactInfo(effectiveGlobalRole, effectiveProductionRole);

  try {
    const profile = await getPersonProfilePg(tenant, lookup, includePrivateFields);
    return { ok: true, profile };
  } catch (err) {
    console.error("[PersonProfile] Failed to load profile:", err);
    return { ok: false, error: "Could not load person profile." };
  }
}
