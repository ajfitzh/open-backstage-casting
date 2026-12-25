import crypto from "node:crypto";
import {
  DEMO_ACCESS_TTL_MS,
  DEMO_PASSCODE_COOKIE,
  demoSigningSecret,
  isDemoModeEnabled,
  normalizeDemoPasscodeInput,
  readConfiguredDemoPasscode,
  type DemoModeEnv,
} from "@/app/lib/demo-mode";

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

export function demoPasscodesMatch(provided: string, expected: string): boolean {
  const left = sha256(normalizeDemoPasscodeInput(provided));
  const right = sha256(expected);
  return crypto.timingSafeEqual(left, right);
}

export function verifyDemoPasscodeAttempt(
  provided: string,
  env: DemoModeEnv | NodeJS.ProcessEnv = process.env
): boolean {
  if (!isDemoModeEnabled(env)) return false;
  const expected = readConfiguredDemoPasscode(env);
  if (!expected) return false;
  const normalized = normalizeDemoPasscodeInput(provided);
  if (normalized.length !== 4) {
    demoPasscodesMatch("0000", expected);
    return false;
  }
  return demoPasscodesMatch(normalized, expected);
}

function signAccessPayload(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createDemoAccessCookieValue(
  options: {
    env?: DemoModeEnv | NodeJS.ProcessEnv;
    nowMs?: number;
    ttlMs?: number;
  } = {}
): string | null {
  const secret = demoSigningSecret(options.env ?? process.env);
  if (!secret) return null;
  const nowMs = options.nowMs ?? Date.now();
  const ttlMs = options.ttlMs ?? DEMO_ACCESS_TTL_MS;
  const payload = Buffer.from(
    JSON.stringify({ v: 1, exp: nowMs + ttlMs }),
    "utf8"
  ).toString("base64url");
  return `${payload}.${signAccessPayload(payload, secret)}`;
}

export function verifyDemoAccessCookieValue(
  value: string | null | undefined,
  options: {
    env?: DemoModeEnv | NodeJS.ProcessEnv;
    nowMs?: number;
  } = {}
): boolean {
  if (!isDemoModeEnabled(options.env ?? process.env)) return false;
  const secret = demoSigningSecret(options.env ?? process.env);
  if (!secret || !value) return false;
  const parts = value.split(".");
  if (parts.length !== 2) return false;
  const [payload, providedSig] = parts;
  if (!payload || !providedSig) return false;

  const expectedSig = signAccessPayload(payload, secret);
  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      v?: number;
      exp?: number;
    };
    if (decoded?.v !== 1 || typeof decoded.exp !== "number") return false;
    return decoded.exp > (options.nowMs ?? Date.now());
  } catch {
    return false;
  }
}

export function demoAccessCookieOptions(host: string): {
  name: string;
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  domain?: string;
  maxAge: number;
} {
  const hostname = (host || "").split(":")[0].trim().toLowerCase();
  const secure = hostname.endsWith("open-backstage.org");
  let domain: string | undefined;
  if (hostname === "demo.open-backstage.org" || hostname.endsWith(".demo.open-backstage.org")) {
    domain = ".demo.open-backstage.org";
  }

  return {
    name: DEMO_PASSCODE_COOKIE,
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure,
    domain,
    maxAge: Math.floor(DEMO_ACCESS_TTL_MS / 1000),
  };
}
