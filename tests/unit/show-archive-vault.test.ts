import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addSnapshotToVault,
  assembleShowArchiveSnapshot,
  buildPortableRevivalBundle,
  cloneRevivalBlueprint,
  collectVaultTagSummary,
  computeArchiveCompleteness,
  DEFAULT_SHOW_ARCHIVE_VAULT_STATE,
  filterShowArchives,
  scanForPiiLeaks,
  serializeRevivalBundleJson,
  stripPiiFromText,
  updateSnapshotRevivalMetadata,
  type AssembleShowArchiveInput,
} from "../../app/lib/show-archive-helpers.ts";

function readRepoFile(relativePath: string): string {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

function makeRichProductionInput(
  overrides: Partial<AssembleShowArchiveInput> = {}
): AssembleShowArchiveInput {
  return {
    sourceProductionId: 42,
    sourceMasterShowId: 7,
    archivedAt: "2026-05-15T20:00:00.000Z",
    archivedByRole: "Director",
    title: "Newsies Jr.",
    season: "2025-2026 Season",
    sessionLabel: "Spring 2026",
    productionType: "Main Stage",
    venue: "Civic Center Playhouse",
    licensor: "Music Theatre International",
    firstRehearsalDate: "2026-01-12",
    techWeekStart: "2026-04-20",
    openingNight: "2026-05-01",
    closingNight: "2026-05-10",
    totalCastCount: 38,
    roles: [
      {
        id: 101,
        roleName: "Jack Kelly",
        roleType: "Lead",
        vocalRange: "Tenor / Baritone",
        castingConstraints: "Strong belt, agile mover",
        assignedCount: 1,
      },
      {
        id: 102,
        roleName: "Katherine Plumber",
        roleType: "Lead",
        vocalRange: "Soprano / Mezzo",
        castingConstraints: "Sharp comedic timing",
        assignedCount: 1,
      },
      {
        id: 103,
        roleName: "Crutchie",
        roleType: "Supporting",
        vocalRange: "Alto / Tenor",
        castingConstraints: "Any gender, empathetic presence",
        assignedCount: 1,
      },
      {
        id: 104,
        roleName: "Newsies Ensemble",
        roleType: "Ensemble",
        vocalRange: "Mixed",
        castingConstraints: "High-energy dance ensemble",
        assignedCount: 35,
      },
    ],
    scenes: [
      {
        id: 501,
        sceneName: "Carrying the Banner",
        act: "Act 1",
        sceneType: "Musical Number",
        sceneSize: "Full Cast",
        location: "Manhattan Streets",
        pages: "1-9",
        minimumPerformers: 20,
        sortOrder: 1,
        roleNames: ["Jack Kelly", "Crutchie", "Newsies Ensemble"],
        beats: [
          { lightingCue: "LX 10", soundCueNumber: "SFX 01", soundCueTitle: "Morning Bell" },
          { lightingCue: "LX 12", soundCueNumber: "SFX 02", soundCueTitle: "Street Ambience" },
        ],
        setPieceCount: 4,
      },
      {
        id: 502,
        sceneName: "Watch What Happens",
        act: "Act 1",
        sceneType: "Song",
        sceneSize: "Solo",
        location: "Jacobi's Deli",
        pages: "24-28",
        minimumPerformers: 1,
        sortOrder: 2,
        roleNames: ["Katherine Plumber"],
        beats: [{ lightingCue: "LX 22" }],
        setPieceCount: 2,
      },
      {
        id: 503,
        sceneName: "Pulitzer's Office",
        act: "Act 2",
        sceneType: "Dialogue",
        sceneSize: "Small Group",
        location: "World Building",
        pages: "48-53",
        minimumPerformers: 4,
        sortOrder: 3,
        roleNames: ["Jack Kelly", "Katherine Plumber"],
        beats: [{ soundCueNumber: "SFX 14" }],
        setPieceCount: 3,
      },
    ],
    scriptCueCount: 14,
    creativeTeamRoles: [
      { roleName: "Director", department: "Artistic", headcount: 1 },
      { roleName: "Choreographer", department: "Artistic", headcount: 1 },
      { roleName: "Stage Manager", department: "Production", headcount: 2 },
    ],
    revivalNotes: {
      whatWorked: "Modular rolling towers made Manhattan transitions effortless.",
      budgetTips: "Borrow newspapers from local print shop; rent period caps in bulk.",
      setTips: "Keep rolling scaffolds under 6ft so youth crew can lock casters safely.",
      costumeTips: "Neutral base layers + suspenders sped up quick changes.",
      warningsForNextTime: "Schedule two extra dance rehearsals for Seize the Day.",
      generalSummary: "Crowd-pleasing spring production with strong ensemble engagement.",
      recommendedCastRange: "30-45 performers",
    },
    revivalTags: ["Large-Cast", "Dance Heavy", "crowd-pleaser", "large-cast"],
    ...overrides,
  };
}

describe("Milestone G3: Show Archive & Revival Blueprint Helpers", () => {
  it("assembles an immutable, complete archive snapshot with accurate counts", () => {
    const snapshot = assembleShowArchiveSnapshot(makeRichProductionInput());

    assert.equal(snapshot.schemaVersion, "1.0.0");
    assert.equal(snapshot.metadata.title, "Newsies Jr.");
    assert.equal(snapshot.metadata.year, 2026);
    assert.equal(snapshot.metadata.venue, "Civic Center Playhouse");
    assert.equal(snapshot.totalCastCount, 38);
    assert.equal(snapshot.distinctRoleCount, 4);
    assert.equal(snapshot.tierBreakdown.Lead, 2);
    assert.equal(snapshot.tierBreakdown.Supporting, 1);
    assert.equal(snapshot.tierBreakdown.Ensemble, 1);

    assert.equal(snapshot.blockingSummary.totalScenes, 3);
    assert.equal(snapshot.blockingSummary.musicalNumberCount, 2);
    assert.equal(snapshot.blockingSummary.totalBeats, 4);
    assert.equal(snapshot.blockingSummary.lightingCueCount, 3);
    assert.equal(snapshot.blockingSummary.soundCueCount, 3);
    assert.equal(snapshot.blockingSummary.scriptCueCount, 14);
    assert.equal(snapshot.blockingSummary.setPieceCount, 9);

    assert.deepEqual(snapshot.revivalTags, ["large-cast", "dance-heavy", "crowd-pleaser"]);
    assert.equal(snapshot.completenessScore, 100);
    assert.equal(snapshot.completeness.grade, "Complete");
    assert.equal(snapshot.piiAudit.verifiedClean, true);

    // Immutability verification
    assert.equal(Object.isFrozen(snapshot), true);
    assert.equal(Object.isFrozen(snapshot.metadata), true);
    assert.equal(Object.isFrozen(snapshot.roles), true);
    assert.equal(Object.isFrozen(snapshot.scenes), true);
  });

  it("strictly strips student and family PII from both structured inputs and free-text notes", () => {
    const dirtyInput = makeRichProductionInput({
      roles: [
        {
          roleName: "Jack Kelly",
          roleType: "Lead",
          vocalRange: "Tenor",
          castingConstraints: "Contact parent@example.com or 555-867-5309",
          assignedCount: 1,
          // Forbidden PII keys accidentally passed in raw data:
          email: "student@school.edu",
          phone: "(555) 222-3333",
          dateOfBirth: "2012-04-19",
          medicalNotes: "Severe peanut allergy, carries EpiPen",
          guardianName: "Jane Doe",
          address: "742 Evergreen Terrace",
        },
      ],
      creativeTeamRoles: [
        {
          roleName: "Director",
          department: "Artistic",
          headcount: 1,
          fullName: "Sarah Director",
          email: "director@example.com",
        },
      ],
      revivalNotes: {
        whatWorked:
          "Great opening! Guardian: Mary Smith (555-123-4567) helped sew vests at 123 Oak Ave, Austin, TX 78701.",
        warningsForNextTime:
          "DOB: 03/14/2013 student had asthma inhaler; email mom@family.org for medical notes: peanut allergy.",
      },
      extraMetadata: {
        emergencyContactName: "Bob Parent",
        emergencyContactPhone: "555-999-0000",
        authorizedPickup: [{ name: "Aunt Sue", phone: "555-111-2222" }],
      },
    });

    const snapshot = assembleShowArchiveSnapshot(dirtyInput);
    const serialized = JSON.stringify(snapshot);

    // Verify zero PII leaks in serialized output
    assert.equal(serialized.includes("student@school.edu"), false);
    assert.equal(serialized.includes("parent@example.com"), false);
    assert.equal(serialized.includes("mom@family.org"), false);
    assert.equal(serialized.includes("director@example.com"), false);
    assert.equal(serialized.includes("555-867-5309"), false);
    assert.equal(serialized.includes("555-123-4567"), false);
    assert.equal(serialized.includes("2012-04-19"), false);
    assert.equal(serialized.includes("03/14/2013"), false);
    assert.equal(serialized.includes("123 Oak Ave"), false);
    assert.equal(serialized.includes("742 Evergreen"), false);
    assert.equal(serialized.includes("EpiPen"), false);
    assert.equal(serialized.includes("Sarah Director"), false);
    assert.equal(serialized.includes("Jane Doe"), false);
    assert.equal(serialized.includes("Bob Parent"), false);
    assert.equal(serialized.includes("Mary Smith"), false);

    // Audit flags reflect stripped fields & redacted text tokens, and zero residual leaks
    assert.ok(snapshot.piiAudit.strippedFieldCount >= 8);
    assert.ok(snapshot.piiAudit.redactedTokenCount >= 6);
    assert.equal(snapshot.piiAudit.verifiedClean, true);
    assert.deepEqual(scanForPiiLeaks(snapshot), []);

    // Direct stripPiiFromText sanity check
    const stripped = stripPiiFromText(
      "Reach jane.doe@test.org or (415) 555-0199 at 450 Market St. Medical notes: allergy."
    );
    assert.equal(stripped.cleaned.includes("jane.doe@test.org"), false);
    assert.equal(stripped.cleaned.includes("415"), false);
    assert.equal(stripped.cleaned.includes("450 Market St"), false);
    assert.ok(stripped.redactionCount >= 3);
  });

  it("clones a clean Revival Blueprint with assignments, dates, and old IDs cleared", () => {
    const snapshot = assembleShowArchiveSnapshot(makeRichProductionInput());
    const clone = cloneRevivalBlueprint(snapshot, {
      newTitle: "Newsies Jr. — 2028 Revival",
      targetSeasonLabel: "2027-2028 Season",
      targetSessionLabel: "Spring 2028",
      targetVenue: "Main Auditorium",
    });

    assert.equal(clone.clonedFromSnapshotId, snapshot.snapshotId);
    assert.equal(clone.productionTemplate.title, "Newsies Jr. — 2028 Revival");
    assert.equal(clone.productionTemplate.seasonLabel, "2027-2028 Season");
    assert.equal(clone.productionTemplate.sessionLabel, "Spring 2028");
    assert.equal(clone.productionTemplate.venue, "Main Auditorium");
    assert.equal(clone.productionTemplate.status, "Planning");

    // Strictly cleared dates, assignments, and source production ID
    assert.equal(clone.productionTemplate.firstRehearsalDate, null);
    assert.equal(clone.productionTemplate.techWeekStart, null);
    assert.equal(clone.productionTemplate.openingNight, null);
    assert.equal(clone.productionTemplate.closingNight, null);
    assert.equal(clone.productionTemplate.sourceProductionId, null);
    assert.deepEqual(clone.productionTemplate.assignments, []);

    // Preserved role blueprints, scene structure, creative team, and revival notes
    assert.equal(clone.roleBlueprints.length, 4);
    assert.equal(clone.roleBlueprints[0].roleName, "Jack Kelly");
    assert.equal("id" in clone.roleBlueprints[0], false);
    assert.equal(clone.sceneTemplates.length, 3);
    assert.equal(clone.sceneTemplates[0].sceneName, "Carrying the Banner");
    assert.equal("id" in clone.sceneTemplates[0], false);
    assert.equal(clone.creativeTeamRoles.length, 3);
    assert.equal(clone.revivalNotes.whatWorked, snapshot.revivalNotes.whatWorked);
    assert.deepEqual(clone.revivalTags, [...snapshot.revivalTags]);
    assert.equal(clone.carriedForwardStats.previousCastCount, 38);

    // Portable JSON bundle round-trip
    const bundle = buildPortableRevivalBundle(snapshot);
    assert.equal(bundle.bundleFormat, "staged-revival-bundle");
    const json = serializeRevivalBundleJson(snapshot);
    const reparsed = JSON.parse(json) as { bundleFormat: string; snapshot: unknown; revivalBlueprint: unknown };
    assert.equal(reparsed.bundleFormat, "staged-revival-bundle");
    assert.deepEqual(scanForPiiLeaks(reparsed), []);
  });

  it("computes completeness scores accurately across complete, partial, and minimal edge cases", () => {
    // Empty cast, empty scenes, missing notes, missing tags
    const minimal = assembleShowArchiveSnapshot({
      title: "Barebones Workshop",
      roles: [],
      scenes: [],
      creativeTeamRoles: [],
    });

    assert.equal(minimal.totalCastCount, 0);
    assert.equal(minimal.scenes.length, 0);
    assert.equal(minimal.completenessScore, 5); // Only title (5 pts)
    assert.equal(minimal.completeness.grade, "Minimal");
    assert.ok(minimal.completeness.missingItems.includes("Role blueprint breakdown"));
    assert.ok(minimal.completeness.missingItems.includes("Scene & musical-number breakdown"));
    assert.ok(minimal.completeness.missingItems.includes("Director post-mortem & revival notes"));

    // Updating notes & tags raises completeness score cleanly
    const updated = updateSnapshotRevivalMetadata(minimal, {
      revivalNotes: {
        whatWorked: "Tight one-act pacing",
        budgetTips: "Minimal props required",
        warningsForNextTime: "Add 2 mic packs",
      },
      revivalTags: ["one-act", "small-budget"],
    });
    assert.equal(updated.completenessScore, 25); // 5 + 15 notes + 5 tags
    assert.equal(updated.piiAudit.verifiedClean, true);

    // Direct computeArchiveCompleteness boundary check
    const emptyReport = computeArchiveCompleteness({
      metadata: {
        title: "",
        season: "",
        year: null,
        sessionLabel: "",
        productionType: "",
        venue: "",
        licensor: "",
        firstRehearsalDate: null,
        techWeekStart: null,
        openingNight: null,
        closingNight: null,
      },
      roles: [],
      totalCastCount: 0,
      scenes: [],
      blockingSummary: {
        totalScenes: 0,
        musicalNumberCount: 0,
        totalBeats: 0,
        lightingCueCount: 0,
        soundCueCount: 0,
        scriptCueCount: 0,
        setPieceCount: 0,
      },
      creativeTeamRoles: [],
      revivalNotes: {
        whatWorked: "",
        budgetTips: "",
        setTips: "",
        costumeTips: "",
        warningsForNextTime: "",
        generalSummary: "",
        recommendedCastRange: "",
      },
      revivalTags: [],
    });
    assert.equal(emptyReport.score, 0);
    assert.equal(emptyReport.grade, "Minimal");
  });

  it("filters and sorts archived shows by title, season/year, cast size range, and revival tags", () => {
    const s1 = assembleShowArchiveSnapshot(
      makeRichProductionInput({
        snapshotId: "arch_newsies",
        sourceProductionId: 1,
        title: "Newsies Jr.",
        season: "2025-2026 Season",
        openingNight: "2026-05-01",
        totalCastCount: 40,
        revivalTags: ["large-cast", "dance-heavy"],
        archivedAt: "2026-05-15T12:00:00.000Z",
      })
    );
    const s2 = assembleShowArchiveSnapshot(
      makeRichProductionInput({
        snapshotId: "arch_charlie",
        sourceProductionId: 2,
        title: "You're a Good Man, Charlie Brown",
        season: "2024-2025 Season",
        openingNight: "2025-03-10",
        totalCastCount: 12,
        revivalTags: ["small-cast", "comedy"],
        archivedAt: "2025-03-20T12:00:00.000Z",
      })
    );
    const s3 = assembleShowArchiveSnapshot(
      makeRichProductionInput({
        snapshotId: "arch_annie",
        sourceProductionId: 3,
        title: "Annie Jr.",
        season: "2024-2025 Season",
        openingNight: "2024-11-15",
        totalCastCount: 30,
        revivalTags: ["large-cast", "family-favorite"],
        archivedAt: "2024-12-01T12:00:00.000Z",
      })
    );
    const all = [s1, s2, s3];

    // Query search
    assert.deepEqual(
      filterShowArchives(all, { query: "charlie" }).map((s) => s.snapshotId),
      ["arch_charlie"]
    );

    // Season/year filter
    assert.deepEqual(
      filterShowArchives(all, { seasonOrYear: "2024-2025" }).map((s) => s.snapshotId),
      ["arch_charlie", "arch_annie"]
    );

    // Cast size range
    assert.deepEqual(
      filterShowArchives(all, { minCastSize: 20, maxCastSize: 35 }).map((s) => s.snapshotId),
      ["arch_annie"]
    );

    // Revival tags (all vs any)
    assert.deepEqual(
      filterShowArchives(all, { tags: ["large-cast"] }).map((s) => s.snapshotId),
      ["arch_newsies", "arch_annie"]
    );
    assert.deepEqual(
      filterShowArchives(all, { tags: ["large-cast", "dance-heavy"], tagMatchMode: "all" }).map(
        (s) => s.snapshotId
      ),
      ["arch_newsies"]
    );
    assert.deepEqual(
      filterShowArchives(all, { tags: ["comedy", "dance-heavy"], tagMatchMode: "any" }).map(
        (s) => s.snapshotId
      ),
      ["arch_newsies", "arch_charlie"]
    );

    // Sort by title ascending
    assert.deepEqual(
      filterShowArchives(all, { sortBy: "title_asc" }).map((s) => s.metadata.title),
      ["Annie Jr.", "Newsies Jr.", "You're a Good Man, Charlie Brown"]
    );

    // Tag summary
    const summary = collectVaultTagSummary(all);
    assert.equal(summary[0].tag, "large-cast");
    assert.equal(summary[0].count, 2);
  });

  it("blocks duplicate archive attempts by default and permits them when allowDuplicate is true", () => {
    const first = assembleShowArchiveSnapshot(
      makeRichProductionInput({ snapshotId: "arch_first", sourceProductionId: 99 })
    );
    const added1 = addSnapshotToVault(DEFAULT_SHOW_ARCHIVE_VAULT_STATE, first);
    assert.equal(added1.ok, true);
    if (!added1.ok) return;

    const duplicate = assembleShowArchiveSnapshot(
      makeRichProductionInput({ snapshotId: "arch_second", sourceProductionId: 99 })
    );
    const rejected = addSnapshotToVault(added1.state, duplicate);
    assert.equal(rejected.ok, false);
    if (!rejected.ok) {
      assert.match(rejected.error, /already archived/i);
    }

    const allowed = addSnapshotToVault(added1.state, duplicate, { allowDuplicate: true });
    assert.equal(allowed.ok, true);
    if (allowed.ok) {
      assert.equal(allowed.state.snapshots.length, 2);
    }
  });
});

describe("Milestone G3: Security, Guard Ordering, and Drizzle PII Projection Checks", () => {
  it("guards archive-vault/page.tsx with enforcePagePermission before loading vault data", () => {
    const source = readRepoFile("../../app/[tenant]/(main)/(staff)/archive-vault/page.tsx");
    assert.match(source, /import[\s\S]*enforcePagePermission[\s\S]*from "@\/app\/lib\/page-access"/);
    const guardAt = source.indexOf("enforcePagePermission");
    const permAt = source.indexOf('"manage_casting"', guardAt);
    const loadAt = source.indexOf("getShowArchiveVaultDashboardPg(tenant");
    assert.ok(guardAt >= 0, "missing enforcePagePermission");
    assert.ok(permAt > guardAt, "missing manage_casting permission");
    assert.ok(loadAt > permAt, "vault data loads before enforcePagePermission");
  });

  it("guards archive-vault API route and server actions with requirePermission", () => {
    const apiSource = readRepoFile("../../app/api/archive-vault/route.ts");
    assert.match(apiSource, /import \{ requirePermission \} from "@\/app\/lib\/auth-guard"/);
    assert.ok(apiSource.indexOf('requirePermission(tenant, "manage_casting")') >= 0);

    const actionsSource = readRepoFile("../../app/actions/show-archive-vault.ts");
    assert.match(actionsSource, /import \{ requirePermission \} from "@\/app\/lib\/auth-guard"/);
    assert.ok(actionsSource.includes("requirePermission("));
  });

  it("uses Drizzle column projections and never queries schema.people PII columns in show-archive-vault-repo.ts", () => {
    const repoSource = readRepoFile("../../app/lib/db/show-archive-vault-repo.ts");
    assert.equal(repoSource.includes("schema.people"), false);
    assert.equal(repoSource.includes(".select()"), false, "expected explicit column projections on all queries");
  });
});
