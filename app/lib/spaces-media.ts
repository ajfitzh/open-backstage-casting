import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const MEDIA_ROUTE_PREFIX = "/api/media/";
export const DEFAULT_MEDIA_SIGNED_URL_TTL_SECONDS = 300;

export const PRIVATE_UPLOAD_FOLDERS = new Set<string>([
  "headshots",
  "auditions",
  "uploads",
  "gallery",
]);

const ALLOWED_TENANT_PERSONAL_FOLDERS = new Set<string>(["headshots", "auditions"]);
const ALLOWED_TENANT_PUBLIC_FOLDERS = new Set<string>([
  "posters",
  "blocking-audio",
  "syllabi",
  "playbills",
]);

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const TENANT_SEGMENT_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const LEGACY_ROOT_MEDIA_RE = /^\d+-.+/;

export interface SpacesMediaConfig {
  bucket?: string;
  endpoint?: string;
}

export type SpacesMediaKeyClassification =
  | {
      allowed: true;
      category: "personal";
      folder: "headshots" | "auditions" | "legacy-root";
      tenant: string | null;
    }
  | {
      allowed: true;
      category: "worship-slides";
      folder: "present-slides";
      tenant: string;
    }
  | {
      allowed: true;
      category: "tenant-gallery";
      folder: "gallery";
      tenant: string;
    }
  | {
      allowed: true;
      category: "tenant-uploads";
      folder: "uploads";
      tenant: string;
    }
  | {
      allowed: true;
      category: "public-asset";
      folder:
        | "posters"
        | "blocking-audio"
        | "syllabi"
        | "playbills"
        | "equipment";
      tenant: string | null;
    }
  | {
      allowed: false;
      reason: "invalid-key" | "denied-prefix";
    };

export interface MediaAccessEvaluationInput {
  classification: SpacesMediaKeyClassification;
  hostTenant: string | null;
  isPublicPlaybillOrLobbyHeadshot: boolean;
  viewerAuthenticated: boolean;
  viewerIsTenantMember: boolean;
  viewerHasStaffAccess: boolean;
  viewerHasViewAuditionsPermission: boolean;
  viewerOwnsMedia: boolean;
  viewerHasManageCastingPermission?: boolean;
  isPublicShowCoverImage?: boolean;
  viewerHasViewCastListPermission?: boolean;
}

export type MediaAccessDecision =
  | { allowed: true }
  | { allowed: false; status: 401 | 404; reason: string };

