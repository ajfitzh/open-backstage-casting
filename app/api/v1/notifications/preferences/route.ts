// app/api/v1/notifications/preferences/route.ts
import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  mergeNotificationPreferences,
  parseNotificationPreferencesPatch,
  type NotificationPreferences,
} from "@/app/lib/notification-preferences";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

type OrgSettingsWithPrefs = Record<string, unknown> & {
  notificationPreferencesByPerson?: Record<string, Partial<NotificationPreferences>>;
};

export async function GET(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }
    const caller = await findBestPersonByEmail(org.id, bearer.email);
    if (!caller) {
      return NextResponse.json({ error: "Person record not found for caller" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const settings = (org.settings ?? {}) as OrgSettingsWithPrefs;
    const saved = settings.notificationPreferencesByPerson?.[String(caller.id)];
    const preferences = mergeNotificationPreferences(saved, {});

    return NextResponse.json(
      { tenant: bearer.tenant, preferences },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load notification preferences.");
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const rawBody = await req.json().catch(() => null);
    const parsed = parseNotificationPreferencesPatch(rawBody);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE_HEADERS });
    }

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }
    const caller = await findBestPersonByEmail(org.id, bearer.email);
    if (!caller) {
      return NextResponse.json({ error: "Person record not found for caller" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const settings = (org.settings ?? {}) as OrgSettingsWithPrefs;
    const byPerson = { ...(settings.notificationPreferencesByPerson ?? {}) };
    const current = byPerson[String(caller.id)] ?? DEFAULT_NOTIFICATION_PREFERENCES;
    const next = mergeNotificationPreferences(current, parsed.data);
    byPerson[String(caller.id)] = next;

    const db = getDb();
    await db
      .update(schema.organizations)
      .set({
        settings: {
          ...settings,
          notificationPreferencesByPerson: byPerson,
        } as typeof schema.organizations.$inferInsert["settings"],
        updatedAt: new Date(),
      })
      .where(eq(schema.organizations.id, org.id));

    return NextResponse.json(
      { ok: true, tenant: bearer.tenant, preferences: next },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to update notification preferences.");
  }
}
