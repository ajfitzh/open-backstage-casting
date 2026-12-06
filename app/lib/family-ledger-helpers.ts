// Pure, framework-free Unified Family Season Pass & Production Ledger helpers (Milestone G2).
// Strict TypeScript types (no `any`), integer-cent financial math only (never floating-point
// dollar arithmetic), zero framework/DB imports, browser- and Node-safe.

export type LedgerEntryCategory =
  | "tuition"
  | "production-fee"
  | "season-pass"
  | "ticket-credit"
  | "costume-fee"
  | "scholarship-credit"
  | "payment"
  | "refund";

export type FamilyBalanceStatus = "balance-due" | "paid-in-full" | "credit";

export type FamilyLedgerFilter =
  | "all"
  | "balance-due"
  | "paid-in-full"
  | "credit"
  | "pass-holder";

export type SeasonPassStatus = "active" | "exhausted" | "expired" | "revoked";

export type SiblingDiscountMode = "percent" | "flat";

export interface SiblingDiscountRule {
  mode: SiblingDiscountMode;
  /** Percentage (0..100) when mode === "percent", or integer cents when mode === "flat". */
  secondChildValue: number;
  /** Percentage (0..100) when mode === "percent", or integer cents when mode === "flat". */
  thirdPlusChildValue: number;
}

export interface FamilyLedgerEntry {
  id: string;
  familyId: number;
  seasonId: number | null;
  productionId: number | null;
  productionTitle: string | null;
  category: LedgerEntryCategory;
  description: string;
  /** Always a non-negative integer in cents. Direction is determined by `category`. */
  amountCents: number;
  entryDate: string; // YYYY-MM-DD
  dueDate: string | null; // YYYY-MM-DD (optional, for charges)
  referenceNote: string | null;
  createdAt: string;
  createdBy?: string;
}

export interface LedgerEntryWithRunningBalance extends FamilyLedgerEntry {
  /** Positive increases balance owed; negative reduces balance owed. */
  signedImpactCents: number;
  runningBalanceCents: number;
}

export interface FamilyLedgerSummary {
  familyId: number;
  totalChargesCents: number;
  totalCreditsCents: number;
  totalPaymentsCents: number;
  totalRefundsCents: number;
  netCollectedCents: number;
  balanceCents: number;
  overdueCents: number;
  refundsExceedPayments: boolean;
  status: FamilyBalanceStatus;
  entries: LedgerEntryWithRunningBalance[];
}

export interface SeasonPassRedemption {
  id: string;
  productionId: number | null;
  productionTitle: string;
  performanceLabel: string;
  creditsUsed: number;
  redeemedAt: string;
  redeemedBy?: string;
}

export interface FamilySeasonPass {
  id: string;
  familyId: number;
  seasonId: number | null;
  seasonLabel: string;
  passName: string;
  totalCredits: number;
  expiresDate: string | null;
  revoked: boolean;
  priceCents: number;
  issuedAt: string;
  redemptions: SeasonPassRedemption[];
}

export interface SeasonPassEvaluation {
  passId: string;
  status: SeasonPassStatus;
  totalCredits: number;
  usedCredits: number;
  remainingCredits: number;
  isExpired: boolean;
  isRevoked: boolean;
}

export type PassRedemptionResult =
  | {
      ok: true;
      updatedPass: FamilySeasonPass;
      redemption: SeasonPassRedemption;
      remainingCredits: number;
    }
  | {
      ok: false;
      code:
        | "invalid_credits"
        | "pass_revoked"
        | "pass_expired"
        | "insufficient_credits";
      message: string;
    };

export interface SiblingDiscountBreakdown {
  grossCents: number;
  totalDiscountCents: number;
  netCents: number;
  perChild: Array<{
    childIndex: number;
    baseCents: number;
    discountCents: number;
    netCents: number;
  }>;
}

export interface OrganizationLedgersState {
  siblingDiscountRule: SiblingDiscountRule;
  entries: FamilyLedgerEntry[];
  passes: FamilySeasonPass[];
  updatedAt?: string;
}

