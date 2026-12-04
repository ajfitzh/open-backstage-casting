// app/actions/audition-panel.ts
"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { Resend } from "resend";
import { isPostgresEnabled } from "@/db";
import { requirePermission } from "@/app/lib/auth-guard";
import { getUserProductionRole } from "@/app/lib/baserow";
import {
  bulkCreateAuditionSlotsPg,
  getAuditionDeckDataPg,
  loadCallbackInviteRecipientsPg,
  markCallbackAuditionsNotifiedPg,
  saveAuditionVideoPg,
  saveGroupDanceVideoPg,
  saveJudgeBallotPg,
  updateCallbackStatusPg,
} from "@/app/lib/db/audition-panel-repo";
import type { AuditionRound, VideoKind } from "@/app/lib/audition-workflow-helpers";
import {
  buildCallbackInviteEmail,
  evaluateCallbackResendGuard,
  type CallbackInviteDetails,
} from "@/app/lib/audition-email";
import {
  bulkCreateAuditionSlotsSchema,
  fetchAuditionDeckDataSchema,
  formatZodError,
  saveAuditionVideoSchema,
  saveGroupDanceVideoSchema,
  saveJudgeBallotSchema,
  sendPanelCallbackInvitesSchema,
  toggleCallbackSelectionSchema,
} from "@/app/lib/action-schemas";

export async function fetchAuditionDeckData(
  tenant: string,
  productionId: number,
  callbacksOnly = false
) {
  const parsed = fetchAuditionDeckDataSchema.safeParse({ tenant, productionId, callbacksOnly });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const data = await getAuditionDeckDataPg(parsed.data.tenant, parsed.data.productionId, {
    callbacksOnly: parsed.data.callbacksOnly ?? false,
  });
  if (!data) return { success: false as const, error: "Organization not found." };

  return { success: true as const, ...data };
}

export async function saveJudgeBallotAction(
  tenant: string,
  productionId: number,
  auditionId: number,
  input: {
    round?: AuditionRound;
    judgeRoleOverride?: string;
    vocalScore?: number | null;
    actingScore?: number | null;
    danceScore?: number | null;
    stagePresenceScore?: number | null;
    callbackVote?: string | null;
    suggestedRoles?: string;
    notes?: string;
  }
) {
  const parsed = saveJudgeBallotSchema.safeParse({ tenant, productionId, auditionId, input });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  let effectiveRole = parsed.data.input.judgeRoleOverride?.trim() || "";
  if (!effectiveRole && guard.user.id && !Number.isNaN(Number(guard.user.id))) {
    const prodRole = await getUserProductionRole(
      parsed.data.tenant,
      Number(guard.user.id),
      parsed.data.productionId
    );
    if (prodRole) effectiveRole = prodRole;
  }
  if (!effectiveRole) effectiveRole = guard.user.role || "Judge";

  const res = await saveJudgeBallotPg(
    parsed.data.tenant,
    parsed.data.productionId,
    parsed.data.auditionId,
    {
      email: guard.user.email,
      name: guard.user.name || guard.user.email,
      role: effectiveRole,
    },
    parsed.data.input
  );

  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/callbacks`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/casting`);
  }

  return res;
}

export async function saveAuditionVideoAction(
  tenant: string,
  productionId: number,
  auditionId: number,
  videoKind: VideoKind,
  videoUrl: string | null
) {
  const parsed = saveAuditionVideoSchema.safeParse({
    tenant,
    productionId,
    auditionId,
    videoKind,
    videoUrl,
  });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const normalizedUrl = parsed.data.videoUrl ? parsed.data.videoUrl : null;
  const res = await saveAuditionVideoPg(
    parsed.data.tenant,
    parsed.data.auditionId,
    parsed.data.videoKind,
    normalizedUrl
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/callbacks`);
  }
  return res;
}

export async function saveGroupDanceVideoAction(
  tenant: string,
  productionId: number,
  auditionIds: number[],
  videoUrl: string | null
) {
  const parsed = saveGroupDanceVideoSchema.safeParse({
    tenant,
    productionId,
    auditionIds,
    videoUrl,
  });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const normalizedUrl = parsed.data.videoUrl ? parsed.data.videoUrl : null;
  const res = await saveGroupDanceVideoPg(
    parsed.data.tenant,
    parsed.data.auditionIds,
    normalizedUrl
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/callbacks`);
  }
  return res;
}

