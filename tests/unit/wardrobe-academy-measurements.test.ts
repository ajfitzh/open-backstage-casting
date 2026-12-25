import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  getCastWithMeasurementsPg,
  savePersonMeasurementsPg,
} from "../../app/lib/db/wardrobe-academy-repo";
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
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Annie" };
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  fullName: "Jordan Lee",
  firstName: "Jordan",
  lastName: "Lee",
  heightInches: 64,
};

test("getCastWithMeasurementsPg: missing org, missing prod, empty cast, and populated cast", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getCastWithMeasurementsPg("missing", 200), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.deepEqual(await getCastWithMeasurementsPg("demo-org", 200), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    assignments: [],
    auditions: [],
  });
  assert.deepEqual(await getCastWithMeasurementsPg("demo-org", 200), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    blueprint_roles: [{ id: 30, roleName: "Annie" }],
    assignments: [{ personId: 10, roleId: 30 }],
    auditions: [{ performerId: 11, status: "Cast" }],
    people: [
      basePerson,
      { id: 11, baserowId: 110, fullName: "Sam Ens", firstName: "Sam", lastName: "Ens", heightInches: null },
    ],
    measurements: [
      { id: 5, personId: 10, height: 65, chest: 34, waist: 28, hips: 36, shoeSize: 8, gloveSize: "M", measuredAt: "2026-06-01" },
    ],
  });

  const rows = await getCastWithMeasurementsPg("demo-org", 200);
  assert.ok(rows);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, "Jordan Lee");
  assert.equal(rows[0].role, "Annie");
  assert.equal(rows[0].height, 65);
  assert.equal(rows[1].role, "Ensemble");
});

test("savePersonMeasurementsPg: error branches, update existing, and insert new", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await savePersonMeasurementsPg("missing", 100, { height: 65 })).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], people: [] });
  assert.equal((await savePersonMeasurementsPg("demo-org", 100, { height: 65 })).success, false);
  restoreCache();

  // Update existing measurement
  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    measurements: [{ id: 5, personId: 10 }],
  });
  assert.equal(
    (await savePersonMeasurementsPg("demo-org", 100, { height: 66, chest: 35, waist: 29, gloveSize: "L" })).success,
    true
  );
  restoreCache();

  // Insert new measurement
  restoreCache = installDbCache({
    organizations: [baseOrg],
    people: [basePerson],
    measurements: [],
  });
  assert.equal(
    (await savePersonMeasurementsPg("demo-org", 100, { height: 64, shoeSize: 9 })).success,
    true
  );
});
