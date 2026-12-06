import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildLobbyDisplayPublicPath,
  buildLobbySlideSequence,
  computeHouseAttendanceRollup,
  computeLobbyDisplayState,
  computePartyCheckInCounts,
  evaluateTicketScan,
  formatCountdown,
  formatCountdownHuman,
  getActiveSlideIndex,
  getNextSlideIndex,
  matchPatronTickets,
  normalizeFohLobbyConfig,
  normalizeTicketLookupCode,
  parsePerformanceTimestamps,
  selectDefaultPerformanceId,
  type LobbyCastSpotlight,
  type PatronTicketRecord,
} from "../../app/lib/foh-lobby-helpers.ts";

function makeTicket(overrides: Partial<PatronTicketRecord> = {}): PatronTicketRecord {
  return {
    id: 1,
    orderId: 100,
    performanceId: 10,
    code: "OBT-A1B2-C3D4",
    qrCodeValue: "openbackstage://cytfred/ticket/OBT-A1B2-C3D4",
    holderName: "Jane Doe",
    buyerName: "Jane Doe",
    buyerEmail: "jane@example.com",
    seatLabel: "Orch A-12",
    status: "valid",
    checkedInAt: null,
    checkedInBy: null,
    ...overrides,
  };
}

describe("Milestone F3: Lobby display status, countdowns, and overrides", () => {
  const curtainIso = "2026-11-14T19:00:00.000Z";
  const curtainMs = Date.parse(curtainIso);

  it("transitions cleanly through doors-open, curtain-countdown, act-in-progress, intermission, and post-show", () => {
    // 60 minutes before curtain -> doors-open
    const doorsOpen = computeLobbyDisplayState({
      performanceDate: curtainIso,
      doorsOpenAt: "18:15",
      nowMs: curtainMs - 60 * 60 * 1000,
    });
    assert.equal(doorsOpen.status, "doors-open");
    assert.equal(doorsOpen.countdownSeconds, 3600);
    assert.equal(doorsOpen.countdownFormatted, "1:00:00");
    assert.equal(doorsOpen.countdownHuman, "1h");
    assert.equal(doorsOpen.isOverridden, false);

    // 14m 30s before curtain -> curtain-countdown
    const countdown = computeLobbyDisplayState({
      performanceDate: curtainIso,
      nowMs: curtainMs - (14 * 60 + 30) * 1000,
    });
    assert.equal(countdown.status, "curtain-countdown");
    assert.equal(countdown.countdownFormatted, "14:30");
    assert.equal(countdown.countdownHuman, "15 min");

    // 20 minutes after curtain -> Act I in progress
    const actOne = computeLobbyDisplayState({
      performanceDate: curtainIso,
      nowMs: curtainMs + 20 * 60 * 1000,
      runtimeMinutes: 120,
      actOneMinutes: 55,
      intermissionMinutes: 15,
    });
    assert.equal(actOne.status, "act-in-progress");
    assert.equal(actOne.phaseLabel, "Act I in Progress");

    // 60 minutes after curtain (5 min into 15-min intermission) -> intermission with 10:00 remaining
    const intermission = computeLobbyDisplayState({
      performanceDate: curtainIso,
      nowMs: curtainMs + 60 * 60 * 1000,
      runtimeMinutes: 120,
      actOneMinutes: 55,
      intermissionMinutes: 15,
    });
    assert.equal(intermission.status, "intermission");
    assert.equal(intermission.countdownSeconds, 600);
    assert.equal(intermission.countdownFormatted, "10:00");

    // 80 minutes after curtain -> Act II in progress
    const actTwo = computeLobbyDisplayState({
      performanceDate: curtainIso,
      nowMs: curtainMs + 80 * 60 * 1000,
      runtimeMinutes: 120,
      actOneMinutes: 55,
      intermissionMinutes: 15,
    });
    assert.equal(actTwo.status, "act-in-progress");
    assert.equal(actTwo.phaseLabel, "Act II in Progress");

    // 130 minutes after curtain -> post-show
    const postShow = computeLobbyDisplayState({
      performanceDate: curtainIso,
      nowMs: curtainMs + 130 * 60 * 1000,
      runtimeMinutes: 120,
    });
    assert.equal(postShow.status, "post-show");
    assert.equal(postShow.countdownFormatted, "00:00");
  });

  it("honors manual intermission override with countdown and handles missing performance times", () => {
    const nowMs = curtainMs + 35 * 60 * 1000;
    const endsAt = new Date(nowMs + 12 * 60 * 1000).toISOString();

    const overridden = computeLobbyDisplayState({
      performanceDate: curtainIso,
      nowMs,
      statusOverride: "intermission",
      intermissionEndsAt: endsAt,
    });
    assert.equal(overridden.status, "intermission");
    assert.equal(overridden.isOverridden, true);
    assert.equal(overridden.countdownSeconds, 720);
    assert.equal(overridden.countdownFormatted, "12:00");

    // Missing performance time
    const missing = computeLobbyDisplayState({
      performanceDate: null,
      doorsOpenAt: null,
      nowMs,
    });
    assert.equal(missing.status, "doors-open");
    assert.equal(missing.curtainTimeMs, null);
    assert.equal(missing.countdownSeconds, null);
    assert.equal(missing.countdownFormatted, "--:--");
    assert.equal(missing.countdownHuman, "Showtime TBA");

    // Countdown formatting edge cases
    assert.equal(formatCountdown(null), "--:--");
    assert.equal(formatCountdown(-5), "00:00");
    assert.equal(formatCountdown(45), "00:45");
    assert.equal(formatCountdown(3661), "1:01:01");
    assert.equal(formatCountdownHuman(0), "Curtain now");
    assert.equal(formatCountdownHuman(45), "45 sec");
    assert.equal(formatCountdownHuman(5400), "1h 30m");

    // Timestamp parser handles space-separated date & HH:MM doors
    const parsed = parsePerformanceTimestamps("2026-11-14 19:00", "18:15");
    assert.ok(parsed.curtainMs !== null);
    assert.ok(parsed.doorsMs !== null);
    assert.ok(parsed.doorsMs < parsed.curtainMs);
  });
});

