import { NextRequest, NextResponse } from "next/server";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { getOrgScriptLibraryItemPg } from "@/app/lib/db/script-library-repo";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { parsePositiveLibraryId } from "@/app/lib/script-library-validation";
import { isPostgresEnabled } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, ["staff"]);
    const { id: rawId } = await context.params;
    const itemId = parsePositiveLibraryId(rawId);
    if (!itemId) return json({ error: "Valid library script ID is required." }, 400);

    if (!isPostgresEnabled()) {
      return json({ error: "Script library is unavailable." }, 503);
    }
    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) return json({ error: "Organization not found." }, 404);

    const item = await getOrgScriptLibraryItemPg(org.id, itemId);
    if (!item) return json({ error: "Library script not found." }, 404);
    if (!item.document) {
      return json({ error: "This library entry has no uploaded script yet." }, 404);
    }

    return json({
      productionId: item.sourceProductionId ?? -item.id,
      showTitle: item.title,
      licenseStatus: item.document.licenseStatus ?? "licensed",
      characters: (item.document.characters ?? []).map((ch) => ({
        id: ch.id,
        scriptName: ch.scriptName,
      })),
      scenes: (item.document.scenes ?? []).map((sc) => ({
        id: sc.id,
        act: sc.act,
        sceneNumber: sc.sceneNumber,
        title: sc.title,
        elements: (sc.elements ?? []).map((el) => ({
          id: el.id,
          type: el.type,
          text: el.text,
          characterIds: Array.isArray(el.characterIds) ? el.characterIds : [],
        })),
      })),
    });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("GET /api/v1/scripts/library/[id] failed:", error);
    return json({ error: "Unable to load library script." }, 500);
  }
}
