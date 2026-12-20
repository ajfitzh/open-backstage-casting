import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { parseEventEditPatch } from "@/app/lib/batch8-finish";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ eventId: string }> }
) {
  try {
    const bearer = await requireMobileBearer(req, ["staff"]);
    const { eventId: rawId } = await context.params;
    if (!/^\d+$/.test(rawId)) {
      return json({ error: "Valid eventId is required." }, 400);
    }
    const eventId = Number.parseInt(rawId, 10);

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return json({ error: "Organization not found." }, 404);
    }

    const body = await req.json().catch(() => null);
    const parsed = parseEventEditPatch(body);
    if (!parsed.ok) {
      return json({ error: parsed.error }, 400);
    }

    const db = getDb();
    const [updated] = await db
      .update(schema.events)
      .set(parsed.data)
      .where(and(eq(schema.events.organizationId, org.id), eq(schema.events.id, eventId)))
      .returning({
        id: schema.events.id,
        eventDate: schema.events.eventDate,
        startTime: schema.events.startTime,
        endTime: schema.events.endTime,
        isRequired: schema.events.isRequired,
        conflictAllowed: schema.events.conflictAllowed,
        notes: schema.events.notes,
      });

    if (!updated) {
      return json({ error: "Event not found." }, 404);
    }

    return json({ tenant: bearer.tenant, event: updated });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("PATCH /api/v1/staff/events/[eventId] failed:", error);
    return json({ error: "Unable to update event." }, 500);
  }
}
