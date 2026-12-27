import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import {
  addFamilyLedgerEntryPg,
  deleteFamilyLedgerEntryPg,
  getFamilyLedgersDashboardPg,
  issueFamilySeasonPassPg,
  redeemFamilySeasonPassPg,
  restoreFamilySeasonPassRedemptionPg,
  toggleRevokeFamilySeasonPassPg,
  updateSiblingDiscountRulePg,
} from "../../app/lib/db/family-ledgers-repo.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalDataBackend = process.env.DATA_BACKEND;
let restoreCache: (() => void) | null = null;

afterEach(() => {
  if (restoreCache) {
    restoreCache();
    restoreCache = null;
  }
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalDataBackend === undefined) delete process.env.DATA_BACKEND;
  else process.env.DATA_BACKEND = originalDataBackend;
});

const basePassA = {
  id: "pass-a",
  familyId: 10,
  seasonId: 1,
  seasonLabel: "2026-2027",
  passName: "Rivera All-Access Pass",
  totalCredits: 6,
  expiresDate: "2099-06-30",
  revoked: false,
  priceCents: 12000,
  issuedAt: "2026-09-01T12:00:00Z",
  redemptions: [
    {
      id: "red-1",
      productionId: 42,
      productionTitle: "Spring Musical",
      performanceLabel: "Friday",
      creditsUsed: 2,
      redeemedAt: "2026-09-10T12:00:00Z",
      redeemedBy: "staff@qa.test",
    },
  ],
};

const basePassB = {
  ...basePassA,
  id: "pass-b",
  familyId: 11,
  passName: "Patel Household Pass",
  redemptions: [],
};

const baseEntry = {
  id: "led-1",
  familyId: 10,
  seasonId: 1,
  productionId: 42,
  productionTitle: "Spring Musical",
  category: "tuition" as const,
  description: "Fall Tuition",
  amountCents: 15000,
  entryDate: "2026-09-01",
  dueDate: "2026-09-15",
  referenceNote: "Check #101",
  createdAt: "2026-09-01T12:00:00Z",
  createdBy: "admin@qa.test",
};

const orgWithState = {
  id: 1,
  slug: "demo-org",
  name: "Demo Theater",
  settings: {
    familyLedgersState: {
      entries: [baseEntry],
      passes: [basePassA, basePassB],
      siblingDiscountRule: {
        mode: "percent",
        secondChildValue: 10,
        thirdPlusChildValue: 20,
      },
      updatedAt: "2026-09-01T12:00:00Z",
    },
  },
};

