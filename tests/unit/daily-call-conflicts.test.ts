import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatDailyCallCsv,
  formatDailyCallEmailHtml,
  formatDailyCallPlainText,
  formatMinutesToTime,
  parseTimeToMinutes,
  resolveCalledCastWithConflicts,
  type DailyCallCastMember,
  type DailyCallConflictRecord,
  type DailyCallSceneOption,
} from "../../app/lib/daily-call-helpers.ts";
import { sendDailyCallEmailSchema } from "../../app/lib/action-schemas.ts";

describe("B1: Automated Daily Call & Conflict Cross-Checker", () => {
  it("parses 12h/24h time strings and formats minutes cleanly", () => {
    assert.equal(parseTimeToMinutes("18:00"), 1080);
    assert.equal(parseTimeToMinutes("6:30 PM"), 1110);
    assert.equal(parseTimeToMinutes("12:00 AM"), 0);
    assert.equal(parseTimeToMinutes("12:00 PM"), 720);
    assert.equal(parseTimeToMinutes("invalid"), null);

    assert.equal(formatMinutesToTime(1080), "6:00 PM");
    assert.equal(formatMinutesToTime(1110), "6:30 PM");
    assert.equal(formatMinutesToTime(0), "12:00 AM");
  });

  it("deduplicates multi-role actors across scenes and classifies clear, partial, and full conflicts", () => {
    const scenes: DailyCallSceneOption[] = [
      {
        id: 1,
        sceneName: "Opening Number",
        act: "Act I",
        sortOrder: 1,
        castPersonIds: [101, 102],
        roleIds: [501],
      },
      {
        id: 2,
        sceneName: "Castle Gate",
        act: "Act I",
        sortOrder: 2,
        castPersonIds: [101],
        roleIds: [502, 503],
      },
    ];

    const cast: DailyCallCastMember[] = [
      {
        personId: 101,
        name: "Maya Lin",
        roles: ["Belle", "Ensemble"],
        roleIds: [501, 502],
        hasEmail: true,
      },
      {
        personId: 102,
        name: "Liam Grant",
        roles: ["Gaston"],
        roleIds: [504],
        hasEmail: true,
      },
      {
        personId: 103,
        name: "Noah Brooks",
        roles: ["Lumiere"],
        roleIds: [503],
        hasEmail: true,
      },
    ];

    const conflicts: DailyCallConflictRecord[] = [
      // Maya arrives 30m late (6:00-6:30 PM)
      {
        id: 1,
        personId: 101,
        eventId: 50,
        eventDate: "2027-03-14",
        conflictType: "Late Arrival",
        minutesLateEarly: 30,
        notes: "Soccer practice",
      },
      // Liam has a full conflict covering 6:00-9:00 PM
      {
        id: 2,
        personId: 102,
        eventId: 50,
        eventDate: "2027-03-14",
        conflictType: "Full Absence",
        minutesLateEarly: null,
        notes: "Family wedding",
      },
      // Noah has a non-overlapping conflict earlier in the day (2:00-4:00 PM)
      {
        id: 3,
        personId: 103,
        eventId: null,
        eventDate: "2027-03-14",
        conflictType: "Partial",
        minutesLateEarly: null,
        startTime: "14:00",
        endTime: "16:00",
        notes: "Dentist",
      },
    ];

    const res = resolveCalledCastWithConflicts({
      selectedSceneIds: [1, 2],
      scenes,
      cast,
      conflicts,
      eventId: 50,
      eventDate: "2027-03-14",
      callStartTime: "18:00",
      callEndTime: "21:00",
    });

    assert.equal(res.summary.totalCalled, 3);
    assert.equal(res.summary.fullCount, 1);
    assert.equal(res.summary.partialCount, 1);
    assert.equal(res.summary.clearCount, 1);

    // Sorted: full -> partial -> clear
    assert.equal(res.entries[0].name, "Liam Grant");
    assert.equal(res.entries[0].severity, "full");

    assert.equal(res.entries[1].name, "Maya Lin");
    assert.equal(res.entries[1].severity, "partial");
    assert.deepEqual(res.entries[1].calledScenes, [
      "Act I: Opening Number",
      "Act I: Castle Gate",
    ]);
    assert.match(res.entries[1].conflictSummary || "", /6:00 PM–6:30 PM \(Late arrival\)/);

    assert.equal(res.entries[2].name, "Noah Brooks");
    assert.equal(res.entries[2].severity, "clear");
  });

  it("formats Daily Call plain text, CSV, and HTML-escaped email safely", () => {
    const res = resolveCalledCastWithConflicts({
      selectedSceneIds: [1],
      scenes: [
        {
          id: 1,
          sceneName: "Scene <1>",
          act: "Act I",
          sortOrder: 1,
          castPersonIds: [10],
          roleIds: [],
        },
      ],
      cast: [
        {
          personId: 10,
          name: 'Alex "Lead" <script>',
          roles: ["Hero"],
          roleIds: [],
          hasEmail: true,
        },
      ],
      conflicts: [
        {
          id: 1,
          personId: 10,
          eventId: 1,
          eventDate: "2027-03-15",
          conflictType: "Early Departure",
          minutesLateEarly: 45,
          notes: "Leaves for band",
        },
      ],
      eventId: 1,
      eventDate: "2027-03-15",
      callStartTime: "18:00",
      callEndTime: "20:00",
    });

    const input = {
      productionTitle: "Beauty & The Beast",
      eventTitle: "Blocking Rehearsal",
      eventDate: "2027-03-15",
      startTime: "6:00 PM",
      endTime: "8:00 PM",
      location: "Main Sanctuary",
      notes: "Bring <b>pencils</b>",
      selectedSceneNames: ["Act I: Scene <1>"],
      result: res,
    };

    const text = formatDailyCallPlainText(input);
    assert.match(text, /DAILY CALL — Beauty & The Beast/);
    assert.match(text, /PARTIAL: Conflict 7:15 PM–8:00 PM \(Leaves at 7:15 PM\)/);

    const csv = formatDailyCallCsv(input);
    const csvLines = csv.split("\n");
    assert.equal(csvLines.length, 2);
    assert.equal(csvLines[0], "Actor,Roles,Called Scenes,Conflict Status,Conflict Note");
    assert.match(csvLines[1], /PARTIAL/);

    const html = formatDailyCallEmailHtml({ ...input, orgName: "CYT <Dallas>" });
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes("&lt;script&gt;"));
    assert.ok(html.includes("CYT &lt;Dallas&gt;"));
    assert.ok(html.includes("Bring &lt;b&gt;pencils&lt;/b&gt;"));
  });

  it("validates sendDailyCallEmailSchema with Zod", () => {
    const valid = sendDailyCallEmailSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 7,
      eventTitle: "Tech Rehearsal",
      eventDate: "2027-03-20",
      startTime: "18:00",
      endTime: "21:00",
      selectedSceneIds: [1, 2],
      confirmWithConflicts: true,
    });
    assert.equal(valid.success, true);

    const emptyScenes = sendDailyCallEmailSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 7,
      eventTitle: "Tech Rehearsal",
      eventDate: "2027-03-20",
      startTime: "18:00",
      endTime: "21:00",
      selectedSceneIds: [],
    });
    assert.equal(emptyScenes.success, false);

    const badDate = sendDailyCallEmailSchema.safeParse({
      tenant: "cyt-dallas",
      productionId: 7,
      eventTitle: "Tech Rehearsal",
      eventDate: "03/20/2027",
      startTime: "18:00",
      endTime: "21:00",
      selectedSceneIds: [1],
    });
    assert.equal(badDate.success, false);
  });
});
