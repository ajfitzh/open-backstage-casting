// app/lib/db/phase3-repo.ts
// Phase 3 PostgreSQL repository:
// - Public Academy Class Catalog & Enrollment / Waitlist
// - Venue Reserved Seating Map CRUD (seats table)
// - Printable Avery QR Label Inventory Queries

import { and, asc, desc, eq, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg } from "./core-repo";
import { resolveOrgRowByPkThenBaserowId } from "./id-resolution";
import { computeClassAvailability, type SeatDraft, type SeatStatus } from "../phase3-helpers";
import { dedupeIncomingSeats } from "../duplicate-hygiene";
import {
  isSeatIdentityConflict,
  SEAT_IDENTITY_CONFLICT_MESSAGE,
} from "../ticketing-integrity";
import { sanitizePersonEmail } from "@/app/lib/person-email";
import { splitPersonName } from "@/app/lib/text-hygiene";
import { resolveProductionCastSize } from "@/app/lib/cast-size";
import { getDistinctCastCountsByProductionPg } from "./cast-size-repo";
import type { QrLabelItem } from "../label-pdf";
import {
  computeMarketCentroid,
  evaluateVenueMarketProximity,
  normalizeZip5,
  type HouseholdZipCount,
  type MarketCentroidSummary,
  type VenueMarketProximity,
} from "../venue-market-distance";
import {
  inferRentalRateUnitAndCents,
  mapRentalRateInputToColumns,
  type RentalRateUnitType,
  type VenueLeaseMetadata,
} from "../venue-lease-helpers";
import { revalidateCacheTag, tenantConfigCacheTag } from "../cache-tags";

export async function listPublicClassesPg(tenantSlug: string) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const [classRows, enrollmentRows, peopleRows, spaceRows] = await Promise.all([
    db
      .select()
      .from(schema.classes)
      .where(eq(schema.classes.organizationId, org.id))
      .orderBy(asc(schema.classes.day), asc(schema.classes.className)),
    db
      .select()
      .from(schema.classEnrollments)
      .where(eq(schema.classEnrollments.organizationId, org.id)),
    db
      .select({ id: schema.people.id, fullName: schema.people.fullName })
      .from(schema.people)
      .where(eq(schema.people.organizationId, org.id)),
    db
      .select({ id: schema.spaces.id, roomName: schema.spaces.roomName, capacity: schema.spaces.capacity })
      .from(schema.spaces)
      .where(eq(schema.spaces.organizationId, org.id)),
  ]);

  const teacherMap = new Map(peopleRows.map((p) => [p.id, p.fullName]));
  const spaceMap = new Map(spaceRows.map((s) => [s.id, s]));

  const enrolledCountMap = new Map<number, number>();
  const waitlistCountMap = new Map<number, number>();
  for (const e of enrollmentRows) {
    if (e.status === "waitlisted") {
      waitlistCountMap.set(e.classId, (waitlistCountMap.get(e.classId) || 0) + 1);
    } else if (e.status !== "canceled") {
      enrolledCountMap.set(e.classId, (enrolledCountMap.get(e.classId) || 0) + 1);
    }
  }

  const activeClasses = classRows
    .filter((c) => !c.status || c.status.toLowerCase() === "active" || c.status.toLowerCase() === "open")
    .map((c) => {
      const space = c.spaceId ? spaceMap.get(c.spaceId) : null;
      const cap = c.capacity || space?.capacity || 20;
      const enrolledCount = enrolledCountMap.get(c.id) || 0;
      const waitlistedCount = waitlistCountMap.get(c.id) || 0;
      const availability = computeClassAvailability({
        capacity: cap,
        enrolledCount,
        waitlistEnabled: c.waitlistEnabled,
      });

      return {
        id: c.id,
        className: c.className,
        teacherName: c.teacherId ? teacherMap.get(c.teacherId) || "Faculty TBA" : "Faculty TBA",
        location: c.location || space?.roomName || "Location TBA",
        roomName: space?.roomName || c.location || "Studio TBA",
        day: c.day || "Schedule TBA",
        timeSlot: c.timeSlot || "",
        minAge: c.minAge,
        maxAge: c.maxAge,
        type: c.type || "Academy Class",
        description: c.description || "",
        objectives: c.objectives || "",
        tuitionCents: c.tuitionCents ?? 0,
        capacity: availability.capacity,
        enrolledCount: availability.enrolledCount,
        waitlistedCount,
        remaining: availability.remaining,
        isFull: availability.isFull,
        canWaitlist: availability.canWaitlist,
      };
    });

  return { org, classes: activeClasses };
}

