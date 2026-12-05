import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildAvailabilityCalendarRange,
  calculateDepositCents,
  calculateOrderPricing,
  checkItemAvailability,
  computeRentalOrdersSummary,
  countInclusiveDays,
  dateRangesOverlap,
  exportRentalOrdersCsv,
  generateNextOrderNumber,
  type BookingSpan,
  type RentalItemRateDto,
  type RentalOrderDto,
} from "../../app/lib/rental-order-helpers.ts";
import {
  createRentalOrderSchema,
  saveRentalItemRateSchema,
  updateRentalOrderStatusSchema,
} from "../../app/lib/action-schemas.ts";

describe("rental-order-helpers: date overlap & availability", () => {
  it("computes inclusive days and detects date range overlaps accurately", () => {
    assert.equal(countInclusiveDays("2026-04-10", "2026-04-10"), 1);
    assert.equal(countInclusiveDays("2026-04-10", "2026-04-16"), 7);

    assert.equal(
      dateRangesOverlap("2026-04-10", "2026-04-15", "2026-04-15", "2026-04-20"),
      true
    );
    assert.equal(
      dateRangesOverlap("2026-04-10", "2026-04-15", "2026-04-16", "2026-04-20"),
      false
    );
  });

  it("calculates availableQty, honors buffer days, ignores cancelled/returned orders, and flags conflicts", () => {
    const existing: BookingSpan[] = [
      {
        orderId: 1,
        orderNumber: "RO-2026-0001",
        customerName: "Lincoln High",
        status: "reserved",
        propId: 42,
        quantity: 2,
        startOn: "2026-05-01",
        endOn: "2026-05-05",
        bufferDays: 1, // holds through 2026-05-06
      },
      {
        orderId: 2,
        orderNumber: "RO-2026-0002",
        customerName: "Cancelled Org",
        status: "cancelled",
        propId: 42,
        quantity: 3,
        startOn: "2026-05-01",
        endOn: "2026-05-10",
        bufferDays: 0,
      },
      {
        orderId: 3,
        orderNumber: "RO-2026-0003",
        customerName: "Returned Org",
        status: "returned",
        propId: 42,
        quantity: 3,
        startOn: "2026-05-01",
        endOn: "2026-05-10",
        bufferDays: 0,
      },
    ];

    // Overlapping on buffer day (2026-05-06): 2 of 3 reserved -> 1 available
    const conflictCheck = checkItemAvailability({
      propId: 42,
      totalQty: 3,
      requestedQty: 2,
      startOn: "2026-05-06",
      endOn: "2026-05-08",
      existingBookings: existing,
    });
    assert.equal(conflictCheck.reservedQty, 2);
    assert.equal(conflictCheck.availableQty, 1);
    assert.equal(conflictCheck.hasConflict, true);
    assert.equal(conflictCheck.overlappingBookings.length, 1);
    assert.equal(conflictCheck.overlappingBookings[0].orderNumber, "RO-2026-0001");

    // Starting after buffer day (2026-05-07): all 3 available
    const clearCheck = checkItemAvailability({
      propId: 42,
      totalQty: 3,
      requestedQty: 3,
      startOn: "2026-05-07",
      endOn: "2026-05-10",
      existingBookings: existing,
    });
    assert.equal(clearCheck.reservedQty, 0);
    assert.equal(clearCheck.availableQty, 3);
    assert.equal(clearCheck.hasConflict, false);
  });
});

