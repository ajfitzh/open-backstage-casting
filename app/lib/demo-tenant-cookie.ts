// Edge-safe signed cookie that selects a practice tenant on the demo host.
// Uses Web Crypto so middleware can verify it without Node APIs.

import { isScenarioTenantSlug } from "@/app/lib/test-scenarios-gate";

export const DEMO_TENANT_COOKIE = "ob_demo_tenant";

interface DemoTenantPayload {
  t: string;
  exp: number;
}

function bytesToBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  for (const byte of view) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function hmacSign(payload: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  return bytesToBase64Url(signature);
}

function timingSafeEqualText(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let mismatch = 0;
  for (let i = 0; i < left.length; i++) {
    mismatch |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return mismatch === 0;
}

export async function createDemoTenantCookieValue(input: {
  tenantSlug: string;
  expiresAt: string;
  secret: string;
}): Promise<string | null> {
  const tenantSlug = input.tenantSlug.trim().toLowerCase();
  const expMs = Date.parse(input.expiresAt);
  if (!isScenarioTenantSlug(tenantSlug) || !Number.isFinite(expMs) || !input.secret) {
    return null;
  }
  const payload = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify({ t: tenantSlug, exp: Math.floor(expMs / 1000) }))
  );
  const signature = await hmacSign(payload, input.secret);
  return `${payload}.${signature}`;
}

export async function verifyDemoTenantCookieValue(
  value: string | null | undefined,
  secret: string | null | undefined,
  nowMs: number = Date.now()
): Promise<string | null> {
  if (!value || !secret) return null;
  const parts = value.split(".");
  if (parts.length !== 2) return null;
  const [payload, provided] = parts;
  if (!payload || !provided) return null;
  const expected = await hmacSign(payload, secret);
  if (!timingSafeEqualText(provided, expected)) return null;
  try {
    const decoded = JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload))) as DemoTenantPayload;
    if (!decoded || !isScenarioTenantSlug(decoded.t) || typeof decoded.exp !== "number") {
      return null;
    }
    if (decoded.exp * 1000 <= nowMs) return null;
    return decoded.t;
  } catch {
    return null;
  }
}

export function readCookieValue(cookieHeader: string | null | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    }
  }
  return null;
}

export function demoTenantCookieOptions(host: string): {
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  maxAge: number;
} {
  const hostname = (host || "").split(":")[0].trim().toLowerCase();
  return {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: hostname.endsWith("open-backstage.org"),
    maxAge: 24 * 60 * 60,
  };
}
