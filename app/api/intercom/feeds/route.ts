import { NextRequest } from "next/server";
import { RoomServiceClient } from "livekit-server-sdk";
import { getAuthenticatedUser } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import {
  handleIntercomFeedsGet,
  readLiveKitServerConfig,
} from "../token/handle-post";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest): Promise<Response> {
  return handleIntercomFeedsGet(request, {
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
    listRooms: async (httpUrl, apiKey, apiSecret, roomNames) => {
      const roomService = new RoomServiceClient(httpUrl, apiKey, apiSecret);
      return roomService.listRooms(roomNames);
    },
  });
}
