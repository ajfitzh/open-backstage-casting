import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getDonationByPaymentIntentPg,
  listDonationsByOrgPg,
  recordPaidDonationPg,
  updateDonationStatusPg,
} from "../../app/lib/db/donors-repo.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";

const donation = {
  id: 5,
  organizationId: 1,
  productionId: 4,
  personId: null,
  donorName: "Pat Donor",
  email: "pat@example.com",
  amountCents: 2500,
  currency: "usd",
  type: "ticket_addon",
  sponsorTier: null,
  status: "paid",
  stripePaymentIntentId: "pi_123",
  isAnonymous: false,
  message: "Thanks",
  createdAt: new Date("2026-11-01T00:00:00Z"),
};

describe("donors repo persistence", () => {
  let restoreDb: (() => void) | undefined;
  const originalUrl = process.env.DATABASE_URL;

  afterEach(() => {
    restoreDb?.();
    restoreDb = undefined;
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  });

  it("records, looks up, lists, and updates donations", async () => {
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo Theater" }],
      productions: [{ id: 4, title: "Demo Show" }],
      donations: [donation],
    });

    const invalid = await recordPaidDonationPg({
      organizationId: 0,
      donorName: "Pat",
      email: "pat@example.com",
      amountCents: 100,
      type: "ticket_addon",
    });
    assert.equal(invalid.success, false);

    const recorded = await recordPaidDonationPg({
      organizationId: 1,
      productionId: 4,
      donorName: "Pat Donor",
      email: "pat@example.com",
      amountCents: 2500,
      type: "ticket_addon",
      stripePaymentIntentId: "pi_123",
    });
    assert.equal(recorded.success, true);

    const withoutPi = await recordPaidDonationPg({
      organizationId: 1,
      donorName: "Cash Donor",
      email: "cash@example.com",
      amountCents: 1000,
      type: "ticket_addon",
    });
    assert.equal(withoutPi.success, true);

    assert.equal(await getDonationByPaymentIntentPg("demo", ""), null);
    const found = await getDonationByPaymentIntentPg("demo", "pi_123");
    assert.equal(found?.id, 5);

    const listed = await listDonationsByOrgPg("demo", { productionId: 4 });
    assert.equal(listed?.donations.length, 1);
    assert.equal(listed?.donations[0]?.productionTitle, "Demo Show");

    const updated = await updateDonationStatusPg("demo", 5, "refunded");
    assert.equal(updated.success, true);
  });

  it("returns already-recorded and cross-org conflict results for payment intents", async () => {
    restoreDb = installDbCache(
      {
        organizations: [{ id: 1, slug: "demo", name: "Demo Theater" }],
        donations: [donation],
      },
      {
        insert: () => ({
          values: () => ({
            onConflictDoNothing: () => ({
              returning: async () => [],
            }),
            returning: async () => [],
          }),
        }),
      }
    );
    const replay = await recordPaidDonationPg({
      organizationId: 1,
      donorName: "Pat Donor",
      email: "pat@example.com",
      amountCents: 2500,
      type: "ticket_addon",
      stripePaymentIntentId: "pi_123",
    });
    assert.equal(replay.success, true);
    if (replay.success) assert.equal(replay.alreadyRecorded, true);

    restoreDb();
    restoreDb = installDbCache(
      {
        organizations: [{ id: 1, slug: "demo", name: "Demo Theater" }],
        donations: [],
      },
      {
        insert: () => ({
          values: () => ({
            onConflictDoNothing: () => ({
              returning: async () => [],
            }),
            returning: async () => [],
          }),
        }),
      }
    );
    const conflict = await recordPaidDonationPg({
      organizationId: 1,
      donorName: "Pat Donor",
      email: "pat@example.com",
      amountCents: 2500,
      type: "ticket_addon",
      stripePaymentIntentId: "pi_other",
    });
    assert.equal(conflict.success, false);
  });
});
