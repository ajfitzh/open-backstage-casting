// app/actions/auditions.ts
"use server";

import { Resend } from 'resend';
import {
  getExistingAuditions as getExistingAuditionsData,
  getShowById,
} from "@/app/lib/baserow";
import {
  acceptRoleAndSignPg,
  cancelAuditionPg,
  getAuditionGuardContextPg,
  getRoleAcceptanceEmailContextPg,
  householdOwnsExternalPersonPg,
  saveAuditionScorePg,
  saveCongratsAdPg,
  saveStudentBioPg,
  saveTicketsSoldPg,
  submitRealAuditionPg,
} from "@/app/lib/db/casting-repo";
import {
  buildAuditionConfirmationEmail,
  buildRoleAcceptanceEmail,
} from "@/app/lib/audition-email";
import { issueAccountSetupTokenPg } from "@/app/lib/db/core-repo";
import { getAuthenticatedUser, requirePermission } from "@/app/lib/auth-guard";
import {
  authorizeOwnedOrCasting,
  resolveActorEmail,
  type AccountSetupState,
} from "@/app/lib/p0-auth";

async function assertCastingOrHousehold(
  tenant: string,
  productionId: number,
  performerId: number,
  claimedOwnerEmail?: string | null,
  allowGuestOwnerEmail = false
) {
  const casting = await requirePermission(tenant, "manage_casting", productionId > 0 ? productionId : undefined);
  if (casting.ok) return { ok: true as const };

  const session = await getAuthenticatedUser();
  const actor = resolveActorEmail({
    authenticated: Boolean(session),
    sessionEmail: session?.email ?? null,
    claimedOwnerEmail,
    allowClaimedEmailWithoutSession: allowGuestOwnerEmail,
  });
  if (!actor.ok) return actor;

  const owns = await householdOwnsExternalPersonPg(tenant, actor.email, performerId);
  return authorizeOwnedOrCasting({ hasStaffCasting: false, ownsRecord: owns });
}

function getResend() {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("Missing RESEND_API_KEY environment variable.");
  }
  return new Resend(apiKey);
}

// 1. Save the Program Bio
export async function saveStudentBio(tenant: string, auditionId: number, bio: string) {
  const access = await assertAuditionHouseholdAccess(tenant, auditionId);
  if (!access.ok) return { error: true, success: false, message: access.error };
  return await saveStudentBioPg(tenant, auditionId, bio);
}

// 2. Save the Congrats Ad
export async function saveCongratsAd(tenant: string, auditionId: number, adText: string) {
  const access = await assertAuditionHouseholdAccess(tenant, auditionId);
  if (!access.ok) return { error: true, success: false, message: access.error };
  return await saveCongratsAdPg(tenant, auditionId, adText);
}

// 3. Update Tickets Sold
export async function saveTicketsSold(
  tenant: string,
  studentId: number,
  productionId: number,
  tickets: number
) {
  const access = await assertCastingOrHousehold(tenant, productionId, studentId);
  if (!access.ok) return { error: access.error, success: false };
  return await saveTicketsSoldPg(tenant, studentId, productionId, tickets);
}

async function assertAuditionHouseholdAccess(tenant: string, auditionId: number, ownerEmail?: string | null, allowGuestOwnerEmail = false) {
  const context = await getAuditionGuardContextPg(tenant, auditionId);
  if (!context) return { ok: false as const, error: "Audition not found." };
  const access = await assertCastingOrHousehold(
    tenant,
    context.productionId,
    context.performerId,
    ownerEmail,
    allowGuestOwnerEmail
  );
  if (!access.ok) return access;
  return { ok: true as const, context };
}

/**
 * Keeps PostgreSQL-backed audition lookup on the server boundary while the
 * public audition wizard remains a client component.
 */
export async function lookupExistingAuditions(
  tenant: string,
  email: string,
  productionId: number
) {
  const normalizedTenant = tenant.trim();
  const normalizedEmail = email
    .trim()
    .toLowerCase();

  if (
    !normalizedTenant ||
    !normalizedEmail ||
    !Number.isInteger(productionId) ||
    productionId <= 0
  ) {
    return [];
  }

  return getExistingAuditionsData(
    normalizedTenant,
    normalizedEmail,
    productionId
  );
}

