import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, eq, like } from "drizzle-orm";
import { getDb, schema } from "../../db/index.ts";
import {
  TEST_SCENARIO_SLUG_PREFIX,
  TEST_SCENARIO_TTL_MS,
  isScenarioTenantSlug,
} from "../../app/lib/test-scenarios-gate.ts";
import {
  buildTicketQrPayload,
  generateTicketCode,
} from "../../app/lib/ticketing-helpers.ts";
import {
  SCENARIO_PERSONA_SPECS,
  getScenarioCatalogEntry,
  isScenarioName,
  scenarioEmail,
  type ScenarioName,
  type ScenarioPersona,
} from "./catalog.ts";
import type { ScenarioInstance, ScenarioPersonaLogin } from "./types.ts";

const SHOW_TITLE = "The Fakewick Papers";
const AUDITION_PERFORMER = "Casey Cue";
const CALLBACK_PERFORMER = "Riley Read";
const REMAINING_AUDITION_PERFORMER = "Sam Scene";
const CAST_MEMBER = "Casey Cue";
const VOLUNTEER_SHIFT_ROLE = "Lobby Usher";

const ROLE_SPECS = [
  { roleName: "Harriet Fakewick", roleType: "Lead" },
  { roleName: "Ned Placeholder", roleType: "Lead" },
  { roleName: "Ensemble", roleType: "Ensemble" },
] as const;

function shortId(): string {
  return randomBytes(3).toString("hex");
}

function scenarioPassword(): string {
  return `Scn-${randomBytes(6).toString("hex")}`;
}

