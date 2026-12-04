// app/lib/venue-lease-helpers.ts

export interface VenueLeaseMetadata {
  leaseStart?: string | null;
  leaseEnd?: string | null;
  noticeDeadline?: string | null;
  depositAmountCents?: number | null;
  depositPaid?: boolean;
  insuranceCertOnFile?: boolean;
  contactNotes?: string | null;
}

export type RentalRateUnitType = "hourly" | "daily" | "flat" | "weekend";

export interface LeaseNoticeAlert {
  venueId: number;
  venueName: string;
  kind: "notice_deadline" | "lease_end";
  dateIso: string;
  daysUntil: number;
  severity: "overdue" | "urgent" | "upcoming";
}

export const LEASE_NOTICE_WINDOW_DAYS = 45;
export const LEASE_URGENT_WINDOW_DAYS = 14;

/**
 * Parse a YYYY-MM-DD date string into a UTC midnight timestamp (ms).
 * Returns null if the string is not a valid calendar date.
 */
export function parseIsoDateUtc(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

/**
 * Computes signed whole-day difference (target - reference) using UTC midnights.
 */
export function diffDaysUtc(targetIso: string, referenceIso: string): number | null {
  const targetMs = parseIsoDateUtc(targetIso);
  const refMs = parseIsoDateUtc(referenceIso);
  if (targetMs === null || refMs === null) return null;
  return Math.round((targetMs - refMs) / 86_400_000);
}

/**
 * Evaluates all venues and returns lease notice / lease end alerts that are
 * overdue or within `windowDays` (default 45 days) of `todayIso`.
 */
export function evaluateLeaseNoticeAlerts(
  venues: readonly { id: number; name: string }[],
  venueLeases: Readonly<Record<number | string, VenueLeaseMetadata | undefined>>,
  todayIso?: string,
  windowDays: number = LEASE_NOTICE_WINDOW_DAYS
): LeaseNoticeAlert[] {
  const refIso = todayIso || new Date().toISOString().slice(0, 10);
  const alerts: LeaseNoticeAlert[] = [];

  for (const venue of venues) {
    const lease = venueLeases[venue.id] ?? venueLeases[String(venue.id)];
    if (!lease) continue;

    const checks: Array<{ kind: "notice_deadline" | "lease_end"; date?: string | null }> = [
      { kind: "notice_deadline", date: lease.noticeDeadline },
      { kind: "lease_end", date: lease.leaseEnd },
    ];

    for (const check of checks) {
      if (!check.date) continue;
      const daysUntil = diffDaysUtc(check.date, refIso);
      if (daysUntil === null) continue;
      if (daysUntil > windowDays) continue;

      const severity: LeaseNoticeAlert["severity"] =
        daysUntil < 0
          ? "overdue"
          : daysUntil <= LEASE_URGENT_WINDOW_DAYS
            ? "urgent"
            : "upcoming";

      alerts.push({
        venueId: venue.id,
        venueName: venue.name,
        kind: check.kind,
        dateIso: check.date.trim().slice(0, 10),
        daysUntil,
        severity,
      });
    }
  }

  return alerts.sort((a, b) => a.daysUntil - b.daysUntil || a.venueName.localeCompare(b.venueName));
}

/**
 * Normalizes raw `organizations.settings.venueLeases` into a clean numeric-keyed map.
 */
export function normalizeVenueLeases(
  raw: Record<string, VenueLeaseMetadata> | null | undefined
): Record<number, VenueLeaseMetadata> {
  const out: Record<number, VenueLeaseMetadata> = {};
  if (!raw || typeof raw !== "object") return out;

  for (const [k, v] of Object.entries(raw)) {
    const venueId = Number(k);
    if (!Number.isInteger(venueId) || venueId <= 0 || !v || typeof v !== "object") continue;
    out[venueId] = {
      leaseStart: v.leaseStart?.trim() || null,
      leaseEnd: v.leaseEnd?.trim() || null,
      noticeDeadline: v.noticeDeadline?.trim() || null,
      depositAmountCents:
        typeof v.depositAmountCents === "number" &&
        Number.isFinite(v.depositAmountCents) &&
        v.depositAmountCents >= 0
          ? Math.round(v.depositAmountCents)
          : null,
      depositPaid: Boolean(v.depositPaid),
      insuranceCertOnFile: Boolean(v.insuranceCertOnFile),
      contactNotes: v.contactNotes?.trim() || null,
    };
  }
  return out;
}

/**
 * Maps a structured unitType + rateCents rental rate payload into the
 * `rental_rates` table's dollar columns (`hourlyRate`, `flatRate`, `weekendRate`).
 */
export function mapRentalRateInputToColumns(input: {
  name: string;
  unitType: RentalRateUnitType;
  rateCents: number;
  spaceName?: string | null;
}): {
  name: string;
  hourlyRate: number | null;
  flatRate: number | null;
  weekendRate: number | null;
} {
  const dollars = Math.round(input.rateCents) / 100;
  const trimmedName = input.name.trim();
  const trimmedSpace = input.spaceName?.trim() || "";
  const formattedName =
    trimmedSpace && !trimmedName.toLowerCase().includes(trimmedSpace.toLowerCase())
      ? `${trimmedName} (${trimmedSpace})`
      : trimmedName;

  if (input.unitType === "hourly") {
    return { name: formattedName, hourlyRate: dollars, flatRate: null, weekendRate: null };
  }
  if (input.unitType === "weekend") {
    return { name: formattedName, hourlyRate: null, flatRate: null, weekendRate: dollars };
  }
  // Both "flat" and "daily" persist to `flatRate`; if daily, suffix tag if not already present
  const finalName =
    input.unitType === "daily" && !/\b(daily|day)\b/i.test(formattedName)
      ? `${formattedName} [Daily]`
      : formattedName;
  return { name: finalName, hourlyRate: null, flatRate: dollars, weekendRate: null };
}

/**
 * Derives a unified `{ unitType, rateCents }` representation from a `rental_rates` DB row.
 */
export function inferRentalRateUnitAndCents(row: {
  name: string;
  hourlyRate: number | null;
  flatRate: number | null;
  weekendRate: number | null;
}): { unitType: RentalRateUnitType; rateCents: number } {
  if (typeof row.hourlyRate === "number" && Number.isFinite(row.hourlyRate) && row.hourlyRate > 0) {
    return { unitType: "hourly", rateCents: Math.round(row.hourlyRate * 100) };
  }
  if (
    typeof row.weekendRate === "number" &&
    Number.isFinite(row.weekendRate) &&
    row.weekendRate > 0
  ) {
    return { unitType: "weekend", rateCents: Math.round(row.weekendRate * 100) };
  }
  if (typeof row.flatRate === "number" && Number.isFinite(row.flatRate) && row.flatRate >= 0) {
    const isDaily = /\b(daily|day)\b/i.test(row.name || "");
    return { unitType: isDaily ? "daily" : "flat", rateCents: Math.round(row.flatRate * 100) };
  }
  return { unitType: "flat", rateCents: 0 };
}

export function formatCentsUsd(cents: number | null | undefined): string {
  if (typeof cents !== "number" || !Number.isFinite(cents)) return "$0";
  const dollars = cents / 100;
  return dollars % 1 === 0
    ? `$${dollars.toLocaleString("en-US", { maximumFractionDigits: 0 })}`
    : `$${dollars.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