function getCleanEndpoint(override?: string): string {
  const raw = override ?? process.env.DO_SPACES_ENDPOINT ?? "nyc3.digitaloceanspaces.com";
  return raw.trim().replace(/^https?:\/\//i, "").replace(/\/+$/, "").toLowerCase();
}

function getConfiguredBucket(override?: string): string {
  return (override ?? process.env.DO_SPACES_BUCKET ?? "").trim();
}

/**
 * Validates and decodes a raw URL path (without leading slash) into a clean S3 object key.
 * Rejects empty segments, `.` / `..`, backslashes (raw or encoded), control characters,
 * and malformed percent-encoding.
 */
export function decodeAndValidateMediaKeyPath(rawPath: string): string | null {
  if (!rawPath || rawPath.startsWith("/") || rawPath.endsWith("/")) {
    return null;
  }
  if (rawPath.includes("\\") || /%5c/i.test(rawPath) || CONTROL_CHAR_RE.test(rawPath)) {
    return null;
  }

  const rawSegments = rawPath.split("/");
  if (rawSegments.length === 0) return null;

  const decodedSegments: string[] = [];
  for (const rawSeg of rawSegments) {
    if (!rawSeg) return null;
    let decoded: string;
    try {
      decoded = decodeURIComponent(rawSeg);
    } catch {
      return null;
    }
    if (
      !decoded ||
      decoded === "." ||
      decoded === ".." ||
      decoded.includes("/") ||
      decoded.includes("\\") ||
      CONTROL_CHAR_RE.test(decoded)
    ) {
      return null;
    }
    decodedSegments.push(decoded);
  }

  return decodedSegments.join("/");
}

/**
 * Validates already-decoded route segments (e.g. from Next.js `[...key]` catch-all params).
 */
export function validateDecodedMediaSegments(segments: readonly string[]): string | null {
  if (!Array.isArray(segments) || segments.length === 0) return null;

  const cleaned: string[] = [];
  for (const seg of segments) {
    if (typeof seg !== "string" || !seg) return null;
    if (
      seg === "." ||
      seg === ".." ||
      seg.includes("/") ||
      seg.includes("\\") ||
      CONTROL_CHAR_RE.test(seg)
    ) {
      return null;
    }
    cleaned.push(seg);
  }

  return cleaned.join("/");
}

/**
 * Recognizes:
 * - `/api/media/<key>`
 * - virtual-hosted `https://<bucket>.<endpoint>/<key>`
 * - path-style `https://<endpoint>/<bucket>/<key>`
 *
 * Returns the decoded Spaces object key or `null` for external / `data:` / other-bucket / invalid URLs.
 */
export function parseSpacesMediaRef(
  value: string | null | undefined,
  config?: SpacesMediaConfig
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 4096) return null;

  // Reject data:, blob:, javascript:, etc.
  if (trimmed.startsWith(MEDIA_ROUTE_PREFIX)) {
    const withoutQuery = trimmed.slice(MEDIA_ROUTE_PREFIX.length).split(/[?#]/, 1)[0] ?? "";
    return decodeAndValidateMediaKeyPath(withoutQuery);
  }

  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }

  const bucket = getConfiguredBucket(config?.bucket);
  if (!bucket) return null;

  const cleanEndpoint = getCleanEndpoint(config?.endpoint);
  if (!cleanEndpoint) return null;

  const authorityMatch = /^https?:\/\/[^/?#]+(\/[^?#]*)?/i.exec(trimmed);
  const rawPathname = authorityMatch?.[1] ?? "";
  if (/(^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(rawPathname)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  const hostname = parsed.hostname.toLowerCase();
  const bucketLower = bucket.toLowerCase();
  const virtualHost = `${bucketLower}.${cleanEndpoint}`;
  const cdnVirtualHost = `${bucketLower}.${cleanEndpoint.replace(
    /\.digitaloceanspaces\.com$/,
    ".cdn.digitaloceanspaces.com"
  )}`;

  let rawKeyPath: string | null = null;
  if (hostname === virtualHost || hostname === cdnVirtualHost) {
    rawKeyPath = parsed.pathname.startsWith("/") ? parsed.pathname.slice(1) : parsed.pathname;
  } else if (hostname === cleanEndpoint) {
    const expectedPrefix = `/${bucket}/`;
    if (parsed.pathname.startsWith(expectedPrefix)) {
      rawKeyPath = parsed.pathname.slice(expectedPrefix.length);
    } else if (parsed.pathname.toLowerCase().startsWith(`/${bucketLower}/`)) {
      rawKeyPath = parsed.pathname.slice(bucketLower.length + 2);
    }
  }

  if (!rawKeyPath) return null;
  return decodeAndValidateMediaKeyPath(rawKeyPath);
}

/**
 * Encodes a clean Spaces object key into a stable app media URL (`/api/media/<encoded key>`).
 */
export function encodeMediaKeyToUrl(objectKey: string): string {
  const encoded = objectKey
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  return `${MEDIA_ROUTE_PREFIX}${encoded}`;
}

/**
 * Maps a stored DigitalOcean Spaces URL to `/api/media/<encoded key>`.
 * Passes non-Spaces values (external URLs, `data:`, `null`, `undefined`, empty strings) through unchanged.
 */
export function toMediaUrl(value: string, config?: SpacesMediaConfig): string;
export function toMediaUrl(value: string | null, config?: SpacesMediaConfig): string | null;
export function toMediaUrl(
  value: string | null | undefined,
  config?: SpacesMediaConfig
): string | null | undefined;
export function toMediaUrl(
  value: string | null | undefined,
  config?: SpacesMediaConfig
): string | null | undefined {
  if (!value) return value;
  const key = parseSpacesMediaRef(value, config);
  if (!key) return value;
  return encodeMediaKeyToUrl(key);
}

/**
 * Builds the set of candidate stored URL strings (app `/api/media/...`, virtual-hosted, path-style)
 * that could reference `objectKey` in Postgres rows.
 */
export function buildCandidateMediaRefs(
  objectKey: string,
  config?: SpacesMediaConfig
): string[] {
  const candidates = new Set<string>();
  const encodedPath = objectKey
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

  candidates.add(`${MEDIA_ROUTE_PREFIX}${encodedPath}`);
  candidates.add(`${MEDIA_ROUTE_PREFIX}${objectKey}`);

  const bucket = getConfiguredBucket(config?.bucket);
  const cleanEndpoint = getCleanEndpoint(config?.endpoint);
  if (bucket && cleanEndpoint) {
    candidates.add(`https://${bucket}.${cleanEndpoint}/${objectKey}`);
    candidates.add(`https://${bucket}.${cleanEndpoint}/${encodedPath}`);
    candidates.add(`https://${cleanEndpoint}/${bucket}/${objectKey}`);
    candidates.add(`https://${cleanEndpoint}/${bucket}/${encodedPath}`);
  }

  return Array.from(candidates);
}

/**
 * Classifies an object key against the strict `/api/media` allowlist.
 * Always denies `backups/`, `scripts/`, `**\/mailbox-private/`, and any unknown prefix.
 */
export function classifySpacesMediaKey(objectKey: string): SpacesMediaKeyClassification {
  if (!objectKey || CONTROL_CHAR_RE.test(objectKey) || objectKey.includes("\\")) {
    return { allowed: false, reason: "invalid-key" };
  }

  const segments = objectKey.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return { allowed: false, reason: "invalid-key" };
  }

  // Never serve mailbox-private attachments through /api/media
  if (segments.some((seg) => seg.toLowerCase() === "mailbox-private")) {
    return { allowed: false, reason: "denied-prefix" };
  }

  const first = segments[0];

  // Explicit denied prefixes
  if (first === "backups" || first === "scripts" || first === "tracks") {
    return { allowed: false, reason: "denied-prefix" };
  }

  // Tenant-scoped paths: tenants/<tenant>/<folder>/<rest...>
  if (first === "tenants") {
    if (segments.length < 4) {
      return { allowed: false, reason: "denied-prefix" };
    }
    const tenant = segments[1].toLowerCase();
    const folder = segments[2].toLowerCase();
    if (!TENANT_SEGMENT_RE.test(tenant)) {
      return { allowed: false, reason: "denied-prefix" };
    }
    if (ALLOWED_TENANT_PERSONAL_FOLDERS.has(folder)) {
      return {
        allowed: true,
        category: "personal",
        folder: folder as "headshots" | "auditions",
        tenant,
      };
    }
    if (folder === "present-slides") {
      return {
        allowed: true,
        category: "worship-slides",
        folder: "present-slides",
        tenant,
      };
    }
    if (folder === "gallery") {
      return {
        allowed: true,
        category: "tenant-gallery",
        folder: "gallery",
        tenant,
      };
    }

    if (folder === "uploads") {
      return {
        allowed: true,
        category: "tenant-uploads",
        folder: "uploads",
        tenant,
      };
    }

    if (ALLOWED_TENANT_PUBLIC_FOLDERS.has(folder)) {
      return {
        allowed: true,
        category: "public-asset",
        folder: folder as
          | "posters"
          | "blocking-audio"
          | "syllabi"
          | "playbills",
        tenant,
      };
    }
    return { allowed: false, reason: "denied-prefix" };
  }

  // Legacy headshots/<rest...>
  if (first === "headshots" && segments.length >= 2) {
    return {
      allowed: true,
      category: "personal",
      folder: "headshots",
      tenant: null,
    };
  }

  // Equipment assets: equipment/<rest...>
  if (first === "equipment" && segments.length >= 2) {
    return {
      allowed: true,
      category: "public-asset",
      folder: "equipment",
      tenant: null,
    };
  }

  // Legacy playbills: playbills/<rest...>
  if (first === "playbills" && segments.length >= 2) {
    return {
      allowed: true,
      category: "public-asset",
      folder: "playbills",
      tenant: null,
    };
  }

  // Legacy root media: <digits>-<rest> (single segment only)
  if (segments.length === 1 && LEGACY_ROOT_MEDIA_RE.test(first)) {
    return {
      allowed: true,
      category: "personal",
      folder: "legacy-root",
      tenant: null,
    };
  }

  return { allowed: false, reason: "denied-prefix" };
}

/**
 * Pure authorization matrix for `/api/media/[...key]`.
 */
export function evaluateMediaAccess(
  input: MediaAccessEvaluationInput
): MediaAccessDecision {
  const { classification, hostTenant } = input;

  if (!classification.allowed) {
    return { allowed: false, status: 404, reason: "Key not in media allowlist." };
  }

  // Tenant-scoped keys must match the request host tenant when a host tenant is present.
  if (classification.tenant !== null) {
    if (!hostTenant || classification.tenant !== hostTenant.toLowerCase()) {
      return { allowed: false, status: 404, reason: "Cross-tenant media access denied." };
    }
  }

  if (classification.category === "public-asset") {
    return { allowed: true };
  }

  if (classification.category === "worship-slides") {
    if (!input.viewerAuthenticated) {
      return { allowed: false, status: 401, reason: "Authentication required." };
    }
    if (!input.viewerIsTenantMember) {
      return { allowed: false, status: 404, reason: "Media not found." };
    }
    if (
      input.viewerHasStaffAccess ||
      Boolean(input.viewerHasManageCastingPermission)
    ) {
      return { allowed: true };
    }
    return { allowed: false, status: 404, reason: "Media not found." };
  }

  if (classification.category === "tenant-gallery") {
    if (input.isPublicShowCoverImage) {
      return { allowed: true };
    }
    if (!input.viewerAuthenticated) {
      return { allowed: false, status: 401, reason: "unauthenticated" };
    }
    if (!input.viewerIsTenantMember) {
      return { allowed: false, status: 404, reason: "not-tenant-member" };
    }
    return { allowed: true };
  }

  if (classification.category === "tenant-uploads") {
    if (input.isPublicShowCoverImage || input.isPublicPlaybillOrLobbyHeadshot) {
      return { allowed: true };
    }
    if (!input.viewerAuthenticated) {
      return { allowed: false, status: 401, reason: "unauthenticated" };
    }
    if (!input.viewerIsTenantMember) {
      return { allowed: false, status: 404, reason: "not-tenant-member" };
    }
    if (
      input.viewerHasStaffAccess ||
      input.viewerHasViewCastListPermission ||
      input.viewerOwnsMedia
    ) {
      return { allowed: true };
    }
    return { allowed: false, status: 404, reason: "forbidden" };
  }

  // Personal media (headshots, auditions, legacy-root):
  // Public playbill / lobby TV exception applies ONLY to headshots / legacy-root, never auditions.
  if (
    classification.folder !== "auditions" &&
    input.isPublicPlaybillOrLobbyHeadshot
  ) {
    return { allowed: true };
  }

  if (!input.viewerAuthenticated) {
    return { allowed: false, status: 401, reason: "Authentication required." };
  }

  if (!input.viewerIsTenantMember) {
    return { allowed: false, status: 404, reason: "Media not found." };
  }

  if (
    input.viewerHasStaffAccess ||
    input.viewerHasViewAuditionsPermission ||
    input.viewerOwnsMedia
  ) {
    return { allowed: true };
  }

  // Do not leak existence to unauthorized signed-in members.
  return { allowed: false, status: 404, reason: "Media not found." };
}

export function isSensitiveUploadFolder(folder: string): boolean {
  return PRIVATE_UPLOAD_FOLDERS.has(folder.trim().toLowerCase());
}

/**
 * Validates that a URL is either a safe app media route (`/api/media/...`) or an external `https://` URL.
 */
export function isSafeMediaOrHttpsUrl(
  raw: string,
  options?: { allowHttp?: boolean }
): boolean {
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_CHAR_RE.test(trimmed)) return false;

  if (trimmed.startsWith(MEDIA_ROUTE_PREFIX)) {
    const withoutQuery = trimmed.slice(MEDIA_ROUTE_PREFIX.length).split(/[?#]/, 1)[0] ?? "";
    return decodeAndValidateMediaKeyPath(withoutQuery) !== null;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") return true;
    return Boolean(options?.allowHttp) && parsed.protocol === "http:";
  } catch {
    return false;
  }
}

let cachedPresignClient: S3Client | null = null;

function getPresignSpacesClient(): S3Client {
  if (!cachedPresignClient) {
    const cleanEndpoint = getCleanEndpoint();
    cachedPresignClient = new S3Client({
      region: process.env.DO_SPACES_REGION || "us-east-1",
      endpoint: `https://${cleanEndpoint}`,
      credentials: {
        accessKeyId: process.env.DO_SPACES_KEY || "",
        secretAccessKey: process.env.DO_SPACES_SECRET || "",
      },
    });
  }
  return cachedPresignClient;
}

/**
 * Generates a short-lived presigned GET URL (~5 minutes) for a DigitalOcean Spaces object.
 * Redirecting to this URL preserves HTTP Range requests for video seeking.
 */
export async function createPresignedMediaGetUrl(
  objectKey: string,
  expiresInSeconds = DEFAULT_MEDIA_SIGNED_URL_TTL_SECONDS
): Promise<string> {
  const bucket = getConfiguredBucket();
  if (!bucket || !process.env.DO_SPACES_KEY || !process.env.DO_SPACES_SECRET) {
    throw new Error("Spaces storage is not configured.");
  }

  const client = getPresignSpacesClient();
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: objectKey,
  });

  return getSignedUrl(client, command, { expiresIn: expiresInSeconds });
}
