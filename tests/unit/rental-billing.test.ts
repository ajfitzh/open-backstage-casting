import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildRentalInvoiceHtml,
  calculateLateDays,
  calculateReturnSettlement,
  computeOrderBalanceDueCents,
  exportRentalSettlementCsv,
  type RentalOrderBillingMeta,
} from "../../app/lib/rental-billing-helpers.ts";
import type { RentalOrderDto } from "../../app/lib/rental-order-helpers.ts";
import {
  completeRentalReturnInspectionSchema,
  recordRentalPaymentSchema,
  sendRentalInvoiceEmailSchema,
  updateRentalDepositSchema,
} from "../../app/lib/action-schemas.ts";

function makeSampleOrder(
  overrides: Partial<RentalOrderDto> = {}
): RentalOrderDto {
  return {
    id: 10,
    orderNumber: "RO-2026-0042",
    orderKind: "external",
    customerId: 3,
    customerName: 'Lincoln <High> & "Arts"',
    customerEmail: "drama@lincoln.edu",
    customerBillingAddress: "123 Stage Way",
    customerTaxExempt: true,
    customerTaxExemptCert: "EX-9981",
    customerDepositTier: "standard",
    status: "checked_out",
    pickupOn: "2026-09-01",
    dueOn: "2026-09-05",
    returnedOn: null,
    subtotalCents: 20000,
    discountCents: 0,
    taxCents: 0,
    damageFeeCents: 0,
    depositCents: 10000,
    depositStatus: "held",
    totalCents: 20000,
    notes: "Handle <fragile> glass carefully",
    items: [
      {
        id: 101,
        orderId: 10,
        propId: 50,
        propName: "Chandelier <Prop>",
        propSku: "PROP-0050",
        propCategory: "prop",
        quantity: 1,
        rateBasis: "weekly",
        unitRateCents: 20000,
        lineTotalCents: 20000,
        startOn: "2026-09-01",
        endOn: "2026-09-05",
        bufferDays: 1,
        active: true,
      },
    ],
    createdAt: "2026-08-20T00:00:00.000Z",
    updatedAt: "2026-08-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("rental-billing-helpers: late fees & deposit settlement", () => {
  it("computes late days accurately and never returns negative", () => {
    assert.equal(calculateLateDays("2026-09-05", "2026-09-04"), 0);
    assert.equal(calculateLateDays("2026-09-05", "2026-09-05"), 0);
    assert.equal(calculateLateDays("2026-09-05", "2026-09-08"), 3);
  });

  it("refunds full deposit when returned on time in good condition", () => {
    const settlement = calculateReturnSettlement({
      depositHeldCents: 10000,
      dueOn: "2026-09-05",
      returnedOn: "2026-09-05",
      dailyLateRateCents: 2500,
      items: [
        {
          orderItemId: 101,
          propId: 50,
          condition: "returned_good",
          damageFeeCents: 0,
        },
      ],
    });

    assert.equal(settlement.lateDays, 0);
    assert.equal(settlement.totalDeductionsCents, 0);
    assert.equal(settlement.depositRefundCents, 10000);
    assert.equal(settlement.depositForfeitedCents, 0);
    assert.equal(settlement.additionalBalanceDueCents, 0);
    assert.equal(settlement.resultingDepositStatus, "refunded");
    assert.deepEqual(settlement.damagedPropIds, []);
  });

  it("partially applies deposit for damage + late fees and tracks damaged prop IDs", () => {
    const settlement = calculateReturnSettlement({
      depositHeldCents: 10000,
      dueOn: "2026-09-05",
      returnedOn: "2026-09-07", // 2 days late -> $50
      dailyLateRateCents: 2500,
      items: [
        {
          orderItemId: 101,
          propId: 50,
          condition: "damaged",
          damageFeeCents: 3000, // $30
        },
      ],
    });

    assert.equal(settlement.lateDays, 2);
    assert.equal(settlement.lateFeeCents, 5000);
    assert.equal(settlement.totalDamageFeeCents, 3000);
    assert.equal(settlement.depositForfeitedCents, 8000);
    assert.equal(settlement.depositRefundCents, 2000);
    assert.equal(settlement.additionalBalanceDueCents, 0);
    assert.equal(settlement.resultingDepositStatus, "applied");
    assert.deepEqual(settlement.damagedPropIds, [50]);
  });

  it("forfeits entire deposit and calculates additionalBalanceDueCents when fees exceed deposit", () => {
    const settlement = calculateReturnSettlement({
      depositHeldCents: 10000,
      dueOn: "2026-09-05",
      returnedOn: "2026-09-09", // 4 days late -> $100
      dailyLateRateCents: 2500,
      items: [
        {
          orderItemId: 101,
          propId: 50,
          condition: "missing",
          damageFeeCents: 15000, // $150 missing item
        },
      ],
    });

    assert.equal(settlement.totalDeductionsCents, 25000);
    assert.equal(settlement.depositForfeitedCents, 10000);
    assert.equal(settlement.depositRefundCents, 0);
    assert.equal(settlement.additionalBalanceDueCents, 15000);
    assert.equal(settlement.resultingDepositStatus, "forfeited");
  });
});

