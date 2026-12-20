// app/api/v1/intercom/mobile-token/route.ts
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { AccessToken } from "livekit-server-sdk";
import { readLiveKitServerConfig } from "@/app/api/intercom/token/handle-post";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveActiveShiftGrants } from "@/app/lib/db/shifts-repo";
import {
  buildIntercomRoomName,
  parseMobileIntercomRequest,
} from "@/app/lib/mobile-intercom";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);

    const rawBody = await req.json().catch(() => null);
    const parsed = parseMobileIntercomRequest(rawBody);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const { eventId, channel } = parsed.data;

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json(
        { error: "Organization not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const actor = await findBestPersonByEmail(org.id, bearer.email);
    if (!actor) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const activeGrants = await resolveActiveShiftGrants(org.id, actor.id, {
      eventId,
      requireAccepted: true,
    });
    const grant = activeGrants[0];
    if (!grant) {
      return NextResponse.json(
        { error: "No active accepted shift grant for this event." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    if (!grant.productionId) {
      return NextResponse.json(
        { error: "Shift grant is not linked to a production." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const liveKit = readLiveKitServerConfig(process.env);
    if (!liveKit) {
      return NextResponse.json(
        { error: "Intercom is not configured on this server." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const room = buildIntercomRoomName(bearer.tenant, grant.productionId, channel);
    const identity = `crew-${actor.id}-${randomUUID().slice(0, 8)}`;
    const accessToken = new AccessToken(liveKit.apiKey, liveKit.apiSecret, {
      identity,
      name: actor.fullName || bearer.email,
      ttl: "15m",
    });
    accessToken.addGrant({
      roomJoin: true,
      room,
      canPublish: true,
      canSubscribe: true,
    });

    return NextResponse.json(
      {
        tenant: bearer.tenant,
        eventId,
        productionId: grant.productionId,
        channel,
        room,
        url: liveKit.url,
        token: await accessToken.toJwt(),
        expiresIn: 900,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to mint intercom token.");
  }
}
