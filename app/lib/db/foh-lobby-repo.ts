// Protected Drizzle repository for Front-of-House Patron Check-In & Lobby Control (Milestone F3).
// Only call from routes/actions guarded with enforcePagePermission / requirePermission("view_checkin").

import { and, asc, eq, inArray, or } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { revalidateCacheTag, tenantConfigCacheTag } from "@/app/lib/cache-tags";
import {
  computePartyCheckInCounts,
  DEFAULT_FOH_LOBBY_CONFIG,
  evaluateTicketScan,
  normalizeFohLobbyConfig,
  normalizeTicketLookupCode,
  selectDefaultPerformanceId,
  type FohLobbyConfig,
  type PartyCheckInCounts,
  type PatronTicketRecord,
} from "@/app/lib/foh-lobby-helpers";

export interface FohPerformanceItem {
  id: number;
  label: string;
  performanceDate: string;
  doorsOpenAt: string;
  totalInventory: number;
  ticketsSold: number;
  salesOpen: boolean;
}

export interface FohCheckInDashboardBundle {
  tenantSlug: string;
  organizationName: string;
  productionId: number;
  canonicalProductionId: number;
  productionTitle: string;
  venueName: string | null;
  performances: FohPerformanceItem[];
  defaultPerformanceId: number | null;
  tickets: PatronTicketRecord[];
  lobbyConfig: FohLobbyConfig;
}

export type FohCheckInResult =
  | {
      outcome: "admitted";
      message: string;
      ticket: PatronTicketRecord;
      party: PartyCheckInCounts;
    }
  | {
      outcome: "duplicate_scan";
      message: string;
      ticket: PatronTicketRecord;
      party: PartyCheckInCounts;
    }
  | {
      outcome: "wrong_performance";
      message: string;
      ticket: PatronTicketRecord;
    }
  | {
      outcome: "invalid_status";
      message: string;
      ticket: PatronTicketRecord;
    }
  | {
      outcome: "not_found";
      message: string;
    };

async function getOrgBySlug(tenantSlug: string) {
  const cleanSlug = tenantSlug.trim().toLowerCase();
  if (!cleanSlug) return null;
  const db = getDb();
  const [org] = await db
    .select({
      id: schema.organizations.id,
      slug: schema.organizations.slug,
      name: schema.organizations.name,
      settings: schema.organizations.settings,
    })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, cleanSlug))
    .limit(1);
  return org ?? null;
}

async function resolveProduction(orgId: number, numericId: number) {
  if (!Number.isInteger(numericId) || numericId <= 0) return null;
  const db = getDb();
  const projection = {
    id: schema.productions.id,
    baserowId: schema.productions.baserowId,
    title: schema.productions.title,
    location: schema.productions.location,
    venueId: schema.productions.venueId,
  };

  const [byPk] = await db
    .select(projection)
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.id, numericId)
      )
    )
    .limit(1);
  if (byPk) return byPk;

  const [byBaserow] = await db
    .select(projection)
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.baserowId, numericId)
      )
    )
    .limit(1);
  return byBaserow ?? null;
}

function readFohConfigFromSettings(
  settings: Record<string, unknown> | null,
  candidateIds: number[]
): FohLobbyConfig {
  const byShow = settings?.fohLobbyByShow;
  if (typeof byShow !== "object" || byShow === null || Array.isArray(byShow)) {
    return normalizeFohLobbyConfig(DEFAULT_FOH_LOBBY_CONFIG);
  }
  const record = byShow as Record<string, unknown>;
  for (const id of candidateIds) {
    if (record[String(id)] !== undefined) {
      return normalizeFohLobbyConfig(record[String(id)]);
    }
  }
  return normalizeFohLobbyConfig(DEFAULT_FOH_LOBBY_CONFIG);
}

