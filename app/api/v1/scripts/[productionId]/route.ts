import { NextRequest, NextResponse } from "next/server";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { loadMobileScript } from "@/app/lib/mobile-script";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) return null;
  return value;
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ productionId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
    const { productionId: rawId } = await context.params;
    const productionId = parsePositiveInt(rawId);
    if (productionId == null) {
      return json({ error: "Valid productionId is required." }, 400);
    }

    const result = await loadMobileScript(bearer.tenant, bearer.email, productionId);
    if (!result.ok) {
      return json({ error: result.error }, result.status);
    }
    return json(result.script);
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("GET /api/v1/scripts/[productionId] failed:", error);
    return json({ error: "Unable to load script." }, 500);
  }
}
