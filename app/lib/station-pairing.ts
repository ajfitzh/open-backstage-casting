import { NextResponse } from "next/server";
import { requireStaffAccess, type AuthenticatedUser } from "@/app/lib/auth-guard";
import {
  checkRateLimit,
  recordFailedAttempt,
  type RateLimitResult,
} from "@/app/lib/auth-rate-limit";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  approvePendingStationPairing,
  findTenantRoomForStationPair,
  generateStationPairingCode,
  generateStationSecret,
  hasUnexpiredPendingStationCode,
  hashStationSecret,
  insertPendingStationPairing,
  normalizeRoomId,
  normalizeStationCapabilities,
  normalizeStationLabel,
  redeemStationPairPoll,
  type ApproveStationPairingResult,
  type StationPairPollDecision,
} from "@/app/lib/db/station-pairing-repo";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";

/**
 * Station Pairing Protocol (TASK-053):
 * - Start (`POST /api/v1/stations/pair/start`): Issues a 6-digit code and a high-entropy
 *   `pollToken` (only SHA-256 hex stored). Valid for 10 minutes (`STATION_PAIRING_TTL_MS`).
 *   Rate-limited per client IP. Binds to workspace `organizationId` when called on a tenant host
 *   or with `{ tenant }` in the request body.
 * - Approve (`POST /api/v1/stations/pair/approve`): Requires cookie-authenticated workspace staff
 *   (`requireStaffAccess`) before inspecting any code. Binds pending request to the workspace,
 *   `roomId`, `label`, and `capabilities`. Missing, expired, already-consumed, and cross-tenant
 *   codes all return an identical 404 response and count toward approval rate limits.
 * - Poll (`POST` or `GET /api/v1/stations/pair/poll`): Constant-time `pollToken` check. Unknown
 *   codes, wrong `pollToken` values, and wrong-tenant hosts return `{ status: "pending" }` so
 *   unauthenticated callers cannot probe code existence. Valid `pollToken` after expiry or prior
 *   redemption returns `{ status: "expired" }`. Approved redemption atomically transitions the
 *   row to `consumed`, enrolls `station_devices` with `token_hash`, and returns the raw bearer
 *   `accessToken` at most once.
 */

export const STATION_PAIRING_TTL_MS = 10 * 60 * 1000;

const START_MAX_ATTEMPTS = 10;
const START_WINDOW_MS = 10 * 60 * 1000;
const START_BLOCK_MS = 10 * 60 * 1000;

const APPROVE_MAX_ATTEMPTS = 10;
const APPROVE_WINDOW_MS = 10 * 60 * 1000;
const APPROVE_BLOCK_MS = 10 * 60 * 1000;

const POLL_MAX_ATTEMPTS = 120;
const POLL_WINDOW_MS = 10 * 60 * 1000;
const POLL_BLOCK_MS = 5 * 60 * 1000;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function jsonError(error: string, status: number) {
  return jsonResponse({ error }, status);
}

function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const hop = forwarded?.split(",")[0]?.trim();
  return hop || "unknown";
}

function requestHost(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-host");
  return (forwarded || req.headers.get("host") || "").split(",")[0]?.trim() || "";
}

export interface StationPairStartDeps {
  now?: () => Date;
  recordAttempt?: (
    key: string,
    maxAttempts: number,
    windowMs: number,
    blockDurationMs: number
  ) => Promise<RateLimitResult>;
  resolveTenant?: (host: string) => string | null;
  findOrganizationBySlug?: (slug: string) => Promise<{ id: number; slug: string } | null>;
  hasUnexpiredPendingCode?: (code: string, now: Date) => Promise<boolean>;
  insertPending?: (input: {
    code: string;
    pollTokenHash: string;
    organizationId?: number | null;
    expiresAt: Date;
  }) => Promise<{ id: number; code: string; organizationId: number | null; expiresAt: Date }>;
  generateCode?: () => string;
  generatePollToken?: () => string;
}

export interface StationPairApproveDeps {
  now?: () => Date;
  resolveTenant?: (host: string) => string | null;
  requireStaff?: (
    tenant: string
  ) => Promise<{ ok: true; user: AuthenticatedUser } | { ok: false; error: string }>;
  checkApproveRateLimit?: (
    key: string,
    maxAttempts: number,
    windowMs: number
  ) => Promise<RateLimitResult>;
  recordApproveFailure?: (
    key: string,
    maxAttempts: number,
    windowMs: number,
    blockDurationMs: number
  ) => Promise<RateLimitResult>;
  findTenantRoom?: (
    tenantSlug: string,
    roomId: string
  ) => Promise<
    | { ok: true; organizationId: number; tenantSlug: string; roomId: string }
    | { ok: false; reason: "workspace" | "room" }
  >;
  approvePending?: (input: {
    code: string;
    organizationId: number;
    roomId: string;
    label: string;
    capabilities?: string[];
    approvedByEmail: string;
    now?: Date;
  }) => Promise<ApproveStationPairingResult>;
}

