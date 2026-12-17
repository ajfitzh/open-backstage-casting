import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { isStaffRole } from "@/app/lib/permissions";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";

export type MobileScope = "parent" | "actor" | "staff" | "display";
export type MobilePurpose = "mobile-access" | "mobile-refresh" | "tv-display";

export interface MobileBearerPayload {
  purpose: MobilePurpose;
  email: string;
  name: string;
  tenant: string;
  role: string;
  scope: MobileScope;
  productionId: number | null;
  exp: number;
  iat: number;
  pwdFingerprint?: string;
}

const ACCESS_TOKEN_TTL_SECONDS = 900; // 15 minutes
const REFRESH_TOKEN_TTL_SECONDS = 60 * 60 * 24 * 90; // 90 days
const DISPLAY_TOKEN_TTL_SECONDS = 43200; // 12 hours

export class MobileAuthError extends Error {
  status: number;
  constructor(message: string, status = 401) {
    super(message);
    this.name = "MobileAuthError";
    this.status = status;
  }
}

function getBearerSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error("Missing NEXTAUTH_SECRET for mobile bearer token signing.");
  }
  return secret;
}

function signPayload(encodedPayload: string, secret: string): string {
  return crypto
    .createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function mapRoleToScope(role: string | null | undefined): "parent" | "actor" | "staff" {
  if (isStaffRole(role)) {
    return "staff";
  }
  if (role && /student|actor|cast/i.test(role.trim())) {
    return "actor";
  }
  return "parent";
}

export function createMobileAccessToken(
  input: {
    email: string;
    name?: string | null;
    tenant: string;
    role?: string | null;
    scope?: MobileScope;
    productionId?: number | null;
    pwdFingerprint?: string;
  },
  options?: { secret?: string; ttlSeconds?: number; nowMs?: number }
): string {
  const secret = options?.secret ?? getBearerSecret();
  const ttlSeconds = options?.ttlSeconds ?? ACCESS_TOKEN_TTL_SECONDS;
  const nowMs = options?.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const role = input.role || "Parent";
  const scope = input.scope ?? mapRoleToScope(role);

  const payload: MobileBearerPayload = {
    purpose: "mobile-access",
    email: input.email.trim().toLowerCase(),
    name: (input.name || "").trim(),
    tenant: input.tenant.trim().toLowerCase(),
    role,
    scope,
    productionId: input.productionId ?? null,
    exp: nowSec + ttlSeconds,
    iat: nowSec,
    ...(input.pwdFingerprint ? { pwdFingerprint: input.pwdFingerprint } : {}),
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(encoded, secret);
  return `${encoded}.${signature}`;
}

export function createMobileRefreshToken(
  input: {
    email: string;
    name?: string | null;
    tenant: string;
    role?: string | null;
    scope?: MobileScope;
    productionId?: number | null;
    pwdFingerprint?: string;
  },
  options?: { secret?: string; ttlSeconds?: number; nowMs?: number }
): string {
  const secret = options?.secret ?? getBearerSecret();
  const ttlSeconds = options?.ttlSeconds ?? REFRESH_TOKEN_TTL_SECONDS;
  const nowMs = options?.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);
  const role = input.role || "Parent";
  const scope = input.scope ?? mapRoleToScope(role);

  const payload: MobileBearerPayload = {
    purpose: "mobile-refresh",
    email: input.email.trim().toLowerCase(),
    name: (input.name || "").trim(),
    tenant: input.tenant.trim().toLowerCase(),
    role,
    scope,
    productionId: input.productionId ?? null,
    exp: nowSec + ttlSeconds,
    iat: nowSec,
    ...(input.pwdFingerprint ? { pwdFingerprint: input.pwdFingerprint } : {}),
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(encoded, secret);
  return `${encoded}.${signature}`;
}

export function createDisplayToken(
  input: {
    tenant: string;
    productionId: number;
    email?: string;
    name?: string;
  },
  options?: { secret?: string; ttlSeconds?: number; nowMs?: number }
): string {
  const secret = options?.secret ?? getBearerSecret();
  const ttlSeconds = options?.ttlSeconds ?? DISPLAY_TOKEN_TTL_SECONDS;
  const nowMs = options?.nowMs ?? Date.now();
  const nowSec = Math.floor(nowMs / 1000);

  const payload: MobileBearerPayload = {
    purpose: "tv-display",
    email: (input.email || `tv@${input.tenant.trim().toLowerCase()}`).trim().toLowerCase(),
    name: (input.name || "Green Room Display").trim(),
    tenant: input.tenant.trim().toLowerCase(),
    role: "Display",
    scope: "display",
    productionId: input.productionId,
    exp: nowSec + ttlSeconds,
    iat: nowSec,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = signPayload(encoded, secret);
  return `${encoded}.${signature}`;
}

export function verifyBearerToken(
  token: string,
  options?: { secret?: string; nowMs?: number }
): MobileBearerPayload | null {
  if (!token) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  try {
    const secret = options?.secret ?? getBearerSecret();
    const expectedSig = signPayload(encoded, secret);

    const a = Buffer.from(providedSig, "utf8");
    const b = Buffer.from(expectedSig, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const decoded = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as MobileBearerPayload;

    if (
      !decoded ||
      typeof decoded.email !== "string" ||
      typeof decoded.tenant !== "string" ||
      typeof decoded.exp !== "number" ||
      typeof decoded.purpose !== "string"
    ) {
      return null;
    }

    const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
    if (decoded.exp <= nowSec) {
      return null;
    }

    return decoded;
  } catch {
    return null;
  }
}

export function verifyMobileRefreshToken(
  token: string,
  expectedTenant?: string,
  options?: { secret?: string; nowMs?: number }
): MobileBearerPayload | null {
  const payload = verifyBearerToken(token, options);
  if (!payload) return null;

  if (payload.purpose !== "mobile-refresh") {
    return null;
  }

  if (
    expectedTenant &&
    payload.tenant.toLowerCase() !== expectedTenant.trim().toLowerCase()
  ) {
    return null;
  }

  return payload;
}

export async function requireMobileBearer(
  req: NextRequest | Request,
  allowedScopes?: MobileScope[]
): Promise<MobileBearerPayload> {
  const authHeader = req.headers.get("authorization") || req.headers.get("Authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    throw new MobileAuthError("Missing or invalid Authorization header", 401);
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new MobileAuthError("Missing bearer token", 401);
  }

  const payload = verifyBearerToken(token);
  if (!payload) {
    throw new MobileAuthError("Invalid or expired token", 401);
  }

  const allowsDisplay = allowedScopes?.includes("display");
  if (payload.purpose === "tv-display") {
    if (!allowsDisplay) {
      throw new MobileAuthError("Forbidden: display token not permitted for this endpoint", 403);
    }
  } else if (payload.purpose === "mobile-access") {
    // Standard access token
  } else {
    throw new MobileAuthError("Invalid token purpose", 401);
  }

  if (allowedScopes && allowedScopes.length > 0) {
    if (!allowedScopes.includes(payload.scope)) {
      throw new MobileAuthError("Forbidden: insufficient scope", 403);
    }
  }

  const host =
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    "";
  const hostTenant = extractTenantFromHost(host);
  if (hostTenant && hostTenant.toLowerCase() !== payload.tenant.toLowerCase()) {
    throw new MobileAuthError("Forbidden: token workspace does not match host workspace", 403);
  }

  return payload;
}
