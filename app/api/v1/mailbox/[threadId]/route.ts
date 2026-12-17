import { NextRequest, NextResponse } from "next/server";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { loadMobileThread } from "@/app/lib/mobile-mailbox";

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
  context: { params: Promise<{ threadId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
    const { threadId: rawId } = await context.params;
    const threadId = parsePositiveInt(rawId);
    if (threadId == null) {
      return json({ error: "Valid threadId is required." }, 400);
    }

    const detail = await loadMobileThread(bearer.tenant, bearer.email, threadId);
    if (!detail) {
      return json({ error: "Message thread not found or access denied." }, 404);
    }
    return json(detail);
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("GET /api/v1/mailbox/[threadId] failed:", error);
    return json({ error: "Unable to load message thread." }, 500);
  }
}
