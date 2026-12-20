// app/api/v1/foh/lobby/announcements/route.ts
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { parseAnnouncementPatch } from "@/app/lib/batch7-finish";
import {
  NO_STORE_HEADERS,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

type OrgSettingsWithLobby = Record<string, unknown> & {
  lobbyAnnouncement?: { message: string; published: boolean; updatedAt: string };
};

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, ["staff"]);
    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const settings = (org.settings ?? {}) as OrgSettingsWithLobby;
    const announcement = settings.lobbyAnnouncement ?? {
      message: "",
      published: false,
      updatedAt: new Date(0).toISOString(),
    };

    return NextResponse.json(
      { tenant: bearer.tenant, announcement },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load lobby announcements.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, ["staff"]);
    const rawBody = await req.json().catch(() => null);
    const parsed = parseAnnouncementPatch(rawBody);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const settings = (org.settings ?? {}) as OrgSettingsWithLobby;
    const announcement = {
      message: parsed.data.message,
      published: parsed.data.published,
      updatedAt: new Date().toISOString(),
    };

    const db = getDb();
    await db
      .update(schema.organizations)
      .set({
        settings: {
          ...settings,
          lobbyAnnouncement: announcement,
        } as typeof schema.organizations.$inferInsert["settings"],
        updatedAt: new Date(),
      })
      .where(eq(schema.organizations.id, org.id));

    return NextResponse.json(
      { ok: true, tenant: bearer.tenant, announcement },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to update lobby announcements.");
  }
}
