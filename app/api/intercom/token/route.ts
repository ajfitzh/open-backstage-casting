import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { and, desc, eq, or } from "drizzle-orm";
import { AccessToken } from "livekit-server-sdk";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/app/lib/auth-guard";
import { getUserProfile } from "@/app/lib/baserow";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  canAccessIntercom,
  canAccessIntercomBridge,
  canPageDownstairs,
  canPublishLiveFeed,
  canWatchLiveFeed,
  isAdminRole,
  isValidFeedKey,
  type FeedKey,
} from "@/app/lib/permissions";

export const dynamic = "force-dynamic";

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

function isValidTenantSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(slug);
}

async function isPersonOnShowTeam(orgId: number, personId: number): Promise<boolean> {
  try {
    const db = getDb();
    const rows = await db
      .select({ id: schema.showTeam.id })
      .from(schema.showTeam)
      .where(
        and(
          eq(schema.showTeam.organizationId, orgId),
          eq(schema.showTeam.personId, personId)
        )
      )
      .limit(1);
    return rows.length > 0;
  } catch {
    return false;
  }
}

async function resolveAllowParentStageFeed(
  orgId: number,
  productionIdInput: unknown
): Promise<boolean> {
  try {
    const db = getDb();
    const numericProdId =
      typeof productionIdInput === "number"
        ? productionIdInput
        : typeof productionIdInput === "string" && productionIdInput.trim()
        ? Number(productionIdInput)
        : NaN;

    if (Number.isInteger(numericProdId) && numericProdId > 0) {
      const rows = await db
        .select({ allowParentStageFeed: schema.productions.allowParentStageFeed })
        .from(schema.productions)
        .where(
          and(
            eq(schema.productions.organizationId, orgId),
            or(
              eq(schema.productions.id, numericProdId),
              eq(schema.productions.baserowId, numericProdId)
            )
          )
        )
        .limit(1);
      if (rows[0]) {
        return Boolean(rows[0].allowParentStageFeed);
      }
    }

    const activeRows = await db
      .select({ allowParentStageFeed: schema.productions.allowParentStageFeed })
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.organizationId, orgId),
          eq(schema.productions.status, "Active")
        )
      )
      .orderBy(desc(schema.productions.updatedAt))
      .limit(1);

    return Boolean(activeRows[0]?.allowParentStageFeed);
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const livekitUrl = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

  if (!livekitUrl || !apiKey || !apiSecret) {
    return NextResponse.json(
      { error: "Intercom is not configured on this server." },
      { status: 503 }
    );
  }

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
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const tenantSlug =
    typeof body.tenantSlug === "string" ? body.tenantSlug.trim().toLowerCase() : "";
  const channel =
    typeof body.channel === "string"
      ? (body.channel.trim() as IntercomChannel)
      : ("" as IntercomChannel);

  if (!isValidTenantSlug(tenantSlug)) {
    return NextResponse.json({ error: "Invalid tenantSlug." }, { status: 400 });
  }

  if (!VALID_CHANNELS.has(channel)) {
    return NextResponse.json({ error: "Invalid intercom channel." }, { status: 400 });
  }

  let validatedFeedKey: FeedKey | null = null;
  if (channel === "feed-publish" || channel === "feed-watch") {
    const rawFeedKey =
      typeof body.feedKey === "string" ? body.feedKey.trim().toLowerCase() : body.feedKey;
    if (!isValidFeedKey(rawFeedKey)) {
      return NextResponse.json(
        { error: "Invalid feedKey. Expected one of: stage, lobby, exterior." },
        { status: 400 }
      );
    }
    validatedFeedKey = rawFeedKey;
  }

  const user = await getAuthenticatedUser();
  if (!user) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    return NextResponse.json({ error: "Tenant not found." }, { status: 404 });
  }

  const userProfile = user.email
    ? await getUserProfile(tenantSlug, user.email).catch(() => null)
    : null;

  // Verify the user belongs to this tenant (or is a global Admin)
  if (!userProfile && !isAdminRole(user.role)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const effectiveRole = userProfile?.role || (isAdminRole(user.role) ? user.role : "");

  let onShowTeam = false;
  if (!canPageDownstairs(effectiveRole, null) && userProfile?.id) {
    const numericId = Number(userProfile.id);
    if (!Number.isNaN(numericId) && numericId > 0) {
      onShowTeam = await isPersonOnShowTeam(org.id, numericId);
    }
  }

  let roomName: string;
  let canPublish: boolean;
  let canSubscribe: boolean;

  if (channel === "feed-publish") {
    if (!canPublishLiveFeed(effectiveRole, null, onShowTeam)) {
      return NextResponse.json(
        { error: "Forbidden: broadcasting live feeds requires Admin, Director, or Staff role." },
        { status: 403 }
      );
    }
    roomName = `${tenantSlug}-feed-${validatedFeedKey}`;
    canPublish = true;
    canSubscribe = false;
  } else if (channel === "feed-watch") {
    const allowParentStageFeed = await resolveAllowParentStageFeed(org.id, body.productionId);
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
      return NextResponse.json(
        { error: `Forbidden: your role is not authorized to watch the ${validatedFeedKey} feed.` },
        { status: 403 }
      );
    }
    roomName = `${tenantSlug}-feed-${validatedFeedKey}`;
    canPublish = false;
    canSubscribe = true;
  } else {
    if (!canAccessIntercom(effectiveRole, null, onShowTeam)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    if (channel === "crew-comms") {
      roomName = `${tenantSlug}-crew-comms`;
      canPublish = true;
      canSubscribe = true;
    } else if (channel === "page-downstairs") {
      if (!canPageDownstairs(effectiveRole, null, onShowTeam)) {
        return NextResponse.json(
          { error: "Forbidden: paging downstairs requires Admin, Director, or Staff role." },
          { status: 403 }
        );
      }
      roomName = `${tenantSlug}-page-downstairs`;
      canPublish = true;
      canSubscribe = false;
    } else {
      // bridge
      if (!canAccessIntercomBridge(effectiveRole, null, onShowTeam)) {
        return NextResponse.json(
          { error: "Forbidden: speaker bridge requires Admin, Director, or Staff role." },
          { status: 403 }
        );
      }
      roomName = `${tenantSlug}-page-downstairs`;
      canPublish = false;
      canSubscribe = true;
    }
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

  const at = new AccessToken(apiKey, apiSecret, {
    identity,
    name: displayName,
    ttl: "4h",
  });

  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish,
    canSubscribe,
  });

  const token = await at.toJwt();

  return NextResponse.json(
    {
      token,
      url: livekitUrl,
      roomName,
    },
    { status: 200 }
  );
}
