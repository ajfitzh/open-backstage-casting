import { NextRequest, NextResponse } from "next/server";
import { postReplyPg } from "@/app/lib/db/messaging-repo";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const MAX_REPLY_LENGTH = 20_000;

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
  context: { params: Promise<{ threadId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
    const { threadId: rawId } = await context.params;
    const threadId = parsePositiveInt(rawId);
    if (threadId == null) {
      return json({ error: "Valid threadId is required." }, 400);
    }

    let body: { body?: unknown } | null = null;
    try {
      body = (await req.json()) as { body?: unknown } | null;
    } catch {
      return json({ error: "Invalid JSON body." }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Invalid request payload." }, 400);
    }

    const messageBody = typeof body.body === "string" ? body.body.trim() : "";
    if (!messageBody) {
      return json({ error: "Message body is required." }, 400);
    }
    if (messageBody.length > MAX_REPLY_LENGTH) {
      return json({ error: "Message body is too long." }, 400);
    }

    const result = await postReplyPg(bearer.tenant, bearer.email, {
      threadId,
      body: messageBody,
    });
    if (!result.ok) {
      return json({ error: result.error }, repoStatus(result.error));
    }

    return json({ ok: true, messageId: result.messageId });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("POST /api/v1/mailbox/[threadId]/reply failed:", error);
    return json({ error: "Unable to send reply." }, 500);
  }
}