export async function getFohCheckInDashboardPg(
  tenantSlug: string,
  productionId: number
): Promise<FohCheckInDashboardBundle | null> {
  if (!isPostgresEnabled() || !Number.isInteger(productionId) || productionId <= 0) {
    return null;
  }

  const org = await getOrgBySlug(tenantSlug);
  if (!org) return null;

  const prod = await resolveProduction(org.id, productionId);
  if (!prod) return null;

  const db = getDb();
  const [venueRows, perfRows, ticketRows, orderRows] = await Promise.all([
    prod.venueId
      ? db
          .select({
            id: schema.venues.id,
            name: schema.venues.name,
            marketingName: schema.venues.marketingName,
          })
          .from(schema.venues)
          .where(
            and(
              eq(schema.venues.organizationId, org.id),
              eq(schema.venues.id, prod.venueId)
            )
          )
          .limit(1)
      : Promise.resolve([]),
    db
      .select({
        id: schema.performances.id,
        label: schema.performances.label,
        performanceDate: schema.performances.performanceDate,
        doorsOpenAt: schema.performances.doorsOpenAt,
        totalInventory: schema.performances.totalInventory,
        ticketsSold: schema.performances.ticketsSold,
        salesOpen: schema.performances.salesOpen,
      })
      .from(schema.performances)
      .where(
        and(
          eq(schema.performances.organizationId, org.id),
          eq(schema.performances.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.performances.performanceDate), asc(schema.performances.id)),
    db
      .select({
        id: schema.tickets.id,
        orderId: schema.tickets.orderId,
        performanceId: schema.tickets.performanceId,
        code: schema.tickets.code,
        qrCodeValue: schema.tickets.qrCodeValue,
        holderName: schema.tickets.holderName,
        seatLabel: schema.tickets.seatLabel,
        status: schema.tickets.status,
        checkedInAt: schema.tickets.checkedInAt,
        checkedInBy: schema.tickets.checkedInBy,
      })
      .from(schema.tickets)
      .where(
        and(
          eq(schema.tickets.organizationId, org.id),
          eq(schema.tickets.productionId, prod.id)
        )
      )
      .orderBy(asc(schema.tickets.id)),
    db
      .select({
        id: schema.ticketOrders.id,
        buyerName: schema.ticketOrders.buyerName,
        buyerEmail: schema.ticketOrders.buyerEmail,
      })
      .from(schema.ticketOrders)
      .where(
        and(
          eq(schema.ticketOrders.organizationId, org.id),
          eq(schema.ticketOrders.productionId, prod.id)
        )
      ),
  ]);

  const orderById = new Map(orderRows.map((o) => [o.id, o]));
  const tickets: PatronTicketRecord[] = ticketRows.map((t) => {
    const order = orderById.get(t.orderId);
    return {
      id: t.id,
      orderId: t.orderId,
      performanceId: t.performanceId,
      code: t.code,
      qrCodeValue: t.qrCodeValue,
      holderName: t.holderName || order?.buyerName || "Guest",
      buyerName: order?.buyerName || t.holderName || "Guest",
      buyerEmail: order?.buyerEmail || "",
      seatLabel: t.seatLabel ?? null,
      status: t.status,
      checkedInAt: t.checkedInAt ? t.checkedInAt.toISOString() : null,
      checkedInBy: t.checkedInBy ?? null,
    };
  });

  const performances: FohPerformanceItem[] = perfRows.map((p) => ({
    id: p.id,
    label: p.label || "Performance",
    performanceDate: p.performanceDate || "",
    doorsOpenAt: p.doorsOpenAt || "",
    totalInventory: Number(p.totalInventory ?? 0),
    ticketsSold: Number(p.ticketsSold ?? 0),
    salesOpen: Boolean(p.salesOpen),
  }));

  const candidateIds = [productionId, prod.id];
  if (prod.baserowId !== null) candidateIds.push(prod.baserowId);
  const lobbyConfig = readFohConfigFromSettings(
    (org.settings as Record<string, unknown> | null) ?? null,
    candidateIds
  );

  const defaultPerformanceId = selectDefaultPerformanceId(
    performances,
    Date.now(),
    lobbyConfig.activePerformanceId
  );

  const venue = venueRows[0] ?? null;

  return {
    tenantSlug: org.slug,
    organizationName: org.name,
    productionId,
    canonicalProductionId: prod.id,
    productionTitle: prod.title,
    venueName: venue?.marketingName || venue?.name || prod.location || null,
    performances,
    defaultPerformanceId,
    tickets,
    lobbyConfig,
  };
}

async function buildPartyCountsForOrder(
  orgId: number,
  orderId: number
): Promise<PartyCheckInCounts> {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.tickets.id,
      orderId: schema.tickets.orderId,
      performanceId: schema.tickets.performanceId,
      code: schema.tickets.code,
      qrCodeValue: schema.tickets.qrCodeValue,
      holderName: schema.tickets.holderName,
      seatLabel: schema.tickets.seatLabel,
      status: schema.tickets.status,
      checkedInAt: schema.tickets.checkedInAt,
      checkedInBy: schema.tickets.checkedInBy,
    })
    .from(schema.tickets)
    .where(
      and(
        eq(schema.tickets.organizationId, orgId),
        eq(schema.tickets.orderId, orderId)
      )
    );

  const records: PatronTicketRecord[] = rows.map((r) => ({
    id: r.id,
    orderId: r.orderId,
    performanceId: r.performanceId,
    code: r.code,
    qrCodeValue: r.qrCodeValue,
    holderName: r.holderName || "Guest",
    buyerName: r.holderName || "Guest",
    buyerEmail: "",
    seatLabel: r.seatLabel ?? null,
    status: r.status,
    checkedInAt: r.checkedInAt ? r.checkedInAt.toISOString() : null,
    checkedInBy: r.checkedInBy ?? null,
  }));

  return computePartyCheckInCounts(records, orderId);
}

