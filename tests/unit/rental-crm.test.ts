import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  classifyRentalAccountStanding,
  computeRentalCrmSummary,
  exportRentalCustomersCsv,
  filterRentalCustomers,
  mapCrmTypeToDbType,
  normalizeCrmCustomerType,
  summarizeCustomerOrders,
  type RawRentalOrderForCrm,
  type RentalCustomerDto,
} from "../../app/lib/rental-crm-helpers.ts";
import {
  createRentalCustomerSchema,
  deleteRentalCustomerSchema,
  updateRentalCustomerSchema,
} from "../../app/lib/action-schemas.ts";

function makeCustomer(
  overrides: Partial<RentalCustomerDto> = {}
): RentalCustomerDto {
  return {
    id: 1,
    name: "Lincoln High School Drama",
    customerType: "school",
    contactName: "Dana Rivera",
    contactEmail: "drivera@lincolnhs.edu",
    contactPhone: "555-0100",
    billingAddress: "100 Main St",
    taxExempt: true,
    taxExemptCert: "EX-99123",
    taxExemptExpires: "2027-06-30",
    depositTier: "reduced",
    doNotRent: false,
    standingReason: "",
    notes: "Loads in at north dock",
    activeOrderCount: 1,
    lifetimeOrderCount: 3,
    totalBilledCents: 125000,
    depositsHeldCents: 25000,
    depositsReturnedCents: 50000,
    depositsForfeitedCents: 0,
    unpaidBalanceCents: 0,
    standing: "deposit_held",
    recentOrders: [],
    createdAt: "2026-01-10T00:00:00.000Z",
    updatedAt: "2026-02-10T00:00:00.000Z",
    ...overrides,
  };
}

