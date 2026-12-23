import { randomUUID } from "node:crypto";
import { AccessToken } from "livekit-server-sdk";
import { readLiveKitServerConfig } from "@/app/api/intercom/token/handle-post";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import {
  LIVE_FEED_CHANNELS,
  isValidFeedKey,
  type FeedKey,
} from "@/app/lib/permissions";
import { getDb, isPostgresEnabled, schema } from "@/db";

export interface TvStageFeedSession {
  url: string;
  token: string;
  room: string;
}

export interface TvStageFeedCamera {
  key: FeedKey;
  label: string;
  liveKit: TvStageFeedSession | null;
}

export interface TvStageFeedPayload {
  productionId: number;
  watchEnabled: boolean;
  liveKit: TvStageFeedSession | null;
  feeds: TvStageFeedCamera[];
}

const POSTGRES_INT_MAX = 2_147_483_647;

const FEED_LABELS: Record<FeedKey, string> = {
  stage: "Stage",
  lobby: "Lobby",
  exterior: "Exterior",
};

function disabledFeed(productionId: number, watchEnabled: boolean): TvStageFeedPayload {
  return {
    productionId,
    watchEnabled,
    liveKit: null,
    feeds: [],
  };
}

export function parseStageFeedKey(raw: string | null | undefined): FeedKey {
  const value = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return isValidFeedKey(value) ? value : "stage";
}

function roomName(tenant: string, feed: FeedKey): string {
  return `${tenant}-feed-${feed}`;
}

async function mintViewerSession(input: {
  liveKit: { url: string; apiKey: string; apiSecret: string };
  productionId: number;
  room: string;
}): Promise<TvStageFeedSession> {
  const identity = `tv-${input.productionId}-${randomUUID().slice(0, 8)}`;
  const accessToken = new AccessToken(input.liveKit.apiKey, input.liveKit.apiSecret, {
    identity,
    name: `TV ${input.productionId}`,
    ttl: "4h",
  });
  accessToken.addGrant({
    roomJoin: true,
    room: input.room,
    canPublish: false,
    canSubscribe: true,
  });
  return {
    url: input.liveKit.url,
    token: await accessToken.toJwt(),
    room: input.room,
  };
}

export async function buildTvStageFeed(input: {
  tenant: string;
  productionId: number;
  feed?: string | null;
  includeAllFeeds?: boolean;
}): Promise<TvStageFeedPayload | null> {
  const tenant = input.tenant.trim().toLowerCase();
  const productionId = input.productionId;
  if (
    !tenant ||
    !isPostgresEnabled() ||
    !Number.isInteger(productionId) ||
    productionId <= 0 ||
    productionId > POSTGRES_INT_MAX
  ) {
    return null;
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return null;

  const production = await resolveOrgRowByPkThenBaserowId(
    getDb(),
    schema.productions,
    org.id,
    productionId
  );
  if (!production) return null;

  const watchEnabled = production.allowParentStageFeed;
  if (!watchEnabled) {
    return disabledFeed(productionId, false);
  }

  const liveKit = readLiveKitServerConfig(process.env);
  if (!liveKit) {
    return disabledFeed(productionId, true);
  }

  const selectedFeed = parseStageFeedKey(input.feed);
  const cameraKeys: FeedKey[] = input.includeAllFeeds
    ? [...LIVE_FEED_CHANNELS]
    : [selectedFeed];

  const feeds: TvStageFeedCamera[] = [];
  for (const key of cameraKeys) {
    feeds.push({
      key,
      label: FEED_LABELS[key],
      liveKit: await mintViewerSession({
        liveKit,
        productionId,
        room: roomName(tenant, key),
      }),
    });
  }

  const selected =
    feeds.find((camera) => camera.key === selectedFeed)?.liveKit ??
    feeds[0]?.liveKit ??
    null;

  return {
    productionId,
    watchEnabled: true,
    liveKit: selected,
    feeds,
  };
}
