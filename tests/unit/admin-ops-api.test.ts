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
} from "../../app/lib/admin-ops-validation.ts";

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