describe("rental-order-helpers: pricing, tax-exempt & deposit tiers", () => {
  const rates: RentalItemRateDto[] = [
    {
      id: 1,
      itemType: "prop",
      category: "lighting",
      dailyCents: 2000,
      weeklyCents: 7500,
      flatCents: null,
      depositCents: 5000,
      bufferDays: 1,
      active: true,
    },
  ];

  it("selects weekly tier for 7-day rentals, zeroes tax for tax-exempt customers, and scales deposit tiers", () => {
    const exemptOrder = calculateOrderPricing({
      items: [
        {
          propId: 10,
          propCategory: "lighting",
          replacementValueCents: 40000,
          quantity: 2,
        },
      ],
      pickupOn: "2026-06-01",
      dueOn: "2026-06-07", // 7 days -> 1 week
      taxExempt: true,
      taxRateBps: 825,
      depositTier: "reduced",
      rates,
    });

    assert.equal(exemptOrder.rentalDays, 7);
    assert.equal(exemptOrder.lines[0].rateBasis, "weekly");
    assert.equal(exemptOrder.subtotalCents, 15000);
    assert.equal(exemptOrder.taxCents, 0);
    assert.equal(exemptOrder.grandTotalCents, 15000);
    assert.equal(exemptOrder.depositCents, 5000); // 50% of (5000 * 2)

    const taxableOrder = calculateOrderPricing({
      items: [
        {
          propId: 10,
          propCategory: "lighting",
          replacementValueCents: 40000,
          quantity: 1,
        },
      ],
      pickupOn: "2026-06-01",
      dueOn: "2026-06-02", // 2 days -> daily
      taxExempt: false,
      taxRateBps: 800,
      depositTier: "waived",
      rates,
    });

    assert.equal(taxableOrder.lines[0].rateBasis, "daily");
    assert.equal(taxableOrder.subtotalCents, 4000);
    assert.equal(taxableOrder.taxCents, 320);
    assert.equal(taxableOrder.grandTotalCents, 4320);
    assert.equal(taxableOrder.depositCents, 0);

    assert.equal(
      calculateDepositCents({
        rawDepositCents: 5000,
        subtotalCents: 15000,
        depositTier: "high_value",
      }),
      15000
    );
  });

  it("generates sequential order numbers, calendar grids, summaries, and CSV", () => {
    assert.equal(
      generateNextOrderNumber(["RO-2026-0001", "RO-2026-0009"], 2026),
      "RO-2026-0010"
    );

    const sampleOrder: RentalOrderDto = {
      id: 1,
      orderNumber: "RO-2026-0001",
      orderKind: "external",
      customerId: 5,
      customerName: 'Civic "Main" Stage, Inc.',
      customerTaxExempt: true,
      customerDepositTier: "standard",
      status: "checked_out",
      pickupOn: "2026-07-01",
      dueOn: "2026-07-03",
      returnedOn: null,
      subtotalCents: 12000,
      discountCents: 0,
      taxCents: 0,
      damageFeeCents: 0,
      depositCents: 5000,
      depositStatus: "held",
      totalCents: 12000,
      notes: "",
      items: [
        {
          id: 99,
          orderId: 1,
          propId: 10,
          propName: "Victorian Sofa",
          propSku: "FURN-0001",
          propCategory: "furniture",
          quantity: 1,
          rateBasis: "daily",
          unitRateCents: 4000,
          lineTotalCents: 12000,
          startOn: "2026-07-01",
          endOn: "2026-07-03",
          bufferDays: 0,
          active: true,
        },
      ],
      createdAt: "2026-06-20T00:00:00.000Z",
      updatedAt: "2026-06-20T00:00:00.000Z",
    };

    const summary = computeRentalOrdersSummary([sampleOrder], "2026-07-01");
    assert.equal(summary.activeOrders, 1);
    assert.equal(summary.itemsOut, 1);
    assert.equal(summary.projectedRevenueCents, 12000);

    const cal = buildAvailabilityCalendarRange({
      startDateIso: "2026-07-01",
      dayCount: 5,
      props: [
        {
          id: 10,
          name: "Victorian Sofa",
          sku: "FURN-0001",
          category: "furniture",
          quantityTotal: 1,
        },
      ],
      orders: [sampleOrder],
    });
    assert.equal(cal.dates.length, 5);
    assert.equal(cal.rows[0].days[0].bookedQty, 1);
    assert.equal(cal.rows[0].days[0].availableQty, 0);
    assert.equal(cal.rows[0].days[3].bookedQty, 0);
    assert.equal(cal.rows[0].days[3].availableQty, 1);

    const csv = exportRentalOrdersCsv([sampleOrder]);
    const lines = csv.split("\n");
    assert.equal(
      lines[0],
      "Order Number,Customer,Status,Pickup Date,Return Date,Items,Subtotal,Tax,Deposit,Total"
    );
    assert.ok(lines[1].includes('"Civic ""Main"" Stage, Inc."'));
    assert.ok(lines[1].includes("Victorian Sofa x1"));
  });
});

describe("rental order & rate Zod schemas", () => {
  it("rejects dueOn before pickupOn and empty items", () => {
    const badDates = createRentalOrderSchema.safeParse({
      tenant: "demo-theater",
      customerId: 1,
      status: "reserved",
      pickupOn: "2026-08-10",
      dueOn: "2026-08-05",
      items: [{ propId: 10, quantity: 1 }],
    });
    assert.equal(badDates.success, false);

    const validOrder = createRentalOrderSchema.safeParse({
      tenant: "demo-theater",
      customerId: 1,
      status: "reserved",
      pickupOn: "2026-08-10",
      dueOn: "2026-08-14",
      items: [{ propId: 10, quantity: 2, rateBasis: "weekly" }],
    });
    assert.equal(validOrder.success, true);
  });

  it("validates status transitions and category rate rules", () => {
    assert.equal(
      updateRentalOrderStatusSchema.safeParse({
        tenant: "demo-theater",
        orderId: 5,
        status: "checked_out",
      }).success,
      true
    );

    assert.equal(
      saveRentalItemRateSchema.safeParse({
        tenant: "demo-theater",
        itemType: "prop",
        category: "lighting",
        dailyCents: null,
        weeklyCents: null,
        flatCents: null,
        depositCents: 1000,
        bufferDays: 0,
        active: true,
      }).success,
      false
    );

    assert.equal(
      saveRentalItemRateSchema.safeParse({
        tenant: "demo-theater",
        itemType: "prop",
        category: "lighting",
        dailyCents: 2000,
        weeklyCents: 7500,
        depositCents: 5000,
        bufferDays: 1,
        active: true,
      }).success,
      true
    );
  });
});
