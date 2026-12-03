import test from "node:test";
import assert from "node:assert/strict";
import {
  AGREEMENT_DOCUMENTS,
  AGREEMENT_LIST,
  evaluateConflictEditability,
  extractSignedAgreements,
  filterFamilyRehearsalSchedule,
  formatAgreementFullText,
  formatRehearsalDateParts,
  formatRehearsalTimeRange,
  formatSignedTimestamp,
  type FamilyRehearsalItem,
} from "../../app/lib/parent-hub-helpers.ts";

test("formatAgreementFullText appends organization waiver addendum to legal/conduct agreements", () => {
  const medical = formatAgreementFullText("medical-release", "Custom theater safety policy.");
  assert.equal(
    medical[medical.length - 1],
    "Organization Addendum: Custom theater safety policy."
  );

  const photo = formatAgreementFullText("photo-release", "Custom theater safety policy.");
  assert.equal(photo.length, AGREEMENT_DOCUMENTS["photo-release"].body.length);
  assert.ok(AGREEMENT_LIST.length >= 8);
});

test("extractSignedAgreements expands signatures and commitments without duplicates", () => {
  const signed = extractSignedAgreements(
    [
      {
        auditionId: 42,
        studentId: 101,
        studentName: "Sam Parker",
        showTitle: "Frozen Jr.",
        roleName: "Olaf",
        signaturesText: "S, P, Refund, Illness, Character",
        offBookAgreement: true,
        parentHelpAgreement: true,
        commitmentToCharacter: true,
        signedAtIso: "2026-03-14T18:30:00.000Z",
      },
    ],
    "Local studio addendum."
  );

  const ids = signed.map((r) => r.agreementId);
  assert.ok(ids.includes("medical-release"));
  assert.ok(ids.includes("photo-release"));
  assert.ok(ids.includes("parent-agreement"));
  assert.ok(ids.includes("student-agreement"));
  assert.ok(ids.includes("character-contract"));
  assert.ok(ids.includes("refund-policy"));
  assert.ok(ids.includes("illness-attendance"));
  assert.ok(ids.includes("off-book"));

  // Ensure character-contract is not duplicated even when both token and boolean are set
  assert.equal(ids.filter((id) => id === "character-contract").length, 1);

  const medical = signed.find((r) => r.agreementId === "medical-release");
  assert.ok(medical);
  assert.equal(medical.studentName, "Sam Parker");
  assert.equal(medical.roleName, "Olaf");
  assert.ok(medical.paragraphs.some((p) => p.includes("Local studio addendum.")));
});

test("extractSignedAgreements handles legacy Yes (S) / Yes (P) signatures", () => {
  const signed = extractSignedAgreements([
    {
      auditionId: 7,
      studentId: 12,
      studentName: "Maya Parker",
      showTitle: "The Lion King Jr.",
      signaturesText: "Yes (S), Yes (P)",
      offBookAgreement: false,
      signedAtIso: null,
    },
  ]);

  const ids = signed.map((r) => r.agreementId);
  assert.ok(ids.includes("student-agreement"));
  assert.ok(ids.includes("medical-release"));
  assert.ok(ids.includes("photo-release"));
  assert.ok(ids.includes("parent-agreement"));
  assert.equal(ids.includes("off-book"), false);
});

test("formatSignedTimestamp formats valid ISO strings and handles missing/invalid values", () => {
  assert.equal(formatSignedTimestamp(null), "Signed on file");
  assert.equal(formatSignedTimestamp("not-a-date"), "Signed on file");
  const formatted = formatSignedTimestamp("2026-04-02T16:15:00.000Z");
  assert.match(formatted, /2026/);
});