export interface FamilyAccountView {
  familyId: number;
  familyName: string;
  email: string;
  studentCount: number;
  studentNames: string[];
  ledger: FamilyLedgerSummary;
  passes: Array<FamilySeasonPass & { evaluation: SeasonPassEvaluation }>;
  hasActivePass: boolean;
}

export interface OrganizationLedgerRollup {
  totalFamilies: number;
  familiesWithBalanceDue: number;
  familiesPaidInFull: number;
  familiesWithCredit: number;
  passHolderFamiliesCount: number;
  totalBilledCents: number;
  totalCreditsCents: number;
  totalPaymentsCents: number;
  totalRefundsCents: number;
  totalCollectedCents: number;
  totalOutstandingCents: number;
  totalOverdueCents: number;
  totalCreditBalanceCents: number;
  activePassesCount: number;
  exhaustedPassesCount: number;
  expiredPassesCount: number;
  revokedPassesCount: number;
  totalPassCreditsIssued: number;
  totalPassCreditsRedeemed: number;
  totalPassCreditsRemaining: number;
}

export const DEFAULT_SIBLING_DISCOUNT_RULE: Readonly<SiblingDiscountRule> = {
  mode: "percent",
  secondChildValue: 10,
  thirdPlusChildValue: 20,
};

export const DEFAULT_ORGANIZATION_LEDGERS_STATE: Readonly<OrganizationLedgersState> = {
  siblingDiscountRule: { ...DEFAULT_SIBLING_DISCOUNT_RULE },
  entries: [],
  passes: [],
};

export const LEDGER_CATEGORIES: readonly LedgerEntryCategory[] = [
  "tuition",
  "production-fee",
  "season-pass",
  "ticket-credit",
  "costume-fee",
  "scholarship-credit",
  "payment",
  "refund",
];

const CHARGE_CATEGORIES: ReadonlySet<LedgerEntryCategory> = new Set([
  "tuition",
  "production-fee",
  "season-pass",
  "costume-fee",
]);

const CREDIT_CATEGORIES: ReadonlySet<LedgerEntryCategory> = new Set([
  "scholarship-credit",
  "ticket-credit",
]);

const VALID_CATEGORIES: ReadonlySet<string> = new Set(LEDGER_CATEGORIES);
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const HTML_TAG_RE = /<[^>]*>/g;
const SCRIPT_STYLE_BLOCK_RE = /<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi;
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function sanitizeLedgerText(
  input: string | null | undefined,
  maxLength = 160
): string {
  if (typeof input !== "string" || input.length === 0) return "";
  const limit = Number.isFinite(maxLength) && maxLength > 0 ? Math.floor(maxLength) : 160;
  let cleaned = input
    .replace(SCRIPT_STYLE_BLOCK_RE, " ")
    .replace(HTML_TAG_RE, " ")
    .replace(CONTROL_CHAR_RE, "")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length > limit) {
    cleaned = `${cleaned.slice(0, Math.max(1, limit - 1)).trimEnd()}…`;
  }
  return cleaned;
}

export function normalizeLedgerDate(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const prefix = trimmed.slice(0, 10);
  const match = prefix.match(ISO_DATE_RE);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  ) {
    return `${match[1]}-${match[2]}-${match[3]}`;
  }
  return null;
}

/**
 * Parses a decimal dollar string (e.g. "125.50", "$40", "19.99") into exact integer cents
 * using string splitting rather than floating-point multiplication.
 */
export function parseDollarsToCents(raw: string): number | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().replace(/^\$/, "").replace(/,/g, "");
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const dollars = Number.parseInt(match[1], 10);
  const centsPart = (match[2] ?? "").padEnd(2, "0");
  const cents = centsPart.length > 0 ? Number.parseInt(centsPart, 10) : 0;
  if (!Number.isSafeInteger(dollars) || !Number.isSafeInteger(cents)) return null;
  const total = dollars * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

/**
 * Formats integer cents into a USD currency string without floating-point division.
 */
