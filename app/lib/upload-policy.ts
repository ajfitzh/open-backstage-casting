import crypto from "node:crypto";
import { validateUploadRequest } from "./upload-validation.ts";

export type UploadMediaKind =
  | "image"
  | "audio"
  | "video"
  | "pdf";

export interface AuditionUploadIntent {
  version: 1;
  tenant: string;
  productionId: number;
  expiresAt: number;
  nonce: string;
}

export interface AuditionUploadIntentOptions {
  secret?: string;
  nowMs?: number;
  ttlSeconds?: number;
  nonce?: string;
}

export interface UploadSizePolicy {
  kind: UploadMediaKind;
  maxBytes: number;
}

export const UPLOAD_SIZE_POLICIES: Readonly<
  Record<UploadMediaKind, number>
> = {
  image: 20 * 1024 * 1024,
  audio: 100 * 1024 * 1024,
  video: 512 * 1024 * 1024,
  pdf: 20 * 1024 * 1024,
};

const DEFAULT_INTENT_TTL_SECONDS = 15 * 60;

function getUploadIntentSecret(): string {
  const secret =
    process.env.NEXTAUTH_SECRET ||
    process.env.AUTH_SECRET;

  if (!secret) {
    throw new Error(
      "Missing authentication secret for upload-intent signing."
    );
  }

  return secret;
}

export function normalizeUploadTenant(
  value: unknown
): string | null {
  if (typeof value !== "string") return null;

  const normalized = value.trim().toLowerCase();

  if (
    !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(
      normalized
    )
  ) {
    return null;
  }

  return normalized;
}

export function classifyUploadContentType(
  contentType: string
): UploadMediaKind | null {
  const normalized = contentType
    .split(";")[0]
    .trim()
    .toLowerCase();

  if (normalized.startsWith("image/")) return "image";
  if (normalized.startsWith("audio/")) return "audio";
  if (normalized.startsWith("video/")) return "video";
  if (normalized === "application/pdf") return "pdf";

  return null;
}

export function validateUploadSize(
  contentType: string,
  sizeBytes: unknown
):
  | {
      ok: true;
      kind: UploadMediaKind;
      sizeBytes: number;
      maxBytes: number;
    }
  | { ok: false; error: string } {
  const kind = classifyUploadContentType(contentType);

  if (!kind) {
    return { ok: false, error: "Unsupported upload type." };
  }

  const numericSize = Number(sizeBytes);

  if (
    !Number.isSafeInteger(numericSize) ||
    numericSize <= 0
  ) {
    return {
      ok: false,
      error: "Upload size must be a positive integer.",
    };
  }

  const maxBytes = UPLOAD_SIZE_POLICIES[kind];

  if (numericSize > maxBytes) {
    return {
      ok: false,
      error: `${kind} upload exceeds the allowed size.`,
    };
  }

  return {
    ok: true,
    kind,
    sizeBytes: numericSize,
    maxBytes,
  };
}

function signEncodedPayload(
  encodedPayload: string,
  secret: string
): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function createAuditionUploadIntent(
  input: {
    tenant: string;
    productionId: number;
  },
  options: AuditionUploadIntentOptions = {}
): string {
  const tenant = normalizeUploadTenant(input.tenant);

  if (!tenant) {
    throw new Error("Invalid upload-intent tenant.");
  }

  if (
    !Number.isInteger(input.productionId) ||
    input.productionId <= 0
  ) {
    throw new Error("Invalid upload-intent production.");
  }

  const secret = options.secret ?? getUploadIntentSecret();
  const nowMs = options.nowMs ?? Date.now();
  const ttlSeconds =
    options.ttlSeconds ?? DEFAULT_INTENT_TTL_SECONDS;

  if (
    !Number.isFinite(ttlSeconds) ||
    ttlSeconds <= 0 ||
    ttlSeconds > 60 * 60
  ) {
    throw new Error("Invalid upload-intent lifetime.");
  }

  const payload: AuditionUploadIntent = {
    version: 1,
    tenant,
    productionId: input.productionId,
    expiresAt:
      Math.floor(nowMs / 1000) +
      Math.floor(ttlSeconds),
    nonce:
      options.nonce ??
      crypto.randomBytes(16).toString("hex"),
  };

  const encoded = Buffer.from(
    JSON.stringify(payload),
    "utf8"
  ).toString("base64url");

  const signature = signEncodedPayload(encoded, secret);
  return `${encoded}.${signature}`;
}

