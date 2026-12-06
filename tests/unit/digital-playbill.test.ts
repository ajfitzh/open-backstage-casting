import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  assembleDigitalPlaybill,
  buildPerformerInitials,
  buildPlaybillPublicPath,
  classifyRoleTier,
  normalizeDigitalPlaybillConfig,
  sanitizePlaybillText,
  sanitizePlaybillUrl,
  type DigitalPlaybillInput,
} from "../../app/lib/digital-playbill-helpers.ts";

function createSampleInput(): DigitalPlaybillInput {
  return {
    productionId: 42,
    tenantSlug: "cytfred",
    organizationName: "CYT Fredericksburg",
    organizationLogoUrl: "https://cdn.example.org/logo.png",
    accentColor: "#f59e0b",
    title: "The Music Man Jr.",
    seasonName: "2026-2027 Season",
    sessionLabel: "Fall 2026",
    productionType: "Main Stage",
    venueName: "Riverside Center",
    venueAddress: "95 Riverside Pkwy, Fredericksburg, VA",
    openingNight: "Nov 12, 2026",
    closingNight: "Nov 15, 2026",
    showImageUrl: "https://cdn.example.org/music-man.jpg",
    performances: [
      {
        id: 2,
        label: "Saturday Matinee",
        performanceDate: "2026-11-14 14:00",
        doorsOpenAt: "13:30",
      },
      {
        id: 1,
        label: "Opening Night",
        performanceDate: "2026-11-12 19:00",
        doorsOpenAt: "18:30",
      },
    ],
    castAssignments: [
      {
        assignmentId: 101,
        personId: 1,
        actorName: "Liam Carter",
        roleName: "Harold Hill",
        roleType: "Lead",
        castTrack: "Cast A",
        billingOrder: 1,
        headshotUrl: "https://cdn.example.org/liam.jpg",
        programBio: "Liam is excited for his fifth production!",
        congratsAd: "Break a leg, Liam! Love, Mom & Dad",
      },
      {
        assignmentId: 102,
        personId: 2,
        actorName: "Noah Bennett",
        roleName: "Harold Hill",
        roleType: "Lead",
        castTrack: "Cast B",
        billingOrder: 1,
        headshotUrl: null,
        programBio: null,
        editedBio: "Noah loves musical theater and jazz band.",
      },
      {
        assignmentId: 103,
        personId: 3,
        actorName: "Maya Lin",
        roleName: "Marian Paroo",
        roleType: "Principal",
        castTrack: "All",
        billingOrder: 2,
        headshotUrl: "https://cdn.example.org/maya.jpg",
        programBio: null,
        editedBio: null,
      },
      {
        assignmentId: 104,
        personId: 4,
        actorName: "Ethan Brooks",
        roleName: "Mayor Shinn",
        roleType: "Supporting",
        castTrack: "All",
        billingOrder: 3,
        headshotUrl: "",
        programBio: "Ethan enjoys comedy roles.",
      },
      {
        assignmentId: 105,
        personId: 5,
        actorName: "Chloe Davis",
        roleName: "River City Townspeople",
        roleType: "Ensemble",
        castTrack: "All",
        billingOrder: 10,
        headshotUrl: null,
        programBio: null,
      },
    ],
    crewMembers: [
      {
        id: 201,
        personId: 50,
        name: "Sarah Jenkins",
        roleName: "Director",
        department: "Direction",
        headshotUrl: "https://cdn.example.org/sarah.jpg",
        bio: "Sarah has directed 20+ youth musicals.",
      },
      {
        id: 202,
        personId: 51,
        name: "Marcus Reed",
        roleName: "Lighting Designer",
        department: null,
        headshotUrl: null,
      },
      {
        id: 203,
        personId: 52,
        name: "Elena Vance",
        roleName: "Music Director",
        department: null,
      },
    ],
    scenes: [
      {
        id: 302,
        sceneName: "Ya Got Trouble",
        act: "1",
        sceneType: "Musical Number",
        location: "Main Street",
        sortOrder: 2,
      },
      {
        id: 301,
        sceneName: "Rock Island",
        act: "1",
        sceneType: "Song",
        location: "Train Car",
        sortOrder: 1,
      },
      {
        id: 303,
        sceneName: "The Footbridge",
        act: "2",
        sceneType: "Scene",
        location: "Footbridge",
        sortOrder: 1,
      },
      {
        id: 304,
        sceneName: "Seventy-Six Trombones (Finale)",
        act: "2",
        sceneType: "Musical Number",
        location: "Town Square",
        sortOrder: 2,
      },
    ],
  };
}