export function formatCents(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.trunc(cents) : 0;
  const negative = safe < 0;
  const abs = Math.abs(safe);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  const wholeFormatted = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}$${wholeFormatted}.${frac}`;
}

export function isChargeCategory(category: LedgerEntryCategory): boolean {
  return CHARGE_CATEGORIES.has(category);
}

export function isCreditCategory(category: LedgerEntryCategory): boolean {
  return CREDIT_CATEGORIES.has(category);
}

export function getEntrySignedImpactCents(
  category: LedgerEntryCategory,
  amountCents: number
): number {
  const abs = Math.max(0, Math.trunc(amountCents));
  if (CHARGE_CATEGORIES.has(category) || category === "refund") {
    return abs;
  }
  // payment, scholarship-credit, ticket-credit reduce balance owed
  return -abs;
}

// ============================================================================
// FAMILY LEDGER RUNNING BALANCE & OVERDUE CALCULATION
// ============================================================================

export function computeFamilyLedgerSummary(
  familyId: number,
  rawEntries: readonly FamilyLedgerEntry[],
  referenceDate: string
): FamilyLedgerSummary {
  const refDate =
    normalizeLedgerDate(referenceDate) ?? new Date().toISOString().slice(0, 10);

  const sorted = [...rawEntries]
    .filter((e) => e.familyId === familyId)
    .sort((a, b) => {
      const dateCmp = a.entryDate.localeCompare(b.entryDate);
      if (dateCmp !== 0) return dateCmp;
      const createdCmp = a.createdAt.localeCompare(b.createdAt);
      if (createdCmp !== 0) return createdCmp;
      return a.id.localeCompare(b.id);
    });

  let totalChargesCents = 0;
  let totalCreditsCents = 0;
  let totalPaymentsCents = 0;
  let totalRefundsCents = 0;
  let running = 0;

  const entries: LedgerEntryWithRunningBalance[] = [];

  for (const entry of sorted) {
    const abs = Math.max(0, Math.trunc(entry.amountCents));
    if (CHARGE_CATEGORIES.has(entry.category)) {
      totalChargesCents += abs;
    } else if (CREDIT_CATEGORIES.has(entry.category)) {
      totalCreditsCents += abs;
    } else if (entry.category === "payment") {
      totalPaymentsCents += abs;
    } else if (entry.category === "refund") {
      totalRefundsCents += abs;
    }

    const signedImpactCents = getEntrySignedImpactCents(entry.category, abs);
    running += signedImpactCents;
    entries.push({
      ...entry,
      amountCents: abs,
      signedImpactCents,
      runningBalanceCents: running,
    });
  }

  const netCollectedCents = totalPaymentsCents - totalRefundsCents;
  const balanceCents =
    totalChargesCents - totalCreditsCents - totalPaymentsCents + totalRefundsCents;
  const refundsExceedPayments = totalRefundsCents > totalPaymentsCents;

  // FIFO allocation of available offsets (credits + net payments) against charges ordered by dueDate
  let availableOffsetCents = Math.max(0, totalCreditsCents + netCollectedCents);
  const chargeEntries = sorted
    .filter((e) => CHARGE_CATEGORIES.has(e.category))
    .sort((a, b) => (a.dueDate ?? a.entryDate).localeCompare(b.dueDate ?? b.entryDate));

  let overdueCents = 0;
  for (const charge of chargeEntries) {
    const abs = Math.max(0, Math.trunc(charge.amountCents));
    const applied = Math.min(abs, availableOffsetCents);
    availableOffsetCents -= applied;
    const unpaid = abs - applied;
    if (unpaid > 0 && charge.dueDate !== null && charge.dueDate < refDate) {
      overdueCents += unpaid;
    }
  }

  const status: FamilyBalanceStatus =
    balanceCents > 0 ? "balance-due" : balanceCents < 0 ? "credit" : "paid-in-full";

  return {
    familyId,
    totalChargesCents,
    totalCreditsCents,
    totalPaymentsCents,
    totalRefundsCents,
    netCollectedCents,
    balanceCents,
    overdueCents,
    refundsExceedPayments,
    status,
    entries,
  };
}

// ============================================================================
// MULTI-CHILD SIBLING DISCOUNT RULES (INTEGER CENTS)
// ============================================================================

export function computeSiblingDiscountCents(input: {
  baseFeeCents: number;
  childCount: number;
  rule: SiblingDiscountRule;
}): SiblingDiscountBreakdown {
  const baseCents = Math.max(0, Math.trunc(input.baseFeeCents));
  const count = Math.max(0, Math.floor(input.childCount));

  if (baseCents === 0 || count === 0) {
    return { grossCents: 0, totalDiscountCents: 0, netCents: 0, perChild: [] };
  }

  const perChild: SiblingDiscountBreakdown["perChild"] = [];
  let grossCents = 0;
  let totalDiscountCents = 0;

  for (let i = 1; i <= count; i++) {
    let discountCents = 0;
    if (i === 2) {
      discountCents =
        input.rule.mode === "percent"
          ? Math.round((baseCents * Math.max(0, Math.min(100, input.rule.secondChildValue))) / 100)
          : Math.min(baseCents, Math.max(0, Math.trunc(input.rule.secondChildValue)));
    } else if (i >= 3) {
      discountCents =
        input.rule.mode === "percent"
          ? Math.round((baseCents * Math.max(0, Math.min(100, input.rule.thirdPlusChildValue))) / 100)
          : Math.min(baseCents, Math.max(0, Math.trunc(input.rule.thirdPlusChildValue)));
    }

    const net = baseCents - discountCents;
    grossCents += baseCents;
    totalDiscountCents += discountCents;
    perChild.push({
      childIndex: i,
      baseCents,
      discountCents,
      netCents: net,
    });
  }

  return {
    grossCents,
    totalDiscountCents,
    netCents: grossCents - totalDiscountCents,
    perChild,
  };
}

// ============================================================================
// FAMILY SEASON PASS ENTITLEMENTS & REDEMPTION
// ============================================================================

export function evaluateSeasonPassStatus(
  pass: FamilySeasonPass,
  referenceDate: string
): SeasonPassEvaluation {
  const refDate =
    normalizeLedgerDate(referenceDate) ?? new Date().toISOString().slice(0, 10);
  const totalCredits = Math.max(0, Math.floor(pass.totalCredits));
  const usedCredits = pass.redemptions.reduce(
    (sum, r) => sum + Math.max(0, Math.floor(r.creditsUsed)),
    0
  );
  const remainingCredits = Math.max(0, totalCredits - usedCredits);
  const isExpired =
    pass.expiresDate !== null && pass.expiresDate < refDate;

  let status: SeasonPassStatus;
  if (pass.revoked) {
    status = "revoked";
  } else if (isExpired) {
    status = "expired";
  } else if (remainingCredits <= 0) {
    status = "exhausted";
  } else {
    status = "active";
  }

  return {
    passId: pass.id,
    status,
    totalCredits,
    usedCredits,
    remainingCredits,
    isExpired,
    isRevoked: pass.revoked,
  };
}

export function redeemSeasonPassCredits(
  pass: FamilySeasonPass,
  input: {
    credits: number;
    productionId?: number | null;
    productionTitle: string;
    performanceLabel?: string;
    referenceDate: string;
    redeemedBy?: string;
    redemptionId?: string;
  }
): PassRedemptionResult {
  const credits = Math.floor(input.credits);
  if (!Number.isInteger(credits) || credits <= 0) {
    return {
      ok: false,
      code: "invalid_credits",
      message: "Credits to redeem must be a positive whole number.",
    };
  }

  const evaluation = evaluateSeasonPassStatus(pass, input.referenceDate);
  if (evaluation.status === "revoked") {
    return {
      ok: false,
      code: "pass_revoked",
      message: `Season pass "${pass.passName}" has been revoked and cannot be redeemed.`,
    };
  }
  if (evaluation.status === "expired") {
    return {
      ok: false,
      code: "pass_expired",
      message: `Season pass "${pass.passName}" expired on ${pass.expiresDate}.`,
    };
  }
  if (credits > evaluation.remainingCredits) {
    return {
      ok: false,
      code: "insufficient_credits",
      message: `Cannot redeem ${credits} credit${credits === 1 ? "" : "s"}: only ${evaluation.remainingCredits} remaining on "${pass.passName}".`,
    };
  }

  const redemption: SeasonPassRedemption = {
    id:
      input.redemptionId ||
      `red-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    productionId: input.productionId ?? null,
    productionTitle:
      sanitizeLedgerText(input.productionTitle, 140) || "Production",
    performanceLabel: sanitizeLedgerText(input.performanceLabel ?? "", 120),
    creditsUsed: credits,
    redeemedAt: new Date().toISOString(),
    ...(input.redeemedBy ? { redeemedBy: sanitizeLedgerText(input.redeemedBy, 120) } : {}),
  };

  const updatedPass: FamilySeasonPass = {
    ...pass,
    redemptions: [...pass.redemptions, redemption],
  };

  return {
    ok: true,
    updatedPass,
    redemption,
    remainingCredits: evaluation.remainingCredits - credits,
  };
}

