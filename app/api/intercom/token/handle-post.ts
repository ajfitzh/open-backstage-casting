import { randomUUID } from "node:crypto";
import {
  canAccessIntercom,
  canAccessIntercomBridge,
  canPageDownstairs,
  canPublishLiveFeed,
  canWatchLiveFeed,
  isValidFeedKey,
  type FeedKey,
} from "../../../lib/permissions.ts";
import { resolveIntercomTenantRole } from "../../../lib/p0-auth.ts";

/**
 * Behavior for POST /api/intercom/token.
 * Callers are authenticated and authorized before LiveKit configuration is
 * consulted, so a missing service config cannot turn an anonymous or
 * forbidden request into HTTP 503.
 */

type IntercomChannel =
  | "crew-comms"
  | "page-downstairs"
  | "bridge"
  | "feed-publish"
  | "feed-watch";

const VALID_CHANNELS = new Set<IntercomChannel>([
  "crew-comms",
  "page-downstairs",
  "bridge",
  "feed-publish",
  "feed-watch",
]);

export interface IntercomTokenUser {
  id: string;
  email: string;
  name: string;
  role: string;
}

export interface IntercomTokenProfile {
  id?: string | number | null;
  name?: string | null;
  role?: string | null;
}

export interface LiveKitServerConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
}

export interface IntercomAccessTokenInput {
  apiKey: string;
  apiSecret: string;
  identity: string;
  displayName: string;
  roomName: string;
  canPublish: boolean;
  canSubscribe: boolean;
}

export interface IntercomTokenDeps {
  getLiveKitConfig: () => LiveKitServerConfig | null;
  getAuthenticatedUser: () => Promise<IntercomTokenUser | null>;
  getOrganizationBySlug: (tenantSlug: string) => Promise<{ id: number } | null>;
  getUserProfile: (
    tenantSlug: string,
    email: string
  ) => Promise<IntercomTokenProfile | null>;
  isPersonOnShowTeam: (orgId: number, personId: number) => Promise<boolean>;
  resolveAllowParentStageFeed: (
    orgId: number,
    productionId: unknown
  ) => Promise<boolean>;
  createAccessToken: (input: IntercomAccessTokenInput) => Promise<string>;
}

export function readLiveKitServerConfig(
  env: Record<string, string | undefined>
): LiveKitServerConfig | null {
  const url = env.LIVEKIT_URL?.trim();
  const apiKey = env.LIVEKIT_API_KEY?.trim();
  const apiSecret = env.LIVEKIT_API_SECRET?.trim();
  if (!url || !apiKey || !apiSecret) return null;
  return { url, apiKey, apiSecret };
}

function isValidTenantSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(slug);
}

function jsonError(error: string, status: number): Response {
  return Response.json({ error }, { status });
}

