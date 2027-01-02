import test from "node:test";
import assert from "node:assert/strict";
import {
  canUseAdminOpsApi,
  createEventApiSchema,
  createPersonApiSchema,
  createProductionApiSchema,
  mergeRoleArrays,
  patchEventApiSchema,
  patchPersonApiSchema,
  patchProductionApiSchema,
  validateOrgScopedRefs,
} from "../../app/lib/admin-ops-validation.ts";
import { attachScriptLibraryItemSchema } from "../../app/lib/script-library-validation.ts";

test("production API schemas validate dates and required fields", () => {
  assert.equal(
    createProductionApiSchema.safeParse({
      tenant: "mvhs",
      title: "Newsies",
      openingNight: "2027-04-02",
      upsert: true,
    }).success,
    true
  );
  assert.equal(
    createProductionApiSchema.safeParse({
      tenant: "mvhs",
      title: "Newsies",
      openingNight: "4/2/27",
    }).success,
    false
  );
  assert.equal(
    patchProductionApiSchema.safeParse({ tenant: "mvhs", id: 12, status: "Rehearsal" }).success,
    true
  );
});

test("people API schemas validate email/id and mergeRoleArrays updates cleanly", () => {
  assert.equal(
    createPersonApiSchema.safeParse({
      tenant: "mvhs",
      email: "director@mvhs.edu",
      fullName: "Colleague Name",
      roles: ["Admin", "Director"],
    }).success,
    true
  );
  assert.equal(patchPersonApiSchema.safeParse({ tenant: "mvhs" }).success, false);
  assert.equal(
    patchPersonApiSchema.safeParse({
      tenant: "mvhs",
      email: "director@mvhs.edu",
      addRoles: ["Staff"],
    }).success,
    true
  );

  assert.deepEqual(
    mergeRoleArrays(["Student", "Actor"], { addRoles: ["Staff", "Actor"], removeRoles: ["student"] }),
    ["Actor", "Staff"]
  );
  assert.deepEqual(mergeRoleArrays(["Student"], { roles: ["Admin"] }), ["Admin"]);
});

test("event API schemas validate dates and times", () => {
  assert.equal(
    createEventApiSchema.safeParse({
      tenant: "mvhs",
      productionId: 7,
      eventDate: "2027-01-18",
      startTime: "15:30",
      endTime: "18:00",
      eventType: "Rehearsal",
    }).success,
    true
  );
  assert.equal(
    createEventApiSchema.safeParse({
      tenant: "mvhs",
      productionId: 7,
      eventDate: "2027-01-18",
      startTime: "3:30pm",
    }).success,
    false
  );
  assert.equal(
    patchEventApiSchema.safeParse({ tenant: "mvhs", id: 99, eventType: "Performance" }).success,
    true
  );
});

test("canUseAdminOpsApi admits only valid PAT or SuperAdmin", () => {
  assert.equal(canUseAdminOpsApi({ tokenAuthorized: true }), true);
  assert.equal(canUseAdminOpsApi({ tokenAuthorized: false, authenticated: false }), false);
  assert.equal(
    canUseAdminOpsApi({ tokenAuthorized: false, authenticated: true, sessionRole: "Admin" }),
    false
  );
  assert.equal(
    canUseAdminOpsApi({ tokenAuthorized: false, authenticated: true, sessionRole: "SuperAdmin" }),
    true
  );
});

test("validateOrgScopedRefs rejects cross-org productionId, seasonId, and venueId", async () => {
  const org1Lookup = {
    findProduction: async (orgId: number, id: number) => orgId === 1 && id === 10,
    findSeason: async (orgId: number, id: number) => orgId === 1 && id === 20,
    findVenue: async (orgId: number, id: number) => orgId === 1 && id === 30,
  };

  // Valid same-org refs and null/undefined clears pass
  assert.deepEqual(
    await validateOrgScopedRefs(
      1,
      { productionId: 10, seasonId: 20, venueId: 30 },
      org1Lookup
    ),
    { ok: true }
  );
  assert.deepEqual(
    await validateOrgScopedRefs(
      1,
      { productionId: undefined, seasonId: null, venueId: null },
      org1Lookup
    ),
    { ok: true }
  );

  // Cross-org productionId (events.productionId)
  assert.deepEqual(
    await validateOrgScopedRefs(1, { productionId: 99 }, org1Lookup),
    { ok: false, error: "Production not found in this organization." }
  );
  assert.deepEqual(
    await validateOrgScopedRefs(2, { productionId: 10 }, org1Lookup),
    { ok: false, error: "Production not found in this organization." }
  );

  // Cross-org seasonId (productions.seasonId)
  assert.deepEqual(
    await validateOrgScopedRefs(1, { seasonId: 99 }, org1Lookup),
    { ok: false, error: "Season not found in this organization." }
  );

  // Cross-org venueId (productions.venueId)
  assert.deepEqual(
    await validateOrgScopedRefs(1, { venueId: 99 }, org1Lookup),
    { ok: false, error: "Venue not found in this organization." }
  );
});

test("attachScriptLibraryItemSchema emits explicit error for missing productionId", () => {
  const missing = attachScriptLibraryItemSchema.safeParse({ tenant: "qa" });
  assert.equal(missing.success, false);
  if (!missing.success) {
    assert.equal(missing.error.issues[0]?.message, "productionId is required.");
  }

  const wrongType = attachScriptLibraryItemSchema.safeParse({
    tenant: "qa",
    productionId: "abc",
  });
  assert.equal(wrongType.success, false);
  if (!wrongType.success) {
    assert.equal(
      wrongType.error.issues[0]?.message,
      "productionId must be a positive integer."
    );
  }
});