export async function findOrCreateClassStudentPg(
  tenantSlug: string,
  input: { studentName: string; studentEmail: string; parentEmail?: string }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const cleanEmail = sanitizePersonEmail(input.studentEmail);
  if (!cleanEmail) return null;
  const names = splitPersonName(input.studentName);
  const firstName = names.firstName || input.studentName.trim();
  const lastName = names.lastName;
  const cleanName = names.fullName || firstName;

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.people)
    .where(and(eq(schema.people.organizationId, org.id), eq(schema.people.email, cleanEmail)))
    .limit(1);

  if (existing) return { org, person: existing };

  const [created] = await db
    .insert(schema.people)
    .values({
      organizationId: org.id,
      firstName,
      lastName,
      fullName: cleanName,
      email: cleanEmail,
      familyEmail: sanitizePersonEmail(input.parentEmail) || cleanEmail,
      roles: ["Student"],
    })
    .returning();

  return { org, person: created };
}

function isUniqueViolation(error: unknown): boolean {
  const seen = new Set<unknown>();
  let current: unknown = error;
  while (current && typeof current === "object" && !seen.has(current)) {
    seen.add(current);
    if ("code" in current && (current as { code?: string }).code === "23505") return true;
    current = "cause" in current ? (current as { cause?: unknown }).cause : undefined;
  }
  return false;
}

export async function enrollStudentInClassPg(
  tenantSlug: string,
  input: {
    classId: number;
    studentId: number;
    status: "enrolled" | "waitlisted";
    paidCents?: number;
    stripeSessionId?: string | null;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [cls] = await db
    .select()
    .from(schema.classes)
    .where(and(eq(schema.classes.organizationId, org.id), eq(schema.classes.id, input.classId)))
    .limit(1);

  if (!cls) return { success: false as const, error: "Class not found." };

  const [existing] = await db
    .select()
    .from(schema.classEnrollments)
    .where(
      and(
        eq(schema.classEnrollments.organizationId, org.id),
        eq(schema.classEnrollments.classId, cls.id),
        eq(schema.classEnrollments.studentId, input.studentId)
      )
    )
    .limit(1);

  if (existing) {
    await db
      .update(schema.classEnrollments)
      .set({
        status: input.status,
        paidCents: input.paidCents ?? existing.paidCents,
        stripeSessionId: input.stripeSessionId ?? existing.stripeSessionId,
      })
      .where(eq(schema.classEnrollments.id, existing.id));
    return { success: true as const, enrollmentId: existing.id, status: input.status };
  }

  try {
    const [created] = await db
      .insert(schema.classEnrollments)
      .values({
        organizationId: org.id,
        classId: cls.id,
        studentId: input.studentId,
        status: input.status,
        paidCents: input.paidCents ?? 0,
        stripeSessionId: input.stripeSessionId ?? null,
      })
      .returning();

    return { success: true as const, enrollmentId: created.id, status: input.status };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    const [winner] = await db
      .select()
      .from(schema.classEnrollments)
      .where(
        and(
          eq(schema.classEnrollments.organizationId, org.id),
          eq(schema.classEnrollments.classId, cls.id),
          eq(schema.classEnrollments.studentId, input.studentId)
        )
      )
      .limit(1);
    if (!winner) throw error;
    return {
      success: true as const,
      enrollmentId: winner.id,
      status: winner.status === "waitlisted" ? "waitlisted" as const : "enrolled" as const,
    };
  }
}

export async function listVenueSeatsPg(tenantSlug: string) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { venues: [], seatsByVenue: {} as Record<number, SeatDraft[]> };

  const db = getDb();
  let venueRows = await db
    .select()
    .from(schema.venues)
    .where(eq(schema.venues.organizationId, org.id))
    .orderBy(asc(schema.venues.name));

  if (venueRows.length === 0) {
    const [defaultVenue] = await db
      .insert(schema.venues)
      .values({
        organizationId: org.id,
        name: "Main Stage Theater",
        seatingCapacity: 120,
        type: "Performance Venue",
      })
      .returning();
    venueRows = [defaultVenue];
  }

  const seatRows = await db
    .select()
    .from(schema.seats)
    .where(eq(schema.seats.organizationId, org.id))
    .orderBy(asc(schema.seats.gridY), asc(schema.seats.gridX), asc(schema.seats.seatNumber));

  const seatsByVenue: Record<number, SeatDraft[]> = {};
  for (const v of venueRows) seatsByVenue[v.id] = [];

  for (const s of seatRows) {
    if (!s.venueId) continue;
    if (!seatsByVenue[s.venueId]) seatsByVenue[s.venueId] = [];
    seatsByVenue[s.venueId].push({
      id: s.id,
      section: s.section || "Orchestra",
      rowLabel: s.rowLabel || "A",
      seatNumber: s.seatNumber || 1,
      status: (s.status as SeatStatus) || "available",
      gridX: s.gridX ?? 0,
      gridY: s.gridY ?? 0,
    });
  }

  return {
    venues: venueRows.map((v) => ({
      id: v.id,
      name: v.name,
      seatingCapacity: v.seatingCapacity ?? 0,
    })),
    seatsByVenue,
  };
}

