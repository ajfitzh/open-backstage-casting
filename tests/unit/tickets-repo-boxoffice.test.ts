import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  createPerformancePg,
  getBoxOfficeDashboardPg,
  getPerformanceForCheckoutPg,
  getPerformanceSeatingMapPg,
  listPublicBoxOfficePg,
  updatePerformancePg,
} from "../../app/lib/db/tickets-repo";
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
const baseProd = {
  id: 20,
  baserowId: 200,
  organizationId: 1,
  title: "Wicked",
  location: "Grand Hall",
  venueId: 10,
  status: "Active",
  ticketPriceStandard: 25,
  showImageUrl: "https://cdn.example.com/wicked.jpg",
};
const futureDate = "2099-08-01";
const pastDate = "2020-01-01";

test("listPublicBoxOfficePg: missing org and populated shows with cast", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await listPublicBoxOfficePg("missing"), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [
      baseProd,
      { ...baseProd, id: 21, status: "archived" },
    ],
    performances: [
      {
        id: 1,
        productionId: 20,
        label: "Opening Night",
        performanceDate: futureDate,
        doorsOpenAt: "18:30",
        ticketPrice: 25,
        salesOpen: true,
        totalInventory: 100,
        ticketsSold: 20,
      },
      { id: 2, productionId: 20, salesOpen: false, performanceDate: futureDate },
      { id: 3, productionId: 21, salesOpen: true, performanceDate: futureDate },
      { id: 4, productionId: 20, salesOpen: true, performanceDate: pastDate },
    ],
    assignments: [{ productionId: 20, personId: 10 }],
    people: [{ id: 10, baserowId: 100, fullName: "Sam Smith", firstName: "Sam", lastName: "Smith" }],
  });

  const res = await listPublicBoxOfficePg("demo-org");
  assert.ok(res);
  assert.equal(res.shows.length, 1);
  assert.equal(res.shows[0].performances.length, 1);
  assert.equal(res.shows[0].castMembers.length, 1);
  assert.equal(res.shows[0].castMembers[0].name, "Sam Smith");
});

test("getBoxOfficeDashboardPg: missing org, missing prod, and populated dashboard", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getBoxOfficeDashboardPg("missing", 200), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.equal(await getBoxOfficeDashboardPg("demo-org", 200), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    performances: [
      {
        id: 1,
        productionId: 20,
        label: "Friday Night",
        performanceDate: futureDate,
        doorsOpenAt: "19:00",
        ticketPrice: 25,
        salesOpen: true,
        totalInventory: 100,
        ticketsSold: 10,
      },
    ],
    ticket_orders: [
      {
        id: 50,
        performanceId: 1,
        buyerName: "Pat Buyer",
        buyerEmail: "pat@example.com",
        quantity: 2,
        totalCents: 5000,
        status: "paid",
        referredByPersonId: 10,
        createdAt: new Date("2026-06-01T12:00:00Z"),
      },
    ],
    tickets: [
      { performanceId: 1, status: "checked_in" },
      { performanceId: 1, status: "valid" },
    ],
    people: [{ id: 10, fullName: "Sam Smith", firstName: "Sam", lastName: "Smith" }],
  });

  const dash = await getBoxOfficeDashboardPg("demo-org", 200);
  assert.ok(dash);
  assert.equal(dash.stats.totalTicketsSold, 10);
  assert.equal(dash.stats.totalCheckedIn, 1);
  assert.equal(dash.stats.paidOrderCount, 1);
  assert.equal(dash.stats.externalTicketsSold, 8);
  assert.equal(dash.orders[0].creditedActor, "Sam Smith");
});

test("createPerformancePg and updatePerformancePg: errors and success", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await createPerformancePg("missing", 200, { label: "A", performanceDate: futureDate, totalInventory: 50, ticketPrice: 20 })).success, false);
  assert.equal((await updatePerformancePg("missing", 1, { salesOpen: false })).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.equal((await createPerformancePg("demo-org", 200, { label: "A", performanceDate: futureDate, totalInventory: 50, ticketPrice: 20 })).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    performances: [
      {
        id: 5,
        label: "Matinee",
        performanceDate: futureDate,
        doorsOpenAt: "13:30",
        ticketPrice: 20,
        salesOpen: true,
        totalInventory: 80,
        ticketsSold: 0,
      },
    ],
  });

  const created = await createPerformancePg("demo-org", 200, {
    label: "Matinee",
    performanceDate: futureDate,
    doorsOpenAt: "13:30",
    totalInventory: 80,
    ticketPrice: 20,
  });
  assert.equal(created.success, true);

  const updated = await updatePerformancePg("demo-org", 5, {
    salesOpen: false,
    totalInventory: 100,
    ticketPrice: 30,
  });
  assert.equal(updated.success, true);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], performances: [] });
  assert.equal((await updatePerformancePg("demo-org", 999, { salesOpen: false })).success, false);
});

test("getPerformanceForCheckoutPg and getPerformanceSeatingMapPg: all branches", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getPerformanceForCheckoutPg("missing", 1), null);
  assert.equal(await getPerformanceSeatingMapPg("missing", 1), null);
  restoreCache();

  // No venue on production -> hasSeatingMap: false
  restoreCache = installDbCache({
    organizations: [baseOrg],
    performances: [{ id: 1, productionId: 20, ticketPrice: 25, totalInventory: 50, ticketsSold: 5 }],
    productions: [{ ...baseProd, venueId: null }],
  });
  const noVenueMap = await getPerformanceSeatingMapPg("demo-org", 1);
  assert.ok(noVenueMap);
  assert.equal(noVenueMap.hasSeatingMap, false);
  restoreCache();

  // Venue with empty seats -> hasSeatingMap: false
  restoreCache = installDbCache({
    organizations: [baseOrg],
    performances: [{ id: 1, productionId: 20, ticketPrice: 25, totalInventory: 50, ticketsSold: 5 }],
    productions: [baseProd],
    venues: [{ id: 10, name: "Grand Hall" }],
    seats: [],
  });
  const emptySeatsMap = await getPerformanceSeatingMapPg("demo-org", 1);
  assert.ok(emptySeatsMap);
  assert.equal(emptySeatsMap.hasSeatingMap, false);
  restoreCache();

  // Venue with seats, sold ticket, and pending hold
  restoreCache = installDbCache({
    organizations: [baseOrg],
    performances: [{ id: 1, productionId: 20, ticketPrice: 25, totalInventory: 50, ticketsSold: 5 }],
    productions: [baseProd],
    venues: [{ id: 10, name: "Grand Hall" }],
    seats: [
      { id: 1, section: "Main", rowLabel: "A", seatNumber: 1, status: "available", gridX: 0, gridY: 0 },
      { id: 2, section: "Main", rowLabel: "A", seatNumber: 2, status: "available", gridX: 1, gridY: 0 },
      { id: 3, section: "Main", rowLabel: "A", seatNumber: 3, status: "available", gridX: 2, gridY: 0 },
    ],
    tickets: [{ seatId: 1 }],
    ticket_orders: [{ seatIds: [1, 2] }],
  });

  const fullMap = await getPerformanceSeatingMapPg("demo-org", 1);
  assert.ok(fullMap);
  assert.equal(fullMap.hasSeatingMap, true);
  assert.equal(fullMap.seats.length, 3);
  assert.equal(fullMap.seats[0].availability, "taken");
  assert.equal(fullMap.seats[1].availability, "held");
  assert.equal(fullMap.seats[2].availability, "available");
});
