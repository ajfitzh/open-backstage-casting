import { NextRequest, NextResponse } from "next/server";
import { buildTvStageFeed } from "@/app/lib/tv-stage-feed";
import {
  MobileAuthError,
  requireMobileBearer,
  type MobileScope,
} from "@/app/lib/mobile-bearer";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const STAGE_FEED_SCOPES: MobileScope[] = ["display", "staff"];

function mobileErrorResponse(error: unknown, fallback: string) {
  if (error instanceof MobileAuthError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status, headers: NO_STORE_HEADERS }
    );
  }
  console.error(fallback, error);
  return NextResponse.json(
    { error: fallback },
    { status: 500, headers: NO_STORE_HEADERS }
  );
}

function parseProductionId(
  raw: string | null
): { ok: true; productionId: number } | { ok: false; error: string } {
  if (raw == null || !/^[1-9]\d*$/.test(raw.trim())) {
    return { ok: false, error: "productionId must be a positive integer." };
  }
  const productionId = Number(raw.trim());
  if (!Number.isSafeInteger(productionId) || productionId > 2_147_483_647) {
    return { ok: false, error: "productionId must be a positive integer." };
  }
  return { ok: true, productionId };
}

export async function GET(req: NextRequest) {
  try {
    const principal = await requireMobileBearer(req, STAGE_FEED_SCOPES);
    const parsed = parseProductionId(req.nextUrl.searchParams.get("productionId"));
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (principal.scope === "display" && principal.productionId !== parsed.productionId) {
      return NextResponse.json(
        { error: "A display token can only read its paired production." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const payload = await buildTvStageFeed({
      tenant: principal.tenant,
      productionId: parsed.productionId,
      feed: req.nextUrl.searchParams.get("feed"),
      includeAllFeeds: principal.scope === "staff",
    });
    if (!payload) {
      return NextResponse.json(
        { error: "Production not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(payload, { status: 200, headers: NO_STORE_HEADERS });
  } catch (error) {
    return mobileErrorResponse(error, "Unable to load the stage feed.");
  }
}