export async function checkInPatronTicketPg(
  tenantSlug: string,
  input: {
    productionId: number;
    performanceId?: number | null;
    ticketId?: number;
    codeOrQr?: string;
    staffEmail: string;
  }
): Promise<FohCheckInResult> {
  const org = await getOrgBySlug(tenantSlug);
  if (!org) {
    return { outcome: "not_found", message: "Organization not found." };
  }

  const prod = await resolveProduction(org.id, input.productionId);
  if (!prod) {
    return { outcome: "not_found", message: "Production not found." };
  }

  const db = getDb();
  let ticketRow: {
    id: number;
    orderId: number;
    performanceId: number;
    code: string;
    qrCodeValue: string;
    holderName: string | null;
    seatLabel: string | null;
    status: string;
    checkedInAt: Date | null;
    checkedInBy: string | null;
  } | null = null;
  let lookupLabel = "";

  if (typeof input.ticketId === "number" && Number.isInteger(input.ticketId) && input.ticketId > 0) {
    lookupLabel = `#${input.ticketId}`;
    const [found] = await db
      .select({
        id: schema.tickets.id,
        orderId: schema.tickets.orderId,
        performanceId: schema.tickets.performanceId,
        code: schema.tickets.code,
        qrCodeValue: schema.tickets.qrCodeValue,
        holderName: schema.tickets.holderName,
        seatLabel: schema.tickets.seatLabel,
        status: schema.tickets.status,
        checkedInAt: schema.tickets.checkedInAt,
        checkedInBy: schema.tickets.checkedInBy,
      })
      .from(schema.tickets)
      .where(
        and(
          eq(schema.tickets.organizationId, org.id),
          eq(schema.tickets.productionId, prod.id),
          eq(schema.tickets.id, input.ticketId)
        )
      )
      .limit(1);
    ticketRow = found ?? null;
  } else {
    const rawCode = (input.codeOrQr || "").trim();
    const parsed = normalizeTicketLookupCode(rawCode);
    lookupLabel = parsed.normalizedCode || rawCode;
    if (!parsed.normalizedCode) {
      return {
        outcome: "not_found",
        message: rawCode
          ? `Invalid ticket code format: "${rawCode}".`
          : "Enter or scan a ticket code.",
      };
    }

    if (parsed.tenant && parsed.tenant !== org.slug.toLowerCase()) {
      return {
        outcome: "not_found",
        message: `Ticket QR belongs to a different organization ("${parsed.tenant}").`,
      };
    }

    const [found] = await db
      .select({
        id: schema.tickets.id,
        orderId: schema.tickets.orderId,
        performanceId: schema.tickets.performanceId,
        code: schema.tickets.code,
        qrCodeValue: schema.tickets.qrCodeValue,
        holderName: schema.tickets.holderName,
        seatLabel: schema.tickets.seatLabel,
        status: schema.tickets.status,
        checkedInAt: schema.tickets.checkedInAt,
        checkedInBy: schema.tickets.checkedInBy,
      })
      .from(schema.tickets)
      .where(
        and(
          eq(schema.tickets.organizationId, org.id),
          or(
            eq(schema.tickets.code, parsed.normalizedCode),
            eq(schema.tickets.qrCodeValue, rawCode)
          )
        )
      )
      .limit(1);
    ticketRow = found ?? null;
  }

  let record: PatronTicketRecord | null = null;
  if (ticketRow) {
    const [order] = await db
      .select({
        buyerName: schema.ticketOrders.buyerName,
        buyerEmail: schema.ticketOrders.buyerEmail,
      })
      .from(schema.ticketOrders)
      .where(
        and(
          eq(schema.ticketOrders.organizationId, org.id),
          eq(schema.ticketOrders.id, ticketRow.orderId)
        )
      )
      .limit(1);

    record = {
      id: ticketRow.id,
      orderId: ticketRow.orderId,
      performanceId: ticketRow.performanceId,
      code: ticketRow.code,
      qrCodeValue: ticketRow.qrCodeValue,
      holderName: ticketRow.holderName || order?.buyerName || "Guest",
      buyerName: order?.buyerName || ticketRow.holderName || "Guest",
      buyerEmail: order?.buyerEmail || "",
      seatLabel: ticketRow.seatLabel ?? null,
      status: ticketRow.status,
      checkedInAt: ticketRow.checkedInAt ? ticketRow.checkedInAt.toISOString() : null,
      checkedInBy: ticketRow.checkedInBy ?? null,
    };
  }

  const evaluation = evaluateTicketScan(record, {
    expectedPerformanceId: input.performanceId ?? null,
    lookupCode: lookupLabel,
  });

  if (evaluation.outcome === "not_found") {
    return { outcome: "not_found", message: evaluation.message };
  }
  if (evaluation.outcome === "invalid_status") {
    return {
      outcome: "invalid_status",
      message: evaluation.message,
      ticket: evaluation.ticket,
    };
  }
  if (evaluation.outcome === "wrong_performance") {
    return {
      outcome: "wrong_performance",
      message: evaluation.message,
      ticket: evaluation.ticket,
    };
  }
  if (evaluation.outcome === "duplicate_scan") {
    const party = await buildPartyCountsForOrder(org.id, evaluation.ticket.orderId);
    return {
      outcome: "duplicate_scan",
      message: evaluation.message,
      ticket: evaluation.ticket,
      party,
    };
  }

  const now = new Date();
  const updatedRows = await db
    .update(schema.tickets)
    .set({
      status: "checked_in",
      checkedInAt: now,
      checkedInBy: input.staffEmail,
    })
    .where(
      and(
        eq(schema.tickets.id, evaluation.ticket.id),
        eq(schema.tickets.organizationId, org.id),
        inArray(schema.tickets.status, ["valid", "issued", "active"])
      )
    )
    .returning({
      id: schema.tickets.id,
      checkedInAt: schema.tickets.checkedInAt,
      checkedInBy: schema.tickets.checkedInBy,
    });

  if (updatedRows.length === 0) {
    // Concurrent scan beat us to it
    const party = await buildPartyCountsForOrder(org.id, evaluation.ticket.orderId);
    return {
      outcome: "duplicate_scan",
      message: `Duplicate scan: ${evaluation.ticket.holderName} (${evaluation.ticket.code}) was just checked in.`,
      ticket: {
        ...evaluation.ticket,
        status: "checked_in",
      },
      party,
    };
  }

  const admittedTicket: PatronTicketRecord = {
    ...evaluation.ticket,
    status: "checked_in",
    checkedInAt: now.toISOString(),
    checkedInBy: input.staffEmail,
  };
  const party = await buildPartyCountsForOrder(org.id, admittedTicket.orderId);

  return {
    outcome: "admitted",
    message: `Admitted ${admittedTicket.holderName} (${admittedTicket.code})`,
    ticket: admittedTicket,
    party,
  };
}

