import { NextRequest, NextResponse } from "next/server";
import { findUserByEmail } from "@/app/lib/baserow";
import { buildTenantUrl } from "@/app/lib/tenant-utils";
import {
  createHandoffToken,
  verifyBiometricToken,
  computeCredentialFingerprint,
} from "@/app/lib/workspace-handoff";

function sanitizeTenant(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
}

function corsHeaders(req: NextRequest): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const isAllowed =
    origin === "https://open-backstage.org" ||
    origin === "https://www.open-backstage.org" ||
    /^https:\/\/[a-z0-9-]+\.open-backstage\.org$/i.test(origin) ||
    /^http:\/\/([a-z0-9-]+\.)?localhost(:\d+)?$/i.test(origin);

  const headers: Record<string, string> = {
    "Cache-Control": "no-store",
    Vary: "Origin",
  };
  if (isAllowed) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    headers["Access-Control-Allow-Credentials"] = "true";
  }
  return headers;
}

export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, { status: 204, headers: corsHeaders(req) });
}

/**
 * Exchanges a long-lived Keychain biometric token (submitted over HTTPS POST body
 * only after Face ID / Touch ID succeeds) for a short-lived 60-second handoff URL
 * that logs the user directly into their tenant workspace.
 */
export async function POST(req: NextRequest) {
  const headers = corsHeaders(req);
  try {
    const body = (await req.json()) as { token?: string; tenant?: string };
    const token = typeof body?.token === "string" ? body.token.trim() : "";
    const tenant = sanitizeTenant(body?.tenant);

    if (!token || !tenant) {
      return NextResponse.json(
        { error: "Missing biometric credentials." },
        { status: 400, headers }
      );
    }

    const verified = verifyBiometricToken(token, tenant);
    if (!verified) {
      return NextResponse.json(
        { error: "Saved Face ID session has expired. Please sign in again." },
        { status: 401, headers }
      );
    }

    // A valid biometric token proves possession and scope, not current
    // workspace membership. Recheck the user against the tenant database.
    const member = await findUserByEmail(
      tenant,
      verified.email
    );
    if (!member) {
      return NextResponse.json(
        { error: "Account is no longer active in this workspace." },
        { status: 403, headers }
      );
    }

    // Verify credential fingerprint (revoked if password changed).
    // Tokens with a pwdFingerprint must match the current password hash fingerprint.
    // Legacy tokens without pwdFingerprint continue to verify until rotated.
    // Accounts without passwords (e.g. OAuth-only) match the 'no-pwd' sentinel.
    if (verified.pwdFingerprint !== undefined) {
      const currentFingerprint = computeCredentialFingerprint(member.appPassword);
      if (verified.pwdFingerprint !== currentFingerprint) {
        return NextResponse.json(
          {
            error:
              "Saved Face ID session has been revoked following a password update. Please sign in again.",
          },
          { status: 401, headers }
        );
      }
    }

    const shortLivedHandoff = createHandoffToken(
      {
        email: verified.email,
        name: member.name || verified.name || verified.email,
        tenant,
      },
      { ttlSeconds: 60 }
    );

    const host =
      req.headers.get("x-forwarded-host") ||
      req.headers.get("host") ||
      req.nextUrl.host;
    const proto =
      req.headers.get("x-forwarded-proto") ||
      (host.includes("localhost") ? "http" : "https");

    const launchUrl = buildTenantUrl(
      tenant,
      host,
      proto,
      `/api/auth/handoff?token=${encodeURIComponent(shortLivedHandoff)}`
    );

    return NextResponse.json({ launchUrl, tenant }, { headers });
  } catch (error) {
    console.error("[api/auth/biometric-exchange] Error:", error);
    return NextResponse.json(
      { error: "Could not complete Face ID sign-in." },
      { status: 500, headers }
    );
  }
}