export function verifyAuditionUploadIntent(
  token: string,
  expected: {
    tenant: string;
    productionId: number;
  },
  options: {
    secret?: string;
    nowMs?: number;
  } = {}
): AuditionUploadIntent | null {
  if (!token) return null;

  const expectedTenant = normalizeUploadTenant(
    expected.tenant
  );

  if (
    !expectedTenant ||
    !Number.isInteger(expected.productionId) ||
    expected.productionId <= 0
  ) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encoded, suppliedSignature] = parts;
  if (!encoded || !suppliedSignature) return null;

  try {
    const secret = options.secret ?? getUploadIntentSecret();
    const expectedSignature = signEncodedPayload(
      encoded,
      secret
    );

    const supplied = Buffer.from(
      suppliedSignature,
      "utf8"
    );
    const calculated = Buffer.from(
      expectedSignature,
      "utf8"
    );

    if (
      supplied.length !== calculated.length ||
      !crypto.timingSafeEqual(supplied, calculated)
    ) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as Partial<AuditionUploadIntent>;

    if (
      payload.version !== 1 ||
      typeof payload.tenant !== "string" ||
      typeof payload.productionId !== "number" ||
      typeof payload.expiresAt !== "number" ||
      typeof payload.nonce !== "string" ||
      !payload.nonce
    ) {
      return null;
    }

    const nowSeconds = Math.floor(
      (options.nowMs ?? Date.now()) / 1000
    );

    if (payload.expiresAt <= nowSeconds) return null;
    if (payload.tenant !== expectedTenant) return null;

    if (
      payload.productionId !== expected.productionId
    ) {
      return null;
    }

    return payload as AuditionUploadIntent;
  } catch {
    return null;
  }
}

export function buildAuditionUploadObjectKey(input: {
  tenant: string;
  productionId: number;
  filename: string;
  contentType: string;
  sizeBytes: number;
  objectNonce: string;
}):
  | {
      ok: true;
      objectKey: string;
      safeFilename: string;
      contentType: string;
      sizeBytes: number;
      kind: UploadMediaKind;
    }
  | { ok: false; error: string } {
  const tenant = normalizeUploadTenant(input.tenant);

  if (!tenant) {
    return { ok: false, error: "Invalid upload tenant." };
  }

  if (
    !Number.isInteger(input.productionId) ||
    input.productionId <= 0
  ) {
    return {
      ok: false,
      error: "Invalid upload production.",
    };
  }

  const fileValidation = validateUploadRequest(
    input.filename,
    input.contentType
  );

  if (!fileValidation.ok) return fileValidation;

  const sizeValidation = validateUploadSize(
    fileValidation.contentType,
    input.sizeBytes
  );

  if (!sizeValidation.ok) return sizeValidation;

  const nonce = input.objectNonce
    .trim()
    .toLowerCase()
    .replace(/[^a-f0-9]/g, "")
    .slice(0, 32);

  if (nonce.length < 16) {
    return {
      ok: false,
      error: "Invalid upload object nonce.",
    };
  }

  const objectKey = [
    "tenants",
    tenant,
    "auditions",
    String(input.productionId),
    sizeValidation.kind,
    `${nonce}-${fileValidation.safeFilename}`,
  ].join("/");

  return {
    ok: true,
    objectKey,
    safeFilename: fileValidation.safeFilename,
    contentType: fileValidation.contentType,
    sizeBytes: sizeValidation.sizeBytes,
    kind: sizeValidation.kind,
  };
}
