"use server";
import {
  claimSignupSlotSchema,
  createMailboxThreadSchema,
  replyMailboxThreadSchema,
  tenantIdSchema,
  tenantOnlySchema,
  toggleThreadArchiveSchema,
  toggleThreadPinSchema,
} from "@/app/lib/action-input-schemas";
import { formatZodError } from "@/app/lib/action-schemas";

import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser } from "@/app/lib/auth-guard";
import {
  claimSignupSlotPg,
  createThreadPg,
  getThreadDetailPg,
  listThreadsForUserPg,
  postReplyPg,
  toggleThreadArchivePg,
  toggleThreadPinPg,
  unclaimSignupSlotPg,
  type CreateThreadInput,
  type PendingAttachmentInput,
} from "@/app/lib/db/messaging-repo";
import { sendMailboxNotificationEmails } from "@/app/lib/messaging-email";
import { buildMailboxSmsBody, sendBulkOptedInSms } from "@/app/lib/sms";
import { buildMessagePreview } from "@/app/lib/messaging-helpers";

export async function getMailboxBootstrapAction(tenant: string) {
  const parsed = tenantOnlySchema.safeParse({ tenant });
  if (!parsed.success) return { ok: false as const, error: formatZodError(parsed.error) };

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return { ok: false as const, error: authResult.error };

  const result = await listThreadsForUserPg(tenant, authResult.user.email);
  if (!result) {
    return {
      ok: false as const,
      error: "We couldn't find your profile in this organization.",
    };
  }
  return { ok: true as const, ...result };
}

export async function getThreadDetailAction(tenant: string, threadId: number) {
  const parsed = tenantIdSchema("threadId").safeParse({ tenant, threadId });
  if (!parsed.success) return { ok: false as const, error: formatZodError(parsed.error) };

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return { ok: false as const, error: authResult.error };

  const detail = await getThreadDetailPg(tenant, authResult.user.email, threadId);
  if (!detail) {
    return { ok: false as const, error: "Message thread not found or access denied." };
  }
  return { ok: true as const, detail };
}

export async function createMailboxThreadAction(tenant: string, input: CreateThreadInput) {
  const parsed = createMailboxThreadSchema.safeParse({ tenant, input });
  if (!parsed.success) return { ok: false as const, error: formatZodError(parsed.error) };

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return { ok: false as const, error: authResult.error };

  const result = await createThreadPg(tenant, authResult.user.email, input);
  if (!result.ok) return result;

  if (input.sendEmailNotification && result.recipientEmails.length > 0) {
    await sendMailboxNotificationEmails({
      orgName: result.orgName,
      orgSlug: tenant,
      senderName: result.senderName,
      subject: input.subject.trim(),
      bodyPreview: buildMessagePreview(input.body, 320),
      recipientEmails: result.recipientEmails,
      hasSignupSheet: Boolean(input.signupSheet && input.signupSheet.slots.length > 0),
      hasAttachments: Boolean(input.attachments && input.attachments.length > 0),
    });
  }

  if (input.sendSmsNotification && result.recipientSmsCandidates.length > 0) {
    const smsBody = buildMailboxSmsBody({
      orgName: result.orgName,
      senderName: result.senderName,
      subject: input.subject.trim(),
      bodyPreview: buildMessagePreview(input.body, 220),
    });
    await sendBulkOptedInSms(result.recipientSmsCandidates, smsBody);
  }

  revalidatePath(`/${tenant}/messages`);
  return { ok: true as const, threadId: result.threadId };
}

export async function replyToMailboxThreadAction(
  tenant: string,
  input: {
    threadId: number;
    body: string;
    targetParentPersonId?: number | null;
    attachments?: PendingAttachmentInput[];
  }
) {
  const parsed = replyMailboxThreadSchema.safeParse({ tenant, input });
  if (!parsed.success) return { ok: false as const, error: formatZodError(parsed.error) };

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return { ok: false as const, error: authResult.error };

  const result = await postReplyPg(tenant, authResult.user.email, input);
  if (!result.ok) return result;

  revalidatePath(`/${tenant}/messages`);
  return result;
}

export async function claimSignupSlotAction(
  tenant: string,
  slotId: number,
  options?: { note?: string; studentPersonId?: number | null }
) {
  const parsed = claimSignupSlotSchema.safeParse({ tenant, slotId, options });
  if (!parsed.success) return { ok: false as const, error: formatZodError(parsed.error) };

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return { ok: false as const, error: authResult.error };

  const result = await claimSignupSlotPg(tenant, authResult.user.email, slotId, options);
  if (!result.ok) return result;

  revalidatePath(`/${tenant}/messages`);
  return result;
}

export async function unclaimSignupSlotAction(tenant: string, slotId: number) {
  const parsed = tenantIdSchema("slotId").safeParse({ tenant, slotId });
  if (!parsed.success) return { ok: false as const, error: formatZodError(parsed.error) };

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return { ok: false as const, error: authResult.error };

  const result = await unclaimSignupSlotPg(tenant, authResult.user.email, slotId);
  if (!result.ok) return result;

  revalidatePath(`/${tenant}/messages`);
  return result;
}

export async function toggleThreadArchiveAction(
  tenant: string,
  threadId: number,
  archived: boolean
) {
  const parsed = toggleThreadArchiveSchema.safeParse({ tenant, threadId, archived });
  if (!parsed.success) return { ok: false as const, error: formatZodError(parsed.error) };

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return { ok: false as const, error: authResult.error };

  const result = await toggleThreadArchivePg(
    tenant,
    authResult.user.email,
    threadId,
    archived
  );
  if (!result.ok) return result;

  revalidatePath(`/${tenant}/messages`);
  return result;
}

export async function toggleThreadPinAction(
  tenant: string,
  threadId: number,
  pinned: boolean
) {
  const parsed = toggleThreadPinSchema.safeParse({ tenant, threadId, pinned });
  if (!parsed.success) return { ok: false as const, error: formatZodError(parsed.error) };

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return { ok: false as const, error: authResult.error };

  const result = await toggleThreadPinPg(tenant, authResult.user.email, threadId, pinned);
  if (!result.ok) return result;

  revalidatePath(`/${tenant}/messages`);
  return result;
}
