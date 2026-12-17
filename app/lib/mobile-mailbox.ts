import {
  getThreadDetailPg,
  listThreadsForUserPg,
  type MailboxMessageDTO,
  type MailboxSignupSheetDTO,
  type MailboxSignupSlotDTO,
  type MailboxThreadSummaryDTO,
} from "@/app/lib/db/messaging-repo";

export interface MobileThreadSummary {
  id: number;
  kind: MailboxThreadSummaryDTO["kind"];
  replyPolicy: MailboxThreadSummaryDTO["replyPolicy"];
  subject: string;
  productionId: number | null;
  productionTitle: string | null;
  isUnread: boolean;
  lastMessageAt: string;
  lastMessagePreview: string;
  createdByName: string;
  hasSignupSheet: boolean;
  signupFilledCount: number;
  signupTotalCapacity: number;
}

export interface MobileMessage {
  id: number;
  senderName: string;
  body: string;
  createdAt: string;
}

export interface MobileSignupSlot {
  id: number;
  label: string;
  filled: boolean;
}

export interface MobileSignupSheet {
  id: number;
  title: string;
  slots: MobileSignupSlot[];
}

export interface MobileMailboxList {
  tenant: string;
  orgName: string;
  unreadCount: number;
  threads: MobileThreadSummary[];
}

export interface MobileThreadDetail {
  thread: MobileThreadSummary;
  messages: MobileMessage[];
  signupSheets: MobileSignupSheet[];
  canReply: boolean;
  replyDisabledReason: string | null;
}

export function mapThreadSummary(thread: MailboxThreadSummaryDTO): MobileThreadSummary {
  return {
    id: thread.id,
    kind: thread.kind,
    replyPolicy: thread.replyPolicy,
    subject: thread.subject,
    productionId: thread.productionId,
    productionTitle: thread.productionTitle,
    isUnread: thread.isUnread,
    lastMessageAt: thread.lastMessageAt,
    lastMessagePreview: thread.lastMessagePreview,
    createdByName: thread.createdByName,
    hasSignupSheet: thread.hasSignupSheet,
    signupFilledCount: thread.signupFilledCount,
    signupTotalCapacity: thread.signupTotalCapacity,
  };
}

export function mapMessage(message: MailboxMessageDTO): MobileMessage {
  return {
    id: message.id,
    senderName: message.senderName,
    body: message.body,
    createdAt: message.createdAt,
  };
}

export function mapSignupSlot(slot: MailboxSignupSlotDTO): MobileSignupSlot {
  return {
    id: slot.id,
    label: slot.label,
    filled: slot.claims.length > 0,
  };
}

export function mapSignupSheet(sheet: MailboxSignupSheetDTO): MobileSignupSheet {
  return {
    id: sheet.id,
    title: sheet.title,
    slots: sheet.slots.map(mapSignupSlot),
  };
}

export async function loadMobileMailbox(
  tenant: string,
  email: string
): Promise<MobileMailboxList | null> {
  const result = await listThreadsForUserPg(tenant, email);
  if (!result) return null;

  return {
    tenant,
    orgName: result.context.orgName,
    unreadCount: result.unreadCount,
    threads: result.threads.map(mapThreadSummary),
  };
}

export async function loadMobileThread(
  tenant: string,
  email: string,
  threadId: number
): Promise<MobileThreadDetail | null> {
  const detail = await getThreadDetailPg(tenant, email, threadId);
  if (!detail) return null;

  return {
    thread: mapThreadSummary(detail.thread),
    messages: detail.messages.map(mapMessage),
    signupSheets: detail.signupSheets.map(mapSignupSheet),
    canReply: detail.canReply,
    replyDisabledReason: detail.replyDisabledReason,
  };
}