describe("Milestone F3: Lobby slide rotation sequencing and config normalization", () => {
  const sampleCast: LobbyCastSpotlight[] = Array.from({ length: 8 }, (_, i) => ({
    personId: i + 1,
    actorName: `Performer ${i + 1}`,
    roleName: `Role ${i + 1}`,
    castTrack: i % 2 === 0 ? "Cast A" : "Cast B",
    headshotUrl: `https://cdn.example.org/p${i + 1}.jpg`,
    initials: `P${i + 1}`,
  }));

  it("builds all 4 slide kinds, paginates cast spotlights, and respects visibility toggles", () => {
    const slides = buildLobbySlideSequence({
      title: "The Music Man Jr.",
      organizationName: "CYT Fredericksburg",
      venueName: "Riverside Center",
      showImageUrl: "https://cdn.example.org/poster.jpg",
      playbillUrl: "https://cytfred.open-backstage.org/playbill/42",
      castSpotlights: sampleCast,
      sponsors: ["Local Bakery", "Arts Council"],
      announcements: ["Concessions open at intermission!"],
    });

    // 1 poster + 1 playbill QR + 2 cast spotlight pages (8 performers / 6 per page) + 1 sponsors/announcements
    assert.equal(slides.length, 5);
    assert.equal(slides[0].kind, "poster-countdown");
    assert.equal(slides[1].kind, "playbill-qr");
    assert.equal(slides[2].kind, "cast-spotlight");
    assert.equal(slides[3].kind, "cast-spotlight");
    assert.equal(slides[4].kind, "sponsors-announcements");

    if (slides[2].kind === "cast-spotlight" && slides[3].kind === "cast-spotlight") {
      assert.equal(slides[2].spotlights.length, 6);
      assert.equal(slides[3].spotlights.length, 2);
      assert.equal(slides[2].totalPages, 2);
    }

    // Disabling optional slides leaves only the poster-countdown slide
    const minimal = buildLobbySlideSequence({
      title: "Minimal Show",
      organizationName: "Staged",
      playbillUrl: "/playbill/42",
      castSpotlights: sampleCast,
      sponsors: [],
      announcements: [],
      config: {
        showPlaybillQrSlide: false,
        showCastSpotlightSlide: false,
        showSponsorsSlide: false,
      },
    });
    assert.equal(minimal.length, 1);
    assert.equal(minimal[0].kind, "poster-countdown");
  });

  it("computes deterministic slide rotation indices and default performance selection", () => {
    assert.equal(getActiveSlideIndex(4, 0, 10), 0);
    assert.equal(getActiveSlideIndex(4, 10, 10), 1);
    assert.equal(getActiveSlideIndex(4, 39, 10), 3);
    assert.equal(getActiveSlideIndex(4, 40, 10), 0);
    assert.equal(getActiveSlideIndex(0, 25, 10), 0);

    assert.equal(getNextSlideIndex(3, 4, 1), 0);
    assert.equal(getNextSlideIndex(0, 4, -1), 3);
    assert.equal(getNextSlideIndex(0, 1, 1), 0);

    assert.equal(buildLobbyDisplayPublicPath(42), "/lobby/42");
    assert.equal(buildLobbyDisplayPublicPath(42, 7), "/lobby/42?performanceId=7");

    const nowMs = Date.parse("2026-11-14T18:00:00.000Z");
    const perfId = selectDefaultPerformanceId(
      [
        { id: 1, performanceDate: "2026-11-12T19:00:00.000Z" },
        { id: 2, performanceDate: "2026-11-14T19:00:00.000Z" },
        { id: 3, performanceDate: "2026-11-15T14:00:00.000Z" },
      ],
      nowMs
    );
    assert.equal(perfId, 2);
    assert.equal(selectDefaultPerformanceId([], nowMs), null);
  });

  it("sanitizes and clamps FOH lobby config safely", () => {
    const cfg = normalizeFohLobbyConfig({
      statusOverride: "intermission",
      slideDurationSeconds: 999,
      intermissionMinutes: 2,
      welcomeHeadline: "<script>alert(1)</script><b>Welcome!</b>",
      announcements: ["  Doors open! ", "", "<i>No flash photography</i>"],
    });
    assert.equal(cfg.statusOverride, "intermission");
    assert.equal(cfg.slideDurationSeconds, 12); // out-of-range falls back to default
    assert.equal(cfg.intermissionMinutes, 15); // out-of-range falls back to default
    assert.equal(cfg.welcomeHeadline, "Welcome!");
    assert.deepEqual(cfg.announcements, ["Doors open!", "No flash photography"]);

    const malformed = normalizeFohLobbyConfig("not-an-object");
    assert.equal(malformed.statusOverride, "auto");
    assert.deepEqual(malformed.announcements, []);
  });
});