export interface VenueExplorerSeat {
  id: number;
  section: string;
  rowLabel: string;
  seatNumber: number;
  status: string;
  gridX: number;
  gridY: number;
}

export type ShowHealthGrade = "Strong" | "Healthy" | "Soft" | "Upcoming" | "No Data";

export interface VenueHistoricalShow {
  id: number;
  title: string;
  seasonName: string | null;
  sessionLabel: string | null;
  status: string | null;
  type: string | null;
  openingNight: string | null;
  closingNight: string | null;
  performanceCount: number;
  ticketsSold: number;
  totalInventory: number;
  occupancyRate: number | null;
  avgTicketsPerShow: number | null;
  ticketPriceStandard: number | null;
  estimatedGross: number | null;
  castSize: number | null;
  healthStatus: ShowHealthGrade;
}

export interface VenueExplorerSpace {
  id: number;
  venueId: number;
  name: string;
  capacity: number | null;
  notes: string | null;
  squareFootage: number | null;
}

export interface VenueExplorerRentalRate {
  id: number;
  venueId: number;
  name: string;
  unitType: RentalRateUnitType;
  rateCents: number;
  hourlyRate: number | null;
  flatRate: number | null;
  weekendRate: number | null;
}

export interface VenueExplorerItem {
  id: number;
  name: string;
  address: string | null;
  type: string | null;
  seatingCapacity: number;
  seatCount: number;
  sections: { name: string; count: number }[];
  seats: VenueExplorerSeat[];
  spaces: VenueExplorerSpace[];
  rentalRates: VenueExplorerRentalRate[];
  showCount: number;
  recentShows: VenueHistoricalShow[];
  totalTicketsSold: number;
  performanceCount: number;
  marketProximity: VenueMarketProximity;
}

export interface VenueExplorerBundle {
  venues: VenueExplorerItem[];
  marketSummary: MarketCentroidSummary;
  householdZipCounts: HouseholdZipCount[];
}

