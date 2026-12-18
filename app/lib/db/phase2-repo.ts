// app/lib/db/phase2-repo.ts
// Phase 2 PostgreSQL repository:
// - Walk-up Door Ticket Sales (Cash / Card Terminal / Comp)
// - Order Cancellation/Refund + Ticket Capacity Restoration
// - Promo / Comp Codes CRUD & Validation
// - Cast Track ("All" | "Cast A" | "Cast B" | "Understudy") Updates
// - Family Self-Service Conflict Submission

import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg } from "./core-repo";
import { resolveOrgRowByPkThenBaserowId } from "./id-resolution";
import { buildTicketQrPayload, generateTicketCode } from "../ticketing-helpers";
import { formatSeatLabel } from "../seat-picker-helpers";
import {
  applyPromoCodeDiscount,
  normalizeCastTrack,
  normalizePromoCode,
  type PromoDiscountType,
} from "../phase2-helpers";
import {
  activeTicketStatusSql,
  redeemPromoUses,
  SEAT_CONFLICT_MESSAGE,
  SeatConflictError,
  ticketingConflictFromError,
} from "../ticketing-integrity";
import { orgTimezoneFromSettings } from "../performance-date";
import {
  evaluateConflictEditability,
  type FamilyConflictRecord,
  type FamilyRehearsalItem,
} from "../parent-hub-helpers";
import { notifyConflictStatus } from "@/app/lib/apns-dispatch";

async function resolveProduction(orgId: number, externalId: number) {
  return resolveOrgRowByPkThenBaserowId(getDb(), schema.productions, orgId, externalId);
}

async function resolvePerformance(orgId: number, externalId: number) {
  return resolveOrgRowByPkThenBaserowId(getDb(), schema.performances, orgId, externalId);
}

