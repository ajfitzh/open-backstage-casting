// app/api/foh/lobby/route.ts
// Public, read-only, strictly PII-free JSON endpoint for Lobby TV Display live refresh.

import { NextRequest, NextResponse } from "next/server";
import { isPostgresEnabled } from "@/db";
import { getPublicLobbyDisplayBundlePg } from "@/app/lib/db/foh-lobby-public-repo";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tenant = (searchParams.get("tenant") || "").trim().toLowerCase();
  const productionId = Number(searchParams.get("productionId"));
  const rawPerfId = searchParams.get("performanceId");
  const performanceId =
    rawPerfId && Number.isInteger(Number(rawPerfId)) && Number(rawPerfId) > 0
      ? Number(rawPerfId)
      : null;

  if (!tenant || !Number.isInteger(productionId) || productionId <= 0) {
    return NextResponse.json(
      { error: "Valid tenant and productionId query parameters are required." },
      { status: 400 }
    );
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Lobby display data requires PostgreSQL." },
      { status: 503 }
    );
  }

  const bundle = await getPublicLobbyDisplayBundlePg(tenant, productionId, performanceId);
  if (!bundle) {
    return NextResponse.json({ error: "Production not found." }, { status: 404 });
  }

  return NextResponse.json(bundle, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
