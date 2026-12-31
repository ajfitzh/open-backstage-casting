import { NextRequest, NextResponse } from "next/server";
import { verifyAppleIdentityToken, getAllowedAppleAudiences } from "@/app/lib/apple-auth";
import { findUserByEmail } from "@/app/lib/baserow";
import { resolveAppleUserForTenant } from "@/app/lib/apple-identity";
import { findWorkspacesForAppleSignIn } from "@/app/lib/tenant-directory";
import {
  verifyBiometricToken,
  computeCredentialFingerprint,
  createBiometricToken,
} from "@/app/lib/workspace-handoff";
import {
  createMobileAccessToken,
  createMobileRefreshToken,
  mapRoleToScope,
} from "@/app/lib/mobile-bearer";
import { resolveMobileQaTesterRequest } from "@/app/lib/mobile-quick-auth";
import { handleSwitchWorkspaceExchange } from "@/app/lib/mobile-workspace";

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
      refreshToken?: string;
      accessToken?: string;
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
    if (
      method !== "apple" &&
      method !== "biometric" &&
      method !== "qa-tester" &&
      method !== "switch-workspace"
    ) {
      return NextResponse.json(
        {
          error:
            "Invalid exchange method. Must be 'apple', 'biometric', 'qa-tester', or 'switch-workspace'.",
        },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (isReservedTenant(body.tenant)) {
      return NextResponse.json(
        { error: "Invalid workspace selection." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (method === "switch-workspace") {
      return handleSwitchWorkspaceExchange(req, body);
    }

    if (method === "qa-tester") {
      const resolved = resolveMobileQaTesterRequest({
        email: body.email,
        tenant: body.tenant,
      });
      if (!resolved.ok) {
        return NextResponse.json(
          { error: resolved.error },
          { status: resolved.status, headers: NO_STORE_HEADERS }
        );
      }

      const member = await findUserByEmail(resolved.tenant, resolved.account.email);
      if (!member) {
        return NextResponse.json(
          { error: "QA tester account not found. Has the QA tenant been seeded?" },
          { status: 404, headers: NO_STORE_HEADERS }
        );
      }

      const memberName = member.name || resolved.account.label || resolved.account.email;
      const memberRole = member.role || resolved.account.role || "Parent";
      const scope = mapRoleToScope(memberRole);
      const pwdFingerprint = computeCredentialFingerprint(member.appPassword);

      const accessToken = createMobileAccessToken({
        email: member.email,
        name: memberName,
        tenant: resolved.tenant,
        role: memberRole,
        scope,
        productionId: null,
        pwdFingerprint,
      });

      const refreshToken = createMobileRefreshToken({
        email: member.email,
        name: memberName,
        tenant: resolved.tenant,
        role: memberRole,
        scope,
        productionId: null,
        pwdFingerprint,
      });

      const biometricToken = createBiometricToken(
        {
          email: member.email,
          name: memberName,
          tenant: resolved.tenant,
        },
        { passwordHash: member.appPassword ?? null }
      );

      return NextResponse.json(
        {
          accessToken,
          refreshToken,
          biometricToken,
          expiresIn: 900,
          tokenType: "Bearer",
          tenant: resolved.tenant,
          email: member.email,
          name: memberName,
          role: memberRole,
          scope,
        },
        { status: 200, headers: NO_STORE_HEADERS }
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
        (verified.email ? verified.email.split("@")[0] : "") ||
        "Member";

      let resolvedTenant = explicitTenant;
      let memberName = displayName;
      let memberRole = "Parent";
      let memberEmail = verified.email;
      let appPasswordHash: string | null | undefined;

      if (resolvedTenant) {
        const existingUser = await resolveAppleUserForTenant(
          resolvedTenant,
          {
            sub: verified.sub,
            email: verified.email,
            name: displayName,
          },
          { autoCreate: true }
        );
        if (!existingUser) {
          return NextResponse.json(
            { error: "Account is not active in this workspace." },
            { status: 403, headers: NO_STORE_HEADERS }
          );
        }
        memberName = existingUser.name || displayName;
        memberRole = existingUser.role || "Parent";
        memberEmail = existingUser.email || verified.email;
        appPasswordHash = existingUser.appPassword;
      } else {
        const { matched } = await findWorkspacesForAppleSignIn({
          sub: verified.sub,
          email: verified.email,
        });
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
        const existingUser = await resolveAppleUserForTenant(resolvedTenant, {
          sub: verified.sub,
          email: verified.email,
          name: displayName,
        });
        if (!existingUser) {
          return NextResponse.json(
            { error: "Account is not active in this workspace." },
            { status: 403, headers: NO_STORE_HEADERS }
          );
        }
        memberName = existingUser.name || singleWorkspace.userName || displayName;
        memberRole = existingUser.role || singleWorkspace.role || "Parent";
        memberEmail = existingUser.email || verified.email;
        appPasswordHash = existingUser.appPassword;
      }

      const scope = mapRoleToScope(memberRole);
      const pwdFingerprint = computeCredentialFingerprint(appPasswordHash);

      const accessToken = createMobileAccessToken({
        email: memberEmail,
        name: memberName,
        tenant: resolvedTenant,
        role: memberRole,
        scope,
        productionId: null,
        pwdFingerprint,
      });

      const refreshToken = createMobileRefreshToken({
        email: memberEmail,
        name: memberName,
        tenant: resolvedTenant,
        role: memberRole,
        scope,
        productionId: null,
        pwdFingerprint,
      });

      const biometricToken = createBiometricToken(
        {
          email: memberEmail,
          name: memberName,
          tenant: resolvedTenant,
        },
        { passwordHash: appPasswordHash ?? null }
      );

      return NextResponse.json(
        {
          accessToken,
          refreshToken,
          biometricToken,
          expiresIn: 900,
          tokenType: "Bearer",
          tenant: resolvedTenant,
          email: memberEmail,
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

    const biometricToken = createBiometricToken(
      {
        email: verified.email,
        name: memberName,
        tenant,
      },
      { passwordHash: member.appPassword ?? null }
    );

    return NextResponse.json(
      {
        accessToken,
        refreshToken,
        biometricToken,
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
  } catch (error) {
    console.error("Failed to process auth exchange:", error);
    return NextResponse.json(
      { error: "Internal server error during exchange." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