describe("rental-billing-helpers: HTML invoice escaping & settlement CSV", () => {
  it("escapes dynamic HTML fields in rental invoices and computes balance due", () => {
    const order = makeSampleOrder();
    const meta: RentalOrderBillingMeta = {
      paidCents: 15000,
      lateFeeCents: 2500,
      additionalBalanceDueCents: 2500,
      inspectionNotes: "Scratched <base> frame",
    };

    assert.equal(computeOrderBalanceDueCents(order, meta), 7500);

    const html = buildRentalInvoiceHtml({
      orgName: "Civic <Stage> & Co.",
      order,
      customerEmail: order.customerEmail,
      customerBillingAddress: order.customerBillingAddress,
      taxExemptCert: order.customerTaxExemptCert,
      billingMeta: meta,
    });

    assert.ok(html.includes("Civic &lt;Stage&gt; &amp; Co."));
    assert.ok(html.includes("Lincoln &lt;High&gt; &amp; &quot;Arts&quot;"));
    assert.ok(html.includes("Chandelier &lt;Prop&gt;"));
    assert.ok(html.includes("Scratched &lt;base&gt; frame"));
    assert.ok(!html.includes("<High>"));
    assert.ok(html.includes("EX-9981"));
  });

  it("exports RFC-4180 settlement ledger CSV", () => {
    const order = makeSampleOrder({
      customerName: 'Oak, "Main" Theater',
      damageFeeCents: 3000,
      depositStatus: "applied",
    });
    const csv = exportRentalSettlementCsv([order], {
      [String(order.id)]: {
        paidCents: 20000,
        lateFeeCents: 2500,
        depositRefundCents: 4500,
        depositForfeitedCents: 5500,
        additionalBalanceDueCents: 0,
      },
    });
    const lines = csv.split("\n");
    assert.equal(
      lines[0],
      "Order Number,Customer,Status,Rental Total,Paid,Deposit,Deposit Status,Damage Fees,Late Fees,Deposit Refunded,Deposit Forfeited,Balance Due"
    );
    assert.ok(lines[1].includes('"Oak, ""Main"" Theater"'));
    assert.ok(lines[1].endsWith(",30.00,25.00,45.00,55.00,0.00"));
  });
});

describe("C4 rental billing & return inspection Zod schemas", () => {
  it("validates payment, deposit, inspection, and invoice email payloads", () => {
    assert.equal(
      recordRentalPaymentSchema.safeParse({
        tenant: "demo-theater",
        orderId: 10,
        amountCents: 0,
        paymentMethod: "stripe",
      }).success,
      false
    );

    assert.equal(
      recordRentalPaymentSchema.safeParse({
        tenant: "demo-theater",
        orderId: 10,
        amountCents: 15000,
        paymentMethod: "check",
        paymentReference: "CHK-102",
      }).success,
      true
    );

    assert.equal(
      updateRentalDepositSchema.safeParse({
        tenant: "demo-theater",
        orderId: 10,
        action: "refund",
      }).success,
      true
    );

    assert.equal(
      completeRentalReturnInspectionSchema.safeParse({
        tenant: "demo-theater",
        orderId: 10,
        returnedOn: "2026-09-06",
        dailyLateRateCents: 2500,
        items: [
          {
            orderItemId: 101,
            condition: "damaged",
            quantityAffected: 1,
            damageFeeCents: 3000,
            notes: "Bent bracket",
          },
        ],
      }).success,
      true
    );

    assert.equal(
      sendRentalInvoiceEmailSchema.safeParse({
        tenant: "demo-theater",
        orderId: 10,
      }).success,
      true
    );
  });
});
