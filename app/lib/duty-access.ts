// Role-or-grant duty authorization for mobile intercom, scanning, check-in, and alerts.
// Volunteers keep the accepted shift-grant path. Staff roles in the bearer's org
// can act on that org's events without a grant. Cross-tenant events are denied.

import { and, asc, eq } from "drizzle-orm";
import { getDb, schema, type OpenBackstageDb } from "@/db";
import {
  canAccessIntercom,
  canCheckInPeople,
  canScanTickets,
  canViewRunnerAlerts,
} from "@/app/lib/permissions";
import {
  resolveActiveShiftGrants,
  type ShiftGrantItem,
} from "@/app/lib/db/shifts-repo";
import { now as scenarioNow } from "@/app/lib/scenario-clock";
import { toIsoDate } from "@/app/lib/scenario-clock-helpers";

export type DutyFeature = "intercom" | "scan" | "checkin" | "alerts";

export interface DutyActor {
  id: number;
  roles?: string[] | null;
  fullName?: string | null;
}

export interface DutyAccessGranted {
  ok: true;
  source: "grant" | "role";
  eventId: number;
  productionId: number | null;
  grantId: number | null;
  grant: ShiftGrantItem | null;
}

export interface DutyAccessDenied {
  ok: false;
  status: 403 | 404;
  error: string;
}

export type DutyAccessResult = DutyAccessGranted | DutyAccessDenied;

export const DUTY_DENIED_ERROR = "No active accepted shift grant for this event.";

export function personRoleList(roles: string[] | null | undefined): string {
  return (roles || []).map((role) => role.trim()).filter(Boolean).join(", ");
}

export function featureAllowedByRole(
  feature: DutyFeature,
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  if (feature === "intercom") {
    return canAccessIntercom(globalRole, productionRole, isOnShowTeam);
  }
  if (feature === "scan") {
    return canScanTickets(globalRole, productionRole, isOnShowTeam);
  }
  if (feature === "checkin") {
    return canCheckInPeople(globalRole, productionRole, isOnShowTeam);
  }
  return canViewRunnerAlerts(globalRole, productionRole, isOnShowTeam);
}

export function personHasAnyDutyRole(
  globalRole: string | string[] | null | undefined,
  productionRole: string | string[] | null = null,
  isOnShowTeam = false
): boolean {
  return (
    featureAllowedByRole("intercom", globalRole, productionRole, isOnShowTeam) ||
    featureAllowedByRole("scan", globalRole, productionRole, isOnShowTeam) ||
    featureAllowedByRole("checkin", globalRole, productionRole, isOnShowTeam)
  );
}

function parseHm(value: string | null | undefined, fallback: string): string {
  const trimmed = (value || "").trim();
  if (/^\d{2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    return trimmed.length === 5 ? `${trimmed}:00` : trimmed;
  }
  return fallback;
}

export function eventDutyWindow(event: {
  eventDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
}, now = new Date()): { startsAt: Date; expiresAt: Date } {
  const date = (event.eventDate || "").trim() || toIsoDate(now);
  const start = parseHm(event.startTime, "00:00:00");
  const end = parseHm(event.endTime, "23:59:59");
  const startsAt = new Date(`${date}T${start}.000Z`);
  let expiresAt = new Date(`${date}T${end}.000Z`);
  if (Number.isNaN(startsAt.getTime()) || Number.isNaN(expiresAt.getTime())) {
    return {
      startsAt: now,
      expiresAt: new Date(now.getTime() + 4 * 60 * 60 * 1000),
    };
  }
  if (expiresAt.getTime() <= startsAt.getTime()) {
    expiresAt = new Date(startsAt.getTime() + 4 * 60 * 60 * 1000);
  }
  return { startsAt, expiresAt };
}

async function loadOrgEvent(
  orgId: number,
  eventId: number,
  db: OpenBackstageDb
) {
  const [event] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.organizationId, orgId)))
    .limit(1);
  if (!event || event.organizationId !== orgId || event.id !== eventId) return null;
  return event;
}

async function loadOrgProduction(
  orgId: number,
  productionId: number | null,
  db: OpenBackstageDb
) {
  if (!productionId) return null;
  const [production] = await db
    .select()
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.id, productionId),
        eq(schema.productions.organizationId, orgId)
      )
    )
    .limit(1);
  if (!production || production.organizationId !== orgId || production.id !== productionId) {
    return null;
  }
  return production;
}