export async function getVenueExplorerBundlePg(
  tenantSlug: string
): Promise<VenueExplorerBundle> {
  const emptyCentroid = computeMarketCentroid([]);
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    return { venues: [], marketSummary: emptyCentroid, householdZipCounts: [] };
  }

  const db = getDb();
  const [
    venueRows,
    seatRows,
    spaceRows,
    rentalRateRows,
    prodRows,
    seasonRows,
    perfRows,
    orderRows,
    peopleZipRows,
    castCounts,
  ] = await Promise.all([
    db
      .select()
      .from(schema.venues)
      .where(eq(schema.venues.organizationId, org.id))
      .orderBy(asc(schema.venues.name)),
    db
      .select({
        id: schema.seats.id,
        venueId: schema.seats.venueId,
        section: schema.seats.section,
        rowLabel: schema.seats.rowLabel,
        seatNumber: schema.seats.seatNumber,
        status: schema.seats.status,
        gridX: schema.seats.gridX,
        gridY: schema.seats.gridY,
      })
      .from(schema.seats)
      .where(eq(schema.seats.organizationId, org.id))
      .orderBy(asc(schema.seats.gridY), asc(schema.seats.gridX), asc(schema.seats.seatNumber)),
    db
      .select({
        id: schema.spaces.id,
        venueId: schema.spaces.venueId,
        roomName: schema.spaces.roomName,
        capacity: schema.spaces.capacity,
        floorType: schema.spaces.floorType,
        squareFootage: schema.spaces.squareFootage,
      })
      .from(schema.spaces)
      .where(eq(schema.spaces.organizationId, org.id))
      .orderBy(asc(schema.spaces.roomName), asc(schema.spaces.id)),
    db
      .select({
        id: schema.rentalRates.id,
        venueId: schema.rentalRates.venueId,
        name: schema.rentalRates.name,
        flatRate: schema.rentalRates.flatRate,
        hourlyRate: schema.rentalRates.hourlyRate,
        weekendRate: schema.rentalRates.weekendRate,
      })
      .from(schema.rentalRates)
      .where(eq(schema.rentalRates.organizationId, org.id))
      .orderBy(asc(schema.rentalRates.name), asc(schema.rentalRates.id)),
    db
      .select({
        id: schema.productions.id,
        venueId: schema.productions.venueId,
        seasonId: schema.productions.seasonId,
        title: schema.productions.title,
        sessionLabel: schema.productions.sessionLabel,
        status: schema.productions.status,
        type: schema.productions.type,
        openingNight: schema.productions.openingNight,
        closingNight: schema.productions.closingNight,
        ticketPriceStandard: schema.productions.ticketPriceStandard,
        historicalCastSize: schema.productions.historicalCastSize,
      })
      .from(schema.productions)
      .where(eq(schema.productions.organizationId, org.id))
      .orderBy(desc(schema.productions.openingNight), desc(schema.productions.id)),
    db
      .select({
        id: schema.seasons.id,
        name: schema.seasons.name,
      })
      .from(schema.seasons)
      .where(eq(schema.seasons.organizationId, org.id)),
    db
      .select({
        productionId: schema.performances.productionId,
        ticketsSold: schema.performances.ticketsSold,
        totalInventory: schema.performances.totalInventory,
        ticketPrice: schema.performances.ticketPrice,
      })
      .from(schema.performances)
      .where(eq(schema.performances.organizationId, org.id)),
    db
      .select({
        productionId: schema.ticketOrders.productionId,
        quantity: schema.ticketOrders.quantity,
        totalCents: schema.ticketOrders.totalCents,
        status: schema.ticketOrders.status,
      })
      .from(schema.ticketOrders)
      .where(eq(schema.ticketOrders.organizationId, org.id)),
    db
      .select({
        id: schema.people.id,
        familyId: schema.people.familyId,
        familyEmail: schema.people.familyEmail,
        zipcode: schema.people.zipcode,
      })
      .from(schema.people)
      .where(eq(schema.people.organizationId, org.id)),
    getDistinctCastCountsByProductionPg(org.id),
  ]);

  // Deduplicate households by familyId -> familyEmail -> person id
  const householdZipByKey = new Map<string, string>();
  for (const p of peopleZipRows) {
    const zip5 = normalizeZip5(p.zipcode);
    if (!zip5) continue;
    const key = p.familyId
      ? `fam:${p.familyId}`
      : p.familyEmail?.trim()
        ? `email:${p.familyEmail.trim().toLowerCase()}`
        : `person:${p.id}`;
    if (!householdZipByKey.has(key)) {
      householdZipByKey.set(key, zip5);
    }
  }
  const zipCountMap = new Map<string, number>();
  for (const zip5 of householdZipByKey.values()) {
    zipCountMap.set(zip5, (zipCountMap.get(zip5) || 0) + 1);
  }
  const householdZipCounts: HouseholdZipCount[] = Array.from(zipCountMap.entries())
    .map(([zip, count]) => ({ zip, count }))
    .sort((a, b) => b.count - a.count);

  const marketSummary = computeMarketCentroid(householdZipCounts);

  const seasonNameById = new Map(seasonRows.map((s) => [s.id, s.name]));

  const seatsByVenue = new Map<number, VenueExplorerSeat[]>();
  for (const s of seatRows) {
    if (!s.venueId) continue;
    const list = seatsByVenue.get(s.venueId) || [];
    list.push({
      id: s.id,
      section: s.section || "Orchestra",
      rowLabel: s.rowLabel || "A",
      seatNumber: s.seatNumber || 1,
      status: (s.status || "available").toLowerCase(),
      gridX: s.gridX ?? 0,
      gridY: s.gridY ?? 0,
    });
    seatsByVenue.set(s.venueId, list);
  }

  const spacesByVenue = new Map<number, VenueExplorerSpace[]>();
  for (const sp of spaceRows) {
    if (!sp.venueId) continue;
    const list = spacesByVenue.get(sp.venueId) || [];
    list.push({
      id: sp.id,
      venueId: sp.venueId,
      name: sp.roomName,
      capacity: sp.capacity ?? null,
      notes: sp.floorType || null,
      squareFootage: sp.squareFootage ?? null,
    });
    spacesByVenue.set(sp.venueId, list);
  }

  const rentalRatesByVenue = new Map<number, VenueExplorerRentalRate[]>();
  for (const rr of rentalRateRows) {
    if (!rr.venueId) continue;
    const list = rentalRatesByVenue.get(rr.venueId) || [];
    const { unitType, rateCents } = inferRentalRateUnitAndCents({
      name: rr.name,
      hourlyRate: rr.hourlyRate ?? null,
      flatRate: rr.flatRate ?? null,
      weekendRate: rr.weekendRate ?? null,
    });
    list.push({
      id: rr.id,
      venueId: rr.venueId,
      name: rr.name,
      unitType,
      rateCents,
      hourlyRate: rr.hourlyRate ?? null,
      flatRate: rr.flatRate ?? null,
      weekendRate: rr.weekendRate ?? null,
    });
    rentalRatesByVenue.set(rr.venueId, list);
  }

  const perfStatsByProd = new Map<
    number,
    { sold: number; inventory: number; count: number; avgPriceSum: number; priceCount: number }
  >();
  for (const pf of perfRows) {
    if (!pf.productionId) continue;
    const cur = perfStatsByProd.get(pf.productionId) || {
      sold: 0,
      inventory: 0,
      count: 0,
      avgPriceSum: 0,
      priceCount: 0,
    };
    cur.sold += Number(pf.ticketsSold || 0);
    cur.inventory += Number(pf.totalInventory || 0);
    cur.count += 1;
    if (pf.ticketPrice && pf.ticketPrice > 0) {
      cur.avgPriceSum += Number(pf.ticketPrice);
      cur.priceCount += 1;
    }
    perfStatsByProd.set(pf.productionId, cur);
  }

  const orderStatsByProd = new Map<number, { qty: number; revenueCents: number }>();
  for (const ord of orderRows) {
    if ((ord.status || "").toLowerCase() !== "paid") continue;
    const cur = orderStatsByProd.get(ord.productionId) || { qty: 0, revenueCents: 0 };
    cur.qty += Number(ord.quantity || 0);
    cur.revenueCents += Number(ord.totalCents || 0);
    orderStatsByProd.set(ord.productionId, cur);
  }

  const prodsByVenue = new Map<number, typeof prodRows>();
  for (const p of prodRows) {
    if (!p.venueId) continue;
    const list = prodsByVenue.get(p.venueId) || [];
    list.push(p);
    prodsByVenue.set(p.venueId, list);
  }

  const venues: VenueExplorerItem[] = venueRows.map((v) => {
    const seats = seatsByVenue.get(v.id) || [];
    const secMap = new Map<string, number>();
    for (const s of seats) {
      secMap.set(s.section, (secMap.get(s.section) || 0) + 1);
    }
    const sections = Array.from(secMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));

    const effectiveVenueCap = seats.length || v.seatingCapacity || 0;
    const vProds = prodsByVenue.get(v.id) || [];
    let totalTicketsSold = 0;
    let performanceCount = 0;

    const recentShows: VenueHistoricalShow[] = vProds.slice(0, 25).map((p) => {
      const pf = perfStatsByProd.get(p.id);
      const ord = orderStatsByProd.get(p.id);
      const pCount = pf?.count ?? 0;
      const ticketsSold = Math.max(pf?.sold ?? 0, ord?.qty ?? 0);
      const totalInventory =
        (pf?.inventory ?? 0) > 0
          ? pf!.inventory
          : pCount > 0 && effectiveVenueCap > 0
            ? pCount * effectiveVenueCap
            : 0;

      totalTicketsSold += ticketsSold;
      performanceCount += pCount;

      const occupancyRate =
        totalInventory > 0 && ticketsSold > 0
          ? Math.round((ticketsSold / totalInventory) * 100)
          : null;
      const avgTicketsPerShow =
        pCount > 0 && ticketsSold > 0 ? Math.round(ticketsSold / pCount) : null;

      const unitPrice =
        p.ticketPriceStandard && p.ticketPriceStandard > 0
          ? p.ticketPriceStandard
          : pf && pf.priceCount > 0
            ? Math.round((pf.avgPriceSum / pf.priceCount) * 100) / 100
            : null;

      const estimatedGross =
        ord && ord.revenueCents > 0 && ord.qty >= ticketsSold
          ? Math.round(ord.revenueCents / 100)
          : ticketsSold > 0
            ? Math.round(ticketsSold * (unitPrice || 15))
            : null;

      const statusLower = (p.status || "").toLowerCase();
      let healthStatus: ShowHealthGrade = "No Data";
      if (statusLower === "upcoming" || statusLower === "planning") {
        healthStatus = "Upcoming";
      } else if (occupancyRate !== null) {
        if (occupancyRate >= 72) healthStatus = "Strong";
        else if (occupancyRate >= 50) healthStatus = "Healthy";
        else healthStatus = "Soft";
      } else if (ticketsSold > 0) {
        healthStatus = ticketsSold >= 1500 ? "Strong" : "Healthy";
      }

      return {
        id: p.id,
        title: p.title,
        seasonName: p.seasonId ? seasonNameById.get(p.seasonId) || null : null,
        sessionLabel: p.sessionLabel || null,
        status: p.status || null,
        type: p.type || null,
        openingNight: p.openingNight || null,
        closingNight: p.closingNight || null,
        performanceCount: pCount,
        ticketsSold,
        totalInventory,
        occupancyRate,
        avgTicketsPerShow,
        ticketPriceStandard: unitPrice,
        estimatedGross,
        castSize: resolveProductionCastSize(castCounts.get(p.id) ?? 0, p.historicalCastSize),
        healthStatus,
      };
    });

    const marketProximity = evaluateVenueMarketProximity(
      { name: v.name, address: v.address },
      householdZipCounts,
      marketSummary
    );

    return {
      id: v.id,
      name: v.name,
      address: v.address || null,
      type: v.type || null,
      seatingCapacity: v.seatingCapacity ?? seats.length ?? 0,
      seatCount: seats.length,
      sections,
      seats,
      spaces: spacesByVenue.get(v.id) || [],
      rentalRates: rentalRatesByVenue.get(v.id) || [],
      showCount: vProds.length,
      recentShows,
      totalTicketsSold,
      performanceCount,
      marketProximity,
    };
  });

  return { venues, marketSummary, householdZipCounts };
}

