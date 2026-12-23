// app/lib/donations-helpers.ts
// Pure, browser-safe helpers for Donor & Sponsor Tracking.
// Zero path aliases so unit tests and client components can import directly.

export const PRESET_DONATION_AMOUNTS_CENTS = [500, 1000, 2500] as const;
export const MAX_DONATION_CENTS = 1_000_000; // $10,000.00 safety cap for online checkout add-ons
export const MAX_DONATION_MESSAGE_LENGTH = 280;

export type DonationTypeValue = "one_time" | "ticket_addon" | "sponsor";
export type DonationStatusValue = "pending" | "paid" | "refunded";

export function formatUsdCents(cents: number, currency = "usd"): string {
  const safeCents = Number.isFinite(cents) ? cents : 0;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: (currency || "usd").toUpperCase(),
    }).format(safeCents / 100);
  } catch {
    return `$${(safeCents / 100).toFixed(2)}`;
  }
}

/**
 * Validates an optional donation amount in cents.
 * Empty / null / undefined / 0 returns `{ valid: true, amountCents: 0 }`.
 */
export function validateOptionalDonationCents(
  raw: unknown
): { valid: true; amountCents: number } | { valid: false; error: string } {
  if (raw === undefined || raw === null || raw === "") {
    return { valid: true, amountCents: 0 };
  }

  const num = Number(raw);
  if (!Number.isFinite(num) || !Number.isInteger(num)) {
    return { valid: false, error: "Donation amount must be a whole number of cents." };
  }
  if (num < 0) {
    return { valid: false, error: "Donation amount cannot be negative." };
  }
  if (num === 0) {
    return { valid: true, amountCents: 0 };
  }
  if (num < 100) {
    return { valid: false, error: "Minimum donation add-on is $1.00." };
  }
  if (num > MAX_DONATION_CENTS) {
    return {
      valid: false,
      error: `Maximum online donation add-on is ${formatUsdCents(MAX_DONATION_CENTS)}.`,
    };
  }
  return { valid: true, amountCents: num };
}

export interface ParsedTicketDonationMetadata {
  donationCents: number;
  donorName: string | null;
  donorEmail: string | null;
  isAnonymous: boolean;
  message: string | null;
}

export function parseTicketDonationMetadata(
  metadata: Record<string, string | null | undefined> | null | undefined
): ParsedTicketDonationMetadata | null {
  if (!metadata) return null;
  const rawCents = metadata.donationCents;
  if (!rawCents) return null;

  const donationCents = Number(rawCents);
  if (
    !Number.isFinite(donationCents) ||
    !Number.isInteger(donationCents) ||
    donationCents <= 0 ||
    donationCents > MAX_DONATION_CENTS
  ) {
    return null;
  }

  const donorName = metadata.donationDonorName?.trim() || null;
  const donorEmail = metadata.donationDonorEmail?.trim().toLowerCase() || null;
  const isAnonymous = metadata.donationIsAnonymous === "1" || metadata.donationIsAnonymous === "true";
  const rawMessage = metadata.donationMessage?.trim() || "";
  const message = rawMessage ? rawMessage.slice(0, MAX_DONATION_MESSAGE_LENGTH) : null;

  return {
    donationCents,
    donorName,
    donorEmail,
    isAnonymous,
    message,
  };
}

/**
 * Splits a Stripe total payment into the ticket portion and optional donation portion.
 */
export function subtractDonationFromPaidTotal(
  paidTotalCents: number | null | undefined,
  donationMeta: ParsedTicketDonationMetadata | null
): number | null | undefined {
  if (typeof paidTotalCents !== "number") return paidTotalCents;
  if (!donationMeta) return paidTotalCents;
  return paidTotalCents - donationMeta.donationCents;
}

export interface DonationSummaryInput {
  productionId: number | null;
  productionTitle?: string | null;
  amountCents: number;
  status: string;
  type: string;
}

export interface ProductionDonationTotal {
  productionId: number | null;
  productionTitle: string;
  totalPaidCents: number;
  donationCount: number;
}

export function computeDonationSummary(rows: DonationSummaryInput[]): {
  totalPaidCents: number;
  totalRefundedCents: number;
  paidCount: number;
  sponsorCount: number;
  byProduction: ProductionDonationTotal[];
} {
  let totalPaidCents = 0;
  let totalRefundedCents = 0;
  let paidCount = 0;
  let sponsorCount = 0;

  const byProdMap = new Map<string, ProductionDonationTotal>();

  for (const row of rows) {
    const amount = Number.isFinite(row.amountCents) ? row.amountCents : 0;
    if (row.status === "paid") {
      totalPaidCents += amount;
      paidCount += 1;
      if (row.type === "sponsor") sponsorCount += 1;

      const key = row.productionId === null ? "general" : String(row.productionId);
      const existing = byProdMap.get(key);
      if (existing) {
        existing.totalPaidCents += amount;
        existing.donationCount += 1;
      } else {
        byProdMap.set(key, {
          productionId: row.productionId,
          productionTitle: row.productionTitle?.trim() || "General / Organization",
          totalPaidCents: amount,
          donationCount: 1,
        });
      }
    } else if (row.status === "refunded") {
      totalRefundedCents += amount;
    }
  }

  const byProduction = Array.from(byProdMap.values()).sort(
    (a, b) => b.totalPaidCents - a.totalPaidCents
  );

  return {
    totalPaidCents,
    totalRefundedCents,
    paidCount,
    sponsorCount,
    byProduction,
  };
}

export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  // Neutralize spreadsheet formula injection while preserving normal numbers
  if (/^[=+\-@\t\r]/.test(str) && !/^-\d+(\.\d+)?$/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export interface DonationCsvRow {
  createdAt: string | Date;
  donorName: string;
  email: string;
  productionTitle: string | null;
  type: string;
  sponsorTier: string | null;
  amountCents: number;
  currency: string;
  status: string;
  isAnonymous: boolean;
  message: string | null;
  stripePaymentIntentId: string | null;
}

export function formatDonationsCsv(rows: DonationCsvRow[]): string {
  const headers = [
    "Date",
    "Donor",
    "Email",
    "Production",
    "Type",
    "Sponsor Tier",
    "Amount",
    "Currency",
    "Status",
    "Anonymous",
    "Message",
    "Stripe Payment Intent",
  ];

  const lines = [headers.map(escapeCsvCell).join(",")];

  for (const row of rows) {
    const dateStr =
      row.createdAt instanceof Date
        ? row.createdAt.toISOString()
        : String(row.createdAt || "");

    lines.push(
      [
        dateStr,
        row.donorName,
        row.email,
        row.productionTitle || "General / Organization",
        row.type,
        row.sponsorTier || "",
        (row.amountCents / 100).toFixed(2),
        (row.currency || "usd").toUpperCase(),
        row.status,
        row.isAnonymous ? "Yes" : "No",
        row.message || "",
        row.stripePaymentIntentId || "",
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  return lines.join("\n");
}
