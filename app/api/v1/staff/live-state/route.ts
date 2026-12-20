import { NextRequest, NextResponse } from "next/server";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import {
  getProductionLiveStatePg,
  upsertProductionLiveStatePg,
} from "@/app/lib/db/show-week-repo";
import {
  parseLiveStatePatch,
  parsePositiveProductionId,
} from "@/app/lib/batch8-staff";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, ["staff"]);
    const productionId = parsePositiveProductionId(req.nextUrl.searchParams.get("productionId"));
    if (productionId == null) {
      return json({ error: "Valid productionId query parameter is required." }, 400);
    }

    const state = await getProductionLiveStatePg(bearer.tenant, productionId);
    return json({ tenant: bearer.tenant, productionId, state: state ?? null });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("GET /api/v1/staff/live-state failed:", error);
    return json({ error: "Unable to load live state." }, 500);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, ["staff"]);
    const body = await req.json().catch(() => null);
    const parsed = parseLiveStatePatch(body);
    if (!parsed.ok) {
      return json({ error: parsed.error }, 400);
    }

    const nextState = await upsertProductionLiveStatePg(bearer.tenant, parsed.data.productionId, {
      ...(parsed.data.activeScene !== undefined ? { currentSceneLabel: parsed.data.activeScene } : {}),
      ...(parsed.data.callState !== undefined ? { onDeckSceneLabel: parsed.data.callState } : {}),
    });

    return json({ tenant: bearer.tenant, productionId: parsed.data.productionId, state: nextState });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("PATCH /api/v1/staff/live-state failed:", error);
    return json({ error: "Unable to update live state." }, 500);
  }
}
