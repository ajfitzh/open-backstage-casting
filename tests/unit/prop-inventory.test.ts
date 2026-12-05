import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildPropQrUrl,
  computePropInventorySummary,
  exportPropInventoryCsv,
  filterPropInventory,
  formatCurrencyCents,
  generateAssetSku,
  normalizePropCondition,
  type PropInventoryItemDto,
} from "../../app/lib/prop-inventory-helpers.ts";
import {
  createPropInventoryItemSchema,
  deletePropInventoryItemSchema,
  updatePropInventoryItemSchema,
} from "../../app/lib/action-schemas.ts";

describe("C1: Prop & Tech Inventory Catalog UI", () => {
  const sampleItems: PropInventoryItemDto[] = [
    {
      id: 42,
      sku: "PROP-0042",
      qrCodeValue: "/cyt-dallas/inventory/props?item=42",
      name: "Victorian Tea Set",
      category: "prop",
      condition: "excellent",
      binLocation: "Prop Loft Shelf B",
      photoUrl: null,
      quantityTotal: 2,
      replacementValueCents: 12500,
      rentalEligible: true,
      notes: "Porcelain, handle with care",
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
    },
    {
      id: 18,
      sku: "AV-0018",
      qrCodeValue: "/cyt-dallas/inventory/props?item=18",
      name: "Wireless Bodypack Transmitter",
      category: "av_gear",
      condition: "needs_repair",
      binLocation: "Shop Bay 2",
      photoUrl: null,
      quantityTotal: 1,
      replacementValueCents: 45000,
      rentalEligible: true,
      notes: "Antenna bent",
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
    },
    {
      id: 5,
      sku: "FURN-0005",
      qrCodeValue: "/cyt-dallas/inventory/props?item=5",
      name: "Oak Tavern Bench",
      category: "furniture",
      condition: "good",
      binLocation: "Shop Bay 1",
      photoUrl: null,
      quantityTotal: 3,
      replacementValueCents: 20000,
      rentalEligible: false,
      notes: "",
      createdAt: "2027-01-01T00:00:00.000Z",
      updatedAt: "2027-01-01T00:00:00.000Z",
    },
  ];

  it("generates deterministic asset SKU codes and tenant QR URLs", () => {
    assert.equal(generateAssetSku("prop", 42), "PROP-0042");
    assert.equal(generateAssetSku("av_gear", 18), "AV-0018");
    assert.equal(generateAssetSku("lighting", 5), "LX-0005");
    assert.equal(generateAssetSku("furniture", 3), "FURN-0003");
    assert.equal(buildPropQrUrl("CYT-Dallas", 42), "/cyt-dallas/inventory/props?item=42");
    assert.equal(normalizePropCondition("Available"), "good");
    assert.equal(normalizePropCondition("needs_repair"), "needs_repair");
    assert.equal(formatCurrencyCents(12500), "$125.00");
  });

  it("filters catalog items and computes summary metrics accurately", () => {
    const summary = computePropInventorySummary(sampleItems);
    assert.equal(summary.totalItems, 3);
    assert.equal(summary.totalUnits, 6); // 2 + 1 + 3
    // Only item 42 is rentalEligible AND not needs_repair/retired
    assert.equal(summary.rentalReadyCount, 1);
    assert.equal(summary.needsRepairCount, 1);
    // (12500 * 2) + (45000 * 1) + (20000 * 3) = 25000 + 45000 + 60000 = 130000
    assert.equal(summary.totalReplacementValueCents, 130000);

    assert.equal(
      filterPropInventory(sampleItems, { category: "av_gear" }).length,
      1
    );
    assert.equal(
      filterPropInventory(sampleItems, { condition: "needs_repair" }).length,
      1
    );
    assert.equal(
      filterPropInventory(sampleItems, { rentalOnly: true }).length,
      2
    );
    assert.equal(
      filterPropInventory(sampleItems, { query: "bay 2" })[0]?.sku,
      "AV-0018"
    );
  });

  it("exports a clean Prop & Tech Inventory CSV", () => {
    const csv = exportPropInventoryCsv(sampleItems);
    const lines = csv.split("\n");
    assert.equal(lines.length, 4);
    assert.equal(
      lines[0],
      "SKU,Name,Category,Condition,Storage Location,Quantity,Replacement Value ($),Rental Eligible,QR URL,Notes"
    );
    assert.match(lines[1], /^PROP-0042,Victorian Tea Set,Prop,Excellent,Prop Loft Shelf B,2,125\.00,Yes/);
  });

  it("validates Prop & Tech Inventory CRUD Zod schemas", () => {
    assert.equal(
      createPropInventoryItemSchema.safeParse({
        tenant: "cyt-dallas",
        name: "Fog Machine",
        category: "av_gear",
        condition: "good",
        quantityTotal: 2,
        replacementValueCents: 30000,
        rentalEligible: true,
      }).success,
      true
    );

    assert.equal(
      createPropInventoryItemSchema.safeParse({
        tenant: "cyt-dallas",
        name: "Fog Machine",
        category: "spaceship",
        quantityTotal: 0,
      }).success,
      false
    );

    assert.equal(
      updatePropInventoryItemSchema.safeParse({
        tenant: "cyt-dallas",
        itemId: 42,
        name: "Victorian Tea Set",
        sku: "PROP-0042",
        category: "prop",
        condition: "fair",
        quantityTotal: 2,
        rentalEligible: false,
      }).success,
      true
    );

    assert.equal(
      deletePropInventoryItemSchema.safeParse({
        tenant: "cyt-dallas",
        itemId: 42,
      }).success,
      true
    );
  });
});
