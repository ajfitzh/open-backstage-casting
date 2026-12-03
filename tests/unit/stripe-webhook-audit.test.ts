import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

function read(relativePath: string) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

describe("stripe ticket fulfillment atomicity", () => {
  const repo = read("../../app/lib/db/tickets-repo.ts");
  const start = repo.indexOf("export async function fulfillTicketOrderPg");
  const body = repo.slice(start, repo.indexOf("export async function markTicketOrderEmailSentPg"));

  it("compares the paid amount and production before claiming the order", () => {
    const claimAt = body.indexOf("db.transaction(");
    assert.ok(claimAt > 0);
    const beforeClaim = body.slice(0, claimAt);
    assert.match(beforeClaim, /payment\.productionId !== order\.productionId/);
    assert.match(beforeClaim, /payment\.performanceId !== order\.performanceId/);
    assert.match(beforeClaim, /typeof payment\?\.paidAmountCents === "number"/);
    assert.match(beforeClaim, /payment\.paidAmountCents !== order\.totalCents/);
  });

  it("mints tickets and promo uses in the same transaction as the pending-to-paid claim", () => {
    const transactionAt = body.indexOf("db.transaction(");
    const claimAt = body.indexOf('eq(schema.ticketOrders.status, "pending")');
    const promoAt = body.indexOf("redeemPromoUses");
    const insertAt = body.indexOf("tx.insert(schema.tickets)");
    const endAt = body.lastIndexOf("return !claimed");
    assert.ok(transactionAt >= 0);
    assert.ok(claimAt > transactionAt);
    assert.ok(promoAt > claimAt);
    assert.ok(insertAt > promoAt);
    assert.ok(endAt > insertAt);
    const promo = read("../../app/lib/ticketing-integrity.ts");
    const redeemAt = promo.indexOf("export async function redeemPromoUses");
    assert.ok(redeemAt > 0);
    assert.match(promo.slice(redeemAt), /coalesce\(\$\{schema\.promoCodes\.currentUses\}, 0\)/);
    assert.match(promo.slice(redeemAt), /promoWithinCap/);
  });
});

describe("stripe webhook payment binding", () => {
  const route = read("../../app/api/webhooks/stripe/route.ts");

  it("verifies the raw body signature before handling events", () => {
    const rawAt = route.indexOf("await req.text()");
    const verifyAt = route.indexOf("stripe.webhooks.constructEvent");
    const fulfillAt = route.indexOf("await fulfillTicketOrderPg");
    assert.ok(rawAt >= 0);
    assert.ok(verifyAt > rawAt);
    assert.ok(fulfillAt > verifyAt);
  });

  it("passes the Stripe amount and metadata ids into ticket fulfillment", () => {
    assert.match(route, /paidAmountCents: paymentIntent\.amount/);
    assert.match(route, /paidAmountCents: session\.amount_total/);
    assert.match(route, /skipped: 'ticket_payment_mismatch'/);
    assert.match(route, /skipped: 'class_amount_mismatch'/);
  });

  it("retries a missed ticket email on a later delivery", () => {
    assert.equal(route.includes("!fulfilled.alreadyFulfilled && !fulfilled.order.emailSentAt"), false);
    assert.match(route, /if \(!fulfilled\.order\.emailSentAt\)/);
  });
});

describe("authenticated upload limits", () => {
  const route = read("../../app/api/upload/route.ts");

  it("checks membership, type, and size before signing a tenant-scoped key", () => {
    const memberAt = route.indexOf("getUserProfile");
    const typeAt = route.indexOf("validateUploadRequest");
    const sizeAt = route.indexOf("validateUploadSize");
    const signAt = route.indexOf("await getSignedUrl");
    assert.ok(memberAt >= 0);
    assert.ok(typeAt > memberAt);
    assert.ok(sizeAt > typeAt);
    assert.ok(signAt > sizeAt);
    assert.match(route, /ContentLength: sizeValidation\.sizeBytes/);
    assert.match(route, /"tenants"/);
    assert.match(route, /hostTenant/);
  });
});