export async function sellDoorTicketsPg(
  tenantSlug: string,
  performanceId: number,
  input: {
    buyerName: string;
    buyerEmail?: string;
    quantity: number;
    paymentMethod: "cash" | "comp" | "card_terminal";
    seatIds?: number[];
    promoCodeId?: number | null;
    promoUses?: number;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const perf = await resolvePerformance(org.id, performanceId);
  if (!perf || !perf.productionId) {
    return { success: false as const, error: "Performance not found." };
  }

  const qty = Math.max(1, Math.min(25, Math.floor(Number(input.quantity) || 1)));
  const remaining = Math.max(0, (perf.totalInventory ?? 0) - (perf.ticketsSold ?? 0));
  if (perf.totalInventory && perf.totalInventory > 0 && qty > remaining) {
    return {
      success: false as const,
      error: `Only ${remaining} seat(s) remaining for this performance.`,
    };
  }

  const buyerName = (input.buyerName || "Walk-Up Guest").trim();
  const buyerEmail = (input.buyerEmail || "walkup@boxoffice.local").trim().toLowerCase();
  const unitCents =
    input.paymentMethod === "comp" ? 0 : Math.round((perf.ticketPrice ?? 15) * 100);
  const totalCents = unitCents * qty;

  const db = getDb();
  const seatIds = (input.seatIds || []).filter((id) => Number.isInteger(id) && id > 0);
  if (new Set(seatIds).size !== seatIds.length) {
    return {
      success: false as const,
      conflict: "seat" as const,
      error: SEAT_CONFLICT_MESSAGE,
    };
  }

  let createdTickets: { id: number; code: string }[] = [];
  let orderId = 0;
  try {
    const sold = await db.transaction(async (tx) => {
      const seatById = new Map<number, { id: number; label: string }>();
      if (seatIds.length > 0) {
        const conflicts = await tx
          .select({ seatId: schema.tickets.seatId })
          .from(schema.tickets)
          .where(
            and(
              eq(schema.tickets.organizationId, org.id),
              eq(schema.tickets.performanceId, perf.id),
              inArray(schema.tickets.seatId, seatIds),
              activeTicketStatusSql(sql`${schema.tickets.status}`)
            )
          );
        if (conflicts.length > 0) throw new SeatConflictError();

        const seatRows = await tx
          .select()
          .from(schema.seats)
          .where(
            and(eq(schema.seats.organizationId, org.id), inArray(schema.seats.id, seatIds))
          );
        for (const seat of seatRows) {
          seatById.set(seat.id, { id: seat.id, label: formatSeatLabel(seat) });
        }
      }

      const promoUses = Math.max(0, Math.floor(input.promoUses || 0));
      if (promoUses > 0 && input.promoCodeId) {
        await redeemPromoUses(tx, {
          organizationId: org.id,
          promoCodeId: input.promoCodeId,
          uses: promoUses,
        });
      }

      const [order] = await tx
        .insert(schema.ticketOrders)
        .values({
          organizationId: org.id,
          productionId: perf.productionId!,
          performanceId: perf.id,
          buyerName,
          buyerEmail,
          quantity: qty,
          unitPriceCents: unitCents,
          totalCents,
          promoCodeId: input.promoCodeId && input.promoCodeId > 0 ? input.promoCodeId : null,
          seatIds,
          status: input.paymentMethod === "comp" ? "comp" : "paid",
          stripeSessionId: `door_${input.paymentMethod}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        })
        .returning();

      const ticketRows = Array.from({ length: qty }, (_, idx) => {
        const code = generateTicketCode();
        const seatInfo = seatIds[idx] ? seatById.get(seatIds[idx]) : undefined;
        return {
          organizationId: org.id,
          productionId: perf.productionId!,
          orderId: order.id,
          performanceId: perf.id,
          code,
          qrCodeValue: buildTicketQrPayload(org.slug, code),
          seatId: seatInfo?.id ?? null,
          seatLabel: seatInfo?.label ?? null,
          holderName: seatInfo ? `${buyerName} • ${seatInfo.label}` : buyerName,
          status: "valid" as const,
        };
      });
      const inserted = await tx.insert(schema.tickets).values(ticketRows).returning({
        id: schema.tickets.id,
        code: schema.tickets.code,
      });

      await tx
        .update(schema.performances)
        .set({
          ticketsSold: sql`coalesce(${schema.performances.ticketsSold}, 0) + ${qty}`,
          updatedAt: new Date(),
        })
        .where(eq(schema.performances.id, perf.id));

      return { orderId: order.id, tickets: inserted };
    });
    orderId = sold.orderId;
    createdTickets = sold.tickets;
  } catch (error) {
    const conflict = ticketingConflictFromError(error);
    if (conflict) {
      return { success: false as const, conflict: conflict.conflict, error: conflict.error };
    }
    throw error;
  }

  return {
    success: true as const,
    orderId,
    totalCents,
    performanceLabel: perf.label || "Performance",
    performanceDate: perf.performanceDate || "",
    orgTimezone: orgTimezoneFromSettings(org.settings),
    orgName: org.name,
    tickets: createdTickets.map((t) => ({ id: t.id, code: t.code })),
  };
}

export async function cancelTicketOrderPg(tenantSlug: string, orderId: number) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [order] = await db
    .select()
    .from(schema.ticketOrders)
    .where(
      and(eq(schema.ticketOrders.organizationId, org.id), eq(schema.ticketOrders.id, orderId))
    )
    .limit(1);

  if (!order) return { success: false as const, error: "Order not found." };
  if (order.status === "refunded" || order.status === "canceled") {
    return { success: false as const, error: "Order is already canceled/refunded." };
  }

  await db
    .update(schema.ticketOrders)
    .set({ status: "refunded", updatedAt: new Date() })
    .where(eq(schema.ticketOrders.id, order.id));

  await db
    .update(schema.tickets)
    .set({ status: "void" })
    .where(
      and(eq(schema.tickets.organizationId, org.id), eq(schema.tickets.orderId, order.id))
    );

  await db
    .update(schema.performances)
    .set({
      ticketsSold: sql`greatest(0, coalesce(${schema.performances.ticketsSold}, 0) - ${order.quantity})`,
      updatedAt: new Date(),
    })
    .where(eq(schema.performances.id, order.performanceId));

  return { success: true as const, restoredSeats: order.quantity };
}

export async function getOrderForResendPg(tenantSlug: string, orderId: number) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const [order] = await db
    .select()
    .from(schema.ticketOrders)
    .where(
      and(eq(schema.ticketOrders.organizationId, org.id), eq(schema.ticketOrders.id, orderId))
    )
    .limit(1);
  if (!order) return null;

  const [perf, prod, ticketRows] = await Promise.all([
    db
      .select()
      .from(schema.performances)
      .where(eq(schema.performances.id, order.performanceId))
      .limit(1),
    db
      .select()
      .from(schema.productions)
      .where(eq(schema.productions.id, order.productionId))
      .limit(1),
    db
      .select()
      .from(schema.tickets)
      .where(
        and(eq(schema.tickets.organizationId, org.id), eq(schema.tickets.orderId, order.id))
      ),
  ]);

  return {
    orgName: org.name,
    buyerName: order.buyerName,
    buyerEmail: order.buyerEmail,
    productionTitle: prod[0]?.title || "Production",
    performanceLabel: perf[0]?.label || "Performance",
    performanceDate: perf[0]?.performanceDate || "",
    orgTimezone: orgTimezoneFromSettings(org.settings),
    codes: ticketRows.filter((t) => t.status !== "void").map((t) => t.code),
  };
}

export async function listPromoCodesPg(tenantSlug: string, productionId?: number) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const db = getDb();
  let internalProdId: number | null = null;
  if (productionId) {
    const prod = await resolveProduction(org.id, productionId);
    internalProdId = prod?.id ?? null;
  }

  const rows = await db
    .select()
    .from(schema.promoCodes)
    .where(
      internalProdId
        ? and(
            eq(schema.promoCodes.organizationId, org.id),
            or(
              eq(schema.promoCodes.productionId, internalProdId),
              sql`${schema.promoCodes.productionId} is null`
            )
          )
        : eq(schema.promoCodes.organizationId, org.id)
    )
    .orderBy(desc(schema.promoCodes.createdAt));

  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    discountType: r.discountType as PromoDiscountType,
    discountValue: r.discountValue,
    maxUses: r.maxUses,
    currentUses: r.currentUses,
    active: r.active,
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
  }));
}

export async function createPromoCodePg(
  tenantSlug: string,
  input: {
    productionId?: number | null;
    code: string;
    discountType: PromoDiscountType;
    discountValue: number;
    maxUses?: number | null;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const code = normalizePromoCode(input.code);
  if (code.length < 3) {
    return { success: false as const, error: "Promo code must be at least 3 characters." };
  }

  let internalProdId: number | null = null;
  if (input.productionId) {
    const prod = await resolveProduction(org.id, input.productionId);
    internalProdId = prod?.id ?? null;
  }

  const db = getDb();
  try {
    const [created] = await db
      .insert(schema.promoCodes)
      .values({
        organizationId: org.id,
        productionId: internalProdId,
        code,
        discountType: input.discountType,
        discountValue: input.discountType === "comp" ? 100 : Math.max(0, Number(input.discountValue || 0)),
        maxUses: input.maxUses && input.maxUses > 0 ? Math.floor(input.maxUses) : null,
        active: true,
      })
      .returning();

    return {
      success: true as const,
      promo: {
        id: created.id,
        code: created.code,
        discountType: created.discountType as PromoDiscountType,
        discountValue: created.discountValue,
        maxUses: created.maxUses,
        currentUses: created.currentUses,
        active: created.active,
        expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
      },
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "";
    if (message.toLowerCase().includes("unique")) {
      return { success: false as const, error: `Promo code "${code}" already exists.` };
    }
    return { success: false as const, error: "Could not create promo code." };
  }
}

export async function togglePromoCodePg(tenantSlug: string, promoId: number, active: boolean) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  await db
    .update(schema.promoCodes)
    .set({ active })
    .where(and(eq(schema.promoCodes.organizationId, org.id), eq(schema.promoCodes.id, promoId)));
  return { success: true as const };
}

export async function validatePromoCodePg(
  tenantSlug: string,
  rawCode: string,
  unitPriceCents: number,
  quantity: number
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { ok: false as const, error: "Organization not found." };

  const code = normalizePromoCode(rawCode);
  if (!code) return { ok: false as const, error: "Enter a promo code." };

  const db = getDb();
  const [promo] = await db
    .select()
    .from(schema.promoCodes)
    .where(and(eq(schema.promoCodes.organizationId, org.id), eq(schema.promoCodes.code, code)))
    .limit(1);

  if (!promo) return { ok: false as const, error: `Promo code "${code}" not found.` };

  const calc = applyPromoCodeDiscount({
    unitPriceCents,
    quantity,
    promo: {
      code: promo.code,
      discountType: promo.discountType as PromoDiscountType,
      discountValue: promo.discountValue,
      active: promo.active,
      maxUses: promo.maxUses,
      currentUses: promo.currentUses,
      expiresAt: promo.expiresAt,
    },
  });

  if (!calc.ok) return calc;
  return {
    promoId: promo.id,
    code: promo.code,
    discountType: promo.discountType as PromoDiscountType,
    ...calc,
  };
}

export async function updateAssignmentCastTrackPg(
  tenantSlug: string,
  assignmentExternalId: number,
  castTrack: string
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const existing = await resolveOrgRowByPkThenBaserowId(
    db,
    schema.assignments,
    org.id,
    assignmentExternalId
  );

  if (!existing) return { success: false as const, error: "Assignment not found." };

  const normalized = normalizeCastTrack(castTrack);
  await db
    .update(schema.assignments)
    .set({ castTrack: normalized, updatedAt: new Date() })
    .where(eq(schema.assignments.id, existing.id));

  return { success: true as const, castTrack: normalized };
}

async function resolveHouseholdPeoplePg(orgId: number, userEmail: string) {
  const cleanEmail = (userEmail || "").trim().toLowerCase();
  if (!cleanEmail) return [];

  const db = getDb();
  const directRows = await db
    .select()
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, orgId),
        or(
          eq(schema.people.email, cleanEmail),
          eq(schema.people.secondaryEmail, cleanEmail),
          eq(schema.people.familyEmail, cleanEmail)
        )
      )
    );

  const byId = new Map<number, (typeof directRows)[number]>();
  for (const row of directRows) byId.set(row.id, row);

  const parentIds = directRows.map((r) => r.id);
  const familyIds = Array.from(
    new Set(directRows.map((r) => r.familyId).filter((fid): fid is number => typeof fid === "number"))
  );

  if (parentIds.length > 0 || familyIds.length > 0) {
    const linkConditions = [];
    if (parentIds.length > 0) {
      linkConditions.push(inArray(schema.people.parent1Id, parentIds));
      linkConditions.push(inArray(schema.people.parent2Id, parentIds));
      linkConditions.push(inArray(schema.people.parent3Id, parentIds));
    }
    if (familyIds.length > 0) {
      linkConditions.push(inArray(schema.people.familyId, familyIds));
    }

    const linkedRows = await db
      .select()
      .from(schema.people)
      .where(and(eq(schema.people.organizationId, orgId), or(...linkConditions)));

    for (const row of linkedRows) {
      if (!byId.has(row.id)) byId.set(row.id, row);
    }
  }

  return Array.from(byId.values());
}

export async function getFamilyHubRehearsalSchedulePg(
  tenantSlug: string,
  userEmail: string,
  productionExternalIds: number[]
): Promise<FamilyRehearsalItem[]> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const householdPeople = await resolveHouseholdPeoplePg(org.id, userEmail);
  if (householdPeople.length === 0) return [];

  const uniqueExtProdIds = Array.from(
    new Set(productionExternalIds.filter((id) => Number.isFinite(id) && id > 0))
  );
  if (uniqueExtProdIds.length === 0) return [];

  const db = getDb();
  const prods = await db
    .select({
      prod: schema.productions,
      venueName: schema.venues.name,
    })
    .from(schema.productions)
    .leftJoin(schema.venues, eq(schema.productions.venueId, schema.venues.id))
    .where(
      and(
        eq(schema.productions.organizationId, org.id),
        or(
          inArray(schema.productions.id, uniqueExtProdIds),
          inArray(schema.productions.baserowId, uniqueExtProdIds)
        )
      )
    );

  if (prods.length === 0) return [];

  const internalProdIds = prods.map((p) => p.prod.id);
  const internalPersonIds = householdPeople.map((p) => p.id);
  const personById = new Map(householdPeople.map((p) => [p.id, p]));
  const prodById = new Map(prods.map((p) => [p.prod.id, p]));

  const [castRows, eventRows, slotRows, sceneRows, sceneAssignRows] = await Promise.all([
    db
      .select({
        productionId: schema.assignments.productionId,
        personId: schema.assignments.personId,
        roleName: schema.blueprintRoles.roleName,
      })
      .from(schema.assignments)
      .leftJoin(schema.blueprintRoles, eq(schema.assignments.roleId, schema.blueprintRoles.id))
      .where(
        and(
          eq(schema.assignments.organizationId, org.id),
          inArray(schema.assignments.productionId, internalProdIds),
          inArray(schema.assignments.personId, internalPersonIds)
        )
      ),
    db
      .select()
      .from(schema.events)
      .where(
        and(
          eq(schema.events.organizationId, org.id),
          inArray(schema.events.productionId, internalProdIds)
        )
      )
      .orderBy(asc(schema.events.eventDate), asc(schema.events.startTime)),
    db
      .select()
      .from(schema.scheduleSlots)
      .where(
        and(
          eq(schema.scheduleSlots.organizationId, org.id),
          inArray(schema.scheduleSlots.productionId, internalProdIds)
        )
      ),
    db
      .select()
      .from(schema.scenes)
      .where(
        and(
          eq(schema.scenes.organizationId, org.id),
          inArray(schema.scenes.productionId, internalProdIds)
        )
      ),
    db
      .select({
        productionId: schema.sceneAssignments.productionId,
        sceneId: schema.sceneAssignments.sceneId,
        personId: schema.sceneAssignments.personId,
      })
      .from(schema.sceneAssignments)
      .where(
        and(
          eq(schema.sceneAssignments.organizationId, org.id),
          inArray(schema.sceneAssignments.productionId, internalProdIds),
          inArray(schema.sceneAssignments.personId, internalPersonIds)
        )
      ),
  ]);

  // Group cast students per production (respecting castPublishedAt)
  const castByProd = new Map<
    number,
    Map<number, { studentId: number; studentName: string; roles: string[] }>
  >();
  for (const row of castRows) {
    if (!row.productionId || !row.personId) continue;
    const prodEntry = prodById.get(row.productionId);
    if (!prodEntry) continue;
    const person = personById.get(row.personId);
    if (!person) continue;

    let prodCastMap = castByProd.get(row.productionId);
    if (!prodCastMap) {
      prodCastMap = new Map();
      castByProd.set(row.productionId, prodCastMap);
    }
    const existing = prodCastMap.get(row.personId) || {
      studentId: person.baserowId ?? person.id,
      studentName:
        person.fullName?.trim() || `${person.firstName || ""} ${person.lastName || ""}`.trim() || "Student",
      roles: [],
    };
    if (prodEntry.prod.castPublishedAt && row.roleName && !existing.roles.includes(row.roleName)) {
      existing.roles.push(row.roleName);
    }
    prodCastMap.set(row.personId, existing);
  }

  // Track which scenes each household student is called for in each production
  const scenesByProdPerson = new Map<string, Set<number>>();
  for (const sa of sceneAssignRows) {
    if (!sa.productionId || !sa.personId || !sa.sceneId) continue;
    const key = `${sa.productionId}:${sa.personId}`;
    let set = scenesByProdPerson.get(key);
    if (!set) {
      set = new Set();
      scenesByProdPerson.set(key, set);
    }
    set.add(sa.sceneId);
  }

  const sceneNameMap = new Map(sceneRows.map((s) => [s.id, s.sceneName]));
  const slotsByEvent = new Map<number, typeof slotRows>();
  for (const slot of slotRows) {
    if (!slot.eventId) continue;
    const list = slotsByEvent.get(slot.eventId) || [];
    list.push(slot);
    slotsByEvent.set(slot.eventId, list);
  }

  const items: FamilyRehearsalItem[] = [];
  for (const ev of eventRows) {
    if (!ev.productionId || !ev.eventDate) continue;
    const prodEntry = prodById.get(ev.productionId);
    const prodCastMap = castByProd.get(ev.productionId);
    if (!prodEntry || !prodCastMap || prodCastMap.size === 0) continue;

    const evSlots = slotsByEvent.get(ev.id) || [];
    const evType = (ev.eventType || "Rehearsal").trim();
    const isFullCastType =
      Boolean(ev.isRequired) ||
      /performance|tech|dress|full\s*run|full\s*cast|read\s*through|sitzprobe|orientation/i.test(
        evType
      );

    const calledStudents: FamilyRehearsalItem["calledStudents"] = [];
    const callGroupSet = new Set<string>();

    if (evSlots.length === 0 || isFullCastType) {
      for (const [, castInfo] of prodCastMap) {
        calledStudents.push({
          studentId: castInfo.studentId,
          studentName: castInfo.studentName,
          roleName: castInfo.roles.join(" / ") || "Cast",
        });
      }
      if (evSlots.length > 0) {
        for (const sl of evSlots) {
          const label = sl.sceneId ? sceneNameMap.get(sl.sceneId) : sl.name;
          if (label) callGroupSet.add(label);
        }
      }
      if (callGroupSet.size === 0) {
        callGroupSet.add(isFullCastType ? "Full Cast" : evType);
      }
    } else {
      for (const [internalPersonId, castInfo] of prodCastMap) {
        const studentScenes = scenesByProdPerson.get(`${ev.productionId}:${internalPersonId}`);
        // If student has scene assignments in this show, match against the event's scheduled scene slots;
        // if scene assignments aren't populated yet, include the student so they aren't hidden in an empty schedule.
        const matchingSlots =
          studentScenes && studentScenes.size > 0
            ? evSlots.filter((sl) => (sl.sceneId ? studentScenes.has(sl.sceneId) : true))
            : evSlots;

        if (matchingSlots.length > 0) {
          calledStudents.push({
            studentId: castInfo.studentId,
            studentName: castInfo.studentName,
            roleName: castInfo.roles.join(" / ") || "Cast",
          });
          for (const sl of matchingSlots) {
            const label = sl.sceneId ? sceneNameMap.get(sl.sceneId) : sl.name;
            if (label) callGroupSet.add(label);
          }
        }
      }
    }

    if (calledStudents.length === 0) continue;

    const location =
      prodEntry.venueName?.trim() ||
      prodEntry.prod.location?.trim() ||
      org.name;

    items.push({
      eventId: ev.baserowId ?? ev.id,
      productionId: prodEntry.prod.baserowId ?? prodEntry.prod.id,
      productionTitle: prodEntry.prod.title || `Production #${prodEntry.prod.id}`,
      eventDate: ev.eventDate,
      startTime: ev.startTime || "",
      endTime: ev.endTime || "",
      eventType: evType,
      isRequired: Boolean(ev.isRequired),
      conflictAllowed: ev.conflictAllowed !== false,
      location,
      notes: ev.notes || "",
      calledStudents,
      callGroups: Array.from(callGroupSet),
    });
  }

  return items;
}

export async function getFamilyConflictsPg(
  tenantSlug: string,
  userEmail: string,
  productionExternalIds: number[]
): Promise<FamilyConflictRecord[]> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const householdPeople = await resolveHouseholdPeoplePg(org.id, userEmail);
  if (householdPeople.length === 0) return [];

  const uniqueExtProdIds = Array.from(
    new Set(productionExternalIds.filter((id) => Number.isFinite(id) && id > 0))
  );
  const db = getDb();
  const internalPersonIds = householdPeople.map((p) => p.id);

  let internalProdIds: number[] = [];
  if (uniqueExtProdIds.length > 0) {
    const prods = await db
      .select({ id: schema.productions.id })
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.organizationId, org.id),
          or(
            inArray(schema.productions.id, uniqueExtProdIds),
            inArray(schema.productions.baserowId, uniqueExtProdIds)
          )
        )
      );
    internalProdIds = prods.map((p) => p.id);
  }

  const conditions = [
    eq(schema.conflicts.organizationId, org.id),
    inArray(schema.conflicts.personId, internalPersonIds),
  ];
  if (internalProdIds.length > 0) {
    conditions.push(inArray(schema.conflicts.productionId, internalProdIds));
  }

  const rows = await db
    .select({
      conflict: schema.conflicts,
      person: schema.people,
      event: schema.events,
      prod: schema.productions,
    })
    .from(schema.conflicts)
    .innerJoin(schema.people, eq(schema.conflicts.personId, schema.people.id))
    .leftJoin(schema.events, eq(schema.conflicts.eventId, schema.events.id))
    .leftJoin(schema.productions, eq(schema.conflicts.productionId, schema.productions.id))
    .where(and(...conditions))
    .orderBy(desc(schema.conflicts.createdAt));

  return rows.map(({ conflict, person, event, prod }) => ({
    id: conflict.id,
    productionId: prod ? prod.baserowId ?? prod.id : conflict.productionId ?? 0,
    productionTitle: prod?.title || "Active Production",
    studentId: person.baserowId ?? person.id,
    studentName:
      person.fullName?.trim() || `${person.firstName || ""} ${person.lastName || ""}`.trim() || "Student",
    eventId: event ? event.baserowId ?? event.id : null,
    eventDate: event?.eventDate || null,
    eventStartTime: event?.startTime || null,
    eventEndTime: event?.endTime || null,
    eventType: event?.eventType || null,
    conflictAllowed: event ? event.conflictAllowed !== false : true,
    isRequired: event ? Boolean(event.isRequired) : false,
    conflictType: conflict.conflictType || "Absent",
    notes: conflict.notes || "",
    submittedVia: conflict.submittedVia || "Family Hub",
    createdAtIso: conflict.createdAt?.toISOString?.() || new Date().toISOString(),
  }));
}

