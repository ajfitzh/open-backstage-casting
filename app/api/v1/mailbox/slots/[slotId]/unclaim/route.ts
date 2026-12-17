import { NextRequest, NextResponse } from "next/server";
import { unclaimSignupSlotPg } from "@/app/lib/db/messaging-repo";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";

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

function repoStatus(error: string): number {
  if (/not found|access denied/i.test(error)) return 404;
  return 400;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ slotId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
    const { slotId: rawId } = await context.params;
    const slotId = parsePositiveInt(rawId);
    if (slotId == null) {
      return json({ error: "Valid slotId is required." }, 400);
    }

    const result = await unclaimSignupSlotPg(bearer.tenant, bearer.email, slotId);
    if (!result.ok) {
      return json({ error: result.error }, repoStatus(result.error));
    }

    return json({ ok: true, slotId });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("POST /api/v1/mailbox/slots/[slotId]/unclaim failed:", error);
    return json({ error: "Unable to release signup slot." }, 500);
  }
}
