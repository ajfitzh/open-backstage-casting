import crypto from "node:crypto";

export interface AppleClientSecretConfig {
  clientId?: string;
  teamId?: string;
  keyId?: string;
  privateKey?: string;
  staticSecret?: string;
  nowMs?: number;
}

export interface AppleJwk {
  kty: string;
  kid: string;
  use?: string;
  alg?: string;
  n: string;
  e: string;
}

export interface VerifiedAppleIdentity {
  sub: string;
  email: string;
  emailVerified: boolean;
  aud: string;
}

const APPLE_ISSUER = "https://appleid.apple.com";
const APPLE_JWKS_URL = "https://appleid.apple.com/auth/keys";
const DEFAULT_BUNDLE_ID = "org.openbackstage.app";

let cachedJwks: { keys: AppleJwk[]; fetchedAt: number } | null = null;
const JWKS_TTL_MS = 60 * 60 * 1000; // 1 hour

function normalizePrivateKey(raw: string): string {
  return raw.replace(/\\n/g, "\n").trim();
}

function base64UrlEncodeJson(obj: unknown): string {
  return Buffer.from(JSON.stringify(obj), "utf8").toString("base64url");
}

/**
 * Resolves the Apple OAuth client secret for NextAuth.
 * Prefers dynamic ES256 JWT generation from APPLE_TEAM_ID + APPLE_KEY_ID + APPLE_PRIVATE_KEY
 * (so the 6-month Apple secret never silently expires), falling back to static APPLE_SECRET.
 */
export function resolveAppleClientSecret(config?: AppleClientSecretConfig): string | null {
  const staticSecret = (config?.staticSecret ?? process.env.APPLE_SECRET ?? "").trim();
  const clientId = (config?.clientId ?? process.env.APPLE_ID ?? "").trim();
  const teamId = (config?.teamId ?? process.env.APPLE_TEAM_ID ?? "").trim();
  const keyId = (config?.keyId ?? process.env.APPLE_KEY_ID ?? "").trim();
  const rawPrivateKey = (config?.privateKey ?? process.env.APPLE_PRIVATE_KEY ?? "").trim();

  if (clientId && teamId && keyId && rawPrivateKey) {
    const nowSec = Math.floor((config?.nowMs ?? Date.now()) / 1000);
    // Apple allows up to 6 months (15777000s); use 170 days for safety margin
    const expSec = nowSec + 60 * 60 * 24 * 170;

    const header = base64UrlEncodeJson({
      alg: "ES256",
      kid: keyId,
      typ: "JWT",
    });
    const payload = base64UrlEncodeJson({
      iss: teamId,
      iat: nowSec,
      exp: expSec,
      aud: APPLE_ISSUER,
      sub: clientId,
    });

    const signingInput = `${header}.${payload}`;
    const signature = crypto
      .sign("sha256", Buffer.from(signingInput, "utf8"), {
        key: normalizePrivateKey(rawPrivateKey),
        dsaEncoding: "ieee-p1363",
      })
      .toString("base64url");

    return `${signingInput}.${signature}`;
  }

  return staticSecret || null;
}

async function fetchAppleJwks(forceRefresh = false): Promise<AppleJwk[]> {
  if (!forceRefresh && cachedJwks && Date.now() - cachedJwks.fetchedAt < JWKS_TTL_MS) {
    return cachedJwks.keys;
  }

  const res = await fetch(APPLE_JWKS_URL, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Apple JWKS (${res.status}).`);
  }

  const data = (await res.json()) as { keys?: AppleJwk[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  cachedJwks = { keys, fetchedAt: Date.now() };
  return keys;
}

export function getAllowedAppleAudiences(extra?: string[]): string[] {
  const candidates = [
    DEFAULT_BUNDLE_ID,
    process.env.APPLE_BUNDLE_ID || "",
    process.env.APPLE_ID || "",
    ...(extra || []),
  ];
  return Array.from(new Set(candidates.map((v) => v.trim()).filter(Boolean)));
}

/**
 * Cryptographically verifies a native iOS Sign in with Apple identityToken (RS256 JWT)
 * against Apple's published JWKS keys.
 */
export async function verifyAppleIdentityToken(
  identityToken: string,
  options?: {
    allowedAudiences?: string[];
    jwks?: AppleJwk[];
    nowMs?: number;
  }
): Promise<VerifiedAppleIdentity | null> {
  if (!identityToken || typeof identityToken !== "string") return null;

  const parts = identityToken.split(".");
  if (parts.length !== 3) return null;
  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) return null;

  try {
    const header = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString("utf8")
    ) as { alg?: string; kid?: string };
    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8")
    ) as {
      iss?: string;
      aud?: string;
      exp?: number;
      sub?: string;
      email?: string;
      email_verified?: boolean | string;
    };

    if (header.alg !== "RS256" || !header.kid) return null;
    if (payload.iss !== APPLE_ISSUER) return null;
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    if (typeof payload.exp !== "number") return null;

    const nowSec = Math.floor((options?.nowMs ?? Date.now()) / 1000);
    // Allow 60 seconds of clock skew
    if (payload.exp + 60 < nowSec) return null;

    const allowedAudiences =
      options?.allowedAudiences && options.allowedAudiences.length > 0
        ? options.allowedAudiences
        : getAllowedAppleAudiences();
    if (!payload.aud || !allowedAudiences.includes(payload.aud)) {
      return null;
    }

    let keys = options?.jwks ?? (await fetchAppleJwks(false));
    let jwk = keys.find((k) => k.kid === header.kid);

    // If Apple rotated keys, force-refresh JWKS once
    if (!jwk && !options?.jwks) {
      keys = await fetchAppleJwks(true);
      jwk = keys.find((k) => k.kid === header.kid);
    }
    if (!jwk) return null;

    const publicKey = crypto.createPublicKey({
      key: jwk as unknown as crypto.JsonWebKey,
      format: "jwk",
    });

    const signingInput = `${encodedHeader}.${encodedPayload}`;
    const signatureBuf = Buffer.from(encodedSignature, "base64url");
    const isValid = crypto.verify(
      "RSA-SHA256",
      Buffer.from(signingInput, "utf8"),
      publicKey,
      signatureBuf
    );
    if (!isValid) return null;

    // Apple includes email on the first authorization and may omit it later.
    // `sub` is always required; a missing email is valid after the identity is linked.
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";

    const emailVerified =
      payload.email_verified === true || payload.email_verified === "true";

    return {
      sub: payload.sub,
      email,
      emailVerified,
      aud: payload.aud,
    };
  } catch {
    return null;
  }
}
