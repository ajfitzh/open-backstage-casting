import { NextRequest } from "next/server";
import { and, desc, eq, or } from "drizzle-orm";
import { AccessToken } from "livekit-server-sdk";
import { getDb, schema } from "@/db";
import { getAuthenticatedUser } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import {
  handleIntercomTokenPost,
  readLiveKitServerConfig,
} from "./handle-post";

export const dynamic = "force-dynamic";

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
  return handleIntercomTokenPost(request, {
    getLiveKitConfig: () => readLiveKitServerConfig(process.env),
    getAuthenticatedUser,
    getOrganizationBySlug: async (tenantSlug) => {
      const org = await getOrganizationBySlugPg(tenantSlug);
      return org ? { id: org.id } : null;
    },
    getUserProfile: async (tenantSlug, email) => {
      const profile = await getTenantAccessProfilePg(tenantSlug, email);
      if (!profile) return null;
      return {
        id: profile.id,
        name: profile.name,
        role: profile.roles.join(", "),
      };
    },
    isPersonOnShowTeam,
    resolveAllowParentStageFeed,
    createAccessToken: async ({
      apiKey,
      apiSecret,
      identity,
      displayName,
      roomName,
      canPublish,
      canSubscribe,
    }) => {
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
      return at.toJwt();
    },
  });
}
