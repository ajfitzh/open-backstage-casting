import { and, asc, eq } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import { getPublicLobbyDisplayBundlePg } from "@/app/lib/db/foh-lobby-public-repo";
import { getProductionLiveStatePg } from "@/app/lib/db/show-week-repo";
import type { StageClockCalloutUrgency, StageClockState } from "@/app/lib/stage-clock-helpers";

export interface GreenRoomCall {
  id: number;
  eventType: string;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
}

export interface GreenRoomCallout {
  message: string;
  urgency: StageClockCalloutUrgency;
  createdAt: string;
}

export interface GreenRoomPayload {
  tenant: string;
  productionId: number;
  productionTitle: string;
  asOf: string;
  live: {
    currentSceneLabel: string | null;
    onDeckSceneLabel: string | null;
    onDeckCastNames: string[];
    stageClock: StageClockState | null;
    rehearsalDismissed: boolean;
    updatedAt: string | null;
  };
  callBoard: {
    date: string;
    calls: GreenRoomCall[];
  };
  announcements: {
    lobby: string[];
    greenRoom: GreenRoomCallout | null;
  };
  stageFeed: {
    watchEnabled: boolean;
    liveKit: null;
  };
}

const POSTGRES_INT_MAX = 2_147_483_647;

function resolveTimeZone(raw: unknown): string {
  if (typeof raw !== "string") return "UTC";
  const zone = raw.trim();
  if (!zone) return "UTC";
  try {
    Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return "UTC";
  }
}

function calendarDate(now: Date, timeZone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const year = parts.find((part) => part.type === "year")?.value;
    const month = parts.find((part) => part.type === "month")?.value;
    const day = parts.find((part) => part.type === "day")?.value;
    if (year && month && day) {
      return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
    }
  } catch {
    // Invalid zones are already replaced with UTC. Fall through if formatting still fails.
  }
  return now.toISOString().slice(0, 10);
}

function mapGreenRoomCallout(stageClock: StageClockState | null): GreenRoomCallout | null {
  const callout = stageClock?.callout;
  if (!callout || !callout.message.trim()) return null;
  return {
    message: callout.message,
    urgency: callout.urgency,
    createdAt: callout.createdAt,
  };
}

async function callLocation(
  orgId: number,
  orgName: string,
  production: { venueId: number | null; location: string | null }
): Promise<string> {
  let venueName = "";
  if (production.venueId && production.venueId > 0) {
    const [venue] = await getDb()
      .select({ name: schema.venues.name })
      .from(schema.venues)
      .where(
        and(
          eq(schema.venues.organizationId, orgId),
          eq(schema.venues.id, production.venueId)
        )
      )
      .limit(1);
    venueName = venue?.name.trim() ?? "";
  }
  return venueName || production.location?.trim() || orgName.trim();
}

export async function buildGreenRoomPayload(input: {
  tenant: string;
  productionId: number;
  now?: Date;
}): Promise<GreenRoomPayload | null> {
  const tenant = input.tenant.trim().toLowerCase();
  const productionId = input.productionId;
  if (
    !tenant ||
    !isPostgresEnabled() ||
    !Number.isInteger(productionId) ||
    productionId <= 0 ||
    productionId > POSTGRES_INT_MAX
  ) {
    return null;
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return null;

  const production = await resolveOrgRowByPkThenBaserowId(
    getDb(),
    schema.productions,
    org.id,
    productionId
  );
  if (!production) return null;

  const now = input.now ?? new Date();
  const date = calendarDate(now, resolveTimeZone(org.settings?.timezone));

  const db = getDb();
  const [liveState, lobbyBundle, eventRows, location] = await Promise.all([
    getProductionLiveStatePg(tenant, productionId),
    getPublicLobbyDisplayBundlePg(tenant, productionId),
    db
      .select({
        id: schema.events.id,
        baserowId: schema.events.baserowId,
        eventDate: schema.events.eventDate,
        startTime: schema.events.startTime,
        endTime: schema.events.endTime,
        eventType: schema.events.eventType,
        notes: schema.events.notes,
      })
      .from(schema.events)
      .where(
        and(
          eq(schema.events.organizationId, org.id),
          eq(schema.events.productionId, production.id)
        )
      )
      .orderBy(asc(schema.events.startTime), asc(schema.events.id)),
    callLocation(org.id, org.name, production),
  ]);

  const {
    currentSceneLabel,
    onDeckSceneLabel,
    onDeckCastNames,
    stageClock,
    rehearsalDismissed,
    updatedAt,
  } = liveState;

  const calls: GreenRoomCall[] = [];
  for (const row of eventRows) {
    if ((row.eventDate || "").trim() !== date) continue;
    calls.push({
      id: row.baserowId ?? row.id,
      eventType: (row.eventType || "Rehearsal").trim(),
      startTime: (row.startTime || "").trim(),
      endTime: (row.endTime || "").trim(),
      location,
      notes: (row.notes || "").trim(),
    });
  }

  return {
    tenant: org.slug,
    productionId,
    productionTitle: production.title.trim() || "Untitled Production",
    asOf: now.toISOString(),
    live: {
      currentSceneLabel,
      onDeckSceneLabel,
      onDeckCastNames,
      stageClock,
      rehearsalDismissed,
      updatedAt,
    },
    callBoard: {
      date,
      calls,
    },
    announcements: {
      lobby: [...(lobbyBundle?.config.announcements ?? [])],
      greenRoom: mapGreenRoomCallout(stageClock),
    },
    stageFeed: {
      watchEnabled: production.allowParentStageFeed,
      liveKit: null,
    },
  };
}
