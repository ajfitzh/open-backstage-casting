// app/lib/calendar-ics.ts
// Pure iCalendar serializer for GET /api/v1/calendar/feed.ics (TASK-088).

export interface CalendarEventInput {
  id: number;
  summary: string;
  dtStart: string;
  dtEnd: string;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

export function buildCalendarFeedIcs(
  calendarName: string,
  events: CalendarEventInput[]
): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Staged//Open Backstage//EN",
    `X-WR-CALNAME:${escapeIcsText(calendarName)}`,
  ];

  for (const event of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:event-${event.id}@open-backstage.org`);
    lines.push(`SUMMARY:${escapeIcsText(event.summary)}`);
    lines.push(`DTSTART:${event.dtStart}`);
    lines.push(`DTEND:${event.dtEnd}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
