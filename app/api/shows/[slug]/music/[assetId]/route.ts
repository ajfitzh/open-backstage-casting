import { NextRequest, NextResponse } from "next/server";
import { loadShowScriptPageData } from "@/app/lib/script-page-loader";
import { resolveMusicXmlAsset, sanitizeMusicAssetId } from "@/app/lib/script-loader";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";

export const dynamic = "force-dynamic";

async function resolveTenantFromRequest(req: NextRequest): Promise<string> {
  const { resolveRequestTenant } = await import("@/app/lib/demo-tenant");
  const extracted = await resolveRequestTenant(req);
  if (extracted) {
    return extracted;
  }

  return "cytfred";
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ slug: string; assetId: string }> }
) {
  const { slug, assetId } = await context.params;
  const tenant = await resolveTenantFromRequest(req);

  // 1. Enforce authentication & canAccessShowScript RBAC
  const access = await loadShowScriptPageData(tenant, slug);
  if (access.status === "unauthenticated") {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }
  if (access.status === "forbidden") {
    return NextResponse.json(
      { error: "Access restricted to active cast and production staff" },
      { status: 403 }
    );
  }
  if (access.status === "not_found") {
    return NextResponse.json({ error: "Show not found" }, { status: 404 });
  }

  // 2. Strictly sanitize assetId to prevent path traversal
  const cleanAssetId = sanitizeMusicAssetId(assetId);
  if (!cleanAssetId) {
    return NextResponse.json({ error: "Invalid music asset ID" }, { status: 400 });
  }

  // 3. Resolve in order: Local disk (.musicxml) -> Private DigitalOcean Spaces -> Template fallback (.template.musicxml)
  const resolved = await resolveMusicXmlAsset(cleanAssetId);
  if (!resolved) {
    return NextResponse.json({ error: "Music score not found" }, { status: 404 });
  }

  return new NextResponse(resolved.xml, {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.recordare.musicxml+xml; charset=utf-8",
      "Cache-Control": "private, no-store",
    },
  });
}
