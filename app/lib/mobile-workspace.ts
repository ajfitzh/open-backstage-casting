import { NextRequest, NextResponse } from "next/server";
import { isPostgresEnabled } from "@/db";
import { findUserByEmail } from "@/app/lib/baserow";
import {
  createMobileAccessToken,
  createMobileRefreshToken,
  mapRoleToScope,
  verifyBearerToken,
  type MobileBearerPayload,
} from "@/app/lib/mobile-bearer";
import { findWorkspacesForEmail } from "@/app/lib/tenant-directory";
import {
  computeCredentialFingerprint,
  createBiometricToken,
} from "@/app/lib/workspace-handoff";

export interface AuthorizedWorkspace {
  slug: string;
  name: string;
  role: string;
}

export interface MobileWorkspaceMember {
  email?: string | null;
  name?: string | null;
  role?: string | null;
  appPassword?: string | null;
}

export interface MobileWorkspaceDirectory {
  findWorkspacesForEmail: typeof findWorkspacesForEmail;
  findUserByEmail: (
    tenant: string,
    email: string
  ) => Promise<MobileWorkspaceMember | null>;
}

export interface SwitchedMobileSession {
  accessToken: string;
  refreshToken: string;
  biometricToken: string;
  expiresIn: number;
  tokenType: "Bearer";
  tenant: string;
  email: string;
  name: string;
  role: string;
  scope: ReturnType<typeof mapRoleToScope>;
}

export class MobileWorkspaceError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "MobileWorkspaceError";
    this.status = status;
  }
}

const defaultDirectory: MobileWorkspaceDirectory = {
  findWorkspacesForEmail,
  findUserByEmail: async (tenant, email) => {
    if (!isPostgresEnabled()) return null;
    return findUserByEmail(tenant, email);
  },
};

export function sanitizeWorkspaceTenant(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "");
}

export function isReservedWorkspaceTenant(raw: unknown): boolean {
  return typeof raw === "string" && raw.trim().toLowerCase() === "__main__";
}

/**
 * Workspaces the signed-in email belongs to, using the same identity-aware
 * directory as the web picker and iOS sign-in. Matches people.email,
 * people.secondary_email, and a linked Apple ID email or subject. Hidden orgs
 * appear only when the signed-in identity is a member.
 */
export async function listAuthorizedWorkspaces(
  email: string,
  directory: MobileWorkspaceDirectory = defaultDirectory
): Promise<AuthorizedWorkspace[]> {
  const { matched } = await directory.findWorkspacesForEmail(email);
  return matched
    .filter((workspace) => {
      const slug = sanitizeWorkspaceTenant(workspace.slug);
      return Boolean(slug) && !isReservedWorkspaceTenant(slug);
    })
    .map((workspace) => ({
      slug: sanitizeWorkspaceTenant(workspace.slug),
      name: workspace.name,
      role: workspace.role,
    }));
}

function readSwitchToken(token: string): MobileBearerPayload {
  const payload = verifyBearerToken(token);
  if (!payload) {
    throw new MobileWorkspaceError("Invalid or expired session token.", 401);
  }
  if (payload.purpose !== "mobile-access" && payload.purpose !== "mobile-refresh") {
    throw new MobileWorkspaceError("Invalid or expired session token.", 401);
  }
  return payload;
}

async function assertCurrentSessionStillValid(
  payload: MobileBearerPayload,
  directory: MobileWorkspaceDirectory
): Promise<void> {
  const currentMember = await directory.findUserByEmail(payload.tenant, payload.email);
  if (!currentMember) {
    throw new MobileWorkspaceError(
      "Account is no longer active in this workspace.",
      403
    );
  }
  if (payload.pwdFingerprint !== undefined) {
    const currentFingerprint = computeCredentialFingerprint(currentMember.appPassword);
    if (payload.pwdFingerprint !== currentFingerprint) {
      throw new MobileWorkspaceError(
        "Session has been revoked following a password update. Please sign in again.",
        401
      );
    }
  }
}

/**
 * Issue tokens for another workspace the same signed-in identity belongs to.
 * Membership uses the identity-aware email lookup, including a linked Apple ID
 * email. Role, scope, and password fingerprint come only from the target tenant.
 */
export async function switchMobileWorkspace(
  input: { token: string; tenant: unknown },
  directory: MobileWorkspaceDirectory = defaultDirectory
): Promise<SwitchedMobileSession> {
  const token = typeof input.token === "string" ? input.token.trim() : "";
  if (!token) {
    throw new MobileWorkspaceError("Missing session token.", 400);
  }
  if (isReservedWorkspaceTenant(input.tenant)) {
    throw new MobileWorkspaceError("Invalid workspace selection.", 400);
  }

  const targetTenant = sanitizeWorkspaceTenant(input.tenant);
  if (!targetTenant) {
    throw new MobileWorkspaceError("Missing workspace selection.", 400);
  }

  const payload = readSwitchToken(token);
  await assertCurrentSessionStillValid(payload, directory);

  const authorized = await listAuthorizedWorkspaces(payload.email, directory);
  const membership = authorized.find((workspace) => workspace.slug === targetTenant);
  if (!membership) {
    throw new MobileWorkspaceError(
      "You are not a member of that workspace.",
      403
    );
  }

  const targetMember = await directory.findUserByEmail(targetTenant, payload.email);
  if (!targetMember) {
    throw new MobileWorkspaceError(
      "Account is not active in this workspace.",
      403
    );
  }

  const memberName =
    targetMember.name?.trim() || payload.name || payload.email;
  const memberRole =
    targetMember.role?.trim() || membership.role.trim() || "Parent";
  const scope = mapRoleToScope(memberRole);
  const pwdFingerprint = computeCredentialFingerprint(targetMember.appPassword);
  const email = payload.email.trim().toLowerCase();

  const accessToken = createMobileAccessToken({
    email,
    name: memberName,
    tenant: targetTenant,
    role: memberRole,
    scope,
    productionId: null,
    pwdFingerprint,
  });
  const refreshToken = createMobileRefreshToken({
    email,
    name: memberName,
    tenant: targetTenant,
    role: memberRole,
    scope,
    productionId: null,
    pwdFingerprint,
  });
  const biometricToken = createBiometricToken(
    {
      email,
      name: memberName,
      tenant: targetTenant,
    },
    { passwordHash: targetMember.appPassword ?? null }
  );

  return {
    accessToken,
    refreshToken,
    biometricToken,
    expiresIn: 900,
    tokenType: "Bearer",
    tenant: targetTenant,
    email,
    name: memberName,
    role: memberRole,
    scope,
  };
}

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

export function readSwitchWorkspaceToken(
  req: NextRequest,
  body: { refreshToken?: unknown; accessToken?: unknown }
): string {
  const header = req.headers.get("authorization") || req.headers.get("Authorization") || "";
  const headerToken = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const refreshToken =
    typeof body.refreshToken === "string" ? body.refreshToken.trim() : "";
  const accessToken =
    typeof body.accessToken === "string" ? body.accessToken.trim() : "";
  return refreshToken || accessToken || headerToken;
}

export async function handleSwitchWorkspaceExchange(
  req: NextRequest,
  body: { tenant?: unknown; refreshToken?: unknown; accessToken?: unknown },
  directory: MobileWorkspaceDirectory = defaultDirectory
) {
  try {
    const session = await switchMobileWorkspace(
      {
        token: readSwitchWorkspaceToken(req, body),
        tenant: body.tenant,
      },
      directory
    );
    return NextResponse.json(session, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof MobileWorkspaceError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: NO_STORE_HEADERS }
      );
    }
    throw error;
  }
}
