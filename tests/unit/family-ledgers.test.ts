import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeFamilyLedgerSummary,
  computeOrganizationLedgerRollup,
  computeSiblingDiscountCents,
  evaluateSeasonPassStatus,
  getEntrySignedImpactCents,
  normalizeLedgerDate,
  filterFamilyAccounts,
  formatCents,
  normalizeOrganizationLedgersState,
  normalizeSiblingDiscountRule,
  parseDollarsToCents,
  redeemSeasonPassCredits,
  restoreSeasonPassRedemption,
  sanitizeLedgerText,
  type FamilyAccountView,
  type FamilyLedgerEntry,
  type FamilySeasonPass,
} from "../../app/lib/family-ledger-helpers.ts";

function makeEntry(overrides: Partial<FamilyLedgerEntry> = {}): FamilyLedgerEntry {
  return {
    id: "e-1",
    familyId: 10,
    seasonId: 1,
    productionId: 42,
    productionTitle: "Annie Jr.",
    category: "production-fee",
    description: "Fall Musical Fee",
    amountCents: 15000,
    entryDate: "2026-09-01",
    dueDate: "2026-09-15",
    referenceNote: null,
    createdAt: "2026-09-01T12:00:00Z",
    ...overrides,
  };
}

function makePass(overrides: Partial<FamilySeasonPass> = {}): FamilySeasonPass {
  return {
    id: "pass-1",
    familyId: 10,
    seasonId: 1,
    seasonLabel: "2026-2027 Season",
    passName: "Family All-Access Pass",
    totalCredits: 6,
    expiresDate: "2027-06-30",
    revoked: false,
    priceCents: 12000,
    issuedAt: "2026-09-01T12:00:00Z",
    redemptions: [],
    ...overrides,
  };
}

