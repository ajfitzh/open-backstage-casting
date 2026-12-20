// app/lib/mailbox-attachments.ts
// Pure validation and key-scoping helpers for POST /api/v1/mailbox/attachments/presign (TASK-094).

export interface MailboxAttachmentPresignRequest {
  threadId: number;
  contentType: string;
  sizeBytes: number;
}

const ALLOWED_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "text/plain",
]);
const MAX_ATTACHMENT_BYTES = 15 * 1024 * 1024;

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  return null;
}

export function parseAttachmentPresignRequest(
  body: unknown
): { ok: true; data: MailboxAttachmentPresignRequest } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const threadId = parsePositiveInt(obj.threadId);
  if (!threadId) {
    return { ok: false, error: "Valid positive integer threadId is required." };
  }
  const contentType = typeof obj.contentType === "string" ? obj.contentType.trim().toLowerCase() : "";
  if (!ALLOWED_TYPES.has(contentType)) {
    return { ok: false, error: "Unsupported attachment contentType." };
  }
  const sizeBytes = parsePositiveInt(obj.sizeBytes);
  if (!sizeBytes || sizeBytes > MAX_ATTACHMENT_BYTES) {
    return { ok: false, error: `sizeBytes must be between 1 and ${MAX_ATTACHMENT_BYTES}.` };
  }
  return { ok: true, data: { threadId, contentType, sizeBytes } };
}