export interface StationPairPollDeps {
  now?: () => Date;
  resolveTenant?: (host: string) => string | null;
  recordPollAttempt?: (
    key: string,
    maxAttempts: number,
    windowMs: number,
    blockDurationMs: number
  ) => Promise<RateLimitResult>;
  redeemPoll?: (input: {
    code: string;
    pollToken: string;
    expectedTenantSlug?: string | null;
    now?: Date;
  }) => Promise<StationPairPollDecision>;
}

export async function handleStationPairStart(
  req: Request,
  deps: StationPairStartDeps = {}
): Promise<NextResponse> {
  try {
    let bodyTenant: string | null = null;
    const raw = await req.text();
    if (raw.trim()) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        return jsonError("Invalid JSON body.", 400);
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return jsonError("Invalid request payload.", 400);
      }
      const candidateTenant = (parsed as { tenant?: unknown }).tenant;
      if (candidateTenant !== undefined && candidateTenant !== null) {
        if (typeof candidateTenant !== "string" || !candidateTenant.trim()) {
          return jsonError("tenant must be a non-empty string when provided.", 400);
        }
        bodyTenant = candidateTenant.trim().toLowerCase();
      }
    }

    const resolveTenant = deps.resolveTenant ?? ((h: string) => extractTenantFromHost(h));
    const hostTenant = resolveTenant(requestHost(req))?.trim().toLowerCase() || null;

    if (hostTenant && bodyTenant && hostTenant !== bodyTenant) {
      return jsonError("Request tenant does not match workspace host.", 400);
    }

    const recordAttempt = deps.recordAttempt ?? recordFailedAttempt;
    const limit = await recordAttempt(
      `station-pair-start:${clientIp(req)}`,
      START_MAX_ATTEMPTS,
      START_WINDOW_MS,
      START_BLOCK_MS
    );
    if (!limit.allowed) {
      return jsonError("Too many pairing attempts. Try again later.", 429);
    }

    const targetTenant = hostTenant ?? bodyTenant;
    let organizationId: number | null = null;
    if (targetTenant) {
      const findOrg = deps.findOrganizationBySlug ?? getOrganizationBySlugPg;
      const org = await findOrg(targetTenant);
      if (!org) {
        return jsonError("Workspace not found.", 404);
      }
      organizationId = org.id;
    }

    const now = (deps.now ?? (() => new Date()))();
    const expiresAt = new Date(now.getTime() + STATION_PAIRING_TTL_MS);
    const hasPending = deps.hasUnexpiredPendingCode ?? hasUnexpiredPendingStationCode;
    const insertPending = deps.insertPending ?? insertPendingStationPairing;
    const makeCode = deps.generateCode ?? generateStationPairingCode;
    const makeToken = deps.generatePollToken ?? generateStationSecret;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const code = makeCode();
      if (await hasPending(code, now)) {
        continue;
      }
      const pollToken = makeToken();
      const created = await insertPending({
        code,
        pollTokenHash: hashStationSecret(pollToken),
        organizationId,
        expiresAt,
      });
      return jsonResponse({
        code: created.code,
        pollToken,
        expiresAt: created.expiresAt.toISOString(),
      });
    }

    return jsonError("Could not start station pairing.", 500);
  } catch {
    return jsonError("Could not start station pairing.", 500);
  }
}

