import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeDonationSummary,
  escapeCsvCell,
  formatDonationsCsv,
  MAX_DONATION_CENTS,
  MAX_DONATION_MESSAGE_LENGTH,
  parseTicketDonationMetadata,
  PRESET_DONATION_AMOUNTS_CENTS,
  subtractDonationFromPaidTotal,
  validateOptionalDonationCents,
} from "../../app/lib/donations-helpers.ts";
import { normalizeDonationRecord } from "../../app/lib/db/donors-repo.ts";

function read(relativePath: string) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

describe("validateOptionalDonationCents", () => {
  it("treats empty, null, undefined, and 0 as no donation", () => {
    for (const val of [undefined, null, "", 0, "0"]) {
      assert.deepEqual(validateOptionalDonationCents(val), {
        valid: true,
        amountCents: 0,
      });
    }
  });

  it("accepts preset amounts and valid custom amounts", () => {
    for (const cents of PRESET_DONATION_AMOUNTS_CENTS) {
      assert.deepEqual(validateOptionalDonationCents(cents), {
        valid: true,
        amountCents: cents,
      });
    }
    assert.deepEqual(validateOptionalDonationCents(100), { valid: true, amountCents: 100 });
    assert.deepEqual(validateOptionalDonationCents(MAX_DONATION_CENTS), {
      valid: true,
      amountCents: MAX_DONATION_CENTS,
    });
  });

  it("rejects negative, fractional, sub-$1, and over-cap amounts", () => {
    assert.equal(validateOptionalDonationCents(-500).valid, false);
    assert.equal(validateOptionalDonationCents(500.5).valid, false);
    assert.equal(validateOptionalDonationCents(99).valid, false);
    assert.equal(validateOptionalDonationCents(MAX_DONATION_CENTS + 1).valid, false);
    assert.equal(validateOptionalDonationCents("abc").valid, false);
  });
});

describe("parseTicketDonationMetadata", () => {
  it("returns null when metadata has no valid donationCents", () => {
    assert.equal(parseTicketDonationMetadata(null), null);
    assert.equal(parseTicketDonationMetadata({}), null);
    assert.equal(parseTicketDonationMetadata({ donationCents: "0" }), null);
    assert.equal(parseTicketDonationMetadata({ donationCents: "-100" }), null);
    assert.equal(parseTicketDonationMetadata({ donationCents: "abc" }), null);
    assert.equal(
      parseTicketDonationMetadata({ donationCents: String(MAX_DONATION_CENTS + 1) }),
      null
    );
  });

  it("parses valid donation metadata and truncates long messages", () => {
    const longMsg = "a".repeat(MAX_DONATION_MESSAGE_LENGTH + 50);
    const parsed = parseTicketDonationMetadata({
      donationCents: "2500",
      donationDonorName: "  Jane Supporter  ",
      donationDonorEmail: "  JANE@EXAMPLE.COM ",
      donationIsAnonymous: "1",
      donationMessage: longMsg,
    });
    assert.ok(parsed);
    assert.equal(parsed.donationCents, 2500);
    assert.equal(parsed.donorName, "Jane Supporter");
    assert.equal(parsed.donorEmail, "jane@example.com");
    assert.equal(parsed.isAnonymous, true);
    assert.equal(parsed.message?.length, MAX_DONATION_MESSAGE_LENGTH);
  });

  it("subtracts donation amount from combined Stripe paid total", () => {
    const meta = parseTicketDonationMetadata({ donationCents: "1000" });
    assert.equal(subtractDonationFromPaidTotal(5000, meta), 4000);
    assert.equal(subtractDonationFromPaidTotal(5000, null), 5000);
    assert.equal(subtractDonationFromPaidTotal(null, meta), null);
  });
});

describe("computeDonationSummary", () => {
  it("rolls up paid totals per production, sponsor count, and refunds", () => {
    const summary = computeDonationSummary([
      { productionId: 1, productionTitle: "Into the Woods", amountCents: 2500, status: "paid", type: "ticket_addon" },
      { productionId: 1, productionTitle: "Into the Woods", amountCents: 10000, status: "paid", type: "sponsor" },
      { productionId: 2, productionTitle: "Frozen Jr.", amountCents: 1000, status: "paid", type: "one_time" },
      { productionId: null, productionTitle: null, amountCents: 5000, status: "paid", type: "one_time" },
      { productionId: 1, productionTitle: "Into the Woods", amountCents: 1500, status: "refunded", type: "ticket_addon" },
      { productionId: 2, productionTitle: "Frozen Jr.", amountCents: 500, status: "pending", type: "ticket_addon" },
    ]);

    assert.equal(summary.totalPaidCents, 18500);
    assert.equal(summary.totalRefundedCents, 1500);
    assert.equal(summary.paidCount, 4);
    assert.equal(summary.sponsorCount, 1);
    assert.equal(summary.byProduction.length, 3);
    assert.deepEqual(summary.byProduction[0], {
      productionId: 1,
      productionTitle: "Into the Woods",
      totalPaidCents: 12500,
      donationCount: 2,
    });
    assert.deepEqual(summary.byProduction[1], {
      productionId: null,
      productionTitle: "General / Organization",
      totalPaidCents: 5000,
      donationCount: 1,
    });
  });
});

