import { NextRequest, NextResponse } from "next/server";
import { createDisplayToken } from "@/app/lib/mobile-bearer";
import { consumeApprovedTvPairing, resolveTvPairPoll } from "@/app/lib/db/tv-pairing-repo";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const DISPLAY_EXPIRES_IN = 43200;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  try {
    const code = (req.nextUrl.searchParams.get("code") || "").trim();
    const pollToken = (req.nextUrl.searchParams.get("pollToken") || "").trim();
    if (!/^\d{6}$/.test(code) || !pollToken) {
      return json({ status: "pending" });
    }

    const decision = await resolveTvPairPoll(code, pollToken);
    if (decision.outcome === "pending") {
      return json({ status: "pending" });
    }
    if (decision.outcome === "expired") {
      return json({ status: "expired" });
    }

    const accessToken = createDisplayToken({
      tenant: decision.tenant,
      productionId: decision.productionId,
      email: decision.approvedByEmail || undefined,
      name: "Green Room Display",
    });
    const consumed = await consumeApprovedTvPairing(decision.id);
    if (!consumed) {
      return json({ status: "expired" });
    }

    return json({
      status: "approved",
      accessToken,
      expiresIn: DISPLAY_EXPIRES_IN,
      tokenType: "Bearer",
      tenant: decision.tenant,
      productionId: decision.productionId,
      scope: "display",
    });
  } catch {
    return json({ error: "Could not poll pairing." }, 500);
  }
}