export function restoreSeasonPassRedemption(
  pass: FamilySeasonPass,
  redemptionId: string
):
  | { ok: true; updatedPass: FamilySeasonPass; restoredCredits: number }
  | { ok: false; message: string } {
  const target = pass.redemptions.find((r) => r.id === redemptionId);
  if (!target) {
    return { ok: false, message: "Redemption record not found on this pass." };
  }
  return {
    ok: true,
    updatedPass: {
      ...pass,
      redemptions: pass.redemptions.filter((r) => r.id !== redemptionId),
    },
    restoredCredits: target.creditsUsed,
  };
}

// ============================================================================
// FILTERING & ORGANIZATION/SEASON-WIDE ROLLUP
// ============================================================================

export function filterFamilyAccounts(
  accounts: readonly FamilyAccountView[],
  filter: FamilyLedgerFilter,
  searchQuery = ""
): FamilyAccountView[] {
  const q = searchQuery.trim().toLowerCase();

  return accounts.filter((acc) => {
    if (filter === "balance-due" && acc.ledger.status !== "balance-due") return false;
    if (filter === "paid-in-full" && acc.ledger.status !== "paid-in-full") return false;
    if (filter === "credit" && acc.ledger.status !== "credit") return false;
    if (filter === "pass-holder" && !acc.hasActivePass) return false;

    if (!q) return true;
    return (
      acc.familyName.toLowerCase().includes(q) ||
      acc.email.toLowerCase().includes(q) ||
      acc.studentNames.some((s) => s.toLowerCase().includes(q))
    );
  });
}