describe("formatDonationsCsv", () => {
  it("escapes commas, quotes, and formula prefixes safely", () => {
    assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
    assert.equal(escapeCsvCell("=SUM(A1:A2)"), "'=SUM(A1:A2)");
    assert.equal(escapeCsvCell("-42.50"), "-42.50");
  });

  it("formats headers and rows cleanly", () => {
    const csv = formatDonationsCsv([
      {
        createdAt: "2026-12-22T20:00:00.000Z",
        donorName: "Alex Rivera",
        email: "alex@example.com",
        productionTitle: null,
        type: "sponsor",
        sponsorTier: "Gold",
        amountCents: 25000,
        currency: "usd",
        status: "paid",
        isAnonymous: false,
        message: "Break a leg, cast!",
        stripePaymentIntentId: "pi_test_123",
      },
    ]);
    const lines = csv.split("\n");
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^Date,Donor,Email,Production,Type,Sponsor Tier,Amount,Currency,Status,Anonymous,Message,Stripe Payment Intent$/);
    assert.match(lines[1], /Alex Rivera/);
    assert.match(lines[1], /General \/ Organization/);
    assert.match(lines[1], /250\.00/);
    assert.match(lines[1], /"Break a leg, cast!"/);
  });
});

describe("donors-repo normalizeDonationRecord", () => {
  it("normalizes valid input and rejects invalid org/amount/email", () => {
    const okRes = normalizeDonationRecord({
      organizationId: 7,
      productionId: 42,
      donorName: "  Pat Donor  ",
      email: "  PAT@EXAMPLE.COM ",
      amountCents: 1000,
      type: "ticket_addon",
      stripePaymentIntentId: "  pi_123  ",
      isAnonymous: true,
      message: "  Yay theater!  ",
    });
    assert.equal(okRes.ok, true);
    if (okRes.ok) {
      assert.equal(okRes.values.organizationId, 7);
      assert.equal(okRes.values.productionId, 42);
      assert.equal(okRes.values.donorName, "Pat Donor");
      assert.equal(okRes.values.email, "pat@example.com");
      assert.equal(okRes.values.status, "paid");
      assert.equal(okRes.values.stripePaymentIntentId, "pi_123");
      assert.equal(okRes.values.isAnonymous, true);
      assert.equal(okRes.values.message, "Yay theater!");
    }

    assert.equal(
      normalizeDonationRecord({
        organizationId: 0,
        donorName: "Pat",
        email: "pat@example.com",
        amountCents: 1000,
        type: "one_time",
      }).ok,
      false
    );
    assert.equal(
      normalizeDonationRecord({
        organizationId: 1,
        donorName: "Pat",
        email: "pat@example.com",
        amountCents: 0,
        type: "one_time",
      }).ok,
      false
    );
    assert.equal(
      normalizeDonationRecord({
        organizationId: 1,
        donorName: "Pat",
        email: "   ",
        amountCents: 1000,
        type: "one_time",
      }).ok,
      false
    );
  });
});

describe("donors repository & Stripe webhook contracts", () => {
  it("records ticket_addon donations idempotently after fulfillment succeeds in webhook", () => {
    const webhook = read("../../app/api/webhooks/stripe/route.ts");
    const piStart = webhook.indexOf("if (event.type === 'payment_intent.succeeded')");
    const csStart = webhook.indexOf("if (\n      event.type === 'checkout.session.completed'");
    assert.ok(piStart > 0 && csStart > piStart);

    const piBranch = webhook.slice(piStart, csStart);
    assert.match(piBranch, /parseTicketDonationMetadata\(paymentIntent\.metadata\)/);
    assert.match(piBranch, /paymentIntent\.amount - \(donationMeta\?\.donationCents \?\? 0\)/);
    assert.ok(piBranch.indexOf("recordPaidDonationPg") > piBranch.indexOf("fulfillTicketOrderPg"));

    const csBranch = webhook.slice(csStart);
    assert.match(csBranch, /parseTicketDonationMetadata\(session\.metadata\)/);
    assert.match(csBranch, /session\.amount_total - \(donationMeta\?\.donationCents \?\? 0\)/);
    assert.ok(csBranch.indexOf("recordPaidDonationPg") > csBranch.indexOf("fulfillTicketOrderPg"));
  });

  it("enforces org isolation and Stripe PI idempotency in donors-repo", () => {
    const repo = read("../../app/lib/db/donors-repo.ts");
    assert.match(repo, /onConflictDoNothing\(\{ target: schema\.donations\.stripePaymentIntentId \}\)/);
    assert.match(repo, /eq\(schema\.donations\.organizationId, org\.id\)/);
    assert.match(repo, /eq\(schema\.donations\.organizationId, values\.organizationId\)/);
  });

  it("defines the donations table with required constraints in schema and migration", () => {
    const migration = read("../../drizzle/0022_donations.sql");
    for (const col of [
      "organization_id",
      "production_id",
      "person_id",
      "donor_name",
      "email",
      "amount_cents",
      "currency",
      "type",
      "sponsor_tier",
      "status",
      "stripe_payment_intent_id",
      "is_anonymous",
      "message",
      "created_at",
    ]) {
      assert.match(migration, new RegExp(`"${col}"`));
    }
    assert.match(migration, /donations_amount_cents_positive/);
    assert.match(migration, /donations_stripe_pi_uidx/);
  });
});