describe("Milestone F3: Patron ticket check-in, duplicate detection, and attendance rollups", () => {
  it("normalizes QR URIs, compact/lowercase ticket codes, and rejects invalid codes", () => {
    assert.deepEqual(
      normalizeTicketLookupCode("openbackstage://cytfred/ticket/obt-a1b2-c3d4"),
      { normalizedCode: "OBT-A1B2-C3D4", tenant: "cytfred", isQrUri: true }
    );
    assert.deepEqual(normalizeTicketLookupCode("  obt a1b2 c3d4 "), {
      normalizedCode: "OBT-A1B2-C3D4",
      tenant: null,
      isQrUri: false,
    });
    assert.deepEqual(normalizeTicketLookupCode("obta1b2c3d4"), {
      normalizedCode: "OBT-A1B2-C3D4",
      tenant: null,
      isQrUri: false,
    });
    assert.deepEqual(normalizeTicketLookupCode("CONF-9921"), {
      normalizedCode: "CONF-9921",
      tenant: null,
      isQrUri: false,
    });

    // Reject student badge URIs and empty/garbage strings
    assert.equal(
      normalizeTicketLookupCode("openbackstage://cytfred/student/42").normalizedCode,
      null
    );
    assert.equal(normalizeTicketLookupCode("   ").normalizedCode, null);
    assert.equal(normalizeTicketLookupCode("!!!@@@").normalizedCode, null);
  });

  it("matches patrons by code, name, email, or seat and detects duplicate/wrong/void scans", () => {
    const t1 = makeTicket({ id: 1, code: "OBT-1111-AAAA", holderName: "Alice Smith", seatLabel: "Orch A-1" });
    const t2 = makeTicket({
      id: 2,
      code: "OBT-2222-BBBB",
      holderName: "Bob Jones",
      buyerEmail: "bob@family.org",
      seatLabel: "Balc B-4",
      status: "checked_in",
      checkedInAt: "2026-11-14T18:35:00.000Z",
      checkedInBy: "usher@theater.org",
    });
    const t3 = makeTicket({ id: 3, code: "OBT-3333-CCCC", holderName: "Alice Cooper", status: "void" });

    assert.equal(matchPatronTickets([t1, t2, t3], "obt-2222-bbbb")[0]?.id, 2);
    assert.equal(matchPatronTickets([t1, t2, t3], "bob@family.org")[0]?.id, 2);
    assert.equal(matchPatronTickets([t1, t2, t3], "Balc B-4")[0]?.id, 2);
    assert.equal(matchPatronTickets([t1, t2, t3], "alice").length, 2);

    // Scan evaluations
    assert.equal(
      evaluateTicketScan(null, { lookupCode: "OBT-9999-XXXX" }).outcome,
      "not_found"
    );
    assert.equal(
      evaluateTicketScan(t3, { expectedPerformanceId: 10, lookupCode: t3.code }).outcome,
      "invalid_status"
    );
    assert.equal(
      evaluateTicketScan(t1, { expectedPerformanceId: 99, lookupCode: t1.code }).outcome,
      "wrong_performance"
    );
    const dup = evaluateTicketScan(t2, { expectedPerformanceId: 10, lookupCode: t2.code });
    assert.equal(dup.outcome, "duplicate_scan");
    if (dup.outcome === "duplicate_scan") {
      assert.equal(dup.checkedInBy, "usher@theater.org");
    }
    assert.equal(
      evaluateTicketScan(t1, { expectedPerformanceId: 10, lookupCode: t1.code }).outcome,
      "ready_to_admit"
    );
  });

  it("computes party check-in counts and live house attendance / capacity rollups including edge cases", () => {
    const tickets: PatronTicketRecord[] = [
      makeTicket({ id: 1, orderId: 50, seatLabel: "A-1", status: "checked_in" }),
      makeTicket({ id: 2, orderId: 50, seatLabel: "A-2", status: "valid" }),
      makeTicket({ id: 3, orderId: 50, seatLabel: "A-3", status: "void" }),
      makeTicket({ id: 4, orderId: 51, seatLabel: "B-1", status: "checked_in" }),
    ];

    const party = computePartyCheckInCounts(tickets, 50);
    assert.equal(party.totalInParty, 2);
    assert.equal(party.checkedInCount, 1);
    assert.equal(party.remainingCount, 1);
    assert.deepEqual(party.seats, ["A-1", "A-2"]);

    // Sold-out rollup (capacity 3, 3 active tickets, 2 checked in, 1 voided)
    const soldOut = computeHouseAttendanceRollup({ totalCapacity: 3, tickets });
    assert.equal(soldOut.capacity, 3);
    assert.equal(soldOut.expectedCount, 3);
    assert.equal(soldOut.checkedInCount, 2);
    assert.equal(soldOut.remainingToArriveCount, 1);
    assert.equal(soldOut.voidedCount, 1);
    assert.equal(soldOut.unsoldSeats, 0);
    assert.equal(soldOut.checkInRatePercent, 67);
    assert.equal(soldOut.occupancyRatePercent, 100);
    assert.equal(soldOut.isSoldOut, true);
    assert.equal(soldOut.allArrived, false);

    // Zero tickets & zero capacity edge case
    const empty = computeHouseAttendanceRollup({ totalCapacity: 0, tickets: [] });
    assert.equal(empty.capacity, 0);
    assert.equal(empty.expectedCount, 0);
    assert.equal(empty.checkInRatePercent, 0);
    assert.equal(empty.occupancyRatePercent, 0);
    assert.equal(empty.isSoldOut, false);
    assert.equal(empty.allArrived, false);
  });
});