describe("Milestone G2: Integer-cent ledger math, running balances, and edge cases", () => {
  it("parses dollar strings to exact integer cents and formats without float drift", () => {
    assert.equal(parseDollarsToCents("19.99"), 1999);
    assert.equal(parseDollarsToCents("0.10"), 10);
    assert.equal(parseDollarsToCents("$1,250.5"), 125050);
    assert.equal(parseDollarsToCents("40"), 4000);
    assert.equal(parseDollarsToCents("-10.00"), null);
    assert.equal(parseDollarsToCents("12.345"), null);
    assert.equal(parseDollarsToCents("abc"), null);

    assert.equal(formatCents(0), "$0.00");
    assert.equal(formatCents(1999), "$19.99");
    assert.equal(formatCents(125050), "$1,250.50");
    assert.equal(formatCents(-2500), "-$25.00");
  });

  it("computes running balances, overdue amounts, overpayments, and refunds exceeding charges", () => {
    const entries: FamilyLedgerEntry[] = [
      makeEntry({
        id: "e1",
        category: "tuition",
        amountCents: 20000,
        entryDate: "2026-09-01",
        dueDate: "2026-09-10",
      }),
      makeEntry({
        id: "e2",
        category: "costume-fee",
        amountCents: 3500,
        entryDate: "2026-09-05",
        dueDate: "2026-10-15",
      }),
      makeEntry({
        id: "e3",
        category: "scholarship-credit",
        amountCents: 5000,
        entryDate: "2026-09-06",
        dueDate: null,
      }),
      makeEntry({
        id: "e4",
        category: "payment",
        amountCents: 10000,
        entryDate: "2026-09-12",
        dueDate: null,
      }),
    ];

    const summary = computeFamilyLedgerSummary(10, entries, "2026-09-20");
    assert.equal(summary.totalChargesCents, 23500);
    assert.equal(summary.totalCreditsCents, 5000);
    assert.equal(summary.totalPaymentsCents, 10000);
    assert.equal(summary.balanceCents, 8500);
    assert.equal(summary.status, "balance-due");
    // FIFO: $150 offsets applied to $200 past-due tuition -> $50 overdue (costume due Oct 15 is not overdue yet)
    assert.equal(summary.overdueCents, 5000);
    assert.deepEqual(
      summary.entries.map((e) => e.runningBalanceCents),
      [20000, 23500, 18500, 8500]
    );

    // Zero-balance family
    const zero = computeFamilyLedgerSummary(99, [], "2026-09-20");
    assert.equal(zero.balanceCents, 0);
    assert.equal(zero.overdueCents, 0);
    assert.equal(zero.status, "paid-in-full");

    // Overpayment -> credit balance
    const overpaid = computeFamilyLedgerSummary(
      20,
      [
        makeEntry({ id: "c1", familyId: 20, category: "production-fee", amountCents: 10000 }),
        makeEntry({ id: "p1", familyId: 20, category: "payment", amountCents: 12500 }),
      ],
      "2026-09-20"
    );
    assert.equal(overpaid.balanceCents, -2500);
    assert.equal(overpaid.status, "credit");

    // Refund exceeding payments/charges
    const overRefunded = computeFamilyLedgerSummary(
      30,
      [
        makeEntry({ id: "c1", familyId: 30, category: "production-fee", amountCents: 5000 }),
        makeEntry({ id: "p1", familyId: 30, category: "payment", amountCents: 5000 }),
        makeEntry({ id: "r1", familyId: 30, category: "refund", amountCents: 7500 }),
      ],
      "2026-09-20"
    );
    assert.equal(overRefunded.refundsExceedPayments, true);
    assert.equal(overRefunded.netCollectedCents, -2500);
    assert.equal(overRefunded.balanceCents, 7500);
  });

  it("calculates multi-child sibling discounts in percent and flat modes", () => {
    const pct = computeSiblingDiscountCents({
      baseFeeCents: 15000,
      childCount: 3,
      rule: { mode: "percent", secondChildValue: 10, thirdPlusChildValue: 20 },
    });
    assert.equal(pct.grossCents, 45000);
    assert.equal(pct.totalDiscountCents, 4500); // $0 + $15 + $30
    assert.equal(pct.netCents, 40500);
    assert.equal(pct.perChild[0].discountCents, 0);
    assert.equal(pct.perChild[1].discountCents, 1500);
    assert.equal(pct.perChild[2].discountCents, 3000);

    // Flat discount clamped to baseFeeCents so net never goes negative
    const flat = computeSiblingDiscountCents({
      baseFeeCents: 2000,
      childCount: 2,
      rule: { mode: "flat", secondChildValue: 5000, thirdPlusChildValue: 5000 },
    });
    assert.equal(flat.totalDiscountCents, 2000);
    assert.equal(flat.netCents, 2000);

    // Zero children edge case
    const zero = computeSiblingDiscountCents({
      baseFeeCents: 15000,
      childCount: 0,
      rule: { mode: "percent", secondChildValue: 10, thirdPlusChildValue: 20 },
    });
    assert.equal(zero.netCents, 0);
  });
});

