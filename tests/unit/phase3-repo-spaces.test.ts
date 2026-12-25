import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  createVenueRentalRatePg,
  createVenueSpacePg,
  deleteVenueRentalRatePg,
  deleteVenueSpacePg,
  saveVenueLeaseMetadataPg,
  updateVenueRentalRatePg,
  updateVenueSpacePg,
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

const baseOrg = { id: 1, slug: "demo-org", name: "Demo Org", settings: {} };
const baseVenue = { id: 10, name: "Grand Hall" };
const baseSpace = { id: 5, venueId: 10, roomName: "Studio A", capacity: 30, floorType: "Wood", squareFootage: 800 };
const baseRate = { id: 7, venueId: 10, name: "Hourly Rate", hourlyRate: 100, flatRate: null, weekendRate: null };

test("venue spaces CRUD: missing org, missing venue/space, and success", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await createVenueSpacePg("missing", { venueId: 10, name: "A" })).success, false);
  assert.equal((await updateVenueSpacePg("missing", 5, { name: "B" })).success, false);
  assert.equal((await deleteVenueSpacePg("missing", 5)).success, false);
  restoreCache();

  restoreCache = installDbCache(
    { organizations: [baseOrg], venues: [], spaces: [] },
    { delete: () => ({ where: () => ({ returning: async () => [] }) }) }
  );
  assert.equal((await createVenueSpacePg("demo-org", { venueId: 10, name: "A" })).success, false);
  assert.equal((await updateVenueSpacePg("demo-org", 5, { name: "B" })).success, false);
  assert.equal((await deleteVenueSpacePg("demo-org", 5)).success, false);
  restoreCache();

  restoreCache = installDbCache(
    { organizations: [baseOrg], venues: [baseVenue], spaces: [baseSpace] },
    { delete: () => ({ where: () => ({ returning: async () => [{ id: 5 }] }) }) }
  );
  assert.equal((await createVenueSpacePg("demo-org", { venueId: 10, name: "Studio A", capacity: 30, notes: "Wood", squareFootage: 800 })).success, true);
  assert.equal((await updateVenueSpacePg("demo-org", 5, { name: "Studio B", capacity: 40 })).success, true);
  assert.equal((await deleteVenueSpacePg("demo-org", 5)).success, true);
});

test("venue rental rates CRUD and lease metadata", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await createVenueRentalRatePg("missing", { venueId: 10, name: "R", unitType: "hourly", rateCents: 10000 })).success, false);
  assert.equal((await updateVenueRentalRatePg("missing", 7, { name: "R", unitType: "hourly", rateCents: 10000 })).success, false);
  assert.equal((await deleteVenueRentalRatePg("missing", 7)).success, false);
  assert.equal((await saveVenueLeaseMetadataPg("missing", 10, { depositPaid: false, insuranceCertOnFile: false })).success, false);
  restoreCache();

  restoreCache = installDbCache(
    { organizations: [baseOrg], venues: [], rental_rates: [] },
    { delete: () => ({ where: () => ({ returning: async () => [] }) }) }
  );
  assert.equal((await createVenueRentalRatePg("demo-org", { venueId: 10, name: "R", unitType: "hourly", rateCents: 10000 })).success, false);
  assert.equal((await updateVenueRentalRatePg("demo-org", 7, { name: "R", unitType: "hourly", rateCents: 10000 })).success, false);
  assert.equal((await deleteVenueRentalRatePg("demo-org", 7)).success, false);
  assert.equal((await saveVenueLeaseMetadataPg("demo-org", 10, { depositPaid: false, insuranceCertOnFile: false })).success, false);
  restoreCache();

  restoreCache = installDbCache(
    { organizations: [baseOrg], venues: [baseVenue], spaces: [baseSpace], rental_rates: [baseRate] },
    { delete: () => ({ where: () => ({ returning: async () => [{ id: 7 }] }) }) }
  );
  assert.equal((await createVenueRentalRatePg("demo-org", { venueId: 10, name: "Hourly", unitType: "hourly", rateCents: 10000, spaceId: 5 })).success, true);
  assert.equal((await updateVenueRentalRatePg("demo-org", 7, { name: "Updated", unitType: "flat", rateCents: 50000, spaceId: 5 })).success, true);
  assert.equal((await deleteVenueRentalRatePg("demo-org", 7)).success, true);
  assert.equal(
    (await saveVenueLeaseMetadataPg("demo-org", 10, {
      leaseStart: "2026-01-01",
      leaseEnd: "2026-12-31",
      noticeDeadline: "2026-11-01",
      depositAmountCents: 100000,
      depositPaid: true,
      insuranceCertOnFile: true,
      contactNotes: "Call Mike",
    })).success,
    true
  );
});