export async function handleStationPairApprove(
  req: Request,
  deps: StationPairApproveDeps = {}
): Promise<NextResponse> {
  try {
    const resolveTenant = deps.resolveTenant ?? ((h: string) => extractTenantFromHost(h));
    const tenant = resolveTenant(requestHost(req));
    if (!tenant) {
      return jsonError("Station pairing approval must happen inside a workspace.", 400);
    }

    const requireStaff = deps.requireStaff ?? requireStaffAccess;
    const guard = await requireStaff(tenant);
    if (!guard.ok) {
      const status = guard.error.startsWith("Unauthorized") ? 401 : 403;
      return jsonError(guard.error, status);
    }

    const actorEmail = guard.user.email.trim().toLowerCase();
    const rateKey = `station-pair-approve:${tenant.toLowerCase()}:${actorEmail || clientIp(req)}`;
    const checkLimit = deps.checkApproveRateLimit ?? checkRateLimit;
    const currentLimit = await checkLimit(rateKey, APPROVE_MAX_ATTEMPTS, APPROVE_WINDOW_MS);
    if (!currentLimit.allowed) {
      return jsonError("Too many approval attempts. Try again later.", 429);
    }

    let body: {
      code?: unknown;
      roomId?: unknown;
      label?: unknown;
      capabilities?: unknown;
    } | null = null;
    try {
      body = (await req.json()) as {
        code?: unknown;
        roomId?: unknown;
        label?: unknown;
        capabilities?: unknown;
      } | null;
    } catch {
      return jsonError("Invalid JSON body.", 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonError("Invalid request payload.", 400);
    }

    const code = typeof body.code === "string" ? body.code.trim() : "";
    if (!/^\d{6}$/.test(code)) {
      return jsonError("Code must be six digits.", 400);
    }

    const roomId = typeof body.roomId === "string" ? normalizeRoomId(body.roomId) : null;
    if (!roomId) {
      return jsonError("roomId is required and must be 120 characters or fewer.", 400);
    }

    const label = typeof body.label === "string" ? normalizeStationLabel(body.label) : null;
    if (!label) {
      return jsonError("label is required and must be 120 characters or fewer.", 400);
    }

    const capabilities = normalizeStationCapabilities(body.capabilities);
    if (capabilities === null) {
      return jsonError("capabilities must be an array of non-empty strings.", 400);
    }

    const findRoom = deps.findTenantRoom ?? findTenantRoomForStationPair;
    const roomTarget = await findRoom(tenant, roomId);
    if (!roomTarget.ok) {
      if (roomTarget.reason === "workspace") {
        return jsonError("Workspace not found.", 404);
      }
      return jsonError("Invalid roomId.", 400);
    }

    const now = (deps.now ?? (() => new Date()))();
    const approvePending = deps.approvePending ?? approvePendingStationPairing;
    const approval = await approvePending({
      code,
      organizationId: roomTarget.organizationId,
      roomId: roomTarget.roomId,
      label,
      capabilities,
      approvedByEmail: actorEmail,
      now,
    });

    if (!approval.ok) {
      const recordFailure = deps.recordApproveFailure ?? recordFailedAttempt;
      const failureLimit = await recordFailure(
        rateKey,
        APPROVE_MAX_ATTEMPTS,
        APPROVE_WINDOW_MS,
        APPROVE_BLOCK_MS
      );
      if (!failureLimit.allowed) {
        return jsonError("Too many approval attempts. Try again later.", 429);
      }
      return jsonError("That code is not waiting for approval.", 404);
    }

    return jsonResponse({
      ok: true,
      tenant: roomTarget.tenantSlug,
      roomId: roomTarget.roomId,
      label,
      capabilities,
    });
  } catch {
    return jsonError("Could not approve station pairing.", 500);
  }
}

export async function handleStationPairPoll(
  req: Request,
  deps: StationPairPollDeps = {}
): Promise<NextResponse> {
  try {
    const recordPoll = deps.recordPollAttempt ?? recordFailedAttempt;
    const limit = await recordPoll(
      `station-pair-poll:${clientIp(req)}`,
      POLL_MAX_ATTEMPTS,
      POLL_WINDOW_MS,
      POLL_BLOCK_MS
    );
    if (!limit.allowed) {
      return jsonError("Too many polling requests. Try again later.", 429);
    }

    let code = "";
    let pollToken = "";

    if (req.method.toUpperCase() === "POST") {
      let body: unknown;
      try {
        body = await req.json();
      } catch {
        return jsonError("Invalid JSON body.", 400);
      }
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return jsonError("Invalid request payload.", 400);
      }
      const parsed = body as { code?: unknown; pollToken?: unknown };
      code = typeof parsed.code === "string" ? parsed.code.trim() : "";
      pollToken = typeof parsed.pollToken === "string" ? parsed.pollToken.trim() : "";
    } else {
      const url = new URL(req.url);
      code = (url.searchParams.get("code") || "").trim();
      pollToken = (url.searchParams.get("pollToken") || "").trim();
    }

    const resolveTenant = deps.resolveTenant ?? ((h: string) => extractTenantFromHost(h));
    const expectedTenantSlug = resolveTenant(requestHost(req));
    const now = (deps.now ?? (() => new Date()))();
    const redeem = deps.redeemPoll ?? redeemStationPairPoll;

    const decision = await redeem({
      code,
      pollToken,
      expectedTenantSlug,
      now,
    });

    if (decision.outcome === "pending") {
      return jsonResponse({ status: "pending" });
    }
    if (decision.outcome === "expired") {
      return jsonResponse({ status: "expired" });
    }

    return jsonResponse({
      status: "approved",
      accessToken: decision.stationToken,
      tokenType: "Bearer",
      scope: "station",
      stationId: decision.stationDeviceId,
      tenant: decision.tenant,
      roomId: decision.roomId,
      label: decision.label,
      capabilities: decision.capabilities,
    });
  } catch {
    return jsonError("Could not poll station pairing.", 500);
  }
}
