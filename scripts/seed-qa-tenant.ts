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
import { and, eq, inArray, notInArray } from "drizzle-orm";
import { getDb, schema } from "../db/index.ts";
import { sanitizePersonEmail } from "../app/lib/person-email.ts";
import { QA_MULTI_CAMPUS_CLASSES } from "../app/lib/qa-class-catalog.ts";
import { QA_LIFECYCLE_PRODUCTIONS } from "../app/lib/qa-lifecycle-phases.ts";
import {
  QA_SHOW_HISTORY_PRODUCTIONS,
  qaShowHistoryPosterUrl,
} from "../app/lib/qa-show-history.ts";
import {
  QA_ACTIVE_SHOW_TITLE,
  QA_OLD_DUMMY_CAST_NAMES,
  QA_OLD_DUMMY_ROLE_NAMES,
  QA_OLD_PRETEND_SHOW_TITLE,
  SHE_STOOPS_CAST_SPECS,
  buildSheStoopsLicensedScriptDocument,
  buildSheStoopsSeedData,
  getSpotsylvaniaStageProfile,
  type SheStoopsCharacterKey,
} from "./she-stoops-qa-seed.ts";
import type { ShowScriptDocument } from "../src/types/script.ts";

const QA_SLUG = "qa";
const QA_ORG_NAME = "QA & Demo Theater";
const QA_PASSWORD_PLAIN = "test1234";
const QA_URL = "https://qa.open-backstage.org";

function getUpcomingDateString(daysAhead = 1): string {
  const date = new Date();
  date.setDate(date.getDate() + daysAhead);
  return date.toISOString().slice(0, 10);
}