export function computeOrganizationLedgerRollup(
  summaries: readonly FamilyLedgerSummary[],
  passes: readonly FamilySeasonPass[],
  referenceDate: string
): OrganizationLedgerRollup {
  let familiesWithBalanceDue = 0;
  let familiesPaidInFull = 0;
  let familiesWithCredit = 0;
  let totalBilledCents = 0;
  let totalCreditsCents = 0;
  let totalPaymentsCents = 0;
  let totalRefundsCents = 0;
  let totalOutstandingCents = 0;
  let totalOverdueCents = 0;
  let totalCreditBalanceCents = 0;

  for (const s of summaries) {
    totalBilledCents += s.totalChargesCents;
    totalCreditsCents += s.totalCreditsCents;
    totalPaymentsCents += s.totalPaymentsCents;
    totalRefundsCents += s.totalRefundsCents;
    totalOverdueCents += s.overdueCents;

    if (s.status === "balance-due") {
      familiesWithBalanceDue += 1;
      totalOutstandingCents += s.balanceCents;
    } else if (s.status === "credit") {
      familiesWithCredit += 1;
      totalCreditBalanceCents += Math.abs(s.balanceCents);
    } else {
      familiesPaidInFull += 1;
    }
  }

  let activePassesCount = 0;
  let exhaustedPassesCount = 0;
  let expiredPassesCount = 0;
  let revokedPassesCount = 0;
  let totalPassCreditsIssued = 0;
  let totalPassCreditsRedeemed = 0;
  let totalPassCreditsRemaining = 0;
  const activePassFamilyIds = new Set<number>();

  for (const pass of passes) {
    const ev = evaluateSeasonPassStatus(pass, referenceDate);
    totalPassCreditsIssued += ev.totalCredits;
    totalPassCreditsRedeemed += ev.usedCredits;
    totalPassCreditsRemaining += ev.remainingCredits;

    if (ev.status === "active") {
      activePassesCount += 1;
      activePassFamilyIds.add(pass.familyId);
    } else if (ev.status === "exhausted") {
      exhaustedPassesCount += 1;
    } else if (ev.status === "expired") {
      expiredPassesCount += 1;
    } else {
      revokedPassesCount += 1;
    }
  }

  return {
    totalFamilies: summaries.length,
    familiesWithBalanceDue,
    familiesPaidInFull,
    familiesWithCredit,
    passHolderFamiliesCount: activePassFamilyIds.size,
    totalBilledCents,
    totalCreditsCents,
    totalPaymentsCents,
    totalRefundsCents,
    totalCollectedCents: totalPaymentsCents - totalRefundsCents,
    totalOutstandingCents,
    totalOverdueCents,
    totalCreditBalanceCents,
    activePassesCount,
    exhaustedPassesCount,
    expiredPassesCount,
    revokedPassesCount,
    totalPassCreditsIssued,
    totalPassCreditsRedeemed,
    totalPassCreditsRemaining,
  };
}

