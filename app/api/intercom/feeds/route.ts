import { NextRequest, NextResponse } from "next/server";
import { RoomServiceClient } from "livekit-server-sdk";
import { getAuthenticatedUser } from "@/app/lib/auth-guard";
import { LIVE_FEED_CHANNELS, type FeedKey } from "@/app/lib/permissions";

export const dynamic = "force-dynamic";

function isValidTenantSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,62}$/.test(slug);
}

function toHttpLiveKitUrl(livekitUrl: string): string | null {
  const trimmed = livekitUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("wss://")) {
    return `https://${trimmed.slice("wss://".length)}`;
  }
  if (trimmed.startsWith("ws://")) {
    return `http://${trimmed.slice("ws://".length)}`;
  }
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
    return trimmed;
  }
  return null;
}

export async function GET(request: NextRequest) {
  const tenantSlug =
    request.nextUrl.searchParams.get("tenantSlug")?.trim().toLowerCase() || "";

  if (!isValidTenantSlug(tenantSlug)) {
    return NextResponse.json({ activeFeeds: [] as FeedKey[] }, { status: 200 });
  }

  const user = await getAuthenticatedUser().catch(() => null);
  if (!user) {
    return NextResponse.json({ activeFeeds: [] as FeedKey[] }, { status: 200 });
  }

  const livekitUrl = process.env.LIVEKIT_URL?.trim();
  const apiKey = process.env.LIVEKIT_API_KEY?.trim();
  const apiSecret = process.env.LIVEKIT_API_SECRET?.trim();

  if (!livekitUrl || !apiKey || !apiSecret) {
    return NextResponse.json({ activeFeeds: [] as FeedKey[] }, { status: 200 });
  }

  const httpUrl = toHttpLiveKitUrl(livekitUrl);
  if (!httpUrl) {
    return NextResponse.json({ activeFeeds: [] as FeedKey[] }, { status: 200 });
  }

  try {
    const roomService = new RoomServiceClient(httpUrl, apiKey, apiSecret);
    const roomNameToKey = new Map<string, FeedKey>();
    const targetRooms: string[] = [];

    for (const key of LIVE_FEED_CHANNELS) {
      const roomName = `${tenantSlug}-feed-${key}`;
      roomNameToKey.set(roomName, key);
      targetRooms.push(roomName);
    }

    const rooms = await roomService.listRooms(targetRooms);
    const activeSet = new Set<FeedKey>();

    for (const room of rooms) {
      const feedKey = roomNameToKey.get(room.name);
      if (!feedKey) continue;
      const hasPublisher =
        typeof room.numPublishers === "number"
          ? room.numPublishers > 0
          : room.numParticipants > 0;
      if (hasPublisher) {
        activeSet.add(feedKey);
      }
    }

    const activeFeeds: FeedKey[] = LIVE_FEED_CHANNELS.filter((k) => activeSet.has(k));
    return NextResponse.json({ activeFeeds }, { status: 200 });
  } catch {
    return NextResponse.json({ activeFeeds: [] as FeedKey[] }, { status: 200 });
  }
}
