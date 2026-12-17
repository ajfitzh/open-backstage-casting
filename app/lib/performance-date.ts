// Calendar dates for performances, always in the organization timezone.
//
// performance_date is text, stored in two shapes:
// - Date-only "YYYY-MM-DD" from the box-office date input and seeds. That is a
//   calendar day, not an instant. Parsing it with Date would treat it as UTC
//   midnight and shift the day backward in America/New_York.
// - An absolute instant from the legacy importers (Date#toISOString()). Those
//   build the curtain with a fixed Eastern offset, so 7:00pm EST is
//   00:00:00.000Z on the next calendar day. Formatting that instant in UTC
//   (the server, or a headless browser) rolls the show onto the next day.
//   Matinees stay on the correct day because 2:00pm EST is still 19:00Z.

export const DEFAULT_ORG_TIMEZONE = "America/New_York";

const CALENDAR_DATE_FORMAT: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
};

const EXPLICIT_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const CALENDAR_PREFIX = /^(\d{4})-(\d{2})-(\d{2})(?:$|[ T]\d{2}:\d{2})/;

export function resolveOrgTimezone(timeZone: string | null | undefined): string {
  const candidate = (timeZone || "").trim();
  if (!candidate) return DEFAULT_ORG_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format(0);
    return candidate;
  } catch {
    return DEFAULT_ORG_TIMEZONE;
  }
}

export function orgTimezoneFromSettings(settings: unknown): string {
  if (!settings || typeof settings !== "object") return DEFAULT_ORG_TIMEZONE;
  const timezone = (settings as { timezone?: unknown }).timezone;
  return resolveOrgTimezone(typeof timezone === "string" ? timezone : null);
}

function formatCalendarParts(year: number, month: number, day: number): string {
  const anchor = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  return anchor.toLocaleDateString("en-US", {
    ...CALENDAR_DATE_FORMAT,
    timeZone: "UTC",
  });
}

function parseCalendarParts(
  value: string
): { year: number; month: number; day: number } | null {
  const match = value.match(CALENDAR_PREFIX);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Format a performance's calendar date in the org timezone.
 * Empty values become "Date TBA". Strings that are not dates pass through.
 */
export function formatPerformanceCalendarDate(
  raw: string | null | undefined,
  timeZone?: string | null
): string {
  const value = (raw || "").trim();
  if (!value) return "Date TBA";

  if (!EXPLICIT_OFFSET.test(value)) {
    const calendar = parseCalendarParts(value);
    if (calendar) {
      return formatCalendarParts(calendar.year, calendar.month, calendar.day);
    }
    return value;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;

  return parsed.toLocaleDateString("en-US", {
    ...CALENDAR_DATE_FORMAT,
    timeZone: resolveOrgTimezone(timeZone),
  });
}