export async function getVenueExplorerDataPg(tenantSlug: string): Promise<VenueExplorerItem[]> {
  const bundle = await getVenueExplorerBundlePg(tenantSlug);
  return bundle.venues;
}

export async function saveVenueSeatsPg(
  tenantSlug: string,
  venueId: number,
  seats: SeatDraft[]
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [venue] = await db
    .select()
    .from(schema.venues)
    .where(and(eq(schema.venues.organizationId, org.id), eq(schema.venues.id, venueId)))
    .limit(1);

  if (!venue) return { success: false as const, error: "Venue not found." };

  const uniqueSeats = dedupeIncomingSeats(seats);

  await db
    .delete(schema.seats)
    .where(and(eq(schema.seats.organizationId, org.id), eq(schema.seats.venueId, venue.id)));

  if (uniqueSeats.length > 0) {
    try {
      await db.insert(schema.seats).values(
        uniqueSeats.map((s) => ({
          organizationId: org.id,
          venueId: venue.id,
          section: s.section || "Orchestra",
          rowLabel: s.rowLabel || "A",
          seatNumber: s.seatNumber,
          status: s.status || "available",
          gridX: s.gridX,
          gridY: s.gridY,
        }))
      );
    } catch (error) {
      if (isSeatIdentityConflict(error)) {
        return { success: false as const, error: SEAT_IDENTITY_CONFLICT_MESSAGE };
      }
      throw error;
    }
  }

  const activeCount = uniqueSeats.filter((s) => s.status !== "blocked").length;
  await db
    .update(schema.venues)
    .set({ seatingCapacity: activeCount, updatedAt: new Date() })
    .where(eq(schema.venues.id, venue.id));

  const { revalidateCacheTag, venueProfileCacheTag } = await import("@/app/lib/cache-tags");
  await revalidateCacheTag(venueProfileCacheTag(venue.id));

  return { success: true as const, savedCount: uniqueSeats.length, activeCapacity: activeCount };
}

