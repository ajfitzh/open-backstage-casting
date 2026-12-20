import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/app/lib/db";
import * as schema from "@/app/lib/db/schema";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { parseMuteBody, parsePositiveThreadId } from "@/app/lib/batch6-finish";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

async function updateMuteState(
  req: NextRequest,
  context: { params: Promise<{ threadId: string }> },
  forcedMuted?: boolean
) {
  try {
    const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
    const { threadId: rawId } = await context.params;
    const threadId = parsePositiveThreadId(rawId);
    if (threadId == null) {
      return json({ error: "Valid threadId is required." }, 400);
    }

    let muted = forcedMuted ?? true;
    if (forcedMuted === undefined) {
      const body = await req.json().catch(() => null);
      muted = parseMuteBody(body).muted;
    }

    const [org] = await db
      .select({ id: schema.organizations.id, settings: schema.organizations.settings })
      .from(schema.organizations)
      .where(eq(schema.organizations.slug, bearer.tenant))
      .limit(1);

    if (!org) {
      return json({ error: "Organization not found." }, 404);
    }

    const currentSettings = (org.settings ?? {}) as Record<string, unknown>;
    const byPerson =
      (currentSettings.mutedMailboxThreadsByPerson as Record<string, number[]> | undefined) ?? {};
    const key = String(bearer.personId);
    const existing = new Set(Array.isArray(byPerson[key]) ? byPerson[key] : []);
    if (muted) {
      existing.add(threadId);
    } else {
      existing.delete(threadId);
    }

    const nextSettings = {
      ...currentSettings,
      mutedMailboxThreadsByPerson: {
        ...byPerson,
        [key]: Array.from(existing).sort((a, b) => a - b),
      },
    } as typeof schema.organizations.$inferInsert["settings"];

    await db
      .update(schema.organizations)
      .set({ settings: nextSettings })
      .where(eq(schema.organizations.id, org.id));

    return json({ tenant: bearer.tenant, threadId, muted });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("mailbox/[threadId]/mute failed:", error);
    return json({ error: "Unable to update mute state." }, 500);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ threadId: string }> }
) {
  return updateMuteState(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ threadId: string }> }
) {
  return updateMuteState(req, context, false);
}