describe("rental-crm-helpers", () => {
  it("maps CRM customer types cleanly to DB enum values and round-trips", () => {
    assert.equal(mapCrmTypeToDbType("school"), "school");
    assert.equal(mapCrmTypeToDbType("university"), "school");
    assert.equal(mapCrmTypeToDbType("community_theater"), "theater");
    assert.equal(mapCrmTypeToDbType("church"), "church");
    assert.equal(mapCrmTypeToDbType("commercial"), "other");
    assert.equal(mapCrmTypeToDbType("individual"), "individual");

    assert.equal(normalizeCrmCustomerType("theater"), "community_theater");
    assert.equal(normalizeCrmCustomerType("other"), "commercial");
    assert.equal(normalizeCrmCustomerType("school", "university"), "university");
  });

  it("classifies account standing with proper precedence", () => {
    assert.equal(
      classifyRentalAccountStanding({
        doNotRent: true,
        depositsHeldCents: 5000,
        unpaidBalanceCents: 10000,
        hasOverdueOrder: true,
      }),
      "do_not_rent"
    );

    assert.equal(
      classifyRentalAccountStanding({
        doNotRent: false,
        depositsHeldCents: 5000,
        unpaidBalanceCents: 2500,
      }),
      "balance_due"
    );

    assert.equal(
      classifyRentalAccountStanding({
        doNotRent: false,
        depositsHeldCents: 5000,
        unpaidBalanceCents: 0,
        hasOverdueOrder: true,
      }),
      "balance_due"
    );

    assert.equal(
      classifyRentalAccountStanding({
        doNotRent: false,
        depositsHeldCents: 15000,
        unpaidBalanceCents: 0,
      }),
      "deposit_held"
    );

    assert.equal(
      classifyRentalAccountStanding({
        doNotRent: false,
        depositsHeldCents: 0,
        unpaidBalanceCents: 0,
      }),
      "good_standing"
    );
  });

  it("aggregates order totals, deposits, overdue flags, and excludes cancelled orders", () => {
    const orders: RawRentalOrderForCrm[] = [
      {
        id: 1,
        orderNumber: "RO-1001",
        customerId: 7,
        status: "checked_out",
        pickupOn: "2026-03-01",
        dueOn: "2026-03-05",
        returnedOn: null,
        subtotalCents: 50000,
        discountCents: 5000,
        taxCents: 0,
        damageFeeCents: 0,
        depositCents: 20000,
        depositStatus: "held",
        createdAt: "2026-03-01T10:00:00.000Z",
      },
      {
        id: 2,
        orderNumber: "RO-1002",
        customerId: 7,
        status: "closed",
        pickupOn: "2026-01-10",
        dueOn: "2026-01-20",
        returnedOn: "2026-01-19",
        subtotalCents: 30000,
        discountCents: 0,
        taxCents: 2400,
        damageFeeCents: 1000,
        depositCents: 10000,
        depositStatus: "refunded",
        createdAt: "2026-01-10T10:00:00.000Z",
      },
      {
        id: 3,
        orderNumber: "RO-1003",
        customerId: 7,
        status: "cancelled",
        pickupOn: "2026-02-01",
        dueOn: "2026-02-05",
        returnedOn: null,
        subtotalCents: 99999,
        discountCents: 0,
        taxCents: 0,
        damageFeeCents: 0,
        depositCents: 15000,
        depositStatus: "forfeited",
        createdAt: "2026-02-01T10:00:00.000Z",
      },
    ];

    const summary = summarizeCustomerOrders(orders, "2026-03-10");
    assert.equal(summary.activeOrderCount, 1);
    assert.equal(summary.lifetimeOrderCount, 2);
    assert.equal(summary.totalBilledCents, 45000 + 33400);
    assert.equal(summary.depositsHeldCents, 20000);
    assert.equal(summary.depositsReturnedCents, 10000);
    assert.equal(summary.depositsForfeitedCents, 15000);
    assert.equal(summary.hasOverdueOrder, true);
    assert.equal(summary.recentOrders[0].orderNumber, "RO-1001");
  });

  it("filters customers and computes CRM summary metrics", () => {
    const list: RentalCustomerDto[] = [
      makeCustomer({
        id: 1,
        name: "Lincoln High School",
        customerType: "school",
        taxExempt: true,
        depositsHeldCents: 25000,
        totalBilledCents: 100000,
        standing: "deposit_held",
      }),
      makeCustomer({
        id: 2,
        name: "Grace Community Church",
        customerType: "church",
        taxExempt: true,
        depositsHeldCents: 0,
        totalBilledCents: 40000,
        standing: "good_standing",
      }),
      makeCustomer({
        id: 3,
        name: "Metro Events LLC",
        customerType: "commercial",
        taxExempt: false,
        taxExemptCert: "",
        depositsHeldCents: 0,
        totalBilledCents: 80000,
        doNotRent: true,
        standing: "do_not_rent",
      }),
    ];

    const summary = computeRentalCrmSummary(list);
    assert.equal(summary.totalRenters, 3);
    assert.equal(summary.taxExemptCount, 2);
    assert.equal(summary.activeDepositsHeldCents, 25000);
    assert.equal(summary.activeDepositCustomerCount, 1);
    assert.equal(summary.flaggedCount, 1);
    assert.equal(summary.totalLifetimeBilledCents, 220000);

    assert.equal(filterRentalCustomers(list, { taxExemptOnly: true }).length, 2);
    assert.equal(filterRentalCustomers(list, { customerType: "church" }).length, 1);
    assert.equal(filterRentalCustomers(list, { standing: "do_not_rent" }).length, 1);
    assert.equal(filterRentalCustomers(list, { query: "metro" }).length, 1);
  });

  it("exports RFC-4180 CSV with required columns and escaped commas", () => {
    const csv = exportRentalCustomersCsv([
      makeCustomer({
        name: 'Oak Ridge, "Main" Theater',
        customerType: "community_theater",
        contactName: "Sam Lee",
        contactEmail: "sam@oakridge.org",
        contactPhone: "555-9999",
        taxExempt: true,
        taxExemptCert: "501C3-882",
        activeOrderCount: 2,
        totalBilledCents: 152550,
        standing: "deposit_held",
      }),
    ]);

    const lines = csv.split("\n");
    assert.equal(
      lines[0],
      "Organization,Contact,Email,Phone,Type,Tax-Exempt,Tax ID,Active Orders,Total Billed,Standing"
    );
    assert.equal(
      lines[1],
      '"Oak Ridge, ""Main"" Theater",Sam Lee,sam@oakridge.org,555-9999,Community Theater,Yes,501C3-882,2,1525.50,Deposit Held'
    );
  });
});

describe("rental CRM Zod schemas", () => {
  it("requires taxExemptCert when taxExempt is true", () => {
    const invalid = createRentalCustomerSchema.safeParse({
      tenant: "demo-theater",
      name: "Westside High",
      customerType: "school",
      taxExempt: true,
      taxExemptCert: "",
      depositTier: "standard",
    });
    assert.equal(invalid.success, false);

    const valid = createRentalCustomerSchema.safeParse({
      tenant: "demo-theater",
      name: "Westside High",
      customerType: "school",
      contactEmail: "arts@westside.edu",
      taxExempt: true,
      taxExemptCert: "EX-4421",
      taxExemptExpires: "2028-01-01",
      depositTier: "reduced",
    });
    assert.equal(valid.success, true);
  });

  it("validates update and delete schemas", () => {
    const badDate = updateRentalCustomerSchema.safeParse({
      tenant: "demo-theater",
      customerId: 12,
      name: "Civic Stage",
      customerType: "community_theater",
      taxExempt: false,
      taxExemptExpires: "01/01/2027",
      depositTier: "waived",
    });
    assert.equal(badDate.success, false);

    const validDelete = deleteRentalCustomerSchema.safeParse({
      tenant: "demo-theater",
      customerId: 12,
    });
    assert.equal(validDelete.success, true);
  });
});
