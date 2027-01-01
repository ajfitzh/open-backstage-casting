import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildGoogleSheetCsvExportUrl,
  extractGoogleSheetId,
  parseCsvRows,
  parseRehearsalScheduleSheet,
  parseSheetDateToIso,
} from "../../app/lib/rehearsal-sheet-importer.ts";

describe("rehearsal-sheet-importer", () => {
  it("extracts Google Sheet IDs and builds strict CSV export URLs", () => {
    const info = extractGoogleSheetId(
      "https://docs.google.com/spreadsheets/u/0/d/1Yop4AL0jaxA4nEFa0k5SN5pwv_R069EmFwo6nhnA7W0/htmlview?pli=1"
    );
    assert.deepEqual(info, {
      sheetId: "1Yop4AL0jaxA4nEFa0k5SN5pwv_R069EmFwo6nhnA7W0",
      gid: null,
    });
    assert.equal(
      buildGoogleSheetCsvExportUrl(
        "https://docs.google.com/spreadsheets/d/1Yop4AL0jaxA4nEFa0k5SN5pwv_R069EmFwo6nhnA7W0/edit#gid=12345"
      ),
      "https://docs.google.com/spreadsheets/d/1Yop4AL0jaxA4nEFa0k5SN5pwv_R069EmFwo6nhnA7W0/export?format=csv&gid=12345"
    );
    assert.equal(extractGoogleSheetId("https://evil.example/spreadsheets/d/abc"), null);
  });

  it("parses quoted multiline CSV cells with CRLF endings", () => {
    const csv = 'Day,Date,Show,Called,Material Covered,#,"SCHOOL CONFLICTS\n& NOTES"\r\nTue,9/8/26,1 ACTS,FULL CAST,"PPGW - Read through\n\nYP - Initial Read",X,HOME FOOTBALL GAME';
    const rows = parseCsvRows(csv);
    assert.equal(rows.length, 2);
    assert.equal(rows[1][4], "PPGW - Read through\n\nYP - Initial Read");
    assert.equal(rows[1][6], "HOME FOOTBALL GAME");
  });

  it("parses M/D/YY and ISO dates cleanly", () => {
    assert.equal(parseSheetDateToIso("8/10/26"), "2026-08-10");
    assert.equal(parseSheetDateToIso("9/8/2026"), "2026-09-08");
    assert.equal(parseSheetDateToIso("2026-10-01"), "2026-10-01");
    assert.equal(parseSheetDateToIso("TBD"), null);
  });

  it("handles MVHS-style week dividers, holidays, X/Y cycles, and conflicts", () => {
    const sample = [
      'Day,Date,Show,Called,Material Covered,#,"SCHOOL CONFLICTS',
      '& NOTES"',
      ",,,,,W1,",
      "Fri.,8/14/26,WildActs,ALL WILDACTS,1ST WILDACT MEETING,X,",
      "Fri.,9/4/26,NO SCHOOL (Labor Day),,,,",
      ",,,,,W5,",
      'Tues.,9/8/26,1 ACTS,FULL CAST,"PPGW - Read through',
      'YP - Initial Read",X,HOME FOOTBALL GAME',
      "Mon.,9/14/26,IMPROV,,,X,King out",
    ].join("\r\n");

    const parsed = parseRehearsalScheduleSheet(sample);
    assert.equal(parsed.skippedWeekDividers, 2);
    assert.equal(parsed.holidayCount, 1);
    assert.equal(parsed.importableRows.length, 3);
    assert.deepEqual(parsed.detectedShows, ["WildActs", "1 ACTS", "IMPROV"]);
    assert.equal(parsed.importableRows[1].isoDate, "2026-09-08");
    assert.equal(parsed.importableRows[1].cycleTag, "X");
    assert.match(parsed.importableRows[1].summaryNotes, /HOME FOOTBALL GAME/);
    assert.match(parsed.importableRows[1].summaryNotes, /Called: FULL CAST/);
  });

  it("keeps YES REHEARSAL holiday overrides and classifies Performance rows", () => {
    const sample = [
      "Day,Date,Show,Called,Material Covered,#,SCHOOL CONFLICTS & NOTES",
      "Mon.,1/18/27,NO SCHOOL: MLK Day - YES REHEARSAL!!!!!!!  VHSL Stay Late for Rehearsal,,,,",
      "Mon.,2/15/27,NO SCHOOL: President's Day - YES REHEARSAL!!!!,,,,",
      "Fri.,2/12/27,NO SCHOOL: Professional Learning Day,,,,",
      "Thurs.,8/27/26,WildActs,,WILDACT We-rks PERFORMANCES,Y,6pm Showtime",
      "Sat.,2/13/27,VHSL,,REGIONALS at MVHS!,,",
      "Fri.,4/2/27,PERFORMANCE,,,,",
    ].join("\r\n");

    const parsed = parseRehearsalScheduleSheet(sample);
    assert.equal(parsed.holidayCount, 1);
    assert.equal(parsed.importableRows.length, 5);

    const byDate = new Map(parsed.importableRows.map((r) => [r.isoDate, r]));
    assert.equal(byDate.get("2027-01-18")?.isHoliday, false);
    assert.equal(byDate.get("2027-01-18")?.eventType, "Rehearsal");
    assert.equal(byDate.get("2027-02-15")?.isHoliday, false);
    assert.equal(byDate.get("2027-02-15")?.eventType, "Rehearsal");
    assert.equal(byDate.has("2027-02-12"), false);

    assert.equal(byDate.get("2026-08-27")?.eventType, "Performance");
    assert.equal(byDate.get("2027-02-13")?.eventType, "Performance");
    assert.equal(byDate.get("2027-04-02")?.eventType, "Performance");
  });
});