async function loadProductionDutyRole(
  orgId: number,
  personId: number,
  productionId: number | null,
  db: OpenBackstageDb
): Promise<{ productionRole: string | null; isOnShowTeam: boolean }> {
  if (!productionId) return { productionRole: null, isOnShowTeam: false };

  const rows = await db
    .select({
      roleName: schema.staffPositions.roleName,
      personId: schema.showTeam.personId,
      organizationId: schema.showTeam.organizationId,
      productionId: schema.showTeam.productionId,
    })
    .from(schema.showTeam)
    .leftJoin(
      schema.staffPositions,
      eq(schema.showTeam.positionId, schema.staffPositions.id)
    )
    .where(
      and(
        eq(schema.showTeam.organizationId, orgId),
        eq(schema.showTeam.personId, personId),
        eq(schema.showTeam.productionId, productionId)
      )
    )
    .limit(5);

  const match = rows.find(
    (row) =>
      row.organizationId === orgId &&
      row.personId === personId &&
      row.productionId === productionId
  );
  if (!match) return { productionRole: null, isOnShowTeam: false };
  return {
    productionRole: match.roleName ?? null,
    isOnShowTeam: true,
  };
}

export async function resolveDutyAccess(input: {
  orgId: number;
  person: DutyActor;
  eventId: number;
  feature: DutyFeature;
  now?: Date;
  db?: OpenBackstageDb;
}): Promise<DutyAccessResult> {
  const db = input.db ?? getDb();
  const event = await loadOrgEvent(input.orgId, input.eventId, db);
  if (!event) {
    return { ok: false, status: 403, error: DUTY_DENIED_ERROR };
  }

  const productionId = event.productionId ?? null;
  if (productionId) {
    const production = await loadOrgProduction(input.orgId, productionId, db);
    if (!production) {
      return { ok: false, status: 403, error: DUTY_DENIED_ERROR };
    }
  }

  const grants = await resolveActiveShiftGrants(input.orgId, input.person.id, {
    now: input.now,
    eventId: input.eventId,
    requireAccepted: true,
    db,
  });
  const grant =
    grants.find(
      (item) =>
        item.organizationId === input.orgId &&
        item.personId === input.person.id &&
        item.eventId === input.eventId
    ) ?? null;

  if (grant) {
    return {
      ok: true,
      source: "grant",
      eventId: input.eventId,
      productionId: grant.productionId ?? productionId,
      grantId: grant.id,
      grant,
    };
  }

  const globalRole = personRoleList(input.person.roles);
  const { productionRole, isOnShowTeam } = await loadProductionDutyRole(
    input.orgId,
    input.person.id,
    productionId,
    db
  );

  if (
    !featureAllowedByRole(
      input.feature,
      globalRole,
      productionRole,
      isOnShowTeam
    )
  ) {
    return { ok: false, status: 403, error: DUTY_DENIED_ERROR };
  }

  return {
    ok: true,
    source: "role",
    eventId: input.eventId,
    productionId,
    grantId: null,
    grant: null,
  };
}

export async function listRoleDutyEntries(input: {
  orgId: number;
  person: DutyActor;
  existingGrants: ShiftGrantItem[];
  now?: Date;
  db?: OpenBackstageDb;
}): Promise<ShiftGrantItem[]> {
  const db = input.db ?? getDb();
  const now = input.now ?? (await scenarioNow());
  const today = toIsoDate(now);
  const globalRole = personRoleList(input.person.roles);

  const events = await db
    .select()
    .from(schema.events)
    .where(eq(schema.events.organizationId, input.orgId))
    .orderBy(asc(schema.events.eventDate), asc(schema.events.startTime));

  const todaysEvents = events.filter(
    (event) =>
      event.organizationId === input.orgId &&
      (event.eventDate || "") === today
  );

  const coveredEventIds = new Set(
    input.existingGrants
      .filter((grant) => grant.droppedAt == null && grant.eventId != null)
      .map((grant) => grant.eventId as number)
  );

  const items: ShiftGrantItem[] = [];
  for (const event of todaysEvents) {
    if (coveredEventIds.has(event.id)) continue;

    const production = await loadOrgProduction(
      input.orgId,
      event.productionId ?? null,
      db
    );
    if (event.productionId && !production) continue;

    const { productionRole, isOnShowTeam } = await loadProductionDutyRole(
      input.orgId,
      input.person.id,
      event.productionId ?? null,
      db
    );
    if (!personHasAnyDutyRole(globalRole, productionRole, isOnShowTeam)) {
      continue;
    }

    const window = eventDutyWindow(event, now);
    const stamp = now.toISOString();
    items.push({
      id: -event.id,
      organizationId: input.orgId,
      personId: input.person.id,
      eventId: event.id,
      productionId: production?.id ?? event.productionId ?? null,
      productionTitle: production?.title ?? null,
      eventDate: event.eventDate ?? today,
      startTime: event.startTime ?? null,
      endTime: event.endTime ?? null,
      eventType: event.eventType ?? null,
      role: globalRole || productionRole || "Staff",
      startsAt: window.startsAt.toISOString(),
      expiresAt: window.expiresAt.toISOString(),
      acceptedAt: stamp,
      droppedAt: null,
      status: "active",
      createdAt: stamp,
      updatedAt: stamp,
    });
  }

  return items;
}