describe("family-ledgers-repo", () => {
  it("getFamilyLedgersDashboardPg handles disabled DB, blank slug, missing org, and full bundle", async () => {
    delete process.env.DATABASE_URL;
    assert.equal(await getFamilyLedgersDashboardPg("demo-org"), null);

    restoreCache = installDbCache({ organizations: [] });
    assert.equal(await getFamilyLedgersDashboardPg("   "), null);
    assert.equal(await getFamilyLedgersDashboardPg("missing"), null);
    restoreCache();

    // Default state (settings: null) + all family/person/season/production fallback branches
    restoreCache = installDbCache({
      organizations: [{ id: 1, slug: "demo-org", name: "Demo Theater", settings: null }],
      families: [
        { id: 10, name: "Rivera Family", email: "rivera@qa.test" },
        { id: 11, name: "  ", email: "patel@qa.test" },
        { id: 12, name: "", email: "" },
      ],
      people: [
        { id: 1, familyId: null, firstName: "Orphan", lastName: "Actor", fullName: "Orphan Actor", roles: ["Actor"] },
        { id: 2, familyId: 10, firstName: "Elena", lastName: "Rivera", fullName: "Elena Rivera", roles: ["Parent/Guardian"] },
        { id: 3, familyId: 10, firstName: "Maya", lastName: "Rivera", fullName: "Maya Rivera", roles: ["Actor"] },
        { id: 4, familyId: 10, firstName: "Leo", lastName: "Rivera", fullName: "", roles: null },
        { id: 5, familyId: 11, firstName: "", lastName: "", fullName: "  ", roles: ["Actor"] },
      ],
      seasons: [
        { id: 1, name: "2026-2027", startDate: "2026-09-01", endDate: "2027-06-01" },
        { id: 2, name: "Summer", startDate: null, endDate: null },
      ],
      productions: [
        { id: 42, title: "Spring Musical", seasonId: 1 },
        { id: 43, title: "Showcase", seasonId: null },
      ],
    });
    const bundle = await getFamilyLedgersDashboardPg("DEMO-ORG");
    assert.ok(bundle);
    assert.equal(bundle.tenantSlug, "demo-org");
    assert.equal(bundle.families.length, 3);
    assert.equal(bundle.families[0].familyName, "Rivera Family");
    assert.deepEqual(bundle.families[0].studentNames, ["Maya Rivera", "Leo Rivera"]);
    assert.equal(bundle.families[1].familyName, "patel@qa.test");
    assert.deepEqual(bundle.families[1].studentNames, []);
    assert.equal(bundle.families[2].familyName, "Family #12");
    assert.equal(bundle.seasons[1].startDate, null);
    assert.equal(bundle.productions[1].seasonId, null);
    assert.deepEqual(bundle.state.entries, []);
    restoreCache();

    // Populated state
    restoreCache = installDbCache({
      organizations: [orgWithState],
      families: [],
      people: [],
      seasons: [],
      productions: [],
    });
    const populated = await getFamilyLedgersDashboardPg("demo-org");
    assert.ok(populated);
    assert.equal(populated.state.entries.length, 1);
    assert.equal(populated.state.passes.length, 2);
  });

  it("addFamilyLedgerEntryPg validates org/date/amount and saves full and minimal entries", async () => {
    restoreCache = installDbCache({ organizations: [] });
    assert.equal(
      (
        await addFamilyLedgerEntryPg("missing", {
          familyId: 10,
          category: "tuition",
          description: "Fee",
          amountCents: 1000,
          entryDate: "2026-09-01",
          createdBy: "admin@qa.test",
        })
      ).success,
      false
    );
    restoreCache();

    restoreCache = installDbCache({ organizations: [orgWithState] });
    assert.equal(
      (
        await addFamilyLedgerEntryPg("demo-org", {
          familyId: 10,
          category: "tuition",
          description: "Fee",
          amountCents: 1000,
          entryDate: "not-a-date",
          createdBy: "admin@qa.test",
        })
      ).success,
      false
    );
    for (const badAmount of [0, -100, 12.5]) {
      assert.equal(
        (
          await addFamilyLedgerEntryPg("demo-org", {
            familyId: 10,
            category: "tuition",
            description: "Fee",
            amountCents: badAmount,
            entryDate: "2026-09-01",
            createdBy: "admin@qa.test",
          })
        ).success,
        false
      );
    }

    const full = await addFamilyLedgerEntryPg("demo-org", {
      familyId: 10,
      seasonId: 1,
      productionId: 42,
      productionTitle: "Spring Musical",
      category: "payment",
      description: "Online payment",
      amountCents: 5000,
      entryDate: "2026-09-05",
      dueDate: "2026-09-15",
      referenceNote: "Ref 42",
      createdBy: "admin@qa.test",
    });
    assert.equal(full.success, true);
    assert.equal(full.state?.entries.length, 2);

    const minimal = await addFamilyLedgerEntryPg("demo-org", {
      familyId: 10,
      category: "costume-fee",
      description: "   ",
      amountCents: 2500,
      entryDate: "2026-09-06",
      createdBy: "",
    });
    assert.equal(minimal.success, true);
    const addedMinimal = minimal.state?.entries.find((e) => e.category === "costume-fee");
    assert.ok(addedMinimal);
    assert.equal(addedMinimal.description, "costume-fee");
  });

  it("deleteFamilyLedgerEntryPg handles missing org, missing entry, and deletion", async () => {
    restoreCache = installDbCache({ organizations: [] });
    assert.equal((await deleteFamilyLedgerEntryPg("missing", "led-1")).success, false);
    restoreCache();

    restoreCache = installDbCache({ organizations: [orgWithState] });
    assert.equal((await deleteFamilyLedgerEntryPg("demo-org", "does-not-exist")).success, false);
    const deleted = await deleteFamilyLedgerEntryPg("demo-org", "led-1");
    assert.equal(deleted.success, true);
    assert.equal(deleted.state?.entries.length, 0);
  });

  it("issueFamilySeasonPassPg handles missing org, charge posting, and no-charge defaults", async () => {
    restoreCache = installDbCache({ organizations: [] });
    assert.equal(
      (
        await issueFamilySeasonPassPg("missing", {
          familyId: 10,
          seasonLabel: "2026-2027",
          passName: "Pass",
          totalCredits: 4,
          priceCents: 5000,
          postChargeToLedger: true,
          issuedBy: "admin@qa.test",
        })
      ).success,
      false
    );
    restoreCache();

    restoreCache = installDbCache({ organizations: [orgWithState] });
    const withCharge = await issueFamilySeasonPassPg("demo-org", {
      familyId: 10,
      seasonId: 1,
      seasonLabel: "2026-2027",
      passName: "Gold Pass",
      totalCredits: 8,
      expiresDate: "2099-06-30",
      priceCents: 12000,
      postChargeToLedger: true,
      issuedBy: "admin@qa.test",
    });
    assert.equal(withCharge.success, true);
    assert.equal(withCharge.state?.passes.length, 3);
    assert.equal(withCharge.state?.entries.length, 2);

    const withoutCharge = await issueFamilySeasonPassPg("demo-org", {
      familyId: 11,
      seasonLabel: "2026-2027",
      passName: "   ",
      totalCredits: 4,
      priceCents: 0,
      postChargeToLedger: false,
      issuedBy: "",
    });
    assert.equal(withoutCharge.success, true);
    assert.equal(withoutCharge.state?.entries.length, 1);
    const defaultNamed = withoutCharge.state?.passes.find(
      (p) => p.passName === "Family Season Pass"
    );
    assert.ok(defaultNamed);
  });

  it("redeemFamilySeasonPassPg handles missing org, missing pass, failure, and success", async () => {
    restoreCache = installDbCache({ organizations: [] });
    assert.equal(
      (
        await redeemFamilySeasonPassPg("missing", {
          passId: "pass-a",
          credits: 1,
          productionTitle: "Spring Musical",
          redeemedBy: "staff@qa.test",
        })
      ).success,
      false
    );
    restoreCache();

    restoreCache = installDbCache({ organizations: [orgWithState] });
    assert.equal(
      (
        await redeemFamilySeasonPassPg("demo-org", {
          passId: "nope",
          credits: 1,
          productionTitle: "Spring Musical",
          redeemedBy: "staff@qa.test",
        })
      ).success,
      false
    );
    assert.equal(
      (
        await redeemFamilySeasonPassPg("demo-org", {
          passId: "pass-a",
          credits: 0,
          productionTitle: "Spring Musical",
          redeemedBy: "staff@qa.test",
        })
      ).success,
      false
    );
    const ok = await redeemFamilySeasonPassPg("demo-org", {
      passId: "pass-a",
      credits: 2,
      productionId: 42,
      productionTitle: "Spring Musical",
      performanceLabel: "Saturday",
      redeemedBy: "staff@qa.test",
    });
    assert.equal(ok.success, true);
    const updatedPassA = ok.state?.passes.find((p) => p.id === "pass-a");
    assert.equal(updatedPassA?.redemptions.length, 2);
  });

  it("restoreFamilySeasonPassRedemptionPg handles missing org, pass, redemption, and success", async () => {
    restoreCache = installDbCache({ organizations: [] });
    assert.equal(
      (
        await restoreFamilySeasonPassRedemptionPg("missing", {
          passId: "pass-a",
          redemptionId: "red-1",
        })
      ).success,
      false
    );
    restoreCache();

    restoreCache = installDbCache({ organizations: [orgWithState] });
    assert.equal(
      (
        await restoreFamilySeasonPassRedemptionPg("demo-org", {
          passId: "nope",
          redemptionId: "red-1",
        })
      ).success,
      false
    );
    assert.equal(
      (
        await restoreFamilySeasonPassRedemptionPg("demo-org", {
          passId: "pass-a",
          redemptionId: "nope",
        })
      ).success,
      false
    );
    const restored = await restoreFamilySeasonPassRedemptionPg("demo-org", {
      passId: "pass-a",
      redemptionId: "red-1",
    });
    assert.equal(restored.success, true);
    const updatedPassA = restored.state?.passes.find((p) => p.id === "pass-a");
    assert.equal(updatedPassA?.redemptions.length, 0);
  });

  it("toggleRevokeFamilySeasonPassPg and updateSiblingDiscountRulePg cover errors and success", async () => {
    restoreCache = installDbCache({ organizations: [] });
    assert.equal((await toggleRevokeFamilySeasonPassPg("missing", "pass-a", true)).success, false);
    assert.equal(
      (
        await updateSiblingDiscountRulePg("missing", {
          mode: "percent",
          secondChildValue: 15,
          thirdPlusChildValue: 25,
        })
      ).success,
      false
    );
    restoreCache();

    restoreCache = installDbCache({ organizations: [orgWithState] });
    assert.equal((await toggleRevokeFamilySeasonPassPg("demo-org", "nope", true)).success, false);
    const revoked = await toggleRevokeFamilySeasonPassPg("demo-org", "pass-a", true);
    assert.equal(revoked.success, true);
    assert.equal(revoked.state?.passes.find((p) => p.id === "pass-a")?.revoked, true);

    const ruleRes = await updateSiblingDiscountRulePg("demo-org", {
      mode: "percent",
      secondChildValue: 15,
      thirdPlusChildValue: 25,
    });
    assert.equal(ruleRes.success, true);
    assert.equal(ruleRes.state?.siblingDiscountRule.mode, "percent");
    assert.equal(ruleRes.state?.siblingDiscountRule.secondChildValue, 15);
    assert.equal(ruleRes.state?.siblingDiscountRule.thirdPlusChildValue, 25);
  });
});
