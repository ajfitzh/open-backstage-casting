import { randomUUID } from "node:crypto";
import { AccessToken } from "livekit-server-sdk";
import { readLiveKitServerConfig } from "@/app/api/intercom/token/handle-post";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import { getDb, isPostgresEnabled, schema } from "@/db";

export interface TvStageFeedSession {
  url: string;
  token: string;
  room: string;
}

export interface TvStageFeedPayload {
  productionId: number;
  watchEnabled: boolean;
  liveKit: TvStageFeedSession | null;
}

const POSTGRES_INT_MAX = 2_147_483_647;

function disabledFeed(productionId: number, watchEnabled: boolean): TvStageFeedPayload {
  return {
    productionId,
    watchEnabled,
    liveKit: null,
  };
}

export async function buildTvStageFeed(input: {
  tenant: string;
  productionId: number;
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

  const identity = `tv-${productionId}-${randomUUID().slice(0, 8)}`;
  const room = `${tenant}-feed-stage`;
  const accessToken = new AccessToken(liveKit.apiKey, liveKit.apiSecret, {
    identity,
    name: `TV ${productionId}`,
    ttl: "4h",
  });
  accessToken.addGrant({
    roomJoin: true,
    room,
    canPublish: false,
    canSubscribe: true,
  });

  return {
    productionId,
    watchEnabled: true,
    liveKit: {
      url: liveKit.url,
      token: await accessToken.toJwt(),
      room,
    },
  };
}
