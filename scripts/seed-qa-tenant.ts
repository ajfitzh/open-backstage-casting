// scripts/seed-qa-tenant.ts
// Idempotent Neon PostgreSQL seeding script that provisions a hidden `qa`
// organization (`slug: "qa"`, `isHidden: true`) for manual QA & demos without
// touching `cytfred` or any other tenant.
//
// Usage:
//   npx tsx scripts/seed-qa-tenant.ts
//   npx tsx scripts/seed-qa-tenant.ts --reset
//   npm run db:seed-qa -- --reset

import { config } from "dotenv";
config({ path: ".env.local" });

import bcrypt from "bcryptjs";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "../db/index.ts";
import { sanitizePersonEmail } from "../app/lib/person-email.ts";
import type {
  SceneBlockingData,
  ScriptLineBlockingState,
} from "../db/schema/operations.ts";

const QA_SLUG = "qa";
const QA_ORG_NAME = "QA & Demo Theater";
const QA_PASSWORD_PLAIN = "test1234";
const QA_URL = "https://qa.open-backstage.org";

function getUpcomingDateString(daysAhead = 1): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  return date.toISOString().slice(0, 10);
}

async function main() {
  const shouldReset = process.argv.includes("--reset");
  const db = getDb();

  console.log(`\n🎭 Open Backstage — QA Tenant Seeder (slug: "${QA_SLUG}")`);

  if (shouldReset) {
    console.log("🔄 --reset flag detected: removing existing `qa` organization if present...");
    const existing = await db
      .select({ id: schema.organizations.id, name: schema.organizations.name })
      .from(schema.organizations)
      .where(eq(schema.organizations.slug, QA_SLUG))
      .limit(1);

    if (existing.length > 0) {
      await db
        .delete(schema.organizations)
        .where(eq(schema.organizations.id, existing[0].id));
      console.log(`   Deleted existing "${existing[0].name}" (orgId=${existing[0].id}) and cascaded child rows.`);
    } else {
      console.log("   No existing `qa` organization found; starting fresh.");
    }
  }

  // 1. Organization (upsert by slug)
  let [org] = await db
    .select()
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, QA_SLUG))
    .limit(1);

  if (!org) {
    [org] = await db
      .insert(schema.organizations)
      .values({
        slug: QA_SLUG,
        name: QA_ORG_NAME,
        organizationType: "Theater",
        plan: "pro",
        isHidden: true,
        settings: {
          primaryColor: "#4f46e5",
          contactEmail: "admin@qa.test",
          timezone: "America/New_York",
        },
      })
      .returning();
    console.log(`✅ Created hidden organization "${org.name}" (id=${org.id}, slug=${org.slug}, isHidden=${org.isHidden})`);
  } else {
    [org] = await db
      .update(schema.organizations)
      .set({
        name: QA_ORG_NAME,
        isHidden: true,
        updatedAt: new Date(),
      })
      .where(eq(schema.organizations.id, org.id))
      .returning();
    console.log(`♻️  Reusing existing organization "${org.name}" (id=${org.id}, slug=${org.slug}, isHidden=${org.isHidden})`);
  }

  const orgId = org.id;
  const passwordHash = await bcrypt.hash(QA_PASSWORD_PLAIN, 10);

  // Helper: upsert person by email (or fullName + familyEmail for students without login email)
  async function upsertPerson(input: {
    firstName: string;
    lastName: string;
    email?: string | null;
    familyEmail?: string | null;
    phone?: string | null;
    dateOfBirth?: string | null;
    roles: string[];
    familyId?: number | null;
    parent1Id?: number | null;
    passwordHash?: string | null;
  }) {
    const fullName = `${input.firstName} ${input.lastName}`.trim();
    const email = sanitizePersonEmail(input.email);
    const familyEmail = sanitizePersonEmail(input.familyEmail);

    let existing;
    if (email) {
      [existing] = await db
        .select()
        .from(schema.people)
        .where(
          and(
            eq(schema.people.organizationId, orgId),
            eq(schema.people.email, email)
          )
        )
        .limit(1);
    } else {
      [existing] = await db
        .select()
        .from(schema.people)
        .where(
          and(
            eq(schema.people.organizationId, orgId),
            eq(schema.people.fullName, fullName)
          )
        )
        .limit(1);
    }

    if (existing) {
      const [updated] = await db
        .update(schema.people)
        .set({
          firstName: input.firstName,
          lastName: input.lastName,
          fullName,
          email: email ?? existing.email,
          familyEmail: familyEmail ?? existing.familyEmail,
          phone: input.phone ?? existing.phone,
          dateOfBirth: input.dateOfBirth ?? existing.dateOfBirth,
          roles: input.roles,
          familyId: input.familyId ?? existing.familyId,
          parent1Id: input.parent1Id ?? existing.parent1Id,
          passwordHash: input.passwordHash ?? existing.passwordHash,
          updatedAt: new Date(),
        })
        .where(eq(schema.people.id, existing.id))
        .returning();
      return updated;
    }

    const [created] = await db
      .insert(schema.people)
      .values({
        organizationId: orgId,
        firstName: input.firstName,
        lastName: input.lastName,
        fullName,
        email: email ?? null,
        familyEmail: familyEmail ?? null,
        phone: input.phone ?? null,
        dateOfBirth: input.dateOfBirth ?? null,
        roles: input.roles,
        familyId: input.familyId ?? null,
        parent1Id: input.parent1Id ?? null,
        passwordHash: input.passwordHash ?? null,
      })
      .returning();
    return created;
  }

  // 2. Seed Tester Family & Deterministic Accounts
  let [testerFamily] = await db
    .select()
    .from(schema.families)
    .where(
      and(
        eq(schema.families.organizationId, orgId),
        eq(schema.families.email, "parent@qa.test")
      )
    )
    .limit(1);

  if (!testerFamily) {
    [testerFamily] = await db
      .insert(schema.families)
      .values({
        organizationId: orgId,
        name: "Tester Family",
        email: "parent@qa.test",
      })
      .returning();
  }

  const qaAdmin = await upsertPerson({
    firstName: "QA",
    lastName: "Admin",
    email: "admin@qa.test",
    roles: ["Admin"],
    passwordHash,
  });

  const danaDirector = await upsertPerson({
    firstName: "Dana",
    lastName: "Director",
    email: "director@qa.test",
    phone: "555-0101",
    roles: ["Director"],
    passwordHash,
  });

  const milesMusic = await upsertPerson({
    firstName: "Miles",
    lastName: "Music",
    email: "music@qa.test",
    phone: "555-0102",
    roles: ["Staff"],
    passwordHash,
  });

  const caseyCheckin = await upsertPerson({
    firstName: "Casey",
    lastName: "Checkin",
    email: "checkin@qa.test",
    roles: ["Check In Team"],
    passwordHash,
  });

  const patParent = await upsertPerson({
    firstName: "Pat",
    lastName: "Parent",
    email: "parent@qa.test",
    familyEmail: "parent@qa.test",
    familyId: testerFamily.id,
    roles: ["Parent/Guardian"],
    passwordHash,
  });

  const samTester = await upsertPerson({
    firstName: "Sam",
    lastName: "Tester",
    dateOfBirth: "2012-05-10",
    familyEmail: "parent@qa.test",
    familyId: testerFamily.id,
    parent1Id: patParent.id,
    roles: ["Student"],
    passwordHash,
  });

  const mayaTester = await upsertPerson({
    firstName: "Maya",
    lastName: "Tester",
    dateOfBirth: "2016-08-22",
    familyEmail: "parent@qa.test",
    familyId: testerFamily.id,
    parent1Id: patParent.id,
    roles: ["Student"],
    passwordHash,
  });

  console.log(
    `✅ Provisioned 7 core accounts (Admin=${qaAdmin.id}, Director=${danaDirector.id}, Music=${milesMusic.id}, CheckIn=${caseyCheckin.id}, Parent=${patParent.id}, Sam=${samTester.id}, Maya=${mayaTester.id})`
  );

  // 3. Seed Core Structure: Season, Venue, Staff Positions
  let [season] = await db
    .select()
    .from(schema.seasons)
    .where(
      and(
        eq(schema.seasons.organizationId, orgId),
        eq(schema.seasons.name, "2026-2027")
      )
    )
    .limit(1);

  if (!season) {
    [season] = await db
      .insert(schema.seasons)
      .values({
        organizationId: orgId,
        name: "2026-2027",
        startDate: "2026-09-01",
        endDate: "2027-06-30",
        status: "Active",
      })
      .returning();
  }

  let [venue] = await db
    .select()
    .from(schema.venues)
    .where(
      and(
        eq(schema.venues.organizationId, orgId),
        eq(schema.venues.name, "QA Main Theater")
      )
    )
    .limit(1);

  if (!venue) {
    [venue] = await db
      .insert(schema.venues)
      .values({
        organizationId: orgId,
        name: "QA Main Theater",
        marketingName: "QA Main Theater",
        seatingCapacity: 300,
        type: "Theater",
        address: "100 Stage Way, QA City, VA 22401",
      })
      .returning();
  }

  const positionSpecs = [
    { roleName: "Director", department: "Artistic" },
    { roleName: "Music Director", department: "Music" },
    { roleName: "Choreographer", department: "Choreography" },
    { roleName: "Stage Manager", department: "Production" },
  ];

  const positionByName = new Map<string, number>();
  for (const spec of positionSpecs) {
    let [pos] = await db
      .select()
      .from(schema.staffPositions)
      .where(
        and(
          eq(schema.staffPositions.organizationId, orgId),
          eq(schema.staffPositions.roleName, spec.roleName)
        )
      )
      .limit(1);

    if (!pos) {
      [pos] = await db
        .insert(schema.staffPositions)
        .values({
          organizationId: orgId,
          roleName: spec.roleName,
          department: spec.department,
        })
        .returning();
    }
    positionByName.set(spec.roleName, pos.id);
  }

  console.log(`✅ Core structure ready (Season="${season.name}", Venue="${venue.name}", ${positionByName.size} staff positions)`);

  // Helper: upsert master show
  async function upsertMasterShow(title: string) {
    let [show] = await db
      .select()
      .from(schema.masterShows)
      .where(
        and(
          eq(schema.masterShows.organizationId, orgId),
          eq(schema.masterShows.title, title)
        )
      )
      .limit(1);

    if (!show) {
      [show] = await db
        .insert(schema.masterShows)
        .values({
          organizationId: orgId,
          title,
          licensor: "QA Licensing",
          minimumCast: 8,
          maximumCast: 35,
          vocalDifficulty: 3,
          royaltyEstimate: 1800,
          brandStrength: 4,
          staffingTier: "Main Stage",
          contentTags: ["Family Friendly", "QA Demo"],
        })
        .returning();
    }
    return show;
  }

  // Helper: upsert show_team row
  async function upsertShowTeam(productionId: number, personId: number, positionId: number) {
    const existing = await db
      .select()
      .from(schema.showTeam)
      .where(
        and(
          eq(schema.showTeam.organizationId, orgId),
          eq(schema.showTeam.productionId, productionId),
          eq(schema.showTeam.personId, personId),
          eq(schema.showTeam.positionId, positionId)
        )
      )
      .limit(1);

    if (existing.length === 0) {
      await db.insert(schema.showTeam).values({
        organizationId: orgId,
        productionId,
        personId,
        positionId,
        status: "Active",
      });
    }
  }

  // 4A. Production 1 (Active): "QA Test Show: Active"
  const activeMasterShow = await upsertMasterShow("QA Test Show: Active");

  let [activeProd] = await db
    .select()
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.title, "QA Test Show: Active")
      )
    )
    .limit(1);

  if (!activeProd) {
    [activeProd] = await db
      .insert(schema.productions)
      .values({
        organizationId: orgId,
        masterShowId: activeMasterShow.id,
        seasonId: season.id,
        venueId: venue.id,
        title: "QA Test Show: Active",
        sessionLabel: "Fall 2026",
        type: "Main Stage",
        status: "Active",
        location: "QA Main Theater",
        productionFee: 150,
        ticketPriceStandard: 18,
        ticketPriceAtDoor: 22,
        castPublishedAt: new Date(),
        firstRehearsalDate: getUpcomingDateString(-14),
        techWeekStart: getUpcomingDateString(21),
        openingNight: getUpcomingDateString(28),
        closingNight: getUpcomingDateString(30),
      })
      .returning();
  }

  const directorPosId = positionByName.get("Director")!;
  const musicDirPosId = positionByName.get("Music Director")!;

  await upsertShowTeam(activeProd.id, danaDirector.id, directorPosId);
  await upsertShowTeam(activeProd.id, milesMusic.id, musicDirPosId);

  // Seed 9 cast members (Sam Tester + 8 fake cast students)
  const additionalCastSpecs = [
    { firstName: "Alex", lastName: "Rivera", dob: "2011-03-14", roleName: "Co-Lead", roleType: "Lead", paidFees: true },
    { firstName: "Jordan", lastName: "Kim", dob: "2012-11-02", roleName: "Supporting Lead", roleType: "Supporting", paidFees: true },
    { firstName: "Taylor", lastName: "Brooks", dob: "2013-01-19", roleName: "Comic Relief", roleType: "Supporting", paidFees: true },
    { firstName: "Morgan", lastName: "Patel", dob: "2011-09-25", roleName: "Mentor", roleType: "Supporting", paidFees: false },
    { firstName: "Riley", lastName: "Chen", dob: "2012-07-08", roleName: "Antagonist", roleType: "Supporting", paidFees: true },
    { firstName: "Avery", lastName: "Morales", dob: "2013-06-30", roleName: "Featured Dancer", roleType: "Featured", paidFees: true },
    { firstName: "Quinn", lastName: "Foster", dob: "2014-02-12", roleName: "Featured Vocalist", roleType: "Featured", paidFees: true },
    { firstName: "Parker", lastName: "Hayes", dob: "2013-10-04", roleName: "Ensemble", roleType: "Ensemble", paidFees: false },
  ];

  interface CastEntry {
    personId: number;
    fullName: string;
    roleName: string;
    roleType: string;
    paidFees: boolean;
    auditionNumber: string;
  }

  const castEntries: CastEntry[] = [
    {
      personId: samTester.id,
      fullName: samTester.fullName,
      roleName: "Lead Role",
      roleType: "Lead",
      paidFees: false,
      auditionNumber: "101",
    },
  ];

  for (let i = 0; i < additionalCastSpecs.length; i++) {
    const spec = additionalCastSpecs[i];
    const student = await upsertPerson({
      firstName: spec.firstName,
      lastName: spec.lastName,
      dateOfBirth: spec.dob,
      familyEmail: `${spec.firstName.toLowerCase()}.family@qa.test`,
      roles: ["Student"],
    });
    castEntries.push({
      personId: student.id,
      fullName: student.fullName,
      roleName: spec.roleName,
      roleType: spec.roleType,
      paidFees: spec.paidFees,
      auditionNumber: String(102 + i),
    });
  }

  // Seed blueprint_roles, auditions, and assignments for Production 1
  for (let i = 0; i < castEntries.length; i++) {
    const entry = castEntries[i];

    // Blueprint role
    let [bpRole] = await db
      .select()
      .from(schema.blueprintRoles)
      .where(
        and(
          eq(schema.blueprintRoles.organizationId, orgId),
          eq(schema.blueprintRoles.masterShowId, activeMasterShow.id),
          eq(schema.blueprintRoles.roleName, entry.roleName)
        )
      )
      .limit(1);

    if (!bpRole) {
      [bpRole] = await db
        .insert(schema.blueprintRoles)
        .values({
          organizationId: orgId,
          masterShowId: activeMasterShow.id,
          roleName: entry.roleName,
          roleType: entry.roleType,
          vocalRange: i % 2 === 0 ? "Mezzo / Tenor" : "Soprano / Baritone",
        })
        .returning();
    }

    // Audition
    let [audition] = await db
      .select()
      .from(schema.auditions)
      .where(
        and(
          eq(schema.auditions.organizationId, orgId),
          eq(schema.auditions.productionId, activeProd.id),
          eq(schema.auditions.performerId, entry.personId)
        )
      )
      .limit(1);

    if (!audition) {
      [audition] = await db
        .insert(schema.auditions)
        .values({
          organizationId: orgId,
          productionId: activeProd.id,
          performerId: entry.personId,
          status: "Cast",
          paidFees: entry.paidFees,
          productionFeeStatus: entry.paidFees ? "Paid" : "Unpaid",
          checkedIn: true,
          auditionNumber: entry.auditionNumber,
          vocalScore: Number((4.9 - i * 0.1).toFixed(1)),
          actingScore: Number((4.8 - i * 0.08).toFixed(1)),
          danceScore: Number((4.5 - i * 0.07).toFixed(1)),
          stagePresenceScore: Number((4.7 - i * 0.06).toFixed(1)),
          acceptAnyRole: true,
          offBookAgreement: true,
          parentHelpAgreement: true,
          signaturesText: "S,P,Refund,Illness,Character",
        })
        .returning();
    }

    // Assignment
    const existingAssignment = await db
      .select()
      .from(schema.assignments)
      .where(
        and(
          eq(schema.assignments.organizationId, orgId),
          eq(schema.assignments.productionId, activeProd.id),
          eq(schema.assignments.personId, entry.personId),
          eq(schema.assignments.roleId, bpRole.id)
        )
      )
      .limit(1);

    if (existingAssignment.length === 0) {
      await db.insert(schema.assignments).values({
        organizationId: orgId,
        productionId: activeProd.id,
        personId: entry.personId,
        roleId: bpRole.id,
        auditionId: audition.id,
        castTrack: "All",
      });
    }
  }

  // Additive fixtures for Playwright smoke coverage. Existing rows are updated in
  // place so repeated seeds stay deterministic without touching other cast data.
  const mayaCallbackNumber = "150";
  let [mayaAudition] = await db
    .select()
    .from(schema.auditions)
    .where(
      and(
        eq(schema.auditions.organizationId, orgId),
        eq(schema.auditions.productionId, activeProd.id),
        eq(schema.auditions.performerId, mayaTester.id)
      )
    )
    .limit(1);

  if (!mayaAudition) {
    [mayaAudition] = await db
      .insert(schema.auditions)
      .values({
        organizationId: orgId,
        productionId: activeProd.id,
        performerId: mayaTester.id,
        status: "Called Back",
        callbackStatus: "Dance Call",
        checkedIn: true,
        auditionNumber: mayaCallbackNumber,
        song: "Castle on a Cloud",
        acceptAnyRole: true,
      })
      .returning();
  } else {
    [mayaAudition] = await db
      .update(schema.auditions)
      .set({
        status: "Called Back",
        callbackStatus: "Dance Call",
        checkedIn: true,
        auditionNumber: mayaCallbackNumber,
        song: "Castle on a Cloud",
        updatedAt: new Date(),
      })
      .where(eq(schema.auditions.id, mayaAudition.id))
      .returning();
  }

  const kioskProbe = await upsertPerson({
    firstName: "Kiosk",
    lastName: "Probe",
    dateOfBirth: "2013-04-04",
    familyEmail: "kiosk.probe@qa.test",
    roles: ["Student"],
  });

  let [kioskRole] = await db
    .select()
    .from(schema.blueprintRoles)
    .where(
      and(
        eq(schema.blueprintRoles.organizationId, orgId),
        eq(schema.blueprintRoles.masterShowId, activeMasterShow.id),
        eq(schema.blueprintRoles.roleName, "Kiosk Swing")
      )
    )
    .limit(1);

  if (!kioskRole) {
    [kioskRole] = await db
      .insert(schema.blueprintRoles)
      .values({
        organizationId: orgId,
        masterShowId: activeMasterShow.id,
        roleName: "Kiosk Swing",
        roleType: "Ensemble",
        vocalRange: "Mezzo / Tenor",
      })
      .returning();
  }

  const existingKioskAssignment = await db
    .select()
    .from(schema.assignments)
    .where(
      and(
        eq(schema.assignments.organizationId, orgId),
        eq(schema.assignments.productionId, activeProd.id),
        eq(schema.assignments.personId, kioskProbe.id),
        eq(schema.assignments.roleId, kioskRole.id)
      )
    )
    .limit(1);

  if (existingKioskAssignment.length === 0) {
    await db.insert(schema.assignments).values({
      organizationId: orgId,
      productionId: activeProd.id,
      personId: kioskProbe.id,
      roleId: kioskRole.id,
      castTrack: "All",
    });
  }

  // Seed 4 Scenes for Production 1 (Scene 1 has 2 blocking beats + shareWithCast: true)
  const scene1BlockingData: SceneBlockingData = {
    shareWithCast: true,
    stageConfig: {
      widthFt: 36,
      depthFt: 24,
      showGrid: true,
      showApron: true,
    },
    setPieces: [
      {
        id: "set-platform-usc",
        label: "Center Platform",
        shape: "rect",
        x: 38,
        y: 8,
        w: 24,
        h: 10,
        color: "#64748b",
      },
      {
        id: "set-bench-dsl",
        label: "Park Bench",
        shape: "block",
        x: 72,
        y: 46,
        w: 12,
        h: 5,
        color: "#b45309",
      },
    ],
    micAssignments: {
      [String(castEntries[0].personId)]: 1,
      [String(castEntries[1].personId)]: 2,
      [String(castEntries[2].personId)]: 3,
      [String(castEntries[3].personId)]: 4,
    },
    beats: [
      {
        id: "beat-1",
        order: 1,
        label: "Opening Tableau",
        pageRef: "p. 1",
        cueLine: "Lights up on full company as overture resolves",
        notes: "Sam enters DSC on the downbeat; ensemble forms semi-circle behind platform.",
        lightingCue: "LQ-10",
        soundCueNumber: "SQ-01",
        soundCueTitle: "Opening Overture",
        lightingZones: {
          USC: "#f59e0b",
          CS: "#fef3c7",
          DSC: "#fde68a",
        },
        positions: {
          [String(castEntries[0].personId)]: { x: 50, y: 48 },
          [String(castEntries[1].personId)]: { x: 35, y: 34 },
          [String(castEntries[2].personId)]: { x: 65, y: 34 },
          [String(castEntries[3].personId)]: { x: 22, y: 24 },
          [String(castEntries[4].personId)]: { x: 78, y: 24 },
        },
      },
      {
        id: "beat-2",
        order: 2,
        label: "Chorus Cross & Button",
        pageRef: "p. 4",
        cueLine: "\"Welcome to the stage!\" — full cast hits final pose",
        notes: "Sam crosses up onto Center Platform; Co-Lead & Supporting frame DSC.",
        lightingCue: "LQ-12",
        soundCueNumber: "SQ-02",
        soundCueTitle: "Opening Number Button",
        lightingZones: {
          USL: "#60a5fa",
          USC: "#f59e0b",
          USR: "#60a5fa",
          DSC: "#fde68a",
        },
        positions: {
          [String(castEntries[0].personId)]: { x: 50, y: 14 },
          [String(castEntries[1].personId)]: { x: 38, y: 50 },
          [String(castEntries[2].personId)]: { x: 62, y: 50 },
          [String(castEntries[3].personId)]: { x: 24, y: 38 },
          [String(castEntries[4].personId)]: { x: 76, y: 38 },
          [String(castEntries[5].personId)]: { x: 16, y: 22 },
          [String(castEntries[6].personId)]: { x: 84, y: 22 },
        },
      },
    ],
  };

  const sceneSpecs: Array<{
    sceneName: string;
    act: string;
    sceneType: string;
    sortOrder: number;
    pages: string;
    musicLoad: number;
    danceLoad: number;
    blockingLoad: number;
    blockingData?: SceneBlockingData;
  }> = [
    {
      sceneName: "Scene 1: Opening Number",
      act: "Act 1",
      sceneType: "Musical Number",
      sortOrder: 1,
      pages: "pp. 1-8",
      musicLoad: 4,
      danceLoad: 4,
      blockingLoad: 4,
      blockingData: scene1BlockingData,
    },
    {
      sceneName: "Scene 2: The Discovery",
      act: "Act 1",
      sceneType: "Dialogue",
      sortOrder: 2,
      pages: "pp. 9-16",
      musicLoad: 1,
      danceLoad: 0,
      blockingLoad: 4,
    },
    {
      sceneName: "Scene 3: Act 1 Finale",
      act: "Act 1",
      sceneType: "Finale",
      sortOrder: 3,
      pages: "pp. 17-24",
      musicLoad: 5,
      danceLoad: 5,
      blockingLoad: 5,
    },
    {
      sceneName: "Scene 4: Curtain Call",
      act: "Act 2",
      sceneType: "Reprise",
      sortOrder: 4,
      pages: "pp. 45-48",
      musicLoad: 4,
      danceLoad: 3,
      blockingLoad: 2,
    },
  ];

  for (const sc of sceneSpecs) {
    const [existingScene] = await db
      .select()
      .from(schema.scenes)
      .where(
        and(
          eq(schema.scenes.organizationId, orgId),
          eq(schema.scenes.productionId, activeProd.id),
          eq(schema.scenes.sceneName, sc.sceneName)
        )
      )
      .limit(1);

    if (!existingScene) {
      await db.insert(schema.scenes).values({
        organizationId: orgId,
        productionId: activeProd.id,
        sceneName: sc.sceneName,
        act: sc.act,
        sceneType: sc.sceneType,
        sortOrder: sc.sortOrder,
        pages: sc.pages,
        musicLoad: sc.musicLoad,
        danceLoad: sc.danceLoad,
        blockingLoad: sc.blockingLoad,
        blockingData: sc.blockingData ?? ({} as SceneBlockingData),
      });
    } else if (sc.blockingData) {
      await db
        .update(schema.scenes)
        .set({ blockingData: sc.blockingData })
        .where(eq(schema.scenes.id, existingScene.id));
    }
  }

  // Sparse script keyframes for the blocking cue scrubber. An explicit empty
  // token list is a real keyframe: it clears the stage and must not let the
  // earlier company positions leak into the following line.
  const [samForCues] = await db
    .select({ id: schema.people.id })
    .from(schema.people)
    .where(
      and(eq(schema.people.organizationId, orgId), eq(schema.people.fullName, "Sam Tester"))
    )
    .limit(1);
  const [alexForCues] = await db
    .select({ id: schema.people.id })
    .from(schema.people)
    .where(
      and(eq(schema.people.organizationId, orgId), eq(schema.people.fullName, "Alex Rivera"))
    )
    .limit(1);
  const [openingScene] = await db
    .select()
    .from(schema.scenes)
    .where(
      and(
        eq(schema.scenes.organizationId, orgId),
        eq(schema.scenes.productionId, activeProd.id),
        eq(schema.scenes.sceneName, "Scene 1: Opening Number")
      )
    )
    .limit(1);

  if (!samForCues || !alexForCues || !openingScene) {
    throw new Error("QA seed could not resolve cue-script cast or Scene 1.");
  }

  const cueScriptLines: Array<{
    sortOrder: number;
    lineType: "dialogue" | "stage_direction";
    characterName: string | null;
    lineText: string;
    blockingState: ScriptLineBlockingState | null;
  }> = [
    {
      sortOrder: 1,
      lineType: "dialogue",
      characterName: "SAM",
      lineText: "Lights up on the company.",
      blockingState: {
        tokens: [
          {
            id: String(samForCues.id),
            personId: samForCues.id,
            label: "Sam Tester",
            x: 50,
            y: 48,
          },
        ],
      },
    },
    {
      sortOrder: 2,
      lineType: "dialogue",
      characterName: "SAM",
      lineText: "The company holds.",
      blockingState: null,
    },
    {
      sortOrder: 3,
      lineType: "stage_direction",
      characterName: null,
      lineText: "BLACKOUT — the stage is empty.",
      blockingState: { tokens: [] },
    },
    {
      sortOrder: 4,
      lineType: "dialogue",
      characterName: "SAM",
      lineText: "Still dark. Nobody has entered.",
      blockingState: null,
    },
    {
      sortOrder: 5,
      lineType: "dialogue",
      characterName: "ALEX",
      lineText: "Alex crosses alone to center.",
      blockingState: {
        tokens: [
          {
            id: String(alexForCues.id),
            personId: alexForCues.id,
            label: "Alex Rivera",
            x: 32,
            y: 40,
          },
        ],
      },
    },
  ];

  for (const line of cueScriptLines) {
    const [existingLine] = await db
      .select()
      .from(schema.sceneScriptLines)
      .where(
        and(
          eq(schema.sceneScriptLines.organizationId, orgId),
          eq(schema.sceneScriptLines.sceneId, openingScene.id),
          eq(schema.sceneScriptLines.sortOrder, line.sortOrder)
        )
      )
      .limit(1);

    if (!existingLine) {
      await db.insert(schema.sceneScriptLines).values({
        organizationId: orgId,
        sceneId: openingScene.id,
        sortOrder: line.sortOrder,
        lineType: line.lineType,
        characterName: line.characterName,
        lineText: line.lineText,
        blockingState: line.blockingState,
      });
    } else {
      await db
        .update(schema.sceneScriptLines)
        .set({
          lineType: line.lineType,
          characterName: line.characterName,
          lineText: line.lineText,
          blockingState: line.blockingState,
          updatedAt: new Date(),
        })
        .where(eq(schema.sceneScriptLines.id, existingLine.id));
    }
  }

  // Seed 1 upcoming Rehearsal event for Check-In testing
  const rehearsalNotes = "Full Cast Act 1 Blocking & Music Run — QA Check-In Test";
  const existingEvents = await db
    .select()
    .from(schema.events)
    .where(
      and(
        eq(schema.events.organizationId, orgId),
        eq(schema.events.productionId, activeProd.id),
        eq(schema.events.eventType, "Rehearsal")
      )
    )
    .limit(1);

  if (existingEvents.length === 0) {
    await db.insert(schema.events).values({
      organizationId: orgId,
      productionId: activeProd.id,
      eventDate: getUpcomingDateString(1),
      startTime: "5:00 PM",
      endTime: "8:00 PM",
      eventType: "Rehearsal",
      isRequired: true,
      conflictAllowed: true,
      notes: rehearsalNotes,
    });
  }

  console.log(
    `✅ Production 1 ready: "${activeProd.title}" (id=${activeProd.id}, ${castEntries.length + 1} cast, 4 scenes, 5 cue lines, 1 upcoming rehearsal)`
  );

  // 4B. Production 2 (Upcoming): "QA Test Show: Spring Auditions"
  const upcomingMasterShow = await upsertMasterShow("QA Test Show: Spring Auditions");

  let [upcomingProd] = await db
    .select()
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.title, "QA Test Show: Spring Auditions")
      )
    )
    .limit(1);

  if (!upcomingProd) {
    [upcomingProd] = await db
      .insert(schema.productions)
      .values({
        organizationId: orgId,
        masterShowId: upcomingMasterShow.id,
        seasonId: season.id,
        venueId: venue.id,
        title: "QA Test Show: Spring Auditions",
        sessionLabel: "Spring 2027",
        type: "Main Stage",
        status: "Upcoming",
        location: "QA Main Theater",
        productionFee: 150,
        ticketPriceStandard: 18,
        ticketPriceAtDoor: 22,
      })
      .returning();
  }

  await upsertShowTeam(upcomingProd.id, danaDirector.id, directorPosId);
  await upsertShowTeam(upcomingProd.id, milesMusic.id, musicDirPosId);

  const auditionSlotSpecs = [
    { timeLabel: "Friday 5:00 PM", dateTime: `${getUpcomingDateString(10)} 17:00`, capacity: 10 },
    { timeLabel: "Friday 5:30 PM", dateTime: `${getUpcomingDateString(10)} 17:30`, capacity: 10 },
    { timeLabel: "Saturday 10:00 AM", dateTime: `${getUpcomingDateString(11)} 10:00`, capacity: 10 },
  ];

  for (const slot of auditionSlotSpecs) {
    const existingSlot = await db
      .select()
      .from(schema.auditionSlots)
      .where(
        and(
          eq(schema.auditionSlots.organizationId, orgId),
          eq(schema.auditionSlots.productionId, upcomingProd.id),
          eq(schema.auditionSlots.timeLabel, slot.timeLabel)
        )
      )
      .limit(1);

    if (existingSlot.length === 0) {
      await db.insert(schema.auditionSlots).values({
        organizationId: orgId,
        productionId: upcomingProd.id,
        timeLabel: slot.timeLabel,
        dateTime: slot.dateTime,
        capacity: slot.capacity,
      });
    }
  }

  console.log(
    `✅ Production 2 ready: "${upcomingProd.title}" (id=${upcomingProd.id}, 3 audition slots)`
  );

  // Dedicated box-office rows. Status is intentionally not "Active" so this
  // does not replace "QA Test Show: Active" as the tenant's current show.
  async function upsertNamedProduction(input: {
    title: string;
    location: string;
    venueId: number | null;
    ticketPriceStandard: number;
  }) {
    let [production] = await db
      .select()
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.organizationId, orgId),
          eq(schema.productions.title, input.title)
        )
      )
      .limit(1);

    const values = {
      seasonId: season.id,
      venueId: input.venueId,
      title: input.title,
      sessionLabel: "Box Office QA",
      type: "Main Stage",
      status: "On Sale",
      location: input.location,
      ticketPriceStandard: input.ticketPriceStandard,
      ticketPriceAtDoor: input.ticketPriceStandard + 4,
      updatedAt: new Date(),
    };

    if (!production) {
      [production] = await db
        .insert(schema.productions)
        .values({
          organizationId: orgId,
          ...values,
        })
        .returning();
    } else {
      [production] = await db
        .update(schema.productions)
        .set(values)
        .where(eq(schema.productions.id, production.id))
        .returning();
    }

    return production;
  }

  async function upsertPerformance(input: {
    productionId: number;
    label: string;
    performanceDate: string;
    doorsOpenAt: string;
    ticketPrice: number;
    salesOpen: boolean;
    totalInventory: number;
    ticketsSold: number;
  }) {
    let [performance] = await db
      .select()
      .from(schema.performances)
      .where(
        and(
          eq(schema.performances.organizationId, orgId),
          eq(schema.performances.productionId, input.productionId),
          eq(schema.performances.label, input.label)
        )
      )
      .limit(1);

    const values = {
      performanceDate: input.performanceDate,
      doorsOpenAt: input.doorsOpenAt,
      ticketPrice: input.ticketPrice,
      salesOpen: input.salesOpen,
      totalInventory: input.totalInventory,
      ticketsSold: input.ticketsSold,
      updatedAt: new Date(),
    };

    if (!performance) {
      [performance] = await db
        .insert(schema.performances)
        .values({
          organizationId: orgId,
          productionId: input.productionId,
          label: input.label,
          ...values,
        })
        .returning();
    } else {
      [performance] = await db
        .update(schema.performances)
        .set(values)
        .where(eq(schema.performances.id, performance.id))
        .returning();
    }

    return performance;
  }

  let [boxOfficeVenue] = await db
    .select()
    .from(schema.venues)
    .where(
      and(eq(schema.venues.organizationId, orgId), eq(schema.venues.name, "QA Black Box"))
    )
    .limit(1);

  if (!boxOfficeVenue) {
    [boxOfficeVenue] = await db
      .insert(schema.venues)
      .values({
        organizationId: orgId,
        name: "QA Black Box",
        marketingName: "QA Black Box",
        seatingCapacity: 4,
        type: "Black Box",
      })
      .returning();
  }

  const reservedShow = await upsertNamedProduction({
    title: "QA Box Office Evening",
    location: "QA Black Box",
    venueId: boxOfficeVenue.id,
    ticketPriceStandard: 18,
  });
  const generalAdmissionShow = await upsertNamedProduction({
    title: "QA General Admission",
    location: "QA Lecture Hall",
    venueId: null,
    ticketPriceStandard: 12,
  });

  const fridayReserved = await upsertPerformance({
    productionId: reservedShow.id,
    label: "Friday Reserved",
    performanceDate: "2099-06-15",
    doorsOpenAt: "6:30 PM",
    ticketPrice: 18,
    salesOpen: true,
    totalInventory: 40,
    ticketsSold: 0,
  });
  const saturdaySoldOut = await upsertPerformance({
    productionId: reservedShow.id,
    label: "Saturday Sold Out",
    performanceDate: "2099-06-16",
    doorsOpenAt: "6:30 PM",
    ticketPrice: 18,
    salesOpen: true,
    totalInventory: 8,
    ticketsSold: 8,
  });
  const closedPreview = await upsertPerformance({
    productionId: reservedShow.id,
    label: "Closed Preview",
    performanceDate: "2099-06-14",
    doorsOpenAt: "6:00 PM",
    ticketPrice: 18,
    salesOpen: false,
    totalInventory: 20,
    ticketsSold: 0,
  });
  await upsertPerformance({
    productionId: generalAdmissionShow.id,
    label: "Sunday Matinee",
    performanceDate: "2099-07-01",
    doorsOpenAt: "1:00 PM",
    ticketPrice: 12,
    salesOpen: true,
    totalInventory: 30,
    ticketsSold: 0,
  });

  const seatSpecs = [
    { rowLabel: "A", seatNumber: 1, status: "available" },
    { rowLabel: "A", seatNumber: 2, status: "ada" },
    // Seat 3 is a normal venue seat. The Friday hold is a pending order below,
    // because seats.status is venue-wide and must not mean "sold for one show".
    { rowLabel: "A", seatNumber: 3, status: "available" },
    { rowLabel: "A", seatNumber: 4, status: "available" },
  ];
  const seatIds = new Map<number, number>();
  for (const spec of seatSpecs) {
    let [seat] = await db
      .select()
      .from(schema.seats)
      .where(
        and(
          eq(schema.seats.organizationId, orgId),
          eq(schema.seats.venueId, boxOfficeVenue.id),
          eq(schema.seats.section, "Orchestra"),
          eq(schema.seats.rowLabel, spec.rowLabel),
          eq(schema.seats.seatNumber, spec.seatNumber)
        )
      )
      .limit(1);

    if (!seat) {
      [seat] = await db
        .insert(schema.seats)
        .values({
          organizationId: orgId,
          venueId: boxOfficeVenue.id,
          section: "Orchestra",
          rowLabel: spec.rowLabel,
          seatNumber: spec.seatNumber,
          status: spec.status,
          gridX: spec.seatNumber - 1,
          gridY: 0,
        })
        .returning();
    } else {
      [seat] = await db
        .update(schema.seats)
        .set({ status: spec.status, gridX: spec.seatNumber - 1, gridY: 0 })
        .where(eq(schema.seats.id, seat.id))
        .returning();
    }
    seatIds.set(spec.seatNumber, seat.id);
  }

  const boxOfficePerformanceIds = [fridayReserved.id, saturdaySoldOut.id, closedPreview.id];
  const generalAdmissionPerformances = await db
    .select({ id: schema.performances.id })
    .from(schema.performances)
    .where(
      and(
        eq(schema.performances.organizationId, orgId),
        eq(schema.performances.productionId, generalAdmissionShow.id)
      )
    );
  const resetPerformanceIds = [
    ...boxOfficePerformanceIds,
    ...generalAdmissionPerformances.map((row) => row.id),
  ];

  await db
    .delete(schema.tickets)
    .where(
      and(
        eq(schema.tickets.organizationId, orgId),
        eq(schema.tickets.code, "OBT-QA01-E2E1")
      )
    );
  await db
    .delete(schema.tickets)
    .where(inArray(schema.tickets.performanceId, resetPerformanceIds));
  await db
    .delete(schema.ticketOrders)
    .where(
      and(
        eq(schema.ticketOrders.organizationId, orgId),
        inArray(schema.ticketOrders.stripeSessionId, [
          "qa_e2e_confirmed_session",
          "qa_e2e_pending_hold",
        ])
      )
    );
  await db
    .delete(schema.ticketOrders)
    .where(inArray(schema.ticketOrders.performanceId, resetPerformanceIds));

  const confirmedSeatId = seatIds.get(4)!;
  const [confirmedOrder] = await db
    .insert(schema.ticketOrders)
    .values({
      organizationId: orgId,
      productionId: reservedShow.id,
      performanceId: fridayReserved.id,
      buyerName: "Casey Buyer",
      buyerEmail: "buyer-e2e@qa.test",
      quantity: 1,
      unitPriceCents: 1800,
      totalCents: 1800,
      seatIds: [confirmedSeatId],
      status: "paid",
      stripeSessionId: "qa_e2e_confirmed_session",
      emailSentAt: new Date("2099-01-01T00:00:00.000Z"),
    })
    .returning();

  await db.insert(schema.tickets).values({
    organizationId: orgId,
    orderId: confirmedOrder.id,
    productionId: reservedShow.id,
    performanceId: fridayReserved.id,
    code: "OBT-QA01-E2E1",
    qrCodeValue: "openbackstage://qa/ticket/OBT-QA01-E2E1",
    seatId: confirmedSeatId,
    seatLabel: "A-4",
    holderName: "Casey Buyer",
    status: "valid",
  });

  const heldSeatId = seatIds.get(3)!;
  await db.insert(schema.ticketOrders).values({
    organizationId: orgId,
    productionId: reservedShow.id,
    performanceId: fridayReserved.id,
    buyerName: "Hold Probe",
    buyerEmail: "hold-e2e@qa.test",
    quantity: 1,
    unitPriceCents: 1800,
    totalCents: 1800,
    seatIds: [heldSeatId],
    status: "pending",
    stripeSessionId: "qa_e2e_pending_hold",
  });

  const classHold = await upsertPerson({
    firstName: "Harper",
    lastName: "Hold",
    roles: ["Student"],
  });

  let [fullClass] = await db
    .select()
    .from(schema.classes)
    .where(
      and(
        eq(schema.classes.organizationId, orgId),
        eq(schema.classes.className, "QA Full Workshop")
      )
    )
    .limit(1);

  const classValues = {
    className: "QA Full Workshop",
    location: "QA Studio",
    day: "Tuesday",
    timeSlot: "4:00 PM",
    type: "Academy Class",
    status: "Active",
    tuitionCents: 1800,
    capacity: 1,
    waitlistEnabled: false,
    description: "Seeded full class used by checkout validation.",
    updatedAt: new Date(),
  };

  if (!fullClass) {
    [fullClass] = await db
      .insert(schema.classes)
      .values({
        organizationId: orgId,
        ...classValues,
      })
      .returning();
  } else {
    [fullClass] = await db
      .update(schema.classes)
      .set(classValues)
      .where(eq(schema.classes.id, fullClass.id))
      .returning();
  }

  await db
    .delete(schema.classEnrollments)
    .where(eq(schema.classEnrollments.classId, fullClass.id));
  await db.insert(schema.classEnrollments).values({
    organizationId: orgId,
    classId: fullClass.id,
    studentId: classHold.id,
    status: "enrolled",
    paidCents: 0,
  });

  console.log(
    `✅ Box office fixtures ready (reserved show ${reservedShow.id}, confirmed session qa_e2e_confirmed_session, full class ${fullClass.id})`
  );

  // 5. Print Login Credentials Table & Tenant URL
  console.log(`\n🌐 QA Tenant URL: ${QA_URL}`);
  console.log("🔑 Deterministic QA Login Credentials:\n");
  console.table([
    { Email: "admin@qa.test", Name: "QA Admin", Roles: "Admin", Password: QA_PASSWORD_PLAIN },
    { Email: "director@qa.test", Name: "Dana Director", Roles: "Director", Password: QA_PASSWORD_PLAIN },
    { Email: "music@qa.test", Name: "Miles Music", Roles: "Staff (Music Director)", Password: QA_PASSWORD_PLAIN },
    { Email: "checkin@qa.test", Name: "Casey Checkin", Roles: "Check In Team", Password: QA_PASSWORD_PLAIN },
    { Email: "parent@qa.test", Name: "Pat Parent", Roles: "Parent/Guardian (Sam & Maya)", Password: QA_PASSWORD_PLAIN },
  ]);
  console.log("✨ QA tenant seed complete!\n");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("❌ Failed to seed QA tenant:", err);
    process.exit(1);
  });
