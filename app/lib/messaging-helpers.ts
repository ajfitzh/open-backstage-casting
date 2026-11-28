// app/lib/messaging-helpers.ts
// Pure Procare-style messaging policy, visibility, signup-sheet, and secure attachment helpers.

import { isStaffRole } from "./permissions.ts";
import type { MessageReplyPolicy, MessageThreadKind } from "../../db/schema/messaging.ts";

export type MessagingPersona = "staff" | "parent" | "student";

const STAFF_KEYWORDS = [
  "admin",
  "executive director",
  "production coordinator",
  "education coordinator",
  "finance manager",
  "staff",
  "teacher",
  "director",
  "stage manager",
  "producer",
  "superadmin",
  "contractor",
];

const PARENT_KEYWORDS = ["parent", "guardian", "volunteer", "committee"];

function normalizeRoles(roles: string | string[] | null | undefined): string[] {
  if (!roles) return [];
  if (Array.isArray(roles)) {
    return roles.map((r) => r.trim()).filter(Boolean);
  }
  return roles
    .split(",")
    .map((r) => r.trim())
    .filter(Boolean);
}

/**
 * Classifies a person into a Procare messaging persona:
 * - "staff": Admins, Coordinators, Teachers, Directors, Staff (can broadcast, create signups, reply to parents)
 * - "parent": Parents/Guardians & adult volunteers (can 1:1 message staff/coordinators, reply privately, claim signups)
 * - "student": Youth/Student accounts (read-only bulletins; NEVER allowed to initiate student-to-student or peer DMs)
 */
export function classifyMessagingPersona(
  roles: string | string[] | null | undefined,
  options?: {
    productionRole?: string | string[] | null;
    hasLinkedChildren?: boolean;
  }
): MessagingPersona {
  const list = normalizeRoles(roles);
  const lower = list.map((r) => r.toLowerCase());

  if (
    isStaffRole(list, options?.productionRole || null) ||
    lower.some((r) => STAFF_KEYWORDS.some((kw) => r.includes(kw)))
  ) {
    return "staff";
  }

  if (
    options?.hasLinkedChildren ||
    lower.some((r) => PARENT_KEYWORDS.some((kw) => r.includes(kw)))
  ) {
    return "parent";
  }

  return "student";
}

/**
 * Enforces Procare-style communication boundaries:
 * - Students cannot start threads (no student-to-student messaging).
 * - Parents can ONLY start direct threads with Staff/Coordinators/Teachers (never parent-to-parent or parent-to-student).
 * - Staff/Coordinators can start direct threads with Parents or other Staff (never 1:1 to a minor student account directly),
 *   and can create class/production/org announcements and signup sheets.
 */
export function validateThreadCreationPolicy(input: {
  senderPersona: MessagingPersona;
  kind: MessageThreadKind;
  recipientPersonas: MessagingPersona[];
}): { ok: true } | { ok: false; error: string } {
  const { senderPersona, kind, recipientPersonas } = input;

  if (senderPersona === "student") {
    return {
      ok: false,
      error:
        "Student accounts have read-only access to class bulletins. Direct messaging is between parents/guardians and staff coordinators.",
    };
  }

  if (senderPersona === "parent") {
    if (kind !== "direct") {
      return {
        ok: false,
        error: "Only staff and coordinators can send group announcements or signup sheets.",
      };
    }
    if (recipientPersonas.length === 0) {
      return {
        ok: false,
        error: "Select a teacher, class coordinator, or staff member to message.",
      };
    }
    const hasNonStaffRecipient = recipientPersonas.some((p) => p !== "staff");
    if (hasNonStaffRecipient) {
      return {
        ok: false,
        error:
          "Parents can only message teachers, class coordinators, and staff directly.",
      };
    }
    return { ok: true };
  }

  // Staff / Coordinator
  if (kind === "direct") {
    if (recipientPersonas.length === 0) {
      return { ok: false, error: "Select at least one parent or staff recipient." };
    }
    if (recipientPersonas.includes("student")) {
      return {
        ok: false,
        error:
          "Direct messages must be sent to a parent/guardian or staff member, not directly to a student account.",
      };
    }
  }

  return { ok: true };
}

/**
 * Determines whether a user may reply to a thread and whether their reply must be
 * isolated as a private parent-to-coordinator reply (preventing "Reply All" crosstalk).
 */
export function evaluateReplyPolicy(input: {
  senderPersona: MessagingPersona;
  replyPolicy: MessageReplyPolicy;
  threadKind: MessageThreadKind;
}):
  | { ok: true; isPrivateReply: boolean }
  | { ok: false; error: string } {
  const { senderPersona, replyPolicy, threadKind } = input;

  if (senderPersona === "student") {
    return {
      ok: false,
      error:
        "Student accounts cannot post replies. Please have a parent or guardian message the coordinator.",
    };
  }

  if (senderPersona === "staff") {
    return { ok: true, isPrivateReply: false };
  }

  // Parent
  if (replyPolicy === "announcement_no_replies") {
    return {
      ok: false,
      error: "This announcement is read-only. Start a direct message if you need to reach a coordinator.",
    };
  }

  if (
    replyPolicy === "private_replies_only" ||
    threadKind !== "direct"
  ) {
    return { ok: true, isPrivateReply: true };
  }

  return { ok: true, isPrivateReply: false };
}

