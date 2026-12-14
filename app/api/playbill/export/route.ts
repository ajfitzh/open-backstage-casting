// app/api/playbill/export/route.ts
// Milestone F2: Director-guarded Print-Ready PDF Playbill Export endpoint.
// Builds directly on Milestone F1's Digital Playbill (strict Drizzle projections,
// no PII) and supports sequential standard pages and saddle-stitch 2-up booklets.

import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import { getPublicDigitalPlaybillPg } from "@/app/lib/db/digital-playbill-repo";
import { buildPlaybillPublicPath } from "@/app/lib/digital-playbill-helpers";
import { parsePrintPlaybillOptionsFromSearchParams } from "@/app/lib/print-playbill-helpers";
import {
  fetchRemotePlaybillImage,
  generatePrintPlaybillPdf,
  type EmbeddedImageAsset,
} from "@/app/lib/print-playbill-pdf";

export const dynamic = "force-dynamic";

const MAX_REMOTE_HEADSHOTS = 40;
const HEADSHOT_FETCH_CONCURRENCY = 6;

async function prefetchHeadshotAssets(
  urls: string[]
): Promise<Map<string, EmbeddedImageAsset>> {
  const uniqueUrls = Array.from(
    new Set(urls.filter((u) => /^https?:\/\//i.test(u) || u.startsWith("/api/media/")))
  ).slice(0, MAX_REMOTE_HEADSHOTS);

  const results = new Map<string, EmbeddedImageAsset>();
  for (let i = 0; i < uniqueUrls.length; i += HEADSHOT_FETCH_CONCURRENCY) {
    const batch = uniqueUrls.slice(i, i + HEADSHOT_FETCH_CONCURRENCY);
    const fetched = await Promise.all(
      batch.map(async (url) => ({
        url,
        asset: await fetchRemotePlaybillImage(url, 2500),
      }))
    );
    for (const item of fetched) {
      if (item.asset) {
        results.set(item.url, item.asset);
      }
    }
  }
  return results;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tenant = (searchParams.get("tenant") || "").trim().toLowerCase();
  const productionId = Number(searchParams.get("productionId"));
  const dispositionParam =
    searchParams.get("disposition") === "inline" ? "inline" : "attachment";

  if (!tenant || !Number.isInteger(productionId) || productionId <= 0) {
    return NextResponse.json(
      { error: "Valid tenant and productionId query parameters are required." },
      { status: 400 }
    );
  }

  const guard = await requirePermission(tenant, "view_cast_list", productionId);
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Print playbill export requires PostgreSQL." },
      { status: 503 }
    );
  }

  try {
    const bundle = await getPublicDigitalPlaybillPg(tenant, productionId);
    if (!bundle) {
      return NextResponse.json({ error: "Production not found." }, { status: 404 });
    }

    const origin = req.nextUrl?.origin || "";
    const liveMobileUrl = origin
      ? `${origin}/${tenant}${buildPlaybillPublicPath(bundle.productionId)}`
      : buildPlaybillPublicPath(bundle.productionId);

    const options = parsePrintPlaybillOptionsFromSearchParams(
      searchParams,
      liveMobileUrl
    );

    const posterPromise =
      !options.inkSavingBw && bundle.playbill.cover.showImageUrl
        ? fetchRemotePlaybillImage(bundle.playbill.cover.showImageUrl, 3000)
        : Promise.resolve(null);

    const headshotUrls =
      options.includeHeadshots && bundle.playbill.biosSection.showHeadshots
        ? bundle.playbill.biosSection.entries
            .map((entry) => entry.headshotUrl)
            .filter((u): u is string => typeof u === "string" && u.length > 0)
        : [];

    const [posterImage, headshotImages] = await Promise.all([
      posterPromise,
      headshotUrls.length > 0
        ? prefetchHeadshotAssets(headshotUrls)
        : Promise.resolve(new Map<string, EmbeddedImageAsset>()),
    ]);

    const { pdfBytes, layout } = await generatePrintPlaybillPdf({
      playbill: bundle.playbill,
      options,
      posterImage,
      headshotImages,
    });

    const slugTitle =
      bundle.playbill.cover.title
        .replace(/[^a-z0-9]+/gi, "_")
        .replace(/^_+|_+$/g, "")
        .toLowerCase() || "playbill";
    const formatSuffix =
      layout.options.format === "saddle-stitch-booklet"
        ? "saddle_stitch_booklet"
        : layout.options.paperSize === "letter"
          ? "letter"
          : "half_letter";
    const filename = `${slugTitle}_playbill_${formatSuffix}.pdf`;

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${dispositionParam}; filename="${filename}"`,
        "Cache-Control": "no-store",
        "X-Playbill-Format": layout.options.format,
        "X-Playbill-Pages": String(layout.totalPageCount),
        "X-Playbill-Sheets": String(layout.sheetCount),
      },
    });
  } catch (err) {
    console.error("[Print Playbill Export] Generation error:", err);
    return NextResponse.json(
      { error: "Failed to generate print-ready playbill PDF." },
      { status: 500 }
    );
  }
}
