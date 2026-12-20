// app/lib/media-presign.ts
// Pure validation and key-scoping helpers for POST /api/v1/media/presign (TASK-084).
// Never log signed URLs or private storage keys.

export type MediaPurpose = "headshot" | "audition_clip";

export interface MediaPresignRequest {
  purpose: MediaPurpose;
  contentType: string;
  sizeBytes: number;
  personId: number;
}

const HEADSHOT_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const CLIP_TYPES = new Set(["video/mp4", "video/quicktime"]);
const MAX_HEADSHOT_BYTES = 10 * 1024 * 1024;
const MAX_CLIP_BYTES = 100 * 1024 * 1024;

function parsePositiveInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isSafeInteger(value) && value > 0) {
    return value;
  }
  return null;
}

export function parseMediaPresignRequest(
  body: unknown
): { ok: true; data: MediaPresignRequest } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const obj = body as Record<string, unknown>;
  const purpose = obj.purpose;
  if (purpose !== "headshot" && purpose !== "audition_clip") {
    return { ok: false, error: "purpose must be headshot or audition_clip." };
  }
  const contentType = typeof obj.contentType === "string" ? obj.contentType.trim().toLowerCase() : "";
  const allowed = purpose === "headshot" ? HEADSHOT_TYPES : CLIP_TYPES;
  if (!allowed.has(contentType)) {
    return { ok: false, error: `Unsupported contentType for ${purpose}.` };
  }
  const sizeBytes = parsePositiveInt(obj.sizeBytes);
  const maxBytes = purpose === "headshot" ? MAX_HEADSHOT_BYTES : MAX_CLIP_BYTES;
  if (!sizeBytes || sizeBytes > maxBytes) {
    return { ok: false, error: `sizeBytes must be between 1 and ${maxBytes}.` };
  }
  const personId = parsePositiveInt(obj.personId);
  if (!personId) {
    return { ok: false, error: "Valid positive integer personId is required." };
  }
  return {
    ok: true,
    data: { purpose, contentType, sizeBytes, personId },
  };
}

export function buildMediaObjectKey(
  tenant: string,
  purpose: MediaPurpose,
  personId: number,
  fileId: string,
  ext: string
): string {
  const safeTenant = tenant.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-");
  const safeExt = ext.trim().toLowerCase().replace(/[^a-z0-9]/g, "") || "bin";
  return `${safeTenant}/${purpose}/${personId}/${fileId}.${safeExt}`;
}