/**
 * Checks whether a specific message inside a thread is visible to the current viewer.
 * Private replies on broadcast announcements are visible ONLY to staff/coordinators
 * and the specific parent who sent (or was targeted by) that private reply.
 */
export function isMessageVisibleToViewer(input: {
  isPrivateReply: boolean;
  visibleToPersonId: number | null;
  senderPersonId: number | null;
  viewerPersonId: number;
  viewerIsStaff: boolean;
}): boolean {
  if (!input.isPrivateReply) return true;
  if (input.viewerIsStaff) return true;
  if (input.visibleToPersonId && input.visibleToPersonId === input.viewerPersonId) {
    return true;
  }
  if (input.senderPersonId && input.senderPersonId === input.viewerPersonId) {
    return true;
  }
  return false;
}

/**
 * Evaluates whether a user can claim a signup-sheet slot.
 */
export function validateSignupClaim(input: {
  persona: MessagingPersona;
  currentClaimsCount: number;
  capacity: number;
  alreadyClaimed: boolean;
  closesAt: Date | string | null;
  now?: Date;
}): { ok: true } | { ok: false; error: string } {
  if (input.persona === "student") {
    return {
      ok: false,
      error: "A parent or guardian must claim volunteer and signup sheet spots.",
    };
  }

  if (input.alreadyClaimed) {
    return { ok: false, error: "You have already signed up for this spot." };
  }

  if (input.closesAt) {
    const closeDate =
      input.closesAt instanceof Date ? input.closesAt : new Date(input.closesAt);
    const now = input.now ?? new Date();
    if (!Number.isNaN(closeDate.getTime()) && now.getTime() > closeDate.getTime()) {
      return { ok: false, error: "This signup sheet is closed." };
    }
  }

  if (input.currentClaimsCount >= Math.max(1, input.capacity)) {
    return { ok: false, error: "This spot is already full." };
  }

  return { ok: true };
}

export const MAX_SECURE_ATTACHMENT_BYTES = 25 * 1024 * 1024; // 25 MB

const ALLOWED_ATTACHMENT_EXACT_MIMES = new Set([
  "application/pdf",
  "text/plain",
  "text/csv",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);

// Explicitly block SVG/HTML/JS to prevent stored XSS if ever opened in browser
const ALLOWED_ATTACHMENT_IMAGE_MIMES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/heic",
  "image/heif",
]);

const ALLOWED_ATTACHMENT_AUDIO_MIMES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/wav",
  "audio/ogg",
]);

const EXTENSION_MIME_FALLBACK: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  ogg: "audio/ogg",
};

export function validateSecureAttachment(input: {
  filename: unknown;
  contentType: unknown;
  sizeBytes?: unknown;
}):
  | { ok: true; safeFilename: string; contentType: string; sizeBytes: number }
  | { ok: false; error: string } {
  if (typeof input.filename !== "string" || !input.filename.trim()) {
    return { ok: false, error: "Attachment filename is required." };
  }

  const basename = input.filename.split(/[\\/]/).pop() || "";
  const safeFilename = basename
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-zA-Z0-9._-]/g, "")
    .slice(0, 120);

  if (!safeFilename || safeFilename === "." || safeFilename === "..") {
    return { ok: false, error: "Invalid attachment filename." };
  }

  const ext = safeFilename.includes(".")
    ? safeFilename.split(".").pop()?.toLowerCase() || ""
    : "";

  let normalizedMime =
    typeof input.contentType === "string"
      ? input.contentType.split(";")[0].trim().toLowerCase()
      : "";

  if (!normalizedMime || normalizedMime === "application/octet-stream") {
    normalizedMime = EXTENSION_MIME_FALLBACK[ext] || normalizedMime;
  }

  const isAllowed =
    ALLOWED_ATTACHMENT_EXACT_MIMES.has(normalizedMime) ||
    ALLOWED_ATTACHMENT_IMAGE_MIMES.has(normalizedMime) ||
    ALLOWED_ATTACHMENT_AUDIO_MIMES.has(normalizedMime);

  if (!isAllowed) {
    return {
      ok: false,
      error: `File type not permitted for secure attachments (${normalizedMime || ext || "unknown"}). Allowed: PDF, images, Office docs, CSV/TXT, and rehearsal audio.`,
    };
  }

  const sizeBytes =
    typeof input.sizeBytes === "number" && Number.isFinite(input.sizeBytes)
      ? Math.max(0, Math.round(input.sizeBytes))
      : 0;

  if (sizeBytes > MAX_SECURE_ATTACHMENT_BYTES) {
    return {
      ok: false,
      error: "Attachment exceeds the 25 MB secure file limit.",
    };
  }

  return {
    ok: true,
    safeFilename,
    contentType: normalizedMime,
    sizeBytes,
  };
}

export function buildSecureAttachmentKey(
  tenantSlug: string,
  safeFilename: string,
  nonce: string
): string {
  const cleanTenant = tenantSlug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 48);
  const cleanNonce = nonce.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 32);
  return `${cleanTenant || "org"}/mailbox-private/${cleanNonce}-${safeFilename}`;
}

export function formatAttachmentSize(bytes: number): string {
  if (!bytes || bytes <= 0) return "File";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildMessagePreview(body: string, maxLength = 120): string {
  const compact = (body || "").replace(/\s+/g, " ").trim();
  if (compact.length <= maxLength) return compact;
  return `${compact.slice(0, maxLength - 1).trimEnd()}…`;
}