export async function undoPatronTicketCheckInPg(
  tenantSlug: string,
  input: { productionId: number; ticketId: number }
): Promise<{ success: boolean; ticketId?: number; error?: string }> {
  const org = await getOrgBySlug(tenantSlug);
  if (!org) return { success: false, error: "Organization not found." };

  const prod = await resolveProduction(org.id, input.productionId);
  if (!prod) return { success: false, error: "Production not found." };

  const db = getDb();
  const updated = await db
    .update(schema.tickets)
    .set({
      status: "valid",
      checkedInAt: null,
      checkedInBy: null,
    })
    .where(
      and(
        eq(schema.tickets.organizationId, org.id),
        eq(schema.tickets.productionId, prod.id),
        eq(schema.tickets.id, input.ticketId),
        eq(schema.tickets.status, "checked_in")
      )
    )
    .returning({ id: schema.tickets.id });

  if (updated.length === 0) {
    return { success: false, error: "Checked-in ticket not found." };
  }

  return { success: true, ticketId: updated[0].id };
}

export async function saveFohLobbyConfigPg(
  tenantSlug: string,
  productionId: number,
  config: FohLobbyConfig
): Promise<FohLobbyConfig> {
  const org = await getOrgBySlug(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const prod = await resolveProduction(org.id, productionId);
  if (!prod) throw new Error("Production not found");

  const clean = normalizeFohLobbyConfig({
    ...config,
    updatedAt: new Date().toISOString(),
  });

  const currentSettings = (org.settings as Record<string, unknown> | null) ?? {};
  const existingByShow =
    typeof currentSettings.fohLobbyByShow === "object" &&
    currentSettings.fohLobbyByShow !== null &&
    !Array.isArray(currentSettings.fohLobbyByShow)
      ? ({ ...(currentSettings.fohLobbyByShow as Record<string, FohLobbyConfig>) })
      : {};

  existingByShow[String(productionId)] = clean;
  existingByShow[String(prod.id)] = clean;
  if (prod.baserowId !== null) {
    existingByShow[String(prod.baserowId)] = clean;
  }

  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        fohLobbyByShow: existingByShow,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return clean;
}