function addDaysIso(clockNow: string, days: number): string {
  const date = new Date(clockNow);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function reached(current: ScenarioName, target: ScenarioName): boolean {
  const order: ScenarioName[] = [
    "auditions-open",
    "callbacks",
    "casting-night",
    "rehearsals-week-1",
    "rehearsals-week-5",
    "tech-week",
  ];
  if (current === "volunteer-check-in") {
    return target !== "tickets-on-sale" && target !== "ticket-purchased";
  }
  if (current === "tickets-on-sale" || current === "ticket-purchased") {
    if (target === "volunteer-check-in") return false;
    if (target === "tickets-on-sale") return true;
    if (target === "ticket-purchased") return current === "ticket-purchased";
    return order.indexOf(target) <= order.indexOf("tech-week");
  }
  return order.indexOf(target) <= order.indexOf(current);
}

export async function createScenario(name: string): Promise<ScenarioInstance> {
  if (!isScenarioName(name)) {
    throw new Error(`Unknown scenario: ${name}`);
  }

  await cleanupExpiredScenarioTenants().catch(() => undefined);

  const catalog = getScenarioCatalogEntry(name);
  const tenantSlug = `${TEST_SCENARIO_SLUG_PREFIX}${name}-${shortId()}`;
  const password = scenarioPassword();
  const passwordHash = await bcrypt.hash(password, 10);
  const createdAt = new Date();
  const expiresAt = new Date(createdAt.getTime() + TEST_SCENARIO_TTL_MS);
  const db = getDb();

  const [org] = await db
    .insert(schema.organizations)
    .values({
      slug: tenantSlug,
      name: `Scenario Theater (${catalog.title})`,
      organizationType: "Theater",
      plan: "pro",
      isHidden: true,
      settings: {
        primaryColor: "#4f46e5",
        contactEmail: scenarioEmail(tenantSlug, "director"),
        timezone: "America/New_York",
        testScenario: {
          name,
          clockNow: catalog.clockNow,
          createdAt: createdAt.toISOString(),
          expiresAt: expiresAt.toISOString(),
        },
      },
    })
    .returning();

  const personas = {} as Record<ScenarioPersona, ScenarioPersonaLogin>;

  const [family] = await db
    .insert(schema.families)
    .values({
      organizationId: org.id,
      name: "Placeholder Family",
      email: scenarioEmail(tenantSlug, "parent"),
    })
    .returning();

  for (const spec of SCENARIO_PERSONA_SPECS) {
    const email = scenarioEmail(tenantSlug, spec.key);
    const [person] = await db
      .insert(schema.people)
      .values({
        organizationId: org.id,
        firstName: spec.firstName,
        lastName: spec.lastName,
        fullName: `${spec.firstName} ${spec.lastName}`,
        email,
        familyEmail: spec.key === "parent" ? email : null,
        familyId: spec.key === "parent" ? family.id : null,
        roles: spec.roles,
        passwordHash,
        dateOfBirth: spec.key === "parent" || spec.key === "customer" ? "1986-04-12" : "1988-09-03",
      })
      .returning();

    personas[spec.key] = {
      persona: spec.key,
      label: spec.label,
      email,
      password,
      role: spec.roles[0] || "User",
      personId: person.id,
    };
  }

  const [student] = await db
    .insert(schema.people)
    .values({
      organizationId: org.id,
      firstName: "Casey",
      lastName: "Cue",
      fullName: AUDITION_PERFORMER,
      familyEmail: personas.parent.email,
      familyId: family.id,
      parent1Id: personas.parent.personId,
      roles: ["Student"],
      dateOfBirth: "2013-05-20",
      heightInches: 58,
      tShirtSize: "Youth M",
    })
    .returning();

  const extraStudents = [
    { firstName: "Riley", lastName: "Read", fullName: CALLBACK_PERFORMER, dob: "2012-11-02" },
    { firstName: "Sam", lastName: "Scene", fullName: REMAINING_AUDITION_PERFORMER, dob: "2014-01-18" },
    { firstName: "Morgan", lastName: "Mime", fullName: "Morgan Mime", dob: "2013-08-09" },
  ];
  const extraPeople = [];
  for (const extra of extraStudents) {
    const [person] = await db
      .insert(schema.people)
      .values({
        organizationId: org.id,
        firstName: extra.firstName,
        lastName: extra.lastName,
        fullName: extra.fullName,
        familyEmail: `${extra.firstName.toLowerCase()}.${extra.lastName.toLowerCase()}@${tenantSlug}.scn.test`,
        roles: ["Student"],
        dateOfBirth: extra.dob,
        heightInches: 56,
      })
      .returning();
    extraPeople.push(person);
  }

  const [season] = await db
    .insert(schema.seasons)
    .values({
      organizationId: org.id,
      name: "2026-2027 Scenario Season",
      startDate: "2026-09-01",
      endDate: "2027-06-30",
      status: "Active",
    })
    .returning();

  const [venue] = await db
    .insert(schema.venues)
    .values({
      organizationId: org.id,
      name: "Scenario Playhouse",
      marketingName: "Scenario Playhouse",
      seatingCapacity: 120,
      type: "Theater",
      address: "1 Fake Street, Example City, VA 00000",
    })
    .returning();

  const positionIds = new Map<string, number>();
  for (const position of [
    { roleName: "Director", department: "Artistic" },
    { roleName: "Music Director", department: "Music" },
  ]) {
    const [row] = await db
      .insert(schema.staffPositions)
      .values({
        organizationId: org.id,
        roleName: position.roleName,
        department: position.department,
      })
      .returning();
    positionIds.set(position.roleName, row.id);
  }

  const [masterShow] = await db
    .insert(schema.masterShows)
    .values({
      organizationId: org.id,
      title: SHOW_TITLE,
      licensor: "Scenario Licensing (fake)",
      minimumCast: 3,
      maximumCast: 12,
      contentTags: ["Scenario", "Fake Data"],
    })
    .returning();

  const openingNight = "2027-05-15";
  const status = reached(name, "rehearsals-week-1")
    ? reached(name, "tech-week")
      ? "Show Week"
      : "In Rehearsal"
    : "Upcoming";

  const [production] = await db
    .insert(schema.productions)
    .values({
      organizationId: org.id,
      masterShowId: masterShow.id,
      seasonId: season.id,
      venueId: venue.id,
      title: SHOW_TITLE,
      sessionLabel: "Spring 2027",
      type: "Main Stage",
      status,
      location: "Scenario Playhouse",
      productionFee: 0,
      ticketPriceStandard: 12,
      ticketPriceAtDoor: 15,
      firstRehearsalDate: "2027-02-22",
      techWeekStart: "2027-05-10",
      openingNight,
      closingNight: "2027-05-17",
      castPublishedAt: reached(name, "rehearsals-week-1") ? new Date(catalog.clockNow) : null,
    })
    .returning();

  await db.insert(schema.showTeam).values([
    {
      organizationId: org.id,
      productionId: production.id,
      personId: personas.director.personId,
      positionId: positionIds.get("Director"),
      status: "Active",
    },
    {
      organizationId: org.id,
      productionId: production.id,
      personId: personas.artistic.personId,
      positionId: positionIds.get("Music Director"),
      status: "Active",
    },
  ]);

  const roleIds = new Map<string, number>();
  for (const role of ROLE_SPECS) {
    const [row] = await db
      .insert(schema.blueprintRoles)
      .values({
        organizationId: org.id,
        masterShowId: masterShow.id,
        roleName: role.roleName,
        roleType: role.roleType,
      })
      .returning();
    roleIds.set(role.roleName, row.id);
  }

  const [slot] = await db
    .insert(schema.auditionSlots)
    .values({
      organizationId: org.id,
      productionId: production.id,
      timeLabel: "Mon 4:00 PM",
      dateTime: "2027-02-01T16:00:00",
      capacity: 12,
    })
    .returning();

  const auditionPeople = [
    { person: student, number: "201", song: "Fakewick Overture" },
    { person: extraPeople[0], number: "202", song: "Placeholder Ballad" },
    { person: extraPeople[1], number: "203", song: "Scenario Waltz" },
    { person: extraPeople[2], number: "204", song: "Example Lullaby" },
  ];

  const auditionIds = new Map<number, number>();
  for (const entry of auditionPeople) {
    const calledBack =
      reached(name, "callbacks") &&
      (entry.person.fullName === CALLBACK_PERFORMER || entry.person.fullName === AUDITION_PERFORMER);
    const [audition] = await db
      .insert(schema.auditions)
      .values({
        organizationId: org.id,
        productionId: production.id,
        performerId: entry.person.id,
        slotId: slot.id,
        status: calledBack ? "Called Back" : "Checked In",
        callbackStatus: calledBack ? "Dance Call" : null,
        checkedIn: true,
        auditionNumber: entry.number,
        song: entry.song,
        auditionDate: "2027-02-01",
        vocalScore: 4.2,
        actingScore: 4.0,
        danceScore: 3.8,
        stagePresenceScore: 4.1,
        acceptAnyRole: true,
      })
      .returning();
    auditionIds.set(entry.person.id, audition.id);
  }

  if (reached(name, "casting-night")) {
    const assignments = [
      { person: student, role: "Harriet Fakewick" },
      { person: extraPeople[0], role: "Ned Placeholder" },
      { person: extraPeople[1], role: "Ensemble" },
    ];
    for (const assignment of assignments) {
      await db.insert(schema.assignments).values({
        organizationId: org.id,
        productionId: production.id,
        personId: assignment.person.id,
        roleId: roleIds.get(assignment.role),
        auditionId: auditionIds.get(assignment.person.id),
        castTrack: "All",
      });
    }
  }

  if (reached(name, "rehearsals-week-1")) {
    await db.insert(schema.events).values({
      organizationId: org.id,
      productionId: production.id,
      eventDate: "2027-02-22",
      startTime: "16:00",
      endTime: "19:00",
      eventType: "Rehearsal",
      isRequired: true,
      notes: "Week 1 music rehearsal",
    });
  }

  if (reached(name, "rehearsals-week-5")) {
    await db.insert(schema.events).values({
      organizationId: org.id,
      productionId: production.id,
      eventDate: "2027-03-22",
      startTime: "16:00",
      endTime: "19:30",
      eventType: "Rehearsal",
      isRequired: true,
      notes: "Week 5 staging rehearsal",
    });
  }

  if (reached(name, "tech-week")) {
    await db.insert(schema.events).values({
      organizationId: org.id,
      productionId: production.id,
      eventDate: "2027-05-12",
      startTime: "16:00",
      endTime: "21:00",
      eventType: "Tech",
      isRequired: true,
      notes: "Tech week cue-to-cue",
    });
  }

  if (name === "volunteer-check-in") {
    await db.insert(schema.events).values({
      organizationId: org.id,
      productionId: production.id,
      eventDate: addDaysIso(catalog.clockNow, 0),
      startTime: "16:00",
      endTime: "21:30",
      eventType: "Performance",
      isRequired: true,
      notes: "Opening night call",
    });
  }

  if (reached(name, "tech-week") || name === "tickets-on-sale" || name === "ticket-purchased") {
    const performanceDates = ["2027-05-15", "2027-05-16", "2027-05-17"];
    const performanceIds: number[] = [];
    for (const [index, performanceDate] of performanceDates.entries()) {
      const [performance] = await db
        .insert(schema.performances)
        .values({
          organizationId: org.id,
          productionId: production.id,
          label: index === 0 ? "Opening Night" : `Performance ${index + 1}`,
          performanceDate,
          doorsOpenAt: "18:30",
          ticketPrice: 12,
          salesOpen: name === "tickets-on-sale" || name === "ticket-purchased" || name === "volunteer-check-in",
          totalInventory: 80,
          ticketsSold: name === "ticket-purchased" && index === 0 ? 2 : 0,
        })
        .returning();
      performanceIds.push(performance.id);
    }

    if (name === "volunteer-check-in") {
      const shiftDate = addDaysIso(catalog.clockNow, 0);
      await db
        .update(schema.organizations)
        .set({
          settings: {
            ...(org.settings || {}),
            testScenario: {
              name,
              clockNow: catalog.clockNow,
              createdAt: createdAt.toISOString(),
              expiresAt: expiresAt.toISOString(),
            },
            volunteerClearancesByPerson: {
              [String(personas.checkin.personId)]: {
                personId: personas.checkin.personId,
                state: "cleared",
                clearedDate: "2026-09-01",
                expiresDate: "2027-09-01",
                providerRef: "scn-fake-clearance",
              },
            },
            volunteerShiftsByShow: {
              [String(production.id)]: {
                validityMonths: 12,
                expiringSoonDays: 30,
                shifts: [
                  {
                    id: "scn-usher-opening",
                    roleName: VOLUNTEER_SHIFT_ROLE,
                    shiftDate,
                    startTime: "17:30",
                    endTime: "21:30",
                    location: "Scenario Playhouse lobby",
                    capacity: 4,
                    allowWaitlist: true,
                    requiresBackgroundCheck: false,
                    notes: "Fake opening-night usher shift",
                  },
                ],
                signups: [
                  {
                    id: "scn-usher-signup",
                    shiftId: "scn-usher-opening",
                    personId: personas.checkin.personId,
                    status: "confirmed",
                    signedUpAt: catalog.clockNow,
                  },
                ],
              },
            },
          },
          updatedAt: new Date(),
        })
        .where(eq(schema.organizations.id, org.id));
    }

    if (name === "ticket-purchased") {
      const code = generateTicketCode();
      const [order] = await db
        .insert(schema.ticketOrders)
        .values({
          organizationId: org.id,
          productionId: production.id,
          performanceId: performanceIds[0],
          buyerName: "Chris Customer",
          buyerEmail: personas.customer.email,
          quantity: 2,
          unitPriceCents: 1200,
          totalCents: 2400,
          status: "paid",
          stripeSessionId: `scn_fake_${tenantSlug}`,
        })
        .returning();

      const guestCode = generateTicketCode();
      await db.insert(schema.tickets).values([
        {
          organizationId: org.id,
          orderId: order.id,
          productionId: production.id,
          performanceId: performanceIds[0],
          code,
          qrCodeValue: buildTicketQrPayload(tenantSlug, code),
          holderName: "Chris Customer",
          status: "valid",
        },
        {
          organizationId: org.id,
          orderId: order.id,
          productionId: production.id,
          performanceId: performanceIds[0],
          code: guestCode,
          qrCodeValue: buildTicketQrPayload(tenantSlug, guestCode),
          holderName: "Guest Placeholder",
          status: "valid",
        },
      ]);
    }
  }

  return {
    name,
    tenantSlug,
    organizationId: org.id,
    productionId: production.id,
    productionTitle: SHOW_TITLE,
    clockNow: catalog.clockNow,
    expiresAt: expiresAt.toISOString(),
    password,
    personas,
    auditionPerformerName: AUDITION_PERFORMER,
    callbackPerformerName: CALLBACK_PERFORMER,
    remainingAuditionPerformerName: REMAINING_AUDITION_PERFORMER,
    castMemberName: CAST_MEMBER,
    volunteerShiftRole: VOLUNTEER_SHIFT_ROLE,
  };
}

export async function listScenarioTenants(): Promise<
  Array<{
    tenantSlug: string;
    name: string;
    clockNow: string;
    createdAt: string;
    expiresAt: string;
  }>
> {
  const db = getDb();
  const rows = await db
    .select({
      slug: schema.organizations.slug,
      settings: schema.organizations.settings,
    })
    .from(schema.organizations)
    .where(like(schema.organizations.slug, `${TEST_SCENARIO_SLUG_PREFIX}%`));

  return rows
    .filter((row) => isScenarioTenantSlug(row.slug) && row.settings?.testScenario)
    .map((row) => ({
      tenantSlug: row.slug,
      name: row.settings!.testScenario!.name,
      clockNow: row.settings!.testScenario!.clockNow,
      createdAt: row.settings!.testScenario!.createdAt,
      expiresAt: row.settings!.testScenario!.expiresAt,
    }));
}

export async function deleteScenarioTenant(tenantSlug: string): Promise<boolean> {
  if (!isScenarioTenantSlug(tenantSlug)) {
    throw new Error("Refusing to delete a non-scenario tenant.");
  }
  const db = getDb();
  const [org] = await db
    .select({
      id: schema.organizations.id,
      settings: schema.organizations.settings,
    })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, tenantSlug))
    .limit(1);
  if (!org?.settings?.testScenario) {
    return false;
  }
  const deleted = await db
    .delete(schema.organizations)
    .where(
      and(
        eq(schema.organizations.slug, tenantSlug),
        like(schema.organizations.slug, `${TEST_SCENARIO_SLUG_PREFIX}%`)
      )
    )
    .returning({ id: schema.organizations.id });
  return deleted.length > 0;
}

