import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  getVenueExplorerBundlePg,
  listInventoryForQrLabelsPg,
  saveVenueSeatsPg,
} from "../../app/lib/db/phase3-repo";
import { installDbCache } from "./helpers/db-cache-mock";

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

const baseOrg = { id: 1, slug: "demo-org", name: "Demo Org" };
const baseVenue = {
  id: 10,
  organizationId: 1,
  name: "Grand Theater",
  address: "100 Main St, Austin, TX 78701",
  type: "Proscenium",
  seatingCapacity: 200,
};

test("getVenueExplorerBundlePg: missing org returns empty bundle", async () => {
  restoreCache = installDbCache({ organizations: [] });
  const res = await getVenueExplorerBundlePg("missing");
  assert.deepEqual(res.venues, []);
  assert.deepEqual(res.householdZipCounts, []);
});

test("getVenueExplorerBundlePg: populated bundle with seats, spaces, rates, shows, orders, and zips", async () => {
  restoreCache = installDbCache({
    organizations: [baseOrg],
    venues: [baseVenue],
    seats: [
      { id: 1, venueId: 10, section: "Orchestra", rowLabel: "A", seatNumber: 1, status: "available", gridX: 0, gridY: 0 },
      { id: 2, venueId: 10, section: "Balcony", rowLabel: "B", seatNumber: 2, status: "blocked", gridX: 1, gridY: 1 },
      { id: 3, venueId: null, section: "Ignored", rowLabel: "Z", seatNumber: 1, status: "available", gridX: 0, gridY: 0 },
    ],
    spaces: [
      { id: 1, venueId: 10, roomName: "Rehearsal Hall", capacity: 50, floorType: "Sprung wood", squareFootage: 1200 },
      { id: 2, venueId: null, roomName: "Ignored", capacity: 10 },
    ],
    rental_rates: [
      { id: 1, venueId: 10, name: "Hourly Studio", hourlyRate: 75, flatRate: null, weekendRate: null },
      { id: 2, venueId: 10, name: "Weekend Package", hourlyRate: null, flatRate: 500, weekendRate: 1200 },
      { id: 3, venueId: null, name: "Ignored" },
    ],
    productions: [
      {
        id: 20,
        venueId: 10,
        seasonId: 30,
        title: "Les Mis",
        sessionLabel: "Fall",
        status: "Closed",
        type: "Musical",
        openingNight: "2026-10-01",
        closingNight: "2026-10-10",
        ticketPriceStandard: 25,
        historicalCastSize: 40,
      },
      {
        id: 21,
        venueId: 10,
        seasonId: null,
        title: "Upcoming Show",
        status: "upcoming",
        ticketPriceStandard: 0,
      },
      {
        id: 22,
        venueId: 10,
        seasonId: null,
        title: "Soft Run",
        status: "Closed",
        ticketPriceStandard: 20,
      },
      {
        id: 23,
        venueId: null,
        title: "No Venue",
      },
    ],
    seasons: [{ id: 30, name: "2026 Season" }],
    performances: [
      { productionId: 20, ticketsSold: 80, totalInventory: 100, ticketPrice: 25 },
      { productionId: 22, ticketsSold: 10, totalInventory: 100, ticketPrice: 20 },
      { productionId: null, ticketsSold: 5, totalInventory: 10, ticketPrice: 10 },
    ],
    ticket_orders: [
      { productionId: 20, quantity: 80, totalCents: 200000, status: "paid" },
      { productionId: 20, quantity: 5, totalCents: 10000, status: "cancelled" },
    ],
    people: [
      { id: 1, familyId: 100, familyEmail: "a@example.com", zipcode: "78701-1234" },
      { id: 2, familyId: 100, familyEmail: "a@example.com", zipcode: "78701" },
      { id: 3, familyId: null, familyEmail: "b@example.com", zipcode: "78702" },
      { id: 4, familyId: null, familyEmail: null, zipcode: "78703" },
      { id: 5, familyId: null, familyEmail: null, zipcode: null },
    ],
  });

  const bundle = await getVenueExplorerBundlePg("demo-org");
  assert.equal(bundle.venues.length, 1);
  const v = bundle.venues[0];
  assert.equal(v.seatCount, 2);
  assert.equal(v.sections.length, 2);
  assert.equal(v.spaces.length, 1);
  assert.equal(v.rentalRates.length, 2);
  assert.equal(v.showCount, 3);
  assert.equal(v.recentShows[0].healthStatus, "Strong");
  assert.equal(v.recentShows[1].healthStatus, "Upcoming");
  assert.equal(v.recentShows[2].healthStatus, "Soft");
  assert.equal(bundle.householdZipCounts.length, 3);
});

test("saveVenueSeatsPg: missing org, missing venue, save success, and empty seats", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await saveVenueSeatsPg("missing", 10, [])).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], venues: [] });
  assert.equal((await saveVenueSeatsPg("demo-org", 10, [])).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], venues: [baseVenue] });
  const saved = await saveVenueSeatsPg("demo-org", 10, [
    { section: "Orchestra", rowLabel: "A", seatNumber: 1, status: "available", gridX: 0, gridY: 0 },
    { section: "Orchestra", rowLabel: "A", seatNumber: 2, status: "blocked", gridX: 1, gridY: 0 },
  ]);
  assert.equal(saved.success, true);
  if (saved.success) {
    assert.equal(saved.savedCount, 2);
    assert.equal(saved.activeCapacity, 1);
  }

  const empty = await saveVenueSeatsPg("demo-org", 10, []);
  assert.equal(empty.success, true);
  if (empty.success) {
    assert.equal(empty.savedCount, 0);
    assert.equal(empty.activeCapacity, 0);
  }
});

test("listInventoryForQrLabelsPg: missing org, garments, and equipment with/without production filter", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await listInventoryForQrLabelsPg("missing", "garments"), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [{ id: 20, baserowId: 200, organizationId: 1 }],
    garment_inventory: [
      { sku: "G-001", category: "Jacket", notes: "Blue velvet", binLocation: "Bin A", qrCodeValue: null },
    ],
    tech_equipment: [
      { sku: "E-001", name: "Wireless Mic", department: "Audio", modelName: "QLXD", location: "Rack 1", qrCodeValue: "custom-qr" },
    ],
  });

  const garments = await listInventoryForQrLabelsPg("demo-org", "garments", 200);
  assert.ok(garments);
  assert.equal(garments.items.length, 1);
  assert.equal(garments.items[0].sku, "G-001");
  assert.ok(garments.items[0].qrValue.includes("garment/G-001"));

  const equip = await listInventoryForQrLabelsPg("demo-org", "equipment");
  assert.ok(equip);
  assert.equal(equip.items.length, 1);
  assert.equal(equip.items[0].sku, "E-001");
  assert.equal(equip.items[0].qrValue, "custom-qr");
});