describe("Milestone F3: Permission guards, public routing, and PII-free lobby projections", () => {
  it("enforces enforcePagePermission before data reads on the FOH control page", () => {
    const fohPage = readFileSync(
      new URL("../../app/[tenant]/(main)/production/[id]/foh/page.tsx", import.meta.url),
      "utf8"
    );
    assert.match(fohPage, /from\s+["']@\/app\/lib\/page-access["']/);
    const guardIdx = fohPage.indexOf("enforcePagePermission(");
    const permIdx = fohPage.indexOf('"view_checkin"', guardIdx);
    const readIdx = fohPage.indexOf("getFohCheckInDashboardPg(");
    assert.ok(guardIdx > 0, "FOH page must call enforcePagePermission");
    assert.ok(permIdx > guardIdx, "FOH page must check view_checkin permission");
    assert.ok(readIdx > permIdx, "enforcePagePermission must execute before loading FOH data");
  });

  it("guards FOH server actions and check-in API route with requirePermission", () => {
    const actionsSource = readFileSync(
      new URL("../../app/actions/foh-lobby.ts", import.meta.url),
      "utf8"
    );
    assert.match(actionsSource, /from\s+["']@\/app\/lib\/auth-guard["']/);
    assert.ok(actionsSource.includes("requirePermission("));

    const checkInRoute = readFileSync(
      new URL("../../app/api/foh/check-in/route.ts", import.meta.url),
      "utf8"
    );
    assert.match(checkInRoute, /from\s+["']@\/app\/lib\/auth-guard["']/);
    assert.ok(checkInRoute.includes("requirePermission("));
  });

  it("registers /lobby as a public tenant route in middleware.ts", () => {
    const middlewareSource = readFileSync(
      new URL("../../middleware.ts", import.meta.url),
      "utf8"
    );
    assert.match(middlewareSource, /pathname\.startsWith\(["']\/lobby["']\)/);
  });

  it("keeps the public lobby display repository strictly free of patron and student PII", () => {
    const publicRepoSource = readFileSync(
      new URL("../../app/lib/db/foh-lobby-public-repo.ts", import.meta.url),
      "utf8"
    );
    const forbiddenReferences = [
      "schema.tickets",
      "schema.ticketOrders",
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
    for (const forbidden of forbiddenReferences) {
      assert.equal(
        publicRepoSource.includes(forbidden),
        false,
        `Public lobby repo must never reference PII source ${forbidden}`
      );
    }
  });
});
