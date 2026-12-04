import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { saveCommitteeBudgetsSchema } from "../../app/lib/action-schemas.ts";
import {
  classifyBackgroundCheckStatus,
  computeCommitteeBudgetRollups,
  formatBudgetCents,
  needsBackgroundCheckRenewal,
} from "../../app/lib/compliance-helpers.ts";

describe("volunteer background-check expiry classification", () => {
  it("classifies Valid, Expiring < 30d, Expired, and Missing accurately", () => {
    const today = "2027-05-01";

    const missing = classifyBackgroundCheckStatus(null, today);
    assert.equal(missing.status, "Missing");
    assert.equal(needsBackgroundCheckRenewal(missing.status), true);

    const invalidDate = classifyBackgroundCheckStatus("2027-02-30", today);
    assert.equal(invalidDate.status, "Missing");

    // Completed 2026-04-01 -> expires 2027-04-01 -> 30 days overdue on 2027-05-01
    const expired = classifyBackgroundCheckStatus("2026-04-01", today);
    assert.equal(expired.status, "Expired");
    assert.equal(expired.expiresAtIso, "2027-04-01");
    assert.equal(expired.daysRemaining, -30);
    assert.equal(needsBackgroundCheckRenewal(expired.status), true);

    // Completed 2026-05-31 -> expires 2027-05-31 -> exactly 30 days left -> Expiring < 30d
    const expiringBoundary = classifyBackgroundCheckStatus("2026-05-31", today);
    assert.equal(expiringBoundary.status, "Expiring < 30d");
    assert.equal(expiringBoundary.daysRemaining, 30);
    assert.equal(needsBackgroundCheckRenewal(expiringBoundary.status), true);

    // Completed 2026-06-01 -> expires 2027-06-01 -> 31 days left -> Valid
    const validBoundary = classifyBackgroundCheckStatus("2026-06-01", today);
    assert.equal(validBoundary.status, "Valid");
    assert.equal(validBoundary.daysRemaining, 31);
    assert.equal(needsBackgroundCheckRenewal(validBoundary.status), false);
  });

  it("includes Drizzle migration for people.background_check_date", () => {
    const migrationPath = path.resolve(
      process.cwd(),
      "drizzle/0009_people_background_check_date.sql"
    );
    const sql = fs.readFileSync(migrationPath, "utf8");
    assert.match(sql, /ALTER TABLE "people" ADD COLUMN "background_check_date"/i);
  });
});

describe("saveCommitteeBudgetsSchema Zod validation", () => {
  it("accepts valid integer cents budget caps per committee", () => {
    const ok = saveCommitteeBudgetsSchema.safeParse({
      tenant: "cytf",
      productionId: 15,
      budgets: {
        Costumes: 150000,
        Sets: 250000,
        Props: 50000,
      },
    });
    assert.equal(ok.success, true);
  });

  it("rejects negative cents, fractional cents, and invalid production IDs", () => {
    assert.equal(
      saveCommitteeBudgetsSchema.safeParse({
        tenant: "cytf",
        productionId: 15,
        budgets: { Costumes: -100 },
      }).success,
      false
    );

    assert.equal(
      saveCommitteeBudgetsSchema.safeParse({
        tenant: "cytf",
        productionId: 15,
        budgets: { Costumes: 125.5 },
      }).success,
      false
    );

    assert.equal(
      saveCommitteeBudgetsSchema.safeParse({
        tenant: "cytf",
        productionId: 0,
        budgets: { Costumes: 10000 },
      }).success,
      false
    );
  });
});

describe("committee budget vs actual expense rollup", () => {
  it("sums expenses per committee, flags >=85% warning and >100% over-budget, and sorts by urgency", () => {
    const reports = [
      { committee: "Costumes", moneySpent: 600 },
      { committee: "costumes", moneySpent: 450.25 }, // total $1050.25 vs $1000 -> over
      { committee: "Sets", moneySpent: 850 }, // $850 vs $1000 -> 85% warning
      { committee: "Props", moneySpent: 120 }, // $120 vs $500 -> 24% ok
      { committee: "Green Room", moneySpent: 45 }, // no budget cap -> unbudgeted
    ];
    const budgets = {
      Costumes: 100000,
      Sets: 100000,
      Props: 50000,
    };

    const rollups = computeCommitteeBudgetRollups(reports, budgets);
    assert.equal(rollups.length, 4);

    assert.equal(rollups[0].committee, "Costumes");
    assert.equal(rollups[0].spentCents, 105025);
    assert.equal(rollups[0].remainingCents, -5025);
    assert.equal(rollups[0].health, "over");
    assert.equal(rollups[0].reportCount, 2);

    assert.equal(rollups[1].committee, "Sets");
    assert.equal(rollups[1].utilizationPct, 85);
    assert.equal(rollups[1].health, "warning");

    assert.equal(rollups[2].committee, "Props");
    assert.equal(rollups[2].utilizationPct, 24);
    assert.equal(rollups[2].health, "ok");

    assert.equal(rollups[3].committee, "Green Room");
    assert.equal(rollups[3].health, "unbudgeted");
    assert.equal(rollups[3].spentCents, 4500);

    assert.equal(formatBudgetCents(105025), "$1,050.25");
    assert.equal(formatBudgetCents(100000), "$1,000");
    assert.equal(formatBudgetCents(-5025), "-$50.25");
  });
});