// ============================================================================
// STATE NORMALIZATION
// ============================================================================

export function normalizeSiblingDiscountRule(raw: unknown): SiblingDiscountRule {
  if (!isRecord(raw)) return { ...DEFAULT_SIBLING_DISCOUNT_RULE };
  const mode: SiblingDiscountMode = raw.mode === "flat" ? "flat" : "percent";
  const maxVal = mode === "percent" ? 100 : 1000000;
  const second = Number(raw.secondChildValue);
  const third = Number(raw.thirdPlusChildValue);
  return {
    mode,
    secondChildValue:
      Number.isFinite(second) && second >= 0
        ? Math.min(maxVal, Math.trunc(second))
        : DEFAULT_SIBLING_DISCOUNT_RULE.secondChildValue,
    thirdPlusChildValue:
      Number.isFinite(third) && third >= 0
        ? Math.min(maxVal, Math.trunc(third))
        : DEFAULT_SIBLING_DISCOUNT_RULE.thirdPlusChildValue,
  };
}

export function normalizeOrganizationLedgersState(
  raw: unknown
): OrganizationLedgersState {
  if (!isRecord(raw)) {
    return {
      siblingDiscountRule: { ...DEFAULT_SIBLING_DISCOUNT_RULE },
      entries: [],
      passes: [],
    };
  }

  const siblingDiscountRule = normalizeSiblingDiscountRule(raw.siblingDiscountRule);
  const entries: FamilyLedgerEntry[] = [];
  const seenEntryIds = new Set<string>();

  if (Array.isArray(raw.entries)) {
    for (const item of raw.entries) {
      if (!isRecord(item)) continue;
      const id = sanitizeLedgerText(typeof item.id === "string" ? item.id : "", 64);
      const familyId = Number(item.familyId);
      const category = typeof item.category === "string" ? item.category : "";
      const amountCents = Number(item.amountCents);
      const entryDate = normalizeLedgerDate(
        typeof item.entryDate === "string" ? item.entryDate : null
      );
      if (
        !id ||
        seenEntryIds.has(id) ||
        !Number.isInteger(familyId) ||
        familyId <= 0 ||
        !VALID_CATEGORIES.has(category) ||
        !Number.isInteger(amountCents) ||
        amountCents < 0 ||
        !entryDate
      ) {
        continue;
      }
      seenEntryIds.add(id);

      entries.push({
        id,
        familyId,
        seasonId:
          typeof item.seasonId === "number" && Number.isInteger(item.seasonId) && item.seasonId > 0
            ? item.seasonId
            : null,
        productionId:
          typeof item.productionId === "number" &&
          Number.isInteger(item.productionId) &&
          item.productionId > 0
            ? item.productionId
            : null,
        productionTitle:
          sanitizeLedgerText(
            typeof item.productionTitle === "string" ? item.productionTitle : "",
            140
          ) || null,
        category: category as LedgerEntryCategory,
        description:
          sanitizeLedgerText(typeof item.description === "string" ? item.description : "", 200) ||
          category,
        amountCents,
        entryDate,
        dueDate: normalizeLedgerDate(
          typeof item.dueDate === "string" ? item.dueDate : null
        ),
        referenceNote:
          sanitizeLedgerText(
            typeof item.referenceNote === "string" ? item.referenceNote : "",
            120
          ) || null,
        createdAt:
          typeof item.createdAt === "string" && item.createdAt.trim().length > 0
            ? item.createdAt.trim()
            : new Date(0).toISOString(),
        ...(typeof item.createdBy === "string" && item.createdBy.trim().length > 0
          ? { createdBy: sanitizeLedgerText(item.createdBy, 120) }
          : {}),
      });
    }
  }

  const passes: FamilySeasonPass[] = [];
  const seenPassIds = new Set<string>();

  if (Array.isArray(raw.passes)) {
    for (const item of raw.passes) {
      if (!isRecord(item)) continue;
      const id = sanitizeLedgerText(typeof item.id === "string" ? item.id : "", 64);
      const familyId = Number(item.familyId);
      const totalCredits = Number(item.totalCredits);
      const priceCents = Number(item.priceCents);
      if (
        !id ||
        seenPassIds.has(id) ||
        !Number.isInteger(familyId) ||
        familyId <= 0 ||
        !Number.isInteger(totalCredits) ||
        totalCredits < 0
      ) {
        continue;
      }
      seenPassIds.add(id);

      const redemptions: SeasonPassRedemption[] = [];
      if (Array.isArray(item.redemptions)) {
        for (const r of item.redemptions) {
          if (!isRecord(r)) continue;
          const rId = sanitizeLedgerText(typeof r.id === "string" ? r.id : "", 64);
          const creditsUsed = Number(r.creditsUsed);
          if (!rId || !Number.isInteger(creditsUsed) || creditsUsed <= 0) continue;
          redemptions.push({
            id: rId,
            productionId:
              typeof r.productionId === "number" &&
              Number.isInteger(r.productionId) &&
              r.productionId > 0
                ? r.productionId
                : null,
            productionTitle:
              sanitizeLedgerText(
                typeof r.productionTitle === "string" ? r.productionTitle : "",
                140
              ) || "Production",
            performanceLabel: sanitizeLedgerText(
              typeof r.performanceLabel === "string" ? r.performanceLabel : "",
              120
            ),
            creditsUsed,
            redeemedAt:
              typeof r.redeemedAt === "string" && r.redeemedAt.trim().length > 0
                ? r.redeemedAt.trim()
                : new Date(0).toISOString(),
            ...(typeof r.redeemedBy === "string" && r.redeemedBy.trim().length > 0
              ? { redeemedBy: sanitizeLedgerText(r.redeemedBy, 120) }
              : {}),
          });
        }
      }

      passes.push({
        id,
        familyId,
        seasonId:
          typeof item.seasonId === "number" && Number.isInteger(item.seasonId) && item.seasonId > 0
            ? item.seasonId
            : null,
        seasonLabel: sanitizeLedgerText(
          typeof item.seasonLabel === "string" ? item.seasonLabel : "",
          100
        ),
        passName:
          sanitizeLedgerText(typeof item.passName === "string" ? item.passName : "", 140) ||
          "Family Season Pass",
        totalCredits,
        expiresDate: normalizeLedgerDate(
          typeof item.expiresDate === "string" ? item.expiresDate : null
        ),
        revoked: Boolean(item.revoked),
        priceCents:
          Number.isInteger(priceCents) && priceCents >= 0 ? priceCents : 0,
        issuedAt:
          typeof item.issuedAt === "string" && item.issuedAt.trim().length > 0
            ? item.issuedAt.trim()
            : new Date(0).toISOString(),
        redemptions,
      });
    }
  }

  const updatedAt =
    typeof raw.updatedAt === "string" && raw.updatedAt.trim().length > 0
      ? raw.updatedAt.trim()
      : undefined;

  return {
    siblingDiscountRule,
    entries,
    passes,
    ...(updatedAt ? { updatedAt } : {}),
  };
}