export async function cleanupExpiredScenarioTenants(
  nowMs: number = Date.now()
): Promise<{ deleted: string[] }> {
  const tenants = await listScenarioTenants();
  const deleted: string[] = [];
  for (const tenant of tenants) {
    const expires = Date.parse(tenant.expiresAt);
    if (Number.isFinite(expires) && expires <= nowMs) {
      await deleteScenarioTenant(tenant.tenantSlug);
      deleted.push(tenant.tenantSlug);
    }
  }
  return { deleted };
}

export async function loadScenarioPersona(
  tenantSlug: string,
  persona: ScenarioPersona
): Promise<{ email: string; name: string } | null> {
  if (!isScenarioTenantSlug(tenantSlug)) return null;
  const db = getDb();
  const [org] = await db
    .select({ id: schema.organizations.id, settings: schema.organizations.settings })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, tenantSlug))
    .limit(1);
  if (!org?.settings?.testScenario) return null;

  const email = scenarioEmail(tenantSlug, persona);
  const [person] = await db
    .select({
      email: schema.people.email,
      fullName: schema.people.fullName,
    })
    .from(schema.people)
    .where(and(eq(schema.people.organizationId, org.id), eq(schema.people.email, email)))
    .limit(1);
  if (!person?.email) return null;
  return { email: person.email, name: person.fullName };
}
