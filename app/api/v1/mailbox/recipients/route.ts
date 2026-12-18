import { NextRequest, NextResponse } from "next/server";
import { getMessagingContextPg } from "@/app/lib/db/messaging-repo";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { mapMobileRecipients } from "@/app/lib/mobile-mailbox";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
    const context = await getMessagingContextPg(bearer.tenant, bearer.email);
    if (!context) {
      return json({ error: "Profile not found in this workspace." }, 404);
    }
    return json(mapMobileRecipients(context));
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("GET /api/v1/mailbox/recipients failed:", error);
    return json({ error: "Unable to load mailbox recipients." }, 500);
  }
}