export async function submitFamilyConflictPg(
  tenantSlug: string,
  productionId: number,
  userEmail: string,
  input: {
    studentExternalId: number;
    eventExternalId?: number | null;
    conflictType: string;
    notes: string;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const prod = await resolveProduction(org.id, productionId);
  if (!prod) return { success: false as const, error: "Production not found." };

  const householdPeople = await resolveHouseholdPeoplePg(org.id, userEmail);
  const student = householdPeople.find(
    (p) => p.baserowId === input.studentExternalId || p.id === input.studentExternalId
  );

  if (!student) {
    return { success: false as const, error: "You can only log conflicts for your own students." };
  }

  const db = getDb();
  let linkedEvent: typeof schema.events.$inferSelect | null = null;
  if (input.eventExternalId) {
    linkedEvent = await resolveOrgRowByPkThenBaserowId(
      db,
      schema.events,
      org.id,
      input.eventExternalId
    );
    if (linkedEvent) {
      const editCheck = evaluateConflictEditability({
        eventDate: linkedEvent.eventDate,
        conflictAllowed: linkedEvent.conflictAllowed,
        isRequired: linkedEvent.isRequired,
      });
      if (!editCheck.editable) {
        return {
          success: false as const,
          error: editCheck.lockReason || "Conflicts are locked for this rehearsal date.",
        };
      }
    }
  }

  const [created] = await db
    .insert(schema.conflicts)
    .values({
      organizationId: org.id,
      productionId: prod.id,
      personId: student.id,
      eventId: linkedEvent?.id ?? null,
      conflictType: (input.conflictType || "Absent").trim(),
      notes: (input.notes || "").trim(),
      submittedVia: "Family Hub",
    })
    .returning();

  const record: FamilyConflictRecord = {
    id: created.id,
    productionId: prod.baserowId ?? prod.id,
    productionTitle: prod.title || "Active Production",
    studentId: student.baserowId ?? student.id,
    studentName:
      student.fullName?.trim() || `${student.firstName || ""} ${student.lastName || ""}`.trim() || "Student",
    eventId: linkedEvent ? linkedEvent.baserowId ?? linkedEvent.id : null,
    eventDate: linkedEvent?.eventDate || null,
    eventStartTime: linkedEvent?.startTime || null,
    eventEndTime: linkedEvent?.endTime || null,
    eventType: linkedEvent?.eventType || null,
    conflictAllowed: linkedEvent ? linkedEvent.conflictAllowed !== false : true,
    isRequired: linkedEvent ? Boolean(linkedEvent.isRequired) : false,
    conflictType: created.conflictType || "Absent",
    notes: created.notes || "",
    submittedVia: created.submittedVia || "Family Hub",
    createdAtIso: created.createdAt?.toISOString?.() || new Date().toISOString(),
  };

  try {
    await notifyConflictStatus({
      organizationId: org.id,
      householdPersonIds: householdPeople.map((person) => person.id),
      conflictId: created.id,
      productionInternalId: prod.id,
      reason: "submit",
      eventDate: linkedEvent?.eventDate ?? null,
      conflictAllowed: linkedEvent?.conflictAllowed ?? null,
      isRequired: linkedEvent?.isRequired ?? null,
    });
  } catch {
    // A push failure must not change a successful conflict write.
  }

  return { success: true as const, conflict: record };
}

export async function updateFamilyConflictPg(
  tenantSlug: string,
  userEmail: string,
  conflictId: number,
  input: {
    conflictType: string;
    notes: string;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const householdPeople = await resolveHouseholdPeoplePg(org.id, userEmail);
  const ownedIds = new Set(householdPeople.map((p) => p.id));
  if (ownedIds.size === 0) {
    return { success: false as const, error: "You can only edit your own household conflicts." };
  }

  const db = getDb();
  const [row] = await db
    .select({
      conflict: schema.conflicts,
      event: schema.events,
    })
    .from(schema.conflicts)
    .leftJoin(schema.events, eq(schema.conflicts.eventId, schema.events.id))
    .where(
      and(
        eq(schema.conflicts.organizationId, org.id),
        eq(schema.conflicts.id, conflictId)
      )
    )
    .limit(1);

  if (!row || !row.conflict.personId || !ownedIds.has(row.conflict.personId)) {
    return { success: false as const, error: "Conflict not found or access denied." };
  }

  const editCheck = evaluateConflictEditability({
    eventDate: row.event?.eventDate ?? null,
    conflictAllowed: row.event?.conflictAllowed ?? true,
    isRequired: row.event?.isRequired ?? false,
  });
  if (!editCheck.editable) {
    return {
      success: false as const,
      error: editCheck.lockReason || "This conflict is locked and cannot be edited.",
    };
  }

  const cleanType = (input.conflictType || "Absent").trim();
  const cleanNotes = (input.notes || "").trim();
  if (!cleanNotes) {
    return { success: false as const, error: "Please include the date and reason for the conflict." };
  }

  const previousType = (row.conflict.conflictType || "").trim();

  await db
    .update(schema.conflicts)
    .set({
      conflictType: cleanType,
      notes: cleanNotes,
    })
    .where(eq(schema.conflicts.id, row.conflict.id));

  if (previousType !== cleanType) {
    try {
      await notifyConflictStatus({
        organizationId: org.id,
        householdPersonIds: householdPeople.map((person) => person.id),
        conflictId: row.conflict.id,
        productionInternalId: row.conflict.productionId,
        reason: "type_change",
      });
    } catch {
      // A push failure must not change a successful conflict write.
    }
  }

  return {
    success: true as const,
    conflictType: cleanType,
    notes: cleanNotes,
  };
}

export async function withdrawFamilyConflictPg(
  tenantSlug: string,
  userEmail: string,
  conflictId: number
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const householdPeople = await resolveHouseholdPeoplePg(org.id, userEmail);
  const ownedIds = new Set(householdPeople.map((p) => p.id));
  if (ownedIds.size === 0) {
    return { success: false as const, error: "You can only withdraw your own household conflicts." };
  }

  const db = getDb();
  const [row] = await db
    .select({
      conflict: schema.conflicts,
      event: schema.events,
    })
    .from(schema.conflicts)
    .leftJoin(schema.events, eq(schema.conflicts.eventId, schema.events.id))
    .where(
      and(
        eq(schema.conflicts.organizationId, org.id),
        eq(schema.conflicts.id, conflictId)
      )
    )
    .limit(1);

  if (!row || !row.conflict.personId || !ownedIds.has(row.conflict.personId)) {
    return { success: false as const, error: "Conflict not found or access denied." };
  }

  const editCheck = evaluateConflictEditability({
    eventDate: row.event?.eventDate ?? null,
    conflictAllowed: row.event?.conflictAllowed ?? true,
    isRequired: row.event?.isRequired ?? false,
  });
  if (!editCheck.editable) {
    return {
      success: false as const,
      error: editCheck.lockReason || "This conflict is locked and cannot be withdrawn.",
    };
  }

  const productionInternalId = row.conflict.productionId;
  const householdPersonIds = householdPeople.map((person) => person.id);

  await db.delete(schema.conflicts).where(eq(schema.conflicts.id, conflictId));

  try {
    await notifyConflictStatus({
      organizationId: org.id,
      householdPersonIds,
      conflictId,
      productionInternalId,
      reason: "withdraw",
    });
  } catch {
    // A push failure must not change a successful conflict write.
  }

  return { success: true as const };
}