export async function submitRealAudition(
  tenant: string,
  productionId: number,
  formData: any,
  lookupEmail: string
) {
  try {
    const pgRes = await submitRealAuditionPg(tenant, productionId, formData, lookupEmail);
    if (!pgRes.success) return { success: false, error: pgRes.error };

    let showTitle = "Our Upcoming Production";
    try {
      const showObj = await getShowById(tenant, productionId);
      if (showObj?.title) showTitle = showObj.title;
    } catch (e) {
      console.error("Could not fetch show title for email", e);
    }

    if (process.env.RESEND_API_KEY) {
      try {
        const emailPayload = buildAuditionConfirmationEmail({
          firstName: pgRes.firstName,
          lastName: pgRes.lastName,
          showTitle,
          auditionNumber: pgRes.auditionNumber,
          slotLabel: pgRes.slotLabel,
          songTitle: formData.songTitle,
        });
        await getResend().emails.send({
          from: process.env.EMAIL_FROM_ADDRESS || 'Casting Team <casting@open-backstage.org>',
          to: lookupEmail,
          subject: emailPayload.subject,
          html: emailPayload.html,
        });
      } catch (emailError) {
        console.error("Audition Confirmation Email failed:", emailError);
      }
    }

    let accountSetup: AccountSetupState = "unavailable";
    let setupToken: string | null = null;
    try {
      const issued = await issueAccountSetupTokenPg(tenant, lookupEmail);
      if (issued.status === "passwordless") {
        accountSetup = "passwordless";
        setupToken = issued.token;
      } else if (issued.status === "has_password") {
        accountSetup = "has_password";
      }
    } catch (tokenError) {
      console.error("Audition account setup token failed:", tokenError);
    }

    return {
      success: true,
      auditionId: pgRes.auditionId,
      auditionNumber: pgRes.auditionNumber,
      accountSetup,
      setupToken,
    };
  } catch (error) {
    console.error("Submission Error:", error);
    return { success: false, error: "Submission failed." };
  }
}

export async function cancelAudition(
  tenant: string,
  auditionId: number,
  ownerEmail?: string | null
) {
  try {
    const access = await assertAuditionHouseholdAccess(tenant, auditionId, ownerEmail, true);
    if (!access.ok) return { success: false as const, error: access.error };
    return await cancelAuditionPg(tenant, auditionId);
  } catch (error) {
    console.error("Cancellation Error:", error);
    return { success: false, error: "Failed to cancel audition." };
  }
}

export async function saveAuditionScore(
  tenant: string,
  auditionId: number,
  scores: { vocal: number; acting: number; dance: number; presence: number; notes: string },
  judgeRole: string
) {
  try {
    const context = await getAuditionGuardContextPg(tenant, auditionId);
    if (!context) return { success: false as const, error: "Audition not found." };
    const guard = await requirePermission(
      tenant,
      "manage_casting",
      context.productionId > 0 ? context.productionId : undefined
    );
    if (!guard.ok) return { success: false as const, error: guard.error };
    return await saveAuditionScorePg(tenant, auditionId, scores, judgeRole);
  } catch (error) {
    console.error("Scoring Error:", error);
    return { success: false, error: "Failed to connect to database." };
  }
}

export async function acceptRoleAndSign(
  tenant: string,
  auditionId: number,
  _studentName: string,
  _roleName: string,
  _showTitle: string,
  _parentEmail: string,
  signatures: string
) {
  try {
    const access = await assertAuditionHouseholdAccess(tenant, auditionId);
    if (!access.ok) return { success: false as const, error: access.error };

    const pgRes = await acceptRoleAndSignPg(tenant, auditionId, signatures);
    if (!pgRes.success) return pgRes;

    if (process.env.RESEND_API_KEY) {
      try {
        const emailContext = await getRoleAcceptanceEmailContextPg(tenant, auditionId);
        if (emailContext && emailContext.guardianEmails.length > 0) {
          const emailPayload = buildRoleAcceptanceEmail({
            studentName: emailContext.studentName,
            roleName: emailContext.roleName,
            showTitle: emailContext.showTitle,
          });
          await getResend().emails.send({
            from: process.env.EMAIL_FROM_ADDRESS || 'Casting Team <casting@open-backstage.org>',
            to: emailContext.guardianEmails,
            subject: emailPayload.subject,
            html: emailPayload.html,
          });
        }
      } catch (emailError) {
        console.error("Welcome Email failed:", emailError);
      }
    }

    return { success: true };
  } catch (error) {
    console.error("Acceptance Error:", error);
    return { success: false, error: "Failed to connect to the database." };
  }
}