export async function listInventoryForQrLabelsPg(
  tenantSlug: string,
  type: "garments" | "equipment",
  productionExternalId?: number | null
): Promise<{ orgName: string; items: QrLabelItem[] } | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const db = getDb();
  let internalProdId: number | null = null;
  if (productionExternalId) {
    const prod = await resolveOrgRowByPkThenBaserowId(
      db,
      schema.productions,
      org.id,
      productionExternalId
    );
    internalProdId = prod?.id ?? null;
  }

  if (type === "garments") {
    const rows = await db
      .select()
      .from(schema.garmentInventory)
      .where(
        internalProdId
          ? and(
              eq(schema.garmentInventory.organizationId, org.id),
              eq(schema.garmentInventory.assignedProductionId, internalProdId)
            )
          : eq(schema.garmentInventory.organizationId, org.id)
      )
      .orderBy(asc(schema.garmentInventory.sku));

    return {
      orgName: org.name,
      items: rows.map((r) => ({
        sku: r.sku,
        title: r.category || "Wardrobe Garment",
        subtitle: r.notes || r.status || "Available",
        location: r.binLocation || "Costume Shop",
        qrValue: r.qrCodeValue || `openbackstage://${org.slug}/garment/${encodeURIComponent(r.sku)}`,
      })),
    };
  }

  const rows = await db
    .select()
    .from(schema.techEquipment)
    .where(
      internalProdId
        ? and(
            eq(schema.techEquipment.organizationId, org.id),
            eq(schema.techEquipment.assignedProductionId, internalProdId)
          )
        : eq(schema.techEquipment.organizationId, org.id)
    )
    .orderBy(asc(schema.techEquipment.sku));

  return {
    orgName: org.name,
    items: rows.map((r) => ({
      sku: r.sku,
      title: r.name,
      subtitle: [r.department, r.modelName].filter(Boolean).join(" • "),
      location: r.location || "Tech Cage",
      qrValue: r.qrCodeValue || `openbackstage://${org.slug}/equipment/${encodeURIComponent(r.sku)}`,
    })),
  };
}

