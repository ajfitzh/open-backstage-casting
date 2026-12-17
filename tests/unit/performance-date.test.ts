import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_ORG_TIMEZONE,
  formatPerformanceCalendarDate,
  orgTimezoneFromSettings,
  resolveOrgTimezone,
} from "../../app/lib/performance-date.ts";

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
};

function formatInUtc(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { ...DATE_FORMAT, timeZone: "UTC" });
}

// Legacy importers store curtain time as Date.UTC(y, m, d, hour + 5), i.e. a
// fixed EST offset, then persist Date#toISOString().
function storedEstCurtain(year: number, monthIndex: number, day: number, hour24: number): string {
  return new Date(Date.UTC(year, monthIndex, day, hour24 + 5, 0, 0)).toISOString();
}

describe("formatPerformanceCalendarDate", () => {
  it("keeps 7:00pm EST evening shows on the performance date", () => {
    const fridayEvening = storedEstCurtain(2027, 1, 26, 19);
    const saturdayEvening = storedEstCurtain(2027, 1, 27, 19);
    const marchEvening = storedEstCurtain(2027, 2, 5, 19);

    assert.equal(fridayEvening, "2027-02-27T00:00:00.000Z");
    assert.equal(saturdayEvening, "2027-02-28T00:00:00.000Z");
    assert.equal(marchEvening, "2027-03-06T00:00:00.000Z");

    assert.equal(formatInUtc(fridayEvening), "Sat, Feb 27, 2027");
    assert.equal(formatPerformanceCalendarDate(fridayEvening), "Fri, Feb 26, 2027");
    assert.equal(formatPerformanceCalendarDate(saturdayEvening), "Sat, Feb 27, 2027");
    assert.equal(formatPerformanceCalendarDate(marchEvening), "Fri, Mar 5, 2027");
  });

  it("keeps a 2:00pm EST matinee on the same calendar day", () => {
    const matinee = storedEstCurtain(2027, 1, 27, 14);
    assert.equal(matinee, "2027-02-27T19:00:00.000Z");
    assert.equal(formatInUtc(matinee), "Sat, Feb 27, 2027");
    assert.equal(formatPerformanceCalendarDate(matinee), "Sat, Feb 27, 2027");
  });

  it("formats across the Eastern DST boundaries", () => {
    // Spring forward is 2027-03-14 02:00 EST. The evening before is still EST,
    // so 7:00pm is midnight UTC the next day. The evening of the transition
    // is EDT: a real 7:00pm instant is 23:00Z, while the importer's fixed +5
    // offset stores 00:00Z the next day. Both must stay on Mar 14.
    assert.equal(
      formatPerformanceCalendarDate(storedEstCurtain(2027, 2, 13, 19)),
      "Sat, Mar 13, 2027"
    );
    assert.equal(formatPerformanceCalendarDate("2027-03-14T23:00:00.000Z"), "Sun, Mar 14, 2027");
    assert.equal(
      formatPerformanceCalendarDate(storedEstCurtain(2027, 2, 14, 19)),
      "Sun, Mar 14, 2027"
    );

    // Fall back is 2026-11-01 02:00 EDT. After that, 7:00pm EST is again
    // midnight UTC the next day. The 2:00pm matinee stays on Nov 1 in UTC too.
    assert.equal(
      formatPerformanceCalendarDate(storedEstCurtain(2026, 10, 1, 19)),
      "Sun, Nov 1, 2026"
    );
    assert.equal(
      formatPerformanceCalendarDate(storedEstCurtain(2026, 10, 1, 14)),
      "Sun, Nov 1, 2026"
    );

    // Midsummer 7:00pm stored with the importer's EST offset is 00:00Z next
    // day, which is 8:00pm EDT — still the performance's calendar date.
    assert.equal(
      formatPerformanceCalendarDate(storedEstCurtain(2027, 6, 10, 19)),
      "Sat, Jul 10, 2027"
    );
    assert.equal(formatPerformanceCalendarDate("2027-07-10T23:00:00.000Z"), "Sat, Jul 10, 2027");
  });

  it("uses the org timezone and falls back to America/New_York", () => {
    assert.equal(DEFAULT_ORG_TIMEZONE, "America/New_York");
    assert.equal(resolveOrgTimezone(" America/Chicago "), "America/Chicago");
    assert.equal(resolveOrgTimezone(""), DEFAULT_ORG_TIMEZONE);
    assert.equal(resolveOrgTimezone("Not/AZone"), DEFAULT_ORG_TIMEZONE);
    assert.equal(orgTimezoneFromSettings({ timezone: "America/Los_Angeles" }), "America/Los_Angeles");
    assert.equal(orgTimezoneFromSettings(null), DEFAULT_ORG_TIMEZONE);
    assert.equal(orgTimezoneFromSettings({}), DEFAULT_ORG_TIMEZONE);

    const instant = "2027-02-27T07:30:00.000Z";
    assert.equal(formatPerformanceCalendarDate(instant, "America/New_York"), "Sat, Feb 27, 2027");
    assert.equal(formatPerformanceCalendarDate(instant, "America/Los_Angeles"), "Fri, Feb 26, 2027");
    assert.equal(formatPerformanceCalendarDate(instant, "Not/AZone"), "Sat, Feb 27, 2027");
    assert.equal(formatPerformanceCalendarDate("2027-02-27T00:00:00+00:00"), "Fri, Feb 26, 2027");
  });

  it("does not shift date-only or zoneless wall-clock values", () => {
    assert.equal(formatPerformanceCalendarDate("2027-02-26"), "Fri, Feb 26, 2027");
    assert.equal(
      formatPerformanceCalendarDate("2027-02-26", "America/Los_Angeles"),
      "Fri, Feb 26, 2027"
    );
    assert.equal(formatPerformanceCalendarDate("2027-02-27"), "Sat, Feb 27, 2027");
    // Zoneless wall time is already the venue calendar date. Reading it as a
    // UTC instant would roll 00:30Z back to the previous evening in New York.
    assert.equal(formatPerformanceCalendarDate("2027-02-27 00:30"), "Sat, Feb 27, 2027");
    assert.equal(formatPerformanceCalendarDate("2027-02-27T00:30:00"), "Sat, Feb 27, 2027");
    // A real UTC-midnight instant is 7:00pm Eastern the previous evening, which
    // is a different stored value from the date-only string above.
    assert.equal(formatPerformanceCalendarDate("2027-02-26T00:00:00.000Z"), "Thu, Feb 25, 2027");
  });

  it("leaves empty and non-date labels alone", () => {
    assert.equal(formatPerformanceCalendarDate(""), "Date TBA");
    assert.equal(formatPerformanceCalendarDate("   "), "Date TBA");
    assert.equal(formatPerformanceCalendarDate(null), "Date TBA");
    assert.equal(formatPerformanceCalendarDate(undefined), "Date TBA");
    assert.equal(
      formatPerformanceCalendarDate("Friday, Feb 26th @ 7:00pm"),
      "Friday, Feb 26th @ 7:00pm"
    );
    assert.equal(formatPerformanceCalendarDate("2027-02-31"), "2027-02-31");
  });
});