test("evaluateConflictEditability enforces mandatory lock, past date, and 24h cutoff", () => {
  const now = new Date("2026-05-10T12:00:00.000Z");

  const mandatory = evaluateConflictEditability(
    { eventDate: "2026-05-25", conflictAllowed: false, isRequired: true },
    now
  );
  assert.equal(mandatory.editable, false);
  assert.match(mandatory.statusLabel, /Mandatory/i);
  assert.ok(mandatory.lockReason);

  const past = evaluateConflictEditability(
    { eventDate: "2026-05-09", conflictAllowed: true },
    now
  );
  assert.equal(past.editable, false);
  assert.match(past.statusLabel, /Past Date/i);

  const sameDay = evaluateConflictEditability(
    { eventDate: "2026-05-10", conflictAllowed: true },
    now
  );
  assert.equal(sameDay.editable, false);
  assert.match(sameDay.statusLabel, /24h Cutoff/i);

  const future = evaluateConflictEditability(
    { eventDate: "2026-05-15", conflictAllowed: true },
    now
  );
  assert.equal(future.editable, true);
  assert.equal(future.statusLabel, "Submitted to SM");
  assert.equal(future.lockReason, null);

  // Unlinked general conflict with no eventDate remains editable
  const general = evaluateConflictEditability(
    { eventDate: null, conflictAllowed: null },
    now
  );
  assert.equal(general.editable, true);
});

test("filterFamilyRehearsalSchedule filters by cast student and upcoming/past toggle", () => {
  const now = new Date("2026-05-10T12:00:00.000Z");
  const items: FamilyRehearsalItem[] = [
    {
      eventId: 1,
      productionId: 10,
      productionTitle: "Frozen Jr.",
      eventDate: "2026-05-05",
      startTime: "4:00 PM",
      endTime: "6:00 PM",
      eventType: "Rehearsal",
      isRequired: false,
      conflictAllowed: true,
      location: "Studio A",
      notes: "",
      calledStudents: [{ studentId: 101, studentName: "Sam", roleName: "Olaf" }],
      callGroups: ["Act I"],
    },
    {
      eventId: 2,
      productionId: 10,
      productionTitle: "Frozen Jr.",
      eventDate: "2026-05-12",
      startTime: "4:30 PM",
      endTime: "7:00 PM",
      eventType: "Choreography",
      isRequired: true,
      conflictAllowed: true,
      location: "Main Stage",
      notes: "Bring dance shoes",
      calledStudents: [
        { studentId: 101, studentName: "Sam", roleName: "Olaf" },
        { studentId: 102, studentName: "Maya", roleName: "Anna" },
      ],
      callGroups: ["Full Cast"],
    },
    {
      eventId: 3,
      productionId: 10,
      productionTitle: "Frozen Jr.",
      eventDate: "2026-05-14",
      startTime: "5:00 PM",
      endTime: "7:30 PM",
      eventType: "Vocal",
      isRequired: false,
      conflictAllowed: true,
      location: "Music Room",
      notes: "",
      calledStudents: [{ studentId: 102, studentName: "Maya", roleName: "Anna" }],
      callGroups: ["Leads"],
    },
  ];

  const upcomingAll = filterFamilyRehearsalSchedule(items, { now });
  assert.deepEqual(
    upcomingAll.map((i) => i.eventId),
    [2, 3]
  );

  const upcomingSam = filterFamilyRehearsalSchedule(items, { studentId: 101, now });
  assert.deepEqual(
    upcomingSam.map((i) => i.eventId),
    [2]
  );

  const allSam = filterFamilyRehearsalSchedule(items, {
    studentId: 101,
    includePast: true,
    now,
  });
  assert.deepEqual(
    allSam.map((i) => i.eventId),
    [1, 2]
  );
});

test("formatRehearsalDateParts and formatRehearsalTimeRange handle valid and missing inputs", () => {
  const parts = formatRehearsalDateParts("2026-05-12");
  assert.equal(parts.dayNum, "12");
  assert.equal(parts.monthShort, "May");
  assert.equal(parts.weekday, "Tue");

  const tbd = formatRehearsalDateParts(null);
  assert.equal(tbd.weekday, "TBD");
  assert.equal(tbd.fullLabel, "Date TBD");

  assert.equal(formatRehearsalTimeRange("4:00 PM", "6:30 PM"), "4:00 PM – 6:30 PM");
  assert.equal(formatRehearsalTimeRange("4:00 PM", ""), "4:00 PM");
  assert.equal(formatRehearsalTimeRange("", "6:30 PM"), "Until 6:30 PM");
  assert.equal(formatRehearsalTimeRange("", ""), "Time TBD");
});
