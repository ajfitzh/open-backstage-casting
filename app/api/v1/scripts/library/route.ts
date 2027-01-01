import { NextRequest, NextResponse } from "next/server";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { listOrgScriptLibraryPg } from "@/app/lib/db/script-library-repo";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { isPostgresEnabled } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, ["staff"]);
    if (!isPostgresEnabled()) {
      return json({ items: [] });
    }
    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) return json({ error: "Organization not found." }, 404);

    const items = await listOrgScriptLibraryPg(org.id);
    return json({ items });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("GET /api/v1/scripts/library failed:", error);
    return json({ error: "Unable to load script library." }, 500);
  }
}