async function upsertQaLicensedScript(
  db: ReturnType<typeof getDb>,
  orgId: number,
  productionId: number,
  document: ShowScriptDocument
) {
  const [existing] = await db
    .select({ id: schema.productionScriptDocuments.id })
    .from(schema.productionScriptDocuments)
    .where(
      and(
        eq(schema.productionScriptDocuments.organizationId, orgId),
        eq(schema.productionScriptDocuments.productionId, productionId)
      )
    )
    .limit(1);

  if (!existing) {
    await db.insert(schema.productionScriptDocuments).values({
      organizationId: orgId,
      productionId,
      document,
    });
    return;
  }

  await db
    .update(schema.productionScriptDocuments)
    .set({ document, updatedAt: new Date() })
    .where(
      and(
        eq(schema.productionScriptDocuments.organizationId, orgId),
        eq(schema.productionScriptDocuments.id, existing.id)
      )
    );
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

  if (org.slug !== QA_SLUG) {
    throw new Error(
      `Refusing to seed non-QA organization "${org.slug}" (expected "${QA_SLUG}").`
    );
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
    heightInches?: number | null;
    tShirtSize?: string | null;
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
          heightInches:
            input.heightInches !== undefined ? input.heightInches : existing.heightInches,
          tShirtSize:
            input.tShirtSize !== undefined ? input.tShirtSize : existing.tShirtSize,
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
        heightInches: input.heightInches ?? null,
        tShirtSize: input.tShirtSize ?? null,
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

  const samTesterSpec = SHE_STOOPS_CAST_SPECS.find((s) => s.isSamTester)!;
  const samTester = await upsertPerson({
    firstName: "Sam",
    lastName: "Tester",
    dateOfBirth: samTesterSpec.dob,
    heightInches: samTesterSpec.heightInches,
    tShirtSize: samTesterSpec.tShirtSize,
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
    heightInches: 54,
    tShirtSize: "Youth S",
    familyEmail: "parent@qa.test",
    familyId: testerFamily.id,
    parent1Id: patParent.id,
    roles: ["Student"],
    passwordHash,
  });

  console.log(
    `✅ Provisioned 7 core accounts (Admin=${qaAdmin.id}, Director=${danaDirector.id}, Music=${milesMusic.id}, CheckIn=${caseyCheckin.id}, Parent=${patParent.id}, Sam=${samTester.id}, Maya=${mayaTester.id})`
  );

  // 3. Seed Core Structure: Season, Venue (with Spotsylvania HS stage_profile), Staff Positions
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

  const spotsylvaniaStageProfile = getSpotsylvaniaStageProfile();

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
        stageProfile: spotsylvaniaStageProfile,
      })
      .returning();
  } else {
    [venue] = await db
      .update(schema.venues)
      .set({
        stageProfile: spotsylvaniaStageProfile,
        updatedAt: new Date(),
      })
      .where(
        and(eq(schema.venues.organizationId, orgId), eq(schema.venues.id, venue.id))
      )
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

  // 4A. Purge old pretend QA show data (strictly scoped to `qa` orgId)
  const legacyProds = await db
    .select({ id: schema.productions.id, title: schema.productions.title })
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.title, QA_OLD_PRETEND_SHOW_TITLE)
      )
    );
  if (legacyProds.length > 0) {
    await db
      .delete(schema.productions)
      .where(
        and(
          eq(schema.productions.organizationId, orgId),
          inArray(
            schema.productions.id,
            legacyProds.map((p) => p.id)
          )
        )
      );
    console.log(
      `🧹 Purged ${legacyProds.length} legacy pretend QA production(s) ("${QA_OLD_PRETEND_SHOW_TITLE}") and cascaded child rows.`
    );
  }

  const legacyShows = await db
    .select({ id: schema.masterShows.id })
    .from(schema.masterShows)
    .where(
      and(
        eq(schema.masterShows.organizationId, orgId),
        eq(schema.masterShows.title, QA_OLD_PRETEND_SHOW_TITLE)
      )
    );
  if (legacyShows.length > 0) {
    await db
      .delete(schema.masterShows)
      .where(
        and(
          eq(schema.masterShows.organizationId, orgId),
          inArray(
            schema.masterShows.id,
            legacyShows.map((s) => s.id)
          )
        )
      );
  }

  await db
    .delete(schema.blueprintRoles)
    .where(
      and(
        eq(schema.blueprintRoles.organizationId, orgId),
        inArray(schema.blueprintRoles.roleName, [...QA_OLD_DUMMY_ROLE_NAMES])
      )
    );

  await db
    .delete(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, orgId),
        inArray(schema.people.fullName, [...QA_OLD_DUMMY_CAST_NAMES])
      )
    );

  // 4A. Production 1 (Active): "She Stoops to Conquer" (Oliver Goldsmith, Acts I-V & Epilogue)
  let [activeMasterShow] = await db
    .select()
    .from(schema.masterShows)
    .where(
      and(
        eq(schema.masterShows.organizationId, orgId),
        eq(schema.masterShows.title, QA_ACTIVE_SHOW_TITLE)
      )
    )
    .limit(1);

  if (!activeMasterShow) {
    [activeMasterShow] = await db
      .insert(schema.masterShows)
      .values({
        organizationId: orgId,
        title: QA_ACTIVE_SHOW_TITLE,
        licensor: "Public Domain (Oliver Goldsmith, 1773)",
        minimumCast: 12,
        maximumCast: 25,
        vocalDifficulty: 2,
        royaltyEstimate: 0,
        brandStrength: 5,
        staffingTier: "Main Stage",
        contentTags: ["Comedy of Manners", "Classic", "Family Friendly", "QA Demo"],
      })
      .returning();
  }

  let [activeProd] = await db
    .select()
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, orgId),
        eq(schema.productions.title, QA_ACTIVE_SHOW_TITLE)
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
        title: QA_ACTIVE_SHOW_TITLE,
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
  } else {
    [activeProd] = await db
      .update(schema.productions)
      .set({
        masterShowId: activeMasterShow.id,
        seasonId: season.id,
        venueId: venue.id,
        status: "Active",
        location: "QA Main Theater",
        castPublishedAt: activeProd.castPublishedAt ?? new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.productions.organizationId, orgId),
          eq(schema.productions.id, activeProd.id)
        )
      )
      .returning();
  }

  const directorPosId = positionByName.get("Director")!;
  const musicDirPosId = positionByName.get("Music Director")!;

  await upsertShowTeam(activeProd.id, danaDirector.id, directorPosId);
  await upsertShowTeam(activeProd.id, milesMusic.id, musicDirPosId);

  // Seed complete She Stoops to Conquer cast (19 speaking roles + realistic height/build)
  const personIdByKey = new Map<SheStoopsCharacterKey, number>();
  const roleIdByKey = new Map<SheStoopsCharacterKey, number>();
  const seededRoleIds: number[] = [];

  for (let i = 0; i < SHE_STOOPS_CAST_SPECS.length; i += 1) {
    const spec = SHE_STOOPS_CAST_SPECS[i];

    const person = spec.isSamTester
      ? samTester
      : await upsertPerson({
          firstName: spec.firstName,
          lastName: spec.lastName,
          dateOfBirth: spec.dob,
          heightInches: spec.heightInches,
          tShirtSize: spec.tShirtSize,
          familyEmail: spec.isKioskProbe
            ? "kiosk.probe@qa.test"
            : `${spec.firstName.toLowerCase()}.${spec.lastName.toLowerCase()}@qa.test`,
          roles: ["Student"],
        });

    personIdByKey.set(spec.key, person.id);

    let [bpRole] = await db
      .select()
      .from(schema.blueprintRoles)
      .where(
        and(
          eq(schema.blueprintRoles.organizationId, orgId),
          eq(schema.blueprintRoles.masterShowId, activeMasterShow.id),
          eq(schema.blueprintRoles.roleName, spec.roleName)
        )
      )
      .limit(1);

    if (!bpRole) {
      [bpRole] = await db
        .insert(schema.blueprintRoles)
        .values({
          organizationId: orgId,
          masterShowId: activeMasterShow.id,
          roleName: spec.roleName,
          roleType: spec.roleType,
          vocalRange: spec.vocalRange,
        })
        .returning();
    } else {
      [bpRole] = await db
        .update(schema.blueprintRoles)
        .set({
          roleType: spec.roleType,
          vocalRange: spec.vocalRange,
        })
        .where(eq(schema.blueprintRoles.id, bpRole.id))
        .returning();
    }

    roleIdByKey.set(spec.key, bpRole.id);
    seededRoleIds.push(bpRole.id);

    let auditionId: number | null = null;
    if (spec.auditionNumber !== null) {
      let [audition] = await db
        .select()
        .from(schema.auditions)
        .where(
          and(
            eq(schema.auditions.organizationId, orgId),
            eq(schema.auditions.productionId, activeProd.id),
            eq(schema.auditions.performerId, person.id)
          )
        )
        .limit(1);

      if (!audition) {
        [audition] = await db
          .insert(schema.auditions)
          .values({
            organizationId: orgId,
            productionId: activeProd.id,
            performerId: person.id,
            status: "Cast",
            paidFees: spec.paidFees,
            productionFeeStatus: spec.paidFees ? "Paid" : "Unpaid",
            checkedIn: true,
            auditionNumber: spec.auditionNumber,
            vocalScore: Number(Math.max(3.2, 4.9 - i * 0.08).toFixed(1)),
            actingScore: Number(Math.max(3.4, 4.8 - i * 0.06).toFixed(1)),
            danceScore: Number(Math.max(3.1, 4.5 - i * 0.06).toFixed(1)),
            stagePresenceScore: Number(Math.max(3.3, 4.7 - i * 0.05).toFixed(1)),
            acceptAnyRole: true,
            offBookAgreement: true,
            parentHelpAgreement: true,
            signaturesText: "S,P,Refund,Illness,Character",
          })
          .returning();
      }
      auditionId = audition.id;
    }

    const existingAssignment = await db
      .select()
      .from(schema.assignments)
      .where(
        and(
          eq(schema.assignments.organizationId, orgId),
          eq(schema.assignments.productionId, activeProd.id),
          eq(schema.assignments.personId, person.id),
          eq(schema.assignments.roleId, bpRole.id)
        )
      )
      .limit(1);

    if (existingAssignment.length === 0) {
      await db.insert(schema.assignments).values({
        organizationId: orgId,
        productionId: activeProd.id,
        personId: person.id,
        roleId: bpRole.id,
        auditionId,
        castTrack: "All",
      });
    }
  }

  // Remove any stale assignments on the active show outside the seeded She Stoops roles
  if (seededRoleIds.length > 0) {
    await db
      .delete(schema.assignments)
      .where(
        and(
          eq(schema.assignments.organizationId, orgId),
          eq(schema.assignments.productionId, activeProd.id),
          notInArray(schema.assignments.roleId, seededRoleIds)
        )
      );
  }

  // Additive callback fixture for Playwright smoke coverage (Maya Tester #150)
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

  // Parse all 5 Markdown acts and seed scenes, 2D/3D blocking beats, and script lines
  const sheStoops = buildSheStoopsSeedData(personIdByKey);
  const targetSceneNames = sheStoops.scenes.map((s) => s.sceneName);

  // Remove any stale scenes from older seeds on this production
  await db
    .delete(schema.scenes)
    .where(
      and(
        eq(schema.scenes.organizationId, orgId),
        eq(schema.scenes.productionId, activeProd.id),
        notInArray(schema.scenes.sceneName, targetSceneNames)
      )
    );

  let threePigeonsSceneId: number | null = null;
  for (const sc of sheStoops.scenes) {
    const blueprintRoleIds = sc.featuredRoles
      .map((key) => roleIdByKey.get(key))
      .filter((id): id is number => typeof id === "number");

    let [sceneRow] = await db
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

    if (!sceneRow) {
      [sceneRow] = await db
        .insert(schema.scenes)
        .values({
          organizationId: orgId,
          productionId: activeProd.id,
          sceneName: sc.sceneName,
          act: sc.act,
          location: sc.location,
          sceneType: sc.sceneType,
          sortOrder: sc.sortOrder,
          pages: sc.pages,
          musicLoad: sc.musicLoad,
          danceLoad: sc.danceLoad,
          blockingLoad: sc.blockingLoad,
          blueprintRoleIds,
          blockingData: sc.blockingData,
        })
        .returning();
    } else {
      [sceneRow] = await db
        .update(schema.scenes)
        .set({
          act: sc.act,
          location: sc.location,
          sceneType: sc.sceneType,
          sortOrder: sc.sortOrder,
          pages: sc.pages,
          musicLoad: sc.musicLoad,
          danceLoad: sc.danceLoad,
          blockingLoad: sc.blockingLoad,
          blueprintRoleIds,
          blockingData: sc.blockingData,
        })
        .where(
          and(
            eq(schema.scenes.organizationId, orgId),
            eq(schema.scenes.id, sceneRow.id)
          )
        )
        .returning();
    }

    if (sc.key === "act1-sc2") {
      threePigeonsSceneId = sceneRow.id;
    }

    // Replace scene_script_lines cleanly so re-seeding stays idempotent
    await db
      .delete(schema.sceneScriptLines)
      .where(
        and(
          eq(schema.sceneScriptLines.organizationId, orgId),
          eq(schema.sceneScriptLines.sceneId, sceneRow.id)
        )
      );

    if (sc.scriptLines.length > 0) {
      await db.insert(schema.sceneScriptLines).values(
        sc.scriptLines.map((line) => ({
          organizationId: orgId,
          sceneId: sceneRow.id,
          sortOrder: line.sortOrder,
          lineType: line.lineType,
          characterName: line.characterName,
          lineText: line.lineText,
          blockingState: line.blockingState,
        }))
      );
    }
  }

  // Publish the same parsed script to the Script Reader. Scoped to this QA
  // production only — the seeder already refused every non-`qa` organization.
  if (org.slug !== QA_SLUG || activeProd.title !== QA_ACTIVE_SHOW_TITLE) {
    throw new Error(
      `Refusing to attach the She Stoops licensed script to org "${org.slug}" production "${activeProd.title}".`
    );
  }
  const licensedScript = buildSheStoopsLicensedScriptDocument(sheStoops, {
    productionId: String(activeProd.id),
    blueprintRoleIdByKey: roleIdByKey,
  });
  await upsertQaLicensedScript(db, orgId, activeProd.id, licensedScript);

  // Seed 1 upcoming Rehearsal event for Check-In testing
  const rehearsalNotes = "Full Cast Act I Blocking & Music Run — She Stoops to Conquer QA Check-In Test";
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
    `✅ Production 1 ready: "${activeProd.title}" (id=${activeProd.id}, venue stage=${spotsylvaniaStageProfile.stagePresetId})`
  );
  console.log(
    `   📊 Seeded counts: ${sheStoops.summary.roles} roles, ${sheStoops.summary.cast} cast, ${sheStoops.summary.scenes} scenes, ${sheStoops.summary.scriptLines} script lines (${sheStoops.summary.dialogueLines} dialogue, ${sheStoops.summary.stageDirectionLines} directions, ${sheStoops.summary.lyricLines} lyrics), ${sheStoops.summary.blockingBeats} blocking beats, ${sheStoops.summary.scriptKeyframes} script keyframes, licensed script ${licensedScript.scenes.length} scenes / ${licensedScript.licenseStatus}`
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
  // does not replace "She Stoops to Conquer" as the tenant's current show.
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
    tuitionCents: 20000,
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

  // Seed 3 church campuses × 5 classes (15 classes total, Mon 6:00–8:00 PM / Tue 6:30–8:30 PM, $200–$300/season)
  let seededClassCount = 0;
  for (const spec of QA_MULTI_CAMPUS_CLASSES) {
    const [existingClass] = await db
      .select()
      .from(schema.classes)
      .where(
        and(
          eq(schema.classes.organizationId, orgId),
          eq(schema.classes.className, spec.className),
          eq(schema.classes.location, spec.location)
        )
      )
      .limit(1);

    const values = {
      className: spec.className,
      location: spec.location,
      day: spec.day,
      timeSlot: spec.timeSlot,
      minAge: spec.minAge,
      maxAge: spec.maxAge,
      type: spec.type,
      status: "Active",
      tuitionCents: spec.tuitionCents,
      capacity: spec.capacity,
      waitlistEnabled: true,
      description: spec.description,
      objectives: spec.objectives,
      updatedAt: new Date(),
    };

    if (!existingClass) {
      await db.insert(schema.classes).values({ organizationId: orgId, ...values });
    } else {
      await db
        .update(schema.classes)
        .set(values)
        .where(eq(schema.classes.id, existingClass.id));
    }
    seededClassCount++;
  }

  // Seed 3 lifecycle-stage productions (Show A: Auditions Open, Show B: In Rehearsal, Show C: Tech / Show Week)
  const resetAuditionDemo = process.argv.includes("--reset-audition-demo");
  let showAId: number | null = null;
  for (const phase of QA_LIFECYCLE_PRODUCTIONS) {
    let [phaseProd] = await db
      .select()
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.organizationId, orgId),
          eq(schema.productions.title, phase.title)
        )
      )
      .limit(1);

    const phaseValues = {
      title: phase.title,
      type: phase.type,
      status: phase.status,
      updatedAt: new Date(),
    };

    if (!phaseProd) {
      [phaseProd] = await db
        .insert(schema.productions)
        .values({ organizationId: orgId, ...phaseValues })
        .returning();
    } else {
      [phaseProd] = await db
        .update(schema.productions)
        .set(phaseValues)
        .where(eq(schema.productions.id, phaseProd.id))
        .returning();
    }

    if (phase.key === "auditions_open") {
      showAId = phaseProd.id;
    }
  }

  if (resetAuditionDemo && showAId !== null) {
    await db
      .delete(schema.auditions)
      .where(
        and(
          eq(schema.auditions.organizationId, orgId),
          eq(schema.auditions.productionId, showAId)
        )
      );
    console.log(`♻️  Reset test audition submissions for Show A (productionId=${showAId})`);
  }

  console.log(
    `✅ Box office & academy fixtures ready (reserved show ${reservedShow.id}, confirmed session qa_e2e_confirmed_session, full class ${fullClass.id}, multi-campus classes=${seededClassCount}, lifecycle phases=${QA_LIFECYCLE_PRODUCTIONS.length})`
  );

  // Historical QA productions for the member show-history carousel.
  // Fake titles, fake cast names, and generated posters with no photographs.
  let seededHistoryCount = 0;
  for (const spec of QA_SHOW_HISTORY_PRODUCTIONS) {
    let [historySeason] = await db
      .select()
      .from(schema.seasons)
      .where(
        and(
          eq(schema.seasons.organizationId, orgId),
          eq(schema.seasons.name, spec.seasonName)
        )
      )
      .limit(1);
    if (!historySeason) {
      [historySeason] = await db
        .insert(schema.seasons)
        .values({
          organizationId: orgId,
          name: spec.seasonName,
          status: "Archived",
        })
        .returning();
    }

    const historyMaster = await upsertMasterShow(spec.title);
    const posterUrl = qaShowHistoryPosterUrl(spec.posterFile);

    let [historyProd] = await db
      .select()
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.organizationId, orgId),
          eq(schema.productions.title, spec.title),
          eq(schema.productions.sessionLabel, spec.sessionLabel)
        )
      )
      .limit(1);

    const historyValues = {
      masterShowId: historyMaster.id,
      seasonId: historySeason.id,
      venueId: venue.id,
      title: spec.title,
      sessionLabel: spec.sessionLabel,
      type: "Main Stage",
      status: "Archived",
      location: "QA Main Theater",
      showImageUrl: posterUrl,
      historicalCastSize: spec.historicalCastSize,
      openingNight: spec.openingNight,
      closingNight: spec.closingNight,
      castPublishedAt: new Date(`${spec.openingNight}T00:00:00Z`),
      updatedAt: new Date(),
    };

    if (!historyProd) {
      [historyProd] = await db
        .insert(schema.productions)
        .values({
          organizationId: orgId,
          ...historyValues,
        })
        .returning();
    } else {
      [historyProd] = await db
        .update(schema.productions)
        .set(historyValues)
        .where(eq(schema.productions.id, historyProd.id))
        .returning();
    }

    for (const member of spec.cast) {
      const person = await upsertPerson({
        firstName: member.firstName,
        lastName: member.lastName,
        email: `history.${member.firstName}.${member.lastName}@qa.test`.toLowerCase(),
        roles: ["Alumni"],
      });

      let [role] = await db
        .select()
        .from(schema.blueprintRoles)
        .where(
          and(
            eq(schema.blueprintRoles.organizationId, orgId),
            eq(schema.blueprintRoles.masterShowId, historyMaster.id),
            eq(schema.blueprintRoles.roleName, member.roleName)
          )
        )
        .limit(1);
      if (!role) {
        [role] = await db
          .insert(schema.blueprintRoles)
          .values({
            organizationId: orgId,
            masterShowId: historyMaster.id,
            roleName: member.roleName,
            roleType: "Cast",
          })
          .returning();
      }

      const existingAssignment = await db
        .select({ id: schema.assignments.id })
        .from(schema.assignments)
        .where(
          and(
            eq(schema.assignments.organizationId, orgId),
            eq(schema.assignments.productionId, historyProd.id),
            eq(schema.assignments.personId, person.id),
            eq(schema.assignments.roleId, role.id)
          )
        )
        .limit(1);
      if (existingAssignment.length === 0) {
        await db.insert(schema.assignments).values({
          organizationId: orgId,
          productionId: historyProd.id,
          personId: person.id,
          roleId: role.id,
          castTrack: "All",
        });
      }
    }

    for (const media of spec.media) {
      const mediaUrl = qaShowHistoryPosterUrl(media.fileName);
      const [existingAsset] = await db
        .select({ id: schema.assets.id })
        .from(schema.assets)
        .where(
          and(
            eq(schema.assets.organizationId, orgId),
            eq(schema.assets.productionId, historyProd.id),
            eq(schema.assets.name, media.caption)
          )
        )
        .limit(1);
      if (!existingAsset) {
        await db.insert(schema.assets).values({
          organizationId: orgId,
          productionId: historyProd.id,
          name: media.caption,
          url: mediaUrl,
          type: media.type,
        });
      } else {
        await db
          .update(schema.assets)
          .set({ url: mediaUrl, type: media.type })
          .where(eq(schema.assets.id, existingAsset.id));
      }
    }

    seededHistoryCount++;
  }
  console.log(`✅ Show history fixtures ready (${seededHistoryCount} archived QA productions)`);

  // 5. Print Login Credentials Table & Tenant URL
  console.log(`\n🌐 QA Tenant URL: ${QA_URL}`);
  if (threePigeonsSceneId !== null) {
    console.log(
      `🕺 3D Choreography Demo (Three Jolly Pigeons): ${QA_URL}/production/${activeProd.id}/blocking?scene=${threePigeonsSceneId}&view=3d&beat=a1s2-m1`
    );
  }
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

export async function seedQaTenant() {
  return main();
}

const isDirectCli =
  typeof process !== "undefined" &&
  Array.isArray(process.argv) &&
  process.argv.some((arg) => arg.includes("seed-qa-tenant"));

if (isDirectCli) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error("❌ Failed to seed QA tenant:", err);
      process.exit(1);
    });
}