// ---------------------------------------------------------------------------
// Venue Spaces, Rental Rates & Church Lease Metadata CRUD
// ---------------------------------------------------------------------------

export async function createVenueSpacePg(
  tenantSlug: string,
  input: {
    venueId: number;
    name: string;
    capacity?: number | null;
    notes?: string | null;
    squareFootage?: number | null;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [venue] = await db
    .select({ id: schema.venues.id })
    .from(schema.venues)
    .where(and(eq(schema.venues.organizationId, org.id), eq(schema.venues.id, input.venueId)))
    .limit(1);
  if (!venue) return { success: false as const, error: "Venue not found." };

  const [created] = await db
    .insert(schema.spaces)
    .values({
      organizationId: org.id,
      venueId: venue.id,
      roomName: input.name.trim(),
      capacity: input.capacity ?? null,
      floorType: input.notes?.trim() || null,
      squareFootage: input.squareFootage ?? null,
    })
    .returning();

  const space: VenueExplorerSpace = {
    id: created.id,
    venueId: venue.id,
    name: created.roomName,
    capacity: created.capacity ?? null,
    notes: created.floorType || null,
    squareFootage: created.squareFootage ?? null,
  };
  return { success: true as const, space };
}

export async function updateVenueSpacePg(
  tenantSlug: string,
  spaceId: number,
  input: {
    name: string;
    capacity?: number | null;
    notes?: string | null;
    squareFootage?: number | null;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [updated] = await db
    .update(schema.spaces)
    .set({
      roomName: input.name.trim(),
      capacity: input.capacity ?? null,
      floorType: input.notes?.trim() || null,
      squareFootage: input.squareFootage ?? null,
      updatedAt: new Date(),
    })
    .where(and(eq(schema.spaces.organizationId, org.id), eq(schema.spaces.id, spaceId)))
    .returning();

  if (!updated) return { success: false as const, error: "Space not found." };

  const space: VenueExplorerSpace = {
    id: updated.id,
    venueId: updated.venueId ?? 0,
    name: updated.roomName,
    capacity: updated.capacity ?? null,
    notes: updated.floorType || null,
    squareFootage: updated.squareFootage ?? null,
  };
  return { success: true as const, space };
}

export async function deleteVenueSpacePg(tenantSlug: string, spaceId: number) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [deleted] = await db
    .delete(schema.spaces)
    .where(and(eq(schema.spaces.organizationId, org.id), eq(schema.spaces.id, spaceId)))
    .returning({ id: schema.spaces.id });

  if (!deleted) return { success: false as const, error: "Space not found." };
  return { success: true as const, deletedId: deleted.id };
}

export async function createVenueRentalRatePg(
  tenantSlug: string,
  input: {
    venueId: number;
    name: string;
    unitType: RentalRateUnitType;
    rateCents: number;
    spaceId?: number | null;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [venue] = await db
    .select({ id: schema.venues.id })
    .from(schema.venues)
    .where(and(eq(schema.venues.organizationId, org.id), eq(schema.venues.id, input.venueId)))
    .limit(1);
  if (!venue) return { success: false as const, error: "Venue not found." };

  let spaceName: string | null = null;
  if (input.spaceId) {
    const [sp] = await db
      .select({ roomName: schema.spaces.roomName })
      .from(schema.spaces)
      .where(
        and(
          eq(schema.spaces.organizationId, org.id),
          eq(schema.spaces.venueId, venue.id),
          eq(schema.spaces.id, input.spaceId)
        )
      )
      .limit(1);
    spaceName = sp?.roomName || null;
  }

  const cols = mapRentalRateInputToColumns({
    name: input.name,
    unitType: input.unitType,
    rateCents: input.rateCents,
    spaceName,
  });

  const [created] = await db
    .insert(schema.rentalRates)
    .values({
      organizationId: org.id,
      venueId: venue.id,
      name: cols.name,
      hourlyRate: cols.hourlyRate,
      flatRate: cols.flatRate,
      weekendRate: cols.weekendRate,
    })
    .returning();

  const { unitType, rateCents } = inferRentalRateUnitAndCents({
    name: created.name,
    hourlyRate: created.hourlyRate ?? null,
    flatRate: created.flatRate ?? null,
    weekendRate: created.weekendRate ?? null,
  });

  const rate: VenueExplorerRentalRate = {
    id: created.id,
    venueId: venue.id,
    name: created.name,
    unitType,
    rateCents,
    hourlyRate: created.hourlyRate ?? null,
    flatRate: created.flatRate ?? null,
    weekendRate: created.weekendRate ?? null,
  };
  return { success: true as const, rate };
}

export async function updateVenueRentalRatePg(
  tenantSlug: string,
  rateId: number,
  input: {
    name: string;
    unitType: RentalRateUnitType;
    rateCents: number;
    spaceId?: number | null;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [existing] = await db
    .select({ id: schema.rentalRates.id, venueId: schema.rentalRates.venueId })
    .from(schema.rentalRates)
    .where(and(eq(schema.rentalRates.organizationId, org.id), eq(schema.rentalRates.id, rateId)))
    .limit(1);
  if (!existing) return { success: false as const, error: "Rental rate not found." };

  let spaceName: string | null = null;
  if (input.spaceId && existing.venueId) {
    const [sp] = await db
      .select({ roomName: schema.spaces.roomName })
      .from(schema.spaces)
      .where(
        and(
          eq(schema.spaces.organizationId, org.id),
          eq(schema.spaces.venueId, existing.venueId),
          eq(schema.spaces.id, input.spaceId)
        )
      )
      .limit(1);
    spaceName = sp?.roomName || null;
  }

  const cols = mapRentalRateInputToColumns({
    name: input.name,
    unitType: input.unitType,
    rateCents: input.rateCents,
    spaceName,
  });

  const [updated] = await db
    .update(schema.rentalRates)
    .set({
      name: cols.name,
      hourlyRate: cols.hourlyRate,
      flatRate: cols.flatRate,
      weekendRate: cols.weekendRate,
      updatedAt: new Date(),
    })
    .where(and(eq(schema.rentalRates.organizationId, org.id), eq(schema.rentalRates.id, rateId)))
    .returning();

  if (!updated) return { success: false as const, error: "Rental rate not found." };

  const { unitType, rateCents } = inferRentalRateUnitAndCents({
    name: updated.name,
    hourlyRate: updated.hourlyRate ?? null,
    flatRate: updated.flatRate ?? null,
    weekendRate: updated.weekendRate ?? null,
  });

  const rate: VenueExplorerRentalRate = {
    id: updated.id,
    venueId: updated.venueId ?? 0,
    name: updated.name,
    unitType,
    rateCents,
    hourlyRate: updated.hourlyRate ?? null,
    flatRate: updated.flatRate ?? null,
    weekendRate: updated.weekendRate ?? null,
  };
  return { success: true as const, rate };
}

export async function deleteVenueRentalRatePg(tenantSlug: string, rateId: number) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [deleted] = await db
    .delete(schema.rentalRates)
    .where(and(eq(schema.rentalRates.organizationId, org.id), eq(schema.rentalRates.id, rateId)))
    .returning({ id: schema.rentalRates.id });

  if (!deleted) return { success: false as const, error: "Rental rate not found." };
  return { success: true as const, deletedId: deleted.id };
}

export async function saveVenueLeaseMetadataPg(
  tenantSlug: string,
  venueId: number,
  lease: VenueLeaseMetadata
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { success: false as const, error: "Organization not found." };

  const db = getDb();
  const [venue] = await db
    .select({ id: schema.venues.id })
    .from(schema.venues)
    .where(and(eq(schema.venues.organizationId, org.id), eq(schema.venues.id, venueId)))
    .limit(1);
  if (!venue) return { success: false as const, error: "Venue not found." };

  const cleanLease: VenueLeaseMetadata = {
    leaseStart: lease.leaseStart?.trim() || null,
    leaseEnd: lease.leaseEnd?.trim() || null,
    noticeDeadline: lease.noticeDeadline?.trim() || null,
    depositAmountCents:
      typeof lease.depositAmountCents === "number" &&
      Number.isFinite(lease.depositAmountCents) &&
      lease.depositAmountCents >= 0
        ? Math.round(lease.depositAmountCents)
        : null,
    depositPaid: Boolean(lease.depositPaid),
    insuranceCertOnFile: Boolean(lease.insuranceCertOnFile),
    contactNotes: lease.contactNotes?.trim() || null,
  };

  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const existingLeases =
    currentSettings.venueLeases && typeof currentSettings.venueLeases === "object"
      ? (currentSettings.venueLeases as Record<string, VenueLeaseMetadata>)
      : {};

  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        venueLeases: {
          ...existingLeases,
          [String(venue.id)]: cleanLease,
        },
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return { success: true as const, lease: cleanLease };
}

