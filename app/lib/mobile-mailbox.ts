import {
  getThreadDetailPg,
  listThreadsForUserPg,
  type MailboxContextDTO,
  type MailboxMessageDTO,
  type MailboxPersonSummary,
  type MailboxProductionOption,
  type MailboxSignupSheetDTO,
  type MailboxSignupSlotDTO,
  type MailboxThreadSummaryDTO,
} from "@/app/lib/db/messaging-repo";
import {
  validateThreadCreationPolicy,
  type MessagingPersona,
} from "@/app/lib/messaging-helpers";
import type { MessageThreadKind } from "@/db/schema/messaging";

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

export interface MobileMailboxRecipient {
  id: number;
  name: string;
  persona: MessagingPersona;
  title: string;
}

export interface MobileMailboxProduction {
  id: number;
  title: string;
  status: string | null;
}

export interface MobileMailboxRecipients {
  viewer: {
    id: number;
    name: string;
    persona: MessagingPersona;
  };
  canCompose: boolean;
  composeBlockedReason: string | null;
  recipients: MobileMailboxRecipient[];
  productions: MobileMailboxProduction[];
}

function mapRecipient(person: MailboxPersonSummary): MobileMailboxRecipient {
  return {
    id: person.id,
    name: person.name,
    persona: person.persona,
    title: person.title ?? "",
  };
}

function mapProduction(production: MailboxProductionOption): MobileMailboxProduction {
  return {
    id: production.id,
    title: production.title,
    status: production.status,
  };
}

/**
 * Policy denial for a mobile compose.
 * Students cannot start a thread. Parents can start only a direct thread.
 * Other personas return null so `createThreadPg` applies the remaining checks.
 */
export function mobileComposeDenial(
  senderPersona: MessagingPersona,
  kind: MessageThreadKind
): string | null {
  const blocked =
    senderPersona === "student" || (senderPersona === "parent" && kind !== "direct");
  if (!blocked) return null;

  const policy = validateThreadCreationPolicy({
    senderPersona,
    kind,
    recipientPersonas: [],
  });
  return policy.ok ? null : policy.error;
}

export function mapMobileRecipients(context: MailboxContextDTO): MobileMailboxRecipients {
  const persona = context.viewer.persona;
  const source =
    persona === "staff"
      ? [...context.coordinatorContacts, ...context.parentContacts]
      : context.coordinatorContacts;
  const denial = mobileComposeDenial(persona, "direct");

  return {
    viewer: {
      id: context.viewer.id,
      name: context.viewer.name,
      persona,
    },
    canCompose: persona !== "student",
    composeBlockedReason: persona === "student" ? denial : null,
    recipients: source.filter((person) => person.persona !== "student").map(mapRecipient),
    productions: persona === "staff" ? context.productions.map(mapProduction) : [],
  };
}
