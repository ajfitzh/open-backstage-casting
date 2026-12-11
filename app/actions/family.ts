// app/actions/family.ts
"use server";
import {
  familyMembersSchema,
  studentAuditionEditSchema,
  studentMasterProfileSchema,
  updateAuditionDetailsSchema,
} from "@/app/lib/action-input-schemas";
import { formatZodError } from "@/app/lib/action-schemas";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { getAuthenticatedUser, requireAuthenticatedUser, requirePermission } from "@/app/lib/auth-guard";
import {
  getAuditionGuardContextPg,
  getFamilyMembersPg,
  householdOwnsExternalPersonPg,
  updateAuditionDetailsPg,
  updateStudentMasterProfilePg,
  type AuditionDetailsUpdate,
} from "@/app/lib/db/casting-repo";
import {
  authorizeFamilyRead,
  authorizeFamilyWrite,
  authorizeOwnedOrCasting,
  canAccessOtherHouseholds,
  resolveActorEmail,
} from "@/app/lib/p0-auth";
import {
  validateDateOfBirth,
  validateEmergencyContactPhone,
} from "@/app/lib/parent-qa-helpers";

async function householdStaffFlag(tenant: string) {
  const session = await getAuthenticatedUser();
  if (!session) return { session: null, staff: false };
  const profile = await getTenantAccessProfilePg(tenant, session.email).catch(() => null);
  return {
    session,
    staff: canAccessOtherHouseholds({
      sessionRole: session.role,
      tenantRoles: profile?.roles ?? null,
    }),
  };
}

async function assertHouseholdOrCastingForAudition(tenant: string, auditionId: number) {
  const session = await requireAuthenticatedUser();
  if (!session.ok) return session;

  const context = await getAuditionGuardContextPg(tenant, auditionId);
  if (!context) return { ok: false as const, error: "Audition not found." };

  const casting = await requirePermission(
    tenant,
    "manage_casting",
    context.productionId > 0 ? context.productionId : undefined
  );
  if (casting.ok) return { ok: true as const };

  const actor = resolveActorEmail({
    authenticated: true,
    sessionEmail: session.user.email,
    allowClaimedEmailWithoutSession: false,
  });
  if (!actor.ok) return actor;

  const owns = await householdOwnsExternalPersonPg(tenant, actor.email, context.performerId);
  return authorizeOwnedOrCasting({ hasStaffCasting: false, ownsRecord: owns });
}

// Fetch the existing audition record for editing
export async function getStudentAuditionForEdit(
  tenant: string,
  studentId: number,
  productionId: number
) {
  const parsed = studentAuditionEditSchema.safeParse({ tenant, studentId, productionId });
  if (!parsed.success) return null;

  const guard = await requireAuthenticatedUser();
  if (!guard.ok) return null;

  const casting = await requirePermission(tenant, "manage_casting", productionId);
  if (!casting.ok) {
    const owns = await householdOwnsExternalPersonPg(tenant, guard.user.email, studentId);
    const access = authorizeOwnedOrCasting({ hasStaffCasting: false, ownsRecord: owns });
    if (!access.ok) return null;
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return null;

  const db = getDb();
  const [row] = await db
    .select()
    .from(schema.auditions)
    .where(
      and(
        eq(schema.auditions.organizationId, org.id),
        eq(schema.auditions.performerId, studentId),
        eq(schema.auditions.productionId, productionId)
      )
    )
    .limit(1);

  return row ?? null;
}

// Save the updated details
export async function updateAuditionDetails(
  tenant: string,
  auditionId: number,
  updateData: AuditionDetailsUpdate
) {
  const parsed = updateAuditionDetailsSchema.safeParse({ tenant, auditionId, updateData });
  if (!parsed.success) return { success: false, error: formatZodError(parsed.error) };

  const access = await assertHouseholdOrCastingForAudition(tenant, auditionId);
  if (!access.ok) return { success: false, error: access.error };

  return await updateAuditionDetailsPg(tenant, auditionId, updateData);
}

// Fetch all people tied to the parent's email
export async function getFamilyMembers(tenant: string, email: string) {
  const parsed = familyMembersSchema.safeParse({ tenant, email });
  if (!parsed.success) return [];

  try {
    const authResult = await requireAuthenticatedUser();
    const { staff } = authResult.ok ? await householdStaffFlag(tenant) : { staff: false };
    const decision = authorizeFamilyRead({
      authenticated: authResult.ok,
      sessionEmail: authResult.ok ? authResult.user.email : null,
      requestedEmail: email,
      tenantCanViewOtherHouseholds: staff,
    });
    if (!decision.ok) return [];

    const pgMembers = await getFamilyMembersPg(tenant, decision.email);
    return pgMembers ?? [];
  } catch (error) {
    console.error("Failed to fetch family:", error);
    return [];
  }
}

// Save updates for a specific student's master profile
export async function updateStudentMasterProfile(
  tenant: string,
  personId: number,
  data: Parameters<typeof updateStudentMasterProfilePg>[2]
) {
  const parsed = studentMasterProfileSchema.safeParse({ tenant, personId, data });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  try {
    const authResult = await requireAuthenticatedUser();
    if (!authResult.ok) return { success: false as const, error: authResult.error };

    const { staff } = await householdStaffFlag(tenant);
    const personInHousehold = staff
      ? false
      : await householdOwnsExternalPersonPg(tenant, authResult.user.email, personId);
    const decision = authorizeFamilyWrite({
      authenticated: true,
      tenantCanEditProfiles: staff,
      personInHousehold,
    });
    if (!decision.ok) return { success: false as const, error: decision.error };

    const sanitizedPayload: Parameters<typeof updateStudentMasterProfilePg>[2] = { ...data };

    if (typeof data?.dateOfBirth === "string") {
      const dobCheck = validateDateOfBirth(data.dateOfBirth);
      if (!dobCheck.ok) {
        return { success: false as const, error: dobCheck.error };
      }
      sanitizedPayload.dateOfBirth = dobCheck.value;
    }

    if (typeof data?.emergencyContactPhone === "string") {
      const phoneCheck = validateEmergencyContactPhone(data.emergencyContactPhone);
      if (!phoneCheck.ok) {
        return { success: false as const, error: phoneCheck.error };
      }
      sanitizedPayload.emergencyContactPhone = phoneCheck.formatted;
    }

    const res = await updateStudentMasterProfilePg(tenant, personId, sanitizedPayload);
    if (res.success) {
      revalidatePath(`/${tenant}/settings/family`);
      revalidatePath(`/${tenant}/settings`);
    }
    return res;
  } catch (error) {
    console.error("Profile Save Error:", error);
    return { success: false, error: "Failed to connect to the database." };
  }
}