export async function toggleCallbackSelectionAction(
  tenant: string,
  productionId: number,
  auditionId: number,
  isCalledBack: boolean,
  callbackGroup?: string
) {
  const parsed = toggleCallbackSelectionSchema.safeParse({
    tenant,
    productionId,
    auditionId,
    isCalledBack,
    callbackGroup,
  });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const res = await updateCallbackStatusPg(
    parsed.data.tenant,
    parsed.data.auditionId,
    parsed.data.isCalledBack,
    parsed.data.callbackGroup
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/callbacks`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/roster`);
  }
  return res;
}

export async function bulkCreateAuditionSlotsAction(
  tenant: string,
  productionId: number,
  slots: Array<{ timeLabel: string; dateTime: string; capacity: number }>
) {
  const parsed = bulkCreateAuditionSlotsSchema.safeParse({ tenant, productionId, slots });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_auditions", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  const res = await bulkCreateAuditionSlotsPg(
    parsed.data.tenant,
    parsed.data.productionId,
    parsed.data.slots
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
    revalidatePath(`/${parsed.data.tenant}/audition-form`);
  }
  return res;
}

async function buildCallbackPortalUrl(): Promise<string> {
  try {
    const hdrs = await headers();
    const host = hdrs.get("x-forwarded-host") || hdrs.get("host");
    const proto = hdrs.get("x-forwarded-proto") || "https";
    if (host) return `${proto}://${host}/portal`;
  } catch {
    // Fallback when invoked outside a Next.js request context
  }
  return "https://open-backstage.org/portal";
}

export async function sendCallbackInvitesAction(
  tenant: string,
  productionId: number,
  auditionIds: number[],
  callbackDetails: CallbackInviteDetails
) {
  const parsed = sendPanelCallbackInvitesSchema.safeParse({
    tenant,
    productionId,
    auditionIds,
    callbackDetails,
  });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_casting",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }
  if (!process.env.RESEND_API_KEY) {
    return {
      success: false as const,
      error: "RESEND_API_KEY is not configured on this server.",
    };
  }

  const loaded = await loadCallbackInviteRecipientsPg(
    parsed.data.tenant,
    parsed.data.productionId,
    parsed.data.auditionIds
  );
  if (!loaded.success) {
    return { success: false as const, error: loaded.error };
  }
  if (loaded.recipients.length === 0) {
    return { success: false as const, error: "No matching audition records were found." };
  }

  const resendCheck = evaluateCallbackResendGuard(
    loaded.recipients,
    parsed.data.callbackDetails.confirmResend
  );
  if (resendCheck.blocked) {
    return {
      success: false as const,
      requiresConfirmation: true as const,
      alreadyNotifiedNames: resendCheck.alreadyNotifiedNames,
      error: `${resendCheck.alreadyNotifiedNames.length} selected performer(s) were already notified. Confirm resend to email them again.`,
    };
  }

  const withEmails = loaded.recipients.filter((r) => r.emails.length > 0);
  const skippedNoEmail = loaded.recipients.length - withEmails.length;
  if (withEmails.length === 0) {
    return {
      success: false as const,
      error: "None of the selected performers have a student or guardian email on file.",
    };
  }

  const resend = new Resend(process.env.RESEND_API_KEY);
  const from = process.env.EMAIL_FROM_ADDRESS || "Casting Team <casting@open-backstage.org>";
  const portalUrl = await buildCallbackPortalUrl();

  let sent = 0;
  let failed = 0;
  const sentPkIds: number[] = [];
  const notifiedAuditionIds: number[] = [];

  for (const recipient of withEmails) {
    const { subject, html } = buildCallbackInviteEmail({
      orgName: loaded.orgName,
      showTitle: loaded.showTitle,
      studentName: recipient.studentName,
      callbackGroup: recipient.callbackGroup,
      dateTime: parsed.data.callbackDetails.dateTime,
      location: parsed.data.callbackDetails.location,
      prepNotes: parsed.data.callbackDetails.prepNotes,
      portalUrl,
    });

    try {
      const { error } = await resend.emails.send({
        from,
        to: recipient.emails,
        subject,
        html,
      });
      if (error) {
        console.error("[CallbackInvite] Resend error for", recipient.studentName, error);
        failed += 1;
      } else {
        sent += 1;
        sentPkIds.push(recipient.auditionPkId);
        notifiedAuditionIds.push(recipient.auditionExternalId);
      }
    } catch (err) {
      console.error("[CallbackInvite] Failed for", recipient.studentName, err);
      failed += 1;
    }
  }

  const notifiedAt = new Date();
  if (sentPkIds.length > 0) {
    await markCallbackAuditionsNotifiedPg(parsed.data.tenant, sentPkIds, notifiedAt);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/callbacks`);
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/auditions`);
  }

  return {
    success: true as const,
    sent,
    failed,
    skippedNoEmail,
    notifiedAt: notifiedAt.toISOString(),
    notifiedAuditionIds,
  };
}