describe("Digital Playbill helpers (Milestone F1)", () => {
  it("assembles cover metadata, cast tiers, double-casting, program acts, and crew departments", () => {
    const playbill = assembleDigitalPlaybill(createSampleInput(), {
      directorsNote: "Welcome to River City!\n\nWe are so proud of this cast.",
      directorsNoteAuthor: "Sarah Jenkins, Director",
      acknowledgments: "Thank you to our parent volunteers.",
      sponsors: ["Fredericksburg Arts Council", "Main Street Bakery"],
      runtimeNote: "Approx. 90 minutes",
      intermissionNote: "One 15-minute intermission",
    });

    assert.equal(playbill.cover.title, "The Music Man Jr.");
    assert.equal(playbill.cover.dateRangeLabel, "Nov 12, 2026 – Nov 15, 2026");
    assert.equal(playbill.cover.venueName, "Riverside Center");
    assert.equal(playbill.cover.performances[0].label, "Opening Night");
    assert.equal(playbill.directorsNote.visible, true);
    assert.equal(playbill.directorsNote.author, "Sarah Jenkins, Director");

    // Cast grouping by tier
    assert.equal(playbill.castSection.visible, true);
    assert.equal(playbill.castSection.hasDoubleCasting, true);
    assert.deepEqual(playbill.castSection.availableTracks, ["Cast A", "Cast B"]);
    assert.equal(playbill.castSection.totalPerformers, 5);
    assert.deepEqual(
      playbill.castSection.groups.map((g) => g.tier),
      ["principal", "supporting", "ensemble"]
    );

    // Double-cast Harold Hill role
    const harold = playbill.castSection.groups[0].roles.find(
      (r) => r.roleName === "Harold Hill"
    );
    assert.ok(harold);
    assert.equal(harold.isDoubleCast, true);
    assert.equal(harold.performers.length, 2);
    assert.equal(harold.performers[0].castTrack, "Cast A");
    assert.equal(harold.performers[1].castTrack, "Cast B");

    // Program acts sorted Act 1 -> Act 2 and by sortOrder
    assert.equal(playbill.programSection.visible, true);
    assert.equal(playbill.programSection.totalEntries, 4);
    assert.equal(playbill.programSection.musicalNumberCount, 3);
    assert.deepEqual(
      playbill.programSection.acts.map((a) => a.actLabel),
      ["Act 1", "Act 2"]
    );
    assert.equal(playbill.programSection.acts[0].entries[0].title, "Rock Island");
    assert.equal(playbill.programSection.acts[0].entries[1].title, "Ya Got Trouble");
    assert.equal(playbill.programSection.acts[1].entries[0].isMusicalNumber, false);

    // Crew departments ordered Direction -> Music Direction -> Design & Technical
    assert.equal(playbill.crewSection.visible, true);
    assert.deepEqual(
      playbill.crewSection.departments.map((d) => d.department),
      ["Direction", "Music Direction", "Design & Technical"]
    );

    // Tabs populated in expected order
    assert.deepEqual(
      playbill.tabs.map((t) => t.id),
      ["cast", "bios", "program", "crew"]
    );
    assert.equal(playbill.tabs[2].label, "Songs & Scenes");

    // Acknowledgments & sponsors
    assert.equal(playbill.acknowledgmentsSection.visible, true);
    assert.deepEqual(playbill.acknowledgmentsSection.sponsors, [
      "Fredericksburg Arts Council",
      "Main Street Bakery",
    ]);
  });

  it("supports billing and alphabetical cast grouping modes", () => {
    const input = createSampleInput();

    const byBilling = assembleDigitalPlaybill(input, {
      castGroupingMode: "billing",
    });
    assert.equal(byBilling.castSection.groups.length, 1);
    assert.equal(byBilling.castSection.groups[0].id, "billing");
    assert.deepEqual(
      byBilling.castSection.groups[0].roles.map((r) => r.roleName),
      ["Harold Hill", "Marian Paroo", "Mayor Shinn", "River City Townspeople"]
    );

    const byAlpha = assembleDigitalPlaybill(input, {
      castGroupingMode: "alphabetical",
    });
    assert.equal(byAlpha.castSection.groups.length, 1);
    assert.equal(byAlpha.castSection.groups[0].id, "alphabetical");
    assert.deepEqual(
      byAlpha.castSection.groups[0].roles.map((r) => r.roleName),
      ["Harold Hill", "Marian Paroo", "Mayor Shinn", "River City Townspeople"]
    );
  });

  it("provides graceful fallbacks for missing bios and missing headshots", () => {
    const playbill = assembleDigitalPlaybill(createSampleInput());

    const maya = playbill.biosSection.entries.find((e) => e.actorName === "Maya Lin");
    assert.ok(maya);
    assert.equal(maya.hasHeadshot, true);
    assert.equal(maya.hasBio, false);
    assert.equal(maya.bio, null);
    assert.match(maya.bioFallback, /Maya Lin is thrilled to appear as Marian Paroo/);

    const noah = playbill.biosSection.entries.find((e) => e.actorName === "Noah Bennett");
    assert.ok(noah);
    assert.equal(noah.hasHeadshot, false);
    assert.equal(noah.headshotUrl, null);
    assert.equal(noah.initials, "NB");
    assert.equal(noah.hasBio, true);
    assert.equal(noah.bio, "Noah loves musical theater and jazz band.");

    assert.equal(buildPerformerInitials("Madonna"), "MA");
    assert.equal(buildPerformerInitials("   "), "?");
  });

  it("respects section visibility toggles and strips headshots when showHeadshots is false", () => {
    const playbill = assembleDigitalPlaybill(createSampleInput(), {
      directorsNote: "Hidden note",
      acknowledgments: "Hidden thanks",
      sponsors: ["Hidden Sponsor"],
      visibility: {
        showDirectorsNote: false,
        showCastList: true,
        showCastBios: false,
        showHeadshots: false,
        showCreativeTeam: false,
        showMusicalNumbers: false,
        showAcknowledgments: false,
      },
    });

    assert.equal(playbill.directorsNote.visible, false);
    assert.equal(playbill.directorsNote.body, null);
    assert.equal(playbill.castSection.visible, true);
    assert.equal(playbill.biosSection.visible, false);
    assert.equal(playbill.biosSection.showHeadshots, false);
    assert.equal(playbill.programSection.visible, false);
    assert.equal(playbill.crewSection.visible, false);
    assert.equal(playbill.acknowledgmentsSection.visible, false);
    assert.deepEqual(
      playbill.tabs.map((t) => t.id),
      ["cast"]
    );

    // Every headshot URL should be suppressed when showHeadshots is false
    for (const entry of playbill.biosSection.entries) {
      assert.equal(entry.headshotUrl, null);
      assert.equal(entry.hasHeadshot, false);
    }
  });

  it("handles edge cases: empty cast, no musical numbers, and long/malformed text", () => {
    const emptyPlaybill = assembleDigitalPlaybill({
      productionId: 99,
      tenantSlug: "demo",
      organizationName: "",
      title: "   <script>alert(1)</script><b>Spring Showcase</b>   ",
      castAssignments: [],
      crewMembers: [],
      scenes: [],
    });

    assert.equal(emptyPlaybill.cover.title, "Spring Showcase");
    assert.equal(emptyPlaybill.cover.organizationName, "Staged Theater");
    assert.equal(emptyPlaybill.castSection.visible, false);
    assert.equal(emptyPlaybill.biosSection.visible, false);
    assert.equal(emptyPlaybill.programSection.visible, false);
    assert.equal(emptyPlaybill.crewSection.visible, false);
    assert.equal(emptyPlaybill.tabs.length, 0);

    // Sanitization & clamping
    const longText = "A".repeat(250);
    const clamped = sanitizePlaybillText(longText, { maxLength: 50 });
    assert.equal(clamped.length, 50);
    assert.ok(clamped.endsWith("…"));

    const dirty =
      "Hello <script>evil()</script> <strong>World</strong>\u0000\r\n\r\n\r\nParagraph 2";
    assert.equal(
      sanitizePlaybillText(dirty, { preserveParagraphs: true }),
      "Hello World\n\nParagraph 2"
    );

    // URL validation
    assert.equal(sanitizePlaybillUrl("javascript:alert(1)"), null);
    assert.equal(sanitizePlaybillUrl("data:text/html,<script>1</script>"), null);
    assert.equal(sanitizePlaybillUrl("//evil.example/a.png"), null);
    assert.equal(sanitizePlaybillUrl("/images/poster.png"), "/images/poster.png");
    assert.equal(
      sanitizePlaybillUrl("https://cdn.example.org/headshot.jpg"),
      "https://cdn.example.org/headshot.jpg"
    );

    // Malformed config normalization
    const normalized = normalizeDigitalPlaybillConfig("not-an-object");
    assert.equal(normalized.castGroupingMode, "tier");
    assert.equal(normalized.visibility.showCastList, true);
    assert.deepEqual(normalized.sponsors, []);

    assert.equal(buildPlaybillPublicPath(42), "/playbill/42");
    assert.equal(classifyRoleTier(null, "Townspeople Chorus"), "ensemble");
    assert.equal(classifyRoleTier("Principal", "Jean Valjean"), "principal");
  });

  it("enforces page permission guard on studio route and avoids PII columns in public repo", () => {
    const studioPage = readFileSync(
      new URL(
        "../../app/[tenant]/(main)/production/[id]/playbill/page.tsx",
        import.meta.url
      ),
      "utf8"
    );
    assert.match(studioPage, /from\s+["']@\/app\/lib\/page-access["']/);
    const guardIdx = studioPage.indexOf("enforcePagePermission(");
    const readIdx = studioPage.indexOf("getPublicDigitalPlaybillPg(");
    assert.ok(guardIdx > 0, "Studio page must call enforcePagePermission");
    assert.ok(
      guardIdx < readIdx,
      "enforcePagePermission must execute before loading production data"
    );

    const repoSource = readFileSync(
      new URL("../../app/lib/db/digital-playbill-repo.ts", import.meta.url),
      "utf8"
    );
    const forbiddenPiiColumns = [
      "schema.people.email",
      "schema.people.secondaryEmail",
      "schema.people.familyEmail",
      "schema.people.phone",
      "schema.people.dateOfBirth",
      "schema.people.address",
      "schema.people.medicalNotes",
      "schema.people.passwordHash",
      "schema.people.emergencyContactPhone",
    ];
    for (const col of forbiddenPiiColumns) {
      assert.equal(
        repoSource.includes(col),
        false,
        `Public playbill repo must never query PII column ${col}`
      );
    }
  });
});
