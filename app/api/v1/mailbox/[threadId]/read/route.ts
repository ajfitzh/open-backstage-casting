import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/app/lib/db";
import * as schema from "@/app/lib/db/schema";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { parsePositiveThreadId, parseReadStateBody } from "@/app/lib/batch6-finish";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ threadId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
    const { threadId: rawId } = await context.params;
    const threadId = parsePositiveThreadId(rawId);
    if (threadId == null) {
      return json({ error: "Valid threadId is required." }, 400);
    }

    const body = await req.json().catch(() => null);
    const { read } = parseReadStateBody(body);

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
      (currentSettings.readMailboxThreadsByPerson as Record<string, Record<string, string>> | undefined) ?? {};
    const key = String(bearer.personId);
    const personMap = { ...(byPerson[key] ?? {}) };
    if (read) {
      personMap[String(threadId)] = new Date().toISOString();
    } else {
      delete personMap[String(threadId)];
    }

    const nextSettings = {
      ...currentSettings,
      readMailboxThreadsByPerson: {
        ...byPerson,
        [key]: personMap,
      },
    } as typeof schema.organizations.$inferInsert["settings"];

    await db
      .update(schema.organizations)
      .set({ settings: nextSettings })
      .where(eq(schema.organizations.id, org.id));

    return json({ tenant: bearer.tenant, threadId, read });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("POST /api/v1/mailbox/[threadId]/read failed:", error);
    return json({ error: "Unable to update read state." }, 500);
  }
}