export async function handleIntercomTokenPost(
  request: Request,
  deps: IntercomTokenDeps
): Promise<Response> {
  let body: {
    tenantSlug?: unknown;
    channel?: unknown;
    feedKey?: unknown;
    productionId?: unknown;
  };
  try {
    body = (await request.json()) as {
      tenantSlug?: unknown;
      channel?: unknown;
      feedKey?: unknown;
      productionId?: unknown;
    };
  } catch {
    return jsonError("Invalid JSON body.", 400);
  }

  const tenantSlug =
    typeof body.tenantSlug === "string" ? body.tenantSlug.trim().toLowerCase() : "";
  const channel =
    typeof body.channel === "string"
      ? (body.channel.trim() as IntercomChannel)
      : ("" as IntercomChannel);

  if (!isValidTenantSlug(tenantSlug)) {
    return jsonError("Invalid tenantSlug.", 400);
  }

  if (!VALID_CHANNELS.has(channel)) {
    return jsonError("Invalid intercom channel.", 400);
  }

  let validatedFeedKey: FeedKey | null = null;
  if (channel === "feed-publish" || channel === "feed-watch") {
    const rawFeedKey =
      typeof body.feedKey === "string" ? body.feedKey.trim().toLowerCase() : body.feedKey;
    if (!isValidFeedKey(rawFeedKey)) {
      return jsonError("Invalid feedKey. Expected one of: stage, lobby, exterior.", 400);
    }
    validatedFeedKey = rawFeedKey;
  }

  const user = await deps.getAuthenticatedUser();
  if (!user) {
    return jsonError("Forbidden", 403);
  }

  const org = await deps.getOrganizationBySlug(tenantSlug);
  if (!org) {
    return jsonError("Tenant not found.", 404);
  }

  const userProfile = user.email
    ? await deps.getUserProfile(tenantSlug, user.email).catch(() => null)
    : null;

  // Authorize only against this tenant's profile. A session role from another
  // organization is ignored unless it is an explicit platform SuperAdmin.
  const tenantRole = resolveIntercomTenantRole({
    sessionRole: user.role,
    profileRole: userProfile?.role,
  });
  if (!tenantRole.ok) {
    return jsonError("Forbidden", 403);
  }

  const effectiveRole = tenantRole.role;

  let onShowTeam = false;
  if (!canPageDownstairs(effectiveRole, null) && userProfile?.id) {
    const numericId = Number(userProfile.id);
    if (!Number.isNaN(numericId) && numericId > 0) {
      onShowTeam = await deps.isPersonOnShowTeam(org.id, numericId);
    }
  }

  let roomName: string;
  let canPublish: boolean;
  let canSubscribe: boolean;

  if (channel === "feed-publish") {
    if (!canPublishLiveFeed(effectiveRole, null, onShowTeam)) {
      return jsonError(
        "Forbidden: broadcasting live feeds requires Admin, Director, or Staff role.",
        403
      );
    }
    roomName = `${tenantSlug}-feed-${validatedFeedKey}`;
    canPublish = true;
    canSubscribe = false;
  } else if (channel === "feed-watch") {
    const allowParentStageFeed = await deps.resolveAllowParentStageFeed(
      org.id,
      body.productionId
    );
    if (
      !validatedFeedKey ||
      !canWatchLiveFeed(
        effectiveRole,
        validatedFeedKey,
        { allowParentStageFeed },
        null,
        onShowTeam
      )
    ) {
      return jsonError(
        `Forbidden: your role is not authorized to watch the ${validatedFeedKey} feed.`,
        403
      );
    }
    roomName = `${tenantSlug}-feed-${validatedFeedKey}`;
    canPublish = false;
    canSubscribe = true;
  } else {
    if (!canAccessIntercom(effectiveRole, null, onShowTeam)) {
      return jsonError("Forbidden", 403);
    }

    if (channel === "crew-comms") {
      roomName = `${tenantSlug}-crew-comms`;
      canPublish = true;
      canSubscribe = true;
    } else if (channel === "page-downstairs") {
      if (!canPageDownstairs(effectiveRole, null, onShowTeam)) {
        return jsonError(
          "Forbidden: paging downstairs requires Admin, Director, or Staff role.",
          403
        );
      }
      roomName = `${tenantSlug}-page-downstairs`;
      canPublish = true;
      canSubscribe = false;
    } else {
      // bridge
      if (!canAccessIntercomBridge(effectiveRole, null, onShowTeam)) {
        return jsonError(
          "Forbidden: speaker bridge requires Admin, Director, or Staff role.",
          403
        );
      }
      roomName = `${tenantSlug}-page-downstairs`;
      canPublish = false;
      canSubscribe = true;
    }
  }

  const liveKit = deps.getLiveKitConfig();
  if (!liveKit) {
    return jsonError("Intercom is not configured on this server.", 503);
  }

  const rawBase =
    (typeof user.email === "string" && user.email.trim()) ||
    (typeof user.id === "string" && user.id.trim()) ||
    (userProfile?.id !== undefined && userProfile?.id !== null && String(userProfile.id).trim()) ||
    "crew";
  const safeBase =
    rawBase
      .toLowerCase()
      .replace(/[^a-z0-9._@-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "crew";
  const shortId = randomUUID().slice(0, 8);
  const channelSegment = validatedFeedKey ? `${channel}-${validatedFeedKey}` : channel;
  const identity = `${safeBase}-${channelSegment}-${shortId}`;
  const displayName =
    userProfile?.name?.trim() || user.name?.trim() || user.email?.trim() || "Crew Member";

  const token = await deps.createAccessToken({
    apiKey: liveKit.apiKey,
    apiSecret: liveKit.apiSecret,
    identity,
    displayName,
    roomName,
    canPublish,
    canSubscribe,
  });

  return Response.json(
    {
      token,
      url: liveKit.url,
      roomName,
    },
    { status: 200 }
  );
}