describe("Milestone G2: Season pass entitlements, redemption gating, filtering, and rollups", () => {
  it("redeems credits, prevents over-redemption, enforces expiration/revocation, and restores redemptions", () => {
    const pass = makePass({ totalCredits: 4, expiresDate: "2026-12-31" });
    assert.equal(evaluateSeasonPassStatus(pass, "2026-11-01").status, "active");

    const r1 = redeemSeasonPassCredits(pass, {
      credits: 3,
      productionId: 42,
      productionTitle: "Annie Jr.",
      performanceLabel: "Fri 7pm",
      referenceDate: "2026-11-01",
    });
    assert.equal(r1.ok, true);
    if (!r1.ok) return;
    assert.equal(r1.remainingCredits, 1);

    // Over-redemption blocked
    const over = redeemSeasonPassCredits(r1.updatedPass, {
      credits: 2,
      productionTitle: "Annie Jr.",
      referenceDate: "2026-11-01",
    });
    assert.equal(over.ok, false);
    if (!over.ok) assert.equal(over.code, "insufficient_credits");

    // Exhausting last credit -> status becomes exhausted
    const r2 = redeemSeasonPassCredits(r1.updatedPass, {
      credits: 1,
      productionTitle: "Annie Jr.",
      referenceDate: "2026-11-01",
    });
    assert.equal(r2.ok, true);
    if (!r2.ok) return;
    assert.equal(evaluateSeasonPassStatus(r2.updatedPass, "2026-11-01").status, "exhausted");

    // Restore first redemption -> 3 credits returned, status active again
    const restored = restoreSeasonPassRedemption(r2.updatedPass, r1.redemption.id);
    assert.equal(restored.ok, true);
    if (!restored.ok) return;
    assert.equal(restored.restoredCredits, 3);
    assert.equal(
      evaluateSeasonPassStatus(restored.updatedPass, "2026-11-01").remainingCredits,
      3
    );

    // Expired pass blocks redemption
    const expiredRes = redeemSeasonPassCredits(pass, {
      credits: 1,
      productionTitle: "Spring Show",
      referenceDate: "2027-01-15",
    });
    assert.equal(expiredRes.ok, false);
    if (!expiredRes.ok) assert.equal(expiredRes.code, "pass_expired");

    // Revoked pass blocks redemption
    const revokedPass = makePass({ revoked: true });
    assert.equal(evaluateSeasonPassStatus(revokedPass, "2026-11-01").status, "revoked");
    const revokedRes = redeemSeasonPassCredits(revokedPass, {
      credits: 1,
      productionTitle: "Annie Jr.",
      referenceDate: "2026-11-01",
    });
    assert.equal(revokedRes.ok, false);
    if (!revokedRes.ok) assert.equal(revokedRes.code, "pass_revoked");
  });

  it("filters family accounts and computes organization-wide ledger and pass rollups", () => {
    const refDate = "2026-11-01";
    const sDue = computeFamilyLedgerSummary(
      1,
      [makeEntry({ id: "a", familyId: 1, amountCents: 10000, dueDate: "2026-10-01" })],
      refDate
    );
    const sPaid = computeFamilyLedgerSummary(
      2,
      [
        makeEntry({ id: "b1", familyId: 2, amountCents: 10000 }),
        makeEntry({ id: "b2", familyId: 2, category: "payment", amountCents: 10000 }),
      ],
      refDate
    );
    const sCredit = computeFamilyLedgerSummary(
      3,
      [makeEntry({ id: "c1", familyId: 3, category: "payment", amountCents: 2500 })],
      refDate
    );

    const activePass = makePass({
      id: "p1",
      familyId: 2,
      totalCredits: 8,
      redemptions: [
        {
          id: "rd1",
          productionId: 42,
          productionTitle: "Annie Jr.",
          performanceLabel: "Sat 2pm",
          creditsUsed: 3,
          redeemedAt: "2026-10-20T12:00:00Z",
        },
      ],
    });
    const expiredPass = makePass({
      id: "p2",
      familyId: 3,
      totalCredits: 4,
      expiresDate: "2026-08-01",
    });

    const accounts: FamilyAccountView[] = [
      {
        familyId: 1,
        familyName: "Smith Family",
        email: "smith@example.com",
        studentCount: 2,
        studentNames: ["Alice", "Ben"],
        ledger: sDue,
        passes: [],
        hasActivePass: false,
      },
      {
        familyId: 2,
        familyName: "Carter Family",
        email: "carter@example.com",
        studentCount: 1,
        studentNames: ["Maya"],
        ledger: sPaid,
        passes: [{ ...activePass, evaluation: evaluateSeasonPassStatus(activePass, refDate) }],
        hasActivePass: true,
      },
      {
        familyId: 3,
        familyName: "Lee Family",
        email: "lee@example.com",
        studentCount: 1,
        studentNames: ["Noah"],
        ledger: sCredit,
        passes: [{ ...expiredPass, evaluation: evaluateSeasonPassStatus(expiredPass, refDate) }],
        hasActivePass: false,
      },
    ];

    assert.equal(filterFamilyAccounts(accounts, "all").length, 3);
    assert.equal(filterFamilyAccounts(accounts, "balance-due").length, 1);
    assert.equal(filterFamilyAccounts(accounts, "paid-in-full").length, 1);
    assert.equal(filterFamilyAccounts(accounts, "credit").length, 1);
    assert.equal(filterFamilyAccounts(accounts, "pass-holder").length, 1);
    assert.equal(filterFamilyAccounts(accounts, "all", "maya")[0]?.familyId, 2);

    const rollup = computeOrganizationLedgerRollup(
      [sDue, sPaid, sCredit],
      [activePass, expiredPass],
      refDate
    );
    assert.equal(rollup.totalFamilies, 3);
    assert.equal(rollup.familiesWithBalanceDue, 1);
    assert.equal(rollup.familiesPaidInFull, 1);
    assert.equal(rollup.familiesWithCredit, 1);
    assert.equal(rollup.passHolderFamiliesCount, 1);
    assert.equal(rollup.totalBilledCents, 20000);
    assert.equal(rollup.totalCollectedCents, 12500);
    assert.equal(rollup.totalOutstandingCents, 10000);
    assert.equal(rollup.totalOverdueCents, 10000);
    assert.equal(rollup.totalCreditBalanceCents, 2500);
    assert.equal(rollup.activePassesCount, 1);
    assert.equal(rollup.expiredPassesCount, 1);
    assert.equal(rollup.totalPassCreditsIssued, 12);
    assert.equal(rollup.totalPassCreditsRedeemed, 3);
    assert.equal(rollup.totalPassCreditsRemaining, 9);

    const malformed = normalizeOrganizationLedgersState("invalid");
    assert.deepEqual(malformed.entries, []);
    assert.deepEqual(malformed.passes, []);
  });
});

