import { NextRequest, NextResponse } from "next/server";
import { verifyAppleIdentityToken, getAllowedAppleAudiences } from "@/app/lib/apple-auth";
import { createGoogleUser, findUserByEmail } from "@/app/lib/baserow";
import { findWorkspacesForEmail } from "@/app/lib/tenant-directory";
import {
  verifyBiometricToken,
  computeCredentialFingerprint,
} from "@/app/lib/workspace-handoff";
import {
  createMobileAccessToken,
  createMobileRefreshToken,
  mapRoleToScope,
} from "@/app/lib/mobile-bearer";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

function sanitizeTenant(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
}

function isReservedTenant(raw: unknown): boolean {
  return typeof raw === "string" && raw.trim().toLowerCase() === "__main__";
}

export async function POST(req: NextRequest) {
  try {
    type ExchangeBody = {
      method?: string;
      identityToken?: string;
      fullName?: string;
      tenant?: string;
      biometricToken?: string;
      email?: string;
    };
    let body: ExchangeBody | null = null;

    try {
      body = (await req.json()) as ExchangeBody | null;
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON body." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { error: "Invalid request payload." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const method = body.method;
    if (method !== "apple" && method !== "biometric" && method !== "tester") {
      return NextResponse.json(
        { error: "Invalid exchange method. Must be 'apple', 'biometric', or 'tester'." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (isReservedTenant(body.tenant)) {
      return NextResponse.json(
        { error: "Invalid workspace selection." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (method === "apple") {
      const identityToken =
        typeof body.identityToken === "string" ? body.identityToken.trim() : "";
      if (!identityToken) {
        return NextResponse.json(
          { error: "Missing Apple identity token." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const verified = await verifyAppleIdentityToken(identityToken, {
        allowedAudiences: getAllowedAppleAudiences(["org.openbackstage.ios"]),
      });
      if (!verified) {
        return NextResponse.json(
          { error: "Could not verify Apple Sign-In token. Please try again." },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const explicitTenant = sanitizeTenant(body.tenant);
      const displayName =
        (typeof body.fullName === "string" ? body.fullName.trim() : "") ||
        verified.email.split("@")[0] ||
        "Member";

      let resolvedTenant = explicitTenant;
      let memberName = displayName;
      let memberRole = "Parent";
      let appPasswordHash: string | null | undefined;

      if (resolvedTenant) {
        let existingUser = await findUserByEmail(resolvedTenant, verified.email);
        if (!existingUser) {
          await createGoogleUser(resolvedTenant, {
            email: verified.email,
            name: displayName,
          });
          existingUser = await findUserByEmail(resolvedTenant, verified.email);
        }
        if (!existingUser) {
          return NextResponse.json(
            { error: "Account is not active in this workspace." },
            { status: 403, headers: NO_STORE_HEADERS }
          );
        }
        memberName = existingUser.name || displayName;
        memberRole = existingUser.role || "Parent";
        appPasswordHash = existingUser.appPassword;
      } else {
        const { matched } = await findWorkspacesForEmail(verified.email);
        if (matched.length === 0) {
          return NextResponse.json(
            { error: "No workspace found for this account." },
            { status: 404, headers: NO_STORE_HEADERS }
          );
        }
        if (matched.length > 1) {
          return NextResponse.json(
            {
              error: "Multiple workspaces found for account. Please specify a tenant.",
              workspaces: matched.map((w) => ({ slug: w.slug, name: w.name })),
            },
            { status: 409, headers: NO_STORE_HEADERS }
          );
        }

        const singleWorkspace = matched[0];
        resolvedTenant = singleWorkspace.slug;
        if (!resolvedTenant.trim() || isReservedTenant(resolvedTenant)) {
          return NextResponse.json(
            { error: "No workspace found for this account." },
            { status: 404, headers: NO_STORE_HEADERS }
          );
        }
        const existingUser = await findUserByEmail(resolvedTenant, verified.email);
        if (!existingUser) {
          return NextResponse.json(
            { error: "Account is not active in this workspace." },
            { status: 403, headers: NO_STORE_HEADERS }
          );
        }
        memberName = existingUser.name || singleWorkspace.userName || displayName;
        memberRole = existingUser.role || singleWorkspace.role || "Parent";
        appPasswordHash = existingUser.appPassword;
      }

      const scope = mapRoleToScope(memberRole);
      const pwdFingerprint = computeCredentialFingerprint(appPasswordHash);

      const accessToken = createMobileAccessToken({
        email: verified.email,
        name: memberName,
        tenant: resolvedTenant,
        role: memberRole,
        scope,
        productionId: null,
        pwdFingerprint,
      });

      const refreshToken = createMobileRefreshToken({
        email: verified.email,
        name: memberName,
        tenant: resolvedTenant,
        role: memberRole,
        scope,
        productionId: null,
        pwdFingerprint,
      });

      return NextResponse.json(
        {
          accessToken,
          refreshToken,
          expiresIn: 900,
          tokenType: "Bearer",
          tenant: resolvedTenant,
          email: verified.email,
          name: memberName,
          role: memberRole,
          scope,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // Biometric exchange
    const token =
      typeof body.biometricToken === "string" ? body.biometricToken.trim() : "";
    const tenant = sanitizeTenant(body.tenant);

    if (method === "biometric") {
      if (!token || !tenant) {
        return NextResponse.json(
          { error: "Missing biometric credentials." },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const verified = verifyBiometricToken(token, tenant);
      if (!verified) {
        return NextResponse.json(
          { error: "Saved Face ID session has expired. Please sign in again." },
          { status: 401, headers: NO_STORE_HEADERS }
        );
      }

      const member = await findUserByEmail(tenant, verified.email);
      if (!member) {
        return NextResponse.json(
          { error: "Account is no longer active in this workspace." },
          { status: 403, headers: NO_STORE_HEADERS }
        );
      }

      if (verified.pwdFingerprint !== undefined) {
        const currentFingerprint = computeCredentialFingerprint(member.appPassword);
        if (verified.pwdFingerprint !== currentFingerprint) {
          return NextResponse.json(
            {
              error:
                "Saved Face ID session has been revoked following a password update. Please sign in again.",
            },
            { status: 401, headers: NO_STORE_HEADERS }
          );
        }
      }

      const memberName = member.name || verified.name || verified.email;
      const memberRole = member.role || "Parent";
      const scope = mapRoleToScope(memberRole);
      const pwdFingerprint = computeCredentialFingerprint(member.appPassword);

      const accessToken = createMobileAccessToken({
        email: verified.email,
        name: memberName,
        tenant,
        role: memberRole,
        scope,
        productionId: null,
        pwdFingerprint,
      });

      const refreshToken = createMobileRefreshToken({
        email: verified.email,
        name: memberName,
        tenant,
        role: memberRole,
        scope,
        productionId: null,
        pwdFingerprint,
      });

      return NextResponse.json(
        {
          accessToken,
          refreshToken,
          expiresIn: 900,
          tokenType: "Bearer",
          tenant,
          email: verified.email,
          name: memberName,
          role: memberRole,
          scope,
        },
        { status: 200, headers: NO_STORE_HEADERS }
      );
    }

    // Tester exchange
    const email =
      typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email) {
      return NextResponse.json(
        { error: "Missing test email address." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const isTestEmail =
      email.endsWith("@qa.test") ||
      email.endsWith("@example.com") ||
      email === "tester@cytfred.org";

    const isTestAllowed =
      process.env.NODE_ENV !== "production" ||
      process.env.ENABLE_TEST_USERS === "true" ||
      process.env.ENABLE_TEST_USERS === "1" ||
      process.env.ENABLE_TEST_APPLE_AUTH === "true" ||
      process.env.ENABLE_TEST_APPLE_AUTH === "1";

    if (!isTestEmail || !isTestAllowed) {
      return NextResponse.json(
        { error: "Tester sign-in is not permitted for this account or environment." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const explicitTenant = sanitizeTenant(body.tenant) || "qa";
    const displayName =
      (typeof body.fullName === "string" ? body.fullName.trim() : "") ||
      (email.startsWith("tester@")
        ? "QA Tester"
        : email.startsWith("admin@")
        ? "QA Admin"
        : email.startsWith("parent@")
        ? "Pat Parent"
        : email.split("@")[0] || "Tester");

    const resolvedTenant = explicitTenant;
    let memberName = displayName;
    let memberRole = "Parent";
    let appPasswordHash: string | null | undefined;

    let existingUser: any = null;
    try {
      existingUser = await findUserByEmail(resolvedTenant, email);
    } catch {
      existingUser = null;
    }

    if (existingUser) {
      memberName = existingUser.name || displayName;
      memberRole = existingUser.role || "Parent";
      appPasswordHash = existingUser.appPassword;
    } else {
      if (email.startsWith("admin@")) {
        memberRole = "Admin";
      } else if (email.startsWith("director@")) {
        memberRole = "Director";
      } else if (email.startsWith("music@")) {
        memberRole = "Staff";
      } else if (email.startsWith("checkin@")) {
        memberRole = "Check In Team";
      } else {
        memberRole = "Parent/Guardian";
      }
    }

    const scope = mapRoleToScope(memberRole);
    const pwdFingerprint = computeCredentialFingerprint(appPasswordHash);

    const accessToken = createMobileAccessToken({
      email,
      name: memberName,
      tenant: resolvedTenant,
      role: memberRole,
      scope,
      productionId: null,
      pwdFingerprint,
    });

    const refreshToken = createMobileRefreshToken({
      email,
      name: memberName,
      tenant: resolvedTenant,
      role: memberRole,
      scope,
      productionId: null,
      pwdFingerprint,
    });

    return NextResponse.json(
      {
        accessToken,
        refreshToken,
        expiresIn: 900,
        tokenType: "Bearer",
        tenant: resolvedTenant,
        email,
        name: memberName,
        role: memberRole,
        scope,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("Failed to process auth exchange:", error);
    return NextResponse.json(
      { error: "Internal server error during exchange." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
