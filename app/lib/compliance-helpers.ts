// app/lib/compliance-helpers.ts

export type BackgroundCheckStatus = "Valid" | "Expiring < 30d" | "Expired" | "Missing";

export interface BackgroundCheckEvaluation {
  status: BackgroundCheckStatus;
  completedDateIso: string | null;
  expiresAtIso: string | null;
  daysRemaining: number | null;
}

export const DEFAULT_BACKGROUND_CHECK_VALIDITY_DAYS = 365;
export const DEFAULT_BACKGROUND_CHECK_WARNING_DAYS = 30;

function parseIsoCalendarDateUtc(raw: string | null | undefined): number | null {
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

function toIsoDateUtc(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

/**
 * Classifies an adult volunteer's background-check clearance from the completion date.
 * Clearances expire `validityDays` (default 365) after completion and trigger a
 * warning when `<= warningWindowDays` (default 30) remain.
 */
export function classifyBackgroundCheckStatus(
  backgroundCheckDate: string | null | undefined,
  todayIso?: string,
  validityDays: number = DEFAULT_BACKGROUND_CHECK_VALIDITY_DAYS,
  warningWindowDays: number = DEFAULT_BACKGROUND_CHECK_WARNING_DAYS
): BackgroundCheckEvaluation {
  const completedMs = parseIsoCalendarDateUtc(backgroundCheckDate);
  if (completedMs === null) {
    return {
      status: "Missing",
      completedDateIso: null,
      expiresAtIso: null,
      daysRemaining: null,
    };
  }

  const refIso = todayIso || new Date().toISOString().slice(0, 10);
  const todayMs = parseIsoCalendarDateUtc(refIso) ?? Date.UTC(
    new Date().getUTCFullYear(),
    new Date().getUTCMonth(),
    new Date().getUTCDate()
  );

  const expiresMs = completedMs + validityDays * 86_400_000;
  const daysRemaining = Math.round((expiresMs - todayMs) / 86_400_000);

  let status: BackgroundCheckStatus;
  if (daysRemaining < 0) {
    status = "Expired";
  } else if (daysRemaining <= warningWindowDays) {
    status = "Expiring < 30d";
  } else {
    status = "Valid";
  }

  return {
    status,
    completedDateIso: toIsoDateUtc(completedMs),
    expiresAtIso: toIsoDateUtc(expiresMs),
    daysRemaining,
  };
}

export function needsBackgroundCheckRenewal(status: BackgroundCheckStatus): boolean {
  return status !== "Valid";
}

export interface CommitteeExpenseReportInput {
  committee: string;
  moneySpent: number;
}

export type CommitteeBudgetHealth = "ok" | "warning" | "over" | "unbudgeted";

export interface CommitteeBudgetRollup {
  committee: string;
  spentCents: number;
  budgetCents: number;
  remainingCents: number;
  utilizationPct: number;
  reportCount: number;
  health: CommitteeBudgetHealth;
}

/**
 * Aggregates `moneySpent` (in dollars) from `committee_reports` per committee and
 * compares against per-committee budget caps (in integer cents).
 */
export function computeCommitteeBudgetRollups(
  reports: readonly CommitteeExpenseReportInput[],
  budgetCapsCents: Readonly<Record<string, number>> = {}
): CommitteeBudgetRollup[] {
  const canonicalNameByKey = new Map<string, string>();
  const spentByKey = new Map<string, number>();
  const countByKey = new Map<string, number>();
  const budgetByKey = new Map<string, number>();

  for (const [name, cap] of Object.entries(budgetCapsCents)) {
    const clean = name.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    canonicalNameByKey.set(key, clean);
    if (typeof cap === "number" && Number.isFinite(cap) && cap >= 0) {
      budgetByKey.set(key, Math.round(cap));
    }
  }

  for (const report of reports) {
    const clean = (report.committee || "").trim() || "General";
    const key = clean.toLowerCase();
    if (!canonicalNameByKey.has(key)) {
      canonicalNameByKey.set(key, clean);
    }
    const cents =
      typeof report.moneySpent === "number" && Number.isFinite(report.moneySpent) && report.moneySpent > 0
        ? Math.round(report.moneySpent * 100)
        : 0;
    spentByKey.set(key, (spentByKey.get(key) || 0) + cents);
    countByKey.set(key, (countByKey.get(key) || 0) + 1);
  }

  const rollups: CommitteeBudgetRollup[] = [];
  for (const [key, committee] of canonicalNameByKey.entries()) {
    const spentCents = spentByKey.get(key) || 0;
    const budgetCents = budgetByKey.get(key) || 0;
    const reportCount = countByKey.get(key) || 0;
    const remainingCents = budgetCents - spentCents;
    const utilizationPct =
      budgetCents > 0 ? Math.round((spentCents / budgetCents) * 100) : 0;

    let health: CommitteeBudgetHealth = "unbudgeted";
    if (budgetCents > 0) {
      if (spentCents > budgetCents) {
        health = "over";
      } else if (utilizationPct >= 85) {
        health = "warning";
      } else {
        health = "ok";
      }
    }

    rollups.push({
      committee,
      spentCents,
      budgetCents,
      remainingCents,
      utilizationPct,
      reportCount,
      health,
    });
  }

  const healthOrder: Record<CommitteeBudgetHealth, number> = {
    over: 0,
    warning: 1,
    ok: 2,
    unbudgeted: 3,
  };

  return rollups.sort(
    (a, b) =>
      healthOrder[a.health] - healthOrder[b.health] ||
      b.spentCents - a.spentCents ||
      a.committee.localeCompare(b.committee)
  );
}

export function formatBudgetCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absDollars = Math.abs(cents) / 100;
  return `${sign}$${absDollars.toLocaleString("en-US", {
    minimumFractionDigits: absDollars % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