describe("Milestone G2: Permission guards and Drizzle column projections", () => {
  it("enforces enforcePagePermission before data reads on the family ledgers page", () => {
    const pageSource = readFileSync(
      new URL(
        "../../app/[tenant]/(main)/(staff)/reports/ledgers/page.tsx",
        import.meta.url
      ),
      "utf8"
    );
    assert.match(pageSource, /from\s+["']@\/app\/lib\/page-access["']/);
    const guardIdx = pageSource.indexOf("enforcePagePermission(");
    const permIdx = pageSource.indexOf('"view_financials"', guardIdx);
    const readIdx = pageSource.indexOf("getFamilyLedgersDashboardPg(");
    assert.ok(guardIdx > 0, "Ledgers page must call enforcePagePermission");
    assert.ok(permIdx > guardIdx, "Ledgers page must check view_financials");
    assert.ok(readIdx > permIdx, "enforcePagePermission must execute before loading ledgers");
  });

  it("guards ledger server actions and API route with requirePermission and uses Drizzle projections", () => {
    const actionsSource = readFileSync(
      new URL("../../app/actions/family-ledgers.ts", import.meta.url),
      "utf8"
    );
    assert.match(actionsSource, /from\s+["']@\/app\/lib\/auth-guard["']/);
    assert.ok(actionsSource.includes("requirePermission("));

    const routeSource = readFileSync(
      new URL("../../app/api/ledgers/route.ts", import.meta.url),
      "utf8"
    );
    assert.match(routeSource, /from\s+["']@\/app\/lib\/auth-guard["']/);
    assert.ok(routeSource.includes("requirePermission("));

    const repoSource = readFileSync(
      new URL("../../app/lib/db/family-ledgers-repo.ts", import.meta.url),
      "utf8"
    );
    assert.equal(repoSource.includes(".select()"), false);
    assert.equal(repoSource.includes("schema.people.passwordHash"), false);
    assert.equal(repoSource.includes("schema.people.medicalNotes"), false);
    assert.equal(repoSource.includes("schema.people.emergencyContactPhone"), false);
  });
});

describe("Milestone G2 ledger leftovers", () => {
  it("sanitizes ledger text and normalizes sibling discount rules", () => {
    assert.equal(sanitizeLedgerText("  <b>Hi</b>  ", 20), "Hi");
    assert.equal(sanitizeLedgerText(null), "");
    assert.equal(normalizeLedgerDate("2026-02-30"), null);
    assert.equal(normalizeLedgerDate("2026-11-01T12:00:00Z"), "2026-11-01");
    assert.equal(getEntrySignedImpactCents("tuition", 500), 500);
    assert.equal(getEntrySignedImpactCents("payment", 500), -500);
    assert.deepEqual(normalizeSiblingDiscountRule(null).mode, "percent");
    assert.equal(
      normalizeSiblingDiscountRule({ mode: "flat", secondChildValue: 500, thirdPlusChildValue: 900 })
        .secondChildValue,
      500
    );
  });

  it("covers flat sibling discounts for three or more children", () => {
    const flat = computeSiblingDiscountCents({
      baseFeeCents: 10000,
      childCount: 3,
      rule: { mode: "flat", secondChildValue: 1500, thirdPlusChildValue: 2500 },
    });
    assert.equal(flat.perChild[1]?.discountCents, 1500);
    assert.equal(flat.perChild[2]?.discountCents, 2500);
  });

  it("rejects invalid redemption credits and missing restore targets", () => {
    const pass = makePass({ totalCredits: 2 });
    const invalid = redeemSeasonPassCredits(pass, {
      credits: 0,
      productionTitle: "Annie Jr.",
      referenceDate: "2026-11-01",
    });
    assert.equal(invalid.ok, false);
    if (!invalid.ok) assert.equal(invalid.code, "invalid_credits");

    const missing = restoreSeasonPassRedemption(pass, "missing");
    assert.equal(missing.ok, false);

    const redeemed = redeemSeasonPassCredits(pass, {
      credits: 1,
      productionTitle: "  ",
      performanceLabel: "Sat",
      redeemedBy: "Office",
      redemptionId: "fixed-redemption",
      referenceDate: "not-a-date",
    });
    assert.equal(redeemed.ok, true);
    if (redeemed.ok) {
      assert.equal(redeemed.redemption.id, "fixed-redemption");
      assert.equal(redeemed.redemption.productionTitle, "Production");
    }
  });

  it("searches family accounts by email and student name and rolls up exhausted passes", () => {
    const summary = computeFamilyLedgerSummary(4, [], "2026-11-01");
    const exhausted = makePass({
      id: "p-ex",
      familyId: 4,
      totalCredits: 1,
      redemptions: [
        {
          id: "r1",
          productionId: 1,
          productionTitle: "Show",
          performanceLabel: "",
          creditsUsed: 1,
          redeemedAt: "2026-10-01T00:00:00Z",
        },
      ],
    });
    const accounts: FamilyAccountView[] = [
      {
        familyId: 4,
        familyName: "Nguyen Family",
        email: "nguyen@example.com",
        studentCount: 1,
        studentNames: ["Linh"],
        ledger: summary,
        passes: [],
        hasActivePass: false,
      },
    ];
    assert.equal(filterFamilyAccounts(accounts, "all", "nguyen@").length, 1);
    assert.equal(filterFamilyAccounts(accounts, "all", "linh").length, 1);
    assert.equal(filterFamilyAccounts(accounts, "all", "zzz").length, 0);

    const rollup = computeOrganizationLedgerRollup([summary], [exhausted], "2026-11-01");
    assert.equal(rollup.exhaustedPassesCount, 1);
  });

  it("covers season pass status, redemption errors/defaults, restore, and account filters", () => {
    const activeNullExpiry = makePass({ expiresDate: null, totalCredits: 3 });
    assert.equal(evaluateSeasonPassStatus(activeNullExpiry, "2026-11-01").status, "active");

    const revoked = makePass({ revoked: true });
    assert.equal(evaluateSeasonPassStatus(revoked, "2026-11-01").status, "revoked");
    assert.equal(
      redeemSeasonPassCredits(revoked, {
        credits: 1,
        productionTitle: "Show",
        referenceDate: "2026-11-01",
      }).ok,
      false
    );

    const expired = makePass({ expiresDate: "2026-01-01" });
    assert.equal(evaluateSeasonPassStatus(expired, "2026-11-01").status, "expired");
    const expiredRes = redeemSeasonPassCredits(expired, {
      credits: 1,
      productionTitle: "Show",
      referenceDate: "2026-11-01",
    });
    assert.equal(expiredRes.ok, false);
    if (!expiredRes.ok) assert.equal(expiredRes.code, "pass_expired");

    const low = makePass({ totalCredits: 1 });
    const invalidCredits = redeemSeasonPassCredits(low, {
      credits: 0,
      productionTitle: "Show",
      referenceDate: "2026-11-01",
    });
    assert.equal(invalidCredits.ok, false);
    if (!invalidCredits.ok) assert.equal(invalidCredits.code, "invalid_credits");

    const insufficientSingular = redeemSeasonPassCredits(
      makePass({ totalCredits: 0 }),
      { credits: 1, productionTitle: "Show", referenceDate: "2026-11-01" }
    );
    assert.equal(insufficientSingular.ok, false);
    if (!insufficientSingular.ok) assert.equal(insufficientSingular.code, "insufficient_credits");

    const insufficientPlural = redeemSeasonPassCredits(low, {
      credits: 2,
      productionTitle: "Show",
      referenceDate: "2026-11-01",
    });
    assert.equal(insufficientPlural.ok, false);
    if (!insufficientPlural.ok) assert.equal(insufficientPlural.code, "insufficient_credits");

    // Success with auto-generated redemptionId, default productionTitle, and omitted redeemedBy
    const ok = redeemSeasonPassCredits(activeNullExpiry, {
      credits: 2,
      productionTitle: "  ",
      referenceDate: "2026-11-01",
    });
    assert.equal(ok.ok, true);
    if (ok.ok) {
      assert.equal(ok.redemption.productionTitle, "Production");
      assert.equal(ok.remainingCredits, 1);
      assert.equal(restoreSeasonPassRedemption(ok.updatedPass, "missing").ok, false);
      const restored = restoreSeasonPassRedemption(ok.updatedPass, ok.redemption.id);
      assert.equal(restored.ok, true);
      if (restored.ok) assert.equal(restored.restoredCredits, 2);
    }

    const dueSummary = computeFamilyLedgerSummary(1, [makeEntry({ familyId: 1 })], "2026-11-01");
    const paidSummary = computeFamilyLedgerSummary(2, [], "2026-11-01");
    const creditSummary = computeFamilyLedgerSummary(
      3,
      [makeEntry({ familyId: 3, category: "payment", amountCents: 5000 })],
      "2026-11-01"
    );
    const views: FamilyAccountView[] = [
      {
        familyId: 1,
        familyName: "Rivera Family",
        email: "rivera@qa.test",
        studentCount: 1,
        studentNames: ["Maya"],
        ledger: dueSummary,
        passes: [],
        hasActivePass: true,
      },
      {
        familyId: 2,
        familyName: "Patel Family",
        email: "patel@qa.test",
        studentCount: 1,
        studentNames: ["Leo"],
        ledger: paidSummary,
        passes: [],
        hasActivePass: false,
      },
      {
        familyId: 3,
        familyName: "Kim Family",
        email: "kim@qa.test",
        studentCount: 1,
        studentNames: ["Sora"],
        ledger: creditSummary,
        passes: [],
        hasActivePass: false,
      },
    ];
    assert.equal(filterFamilyAccounts(views, "balance-due").length, 1);
    assert.equal(filterFamilyAccounts(views, "paid-in-full").length, 1);
    assert.equal(filterFamilyAccounts(views, "credit").length, 1);
    assert.equal(filterFamilyAccounts(views, "pass-holder").length, 1);
    assert.equal(filterFamilyAccounts(views, "all", "rivera").length, 1);
  });
});
