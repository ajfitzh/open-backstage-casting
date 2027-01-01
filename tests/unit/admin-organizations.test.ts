import test from "node:test";
import assert from "node:assert/strict";
import {
  canManageOrganizationsViaApi,
  createOrganizationApiSchema,
  patchOrganizationApiSchema,
} from "../../app/lib/admin-organizations-validation.ts";

test("createOrganizationApiSchema validates required fields, plan, modules, and safe URLs", () => {
  const valid = createOrganizationApiSchema.safeParse({
    name: "Mount Vernon High School Theatre",
    slug: "mvhs",
    organizationType: "School",
    creatorEmail: "director@mvhs.edu",
    creatorName: "Stage Director",
    plan: "starter",
    enabledModules: { theater: true, education: false, rentals: false, worship: false },
    settings: {
      primaryColor: "#1d4ed8",
      timezone: "America/New_York",
      masterCallboard: {
        label: "MVHS Master Schedule",
        url: "https://docs.google.com/spreadsheets/d/abc123/edit",
      },
    },
    upsert: true,
  });
  assert.equal(valid.success, true);

  // Missing valid email
  assert.equal(
    createOrganizationApiSchema.safeParse({ name: "Test Org", creatorEmail: "nope" }).success,
    false
  );

  // Unsafe javascript: URL rejected
  assert.equal(
    createOrganizationApiSchema.safeParse({
      name: "Test Org",
      creatorEmail: "a@b.com",
      settings: { websiteUrl: "javascript:alert(1)" },
    }).success,
    false
  );

  // Invalid hex color rejected
  assert.equal(
    createOrganizationApiSchema.safeParse({
      name: "Test Org",
      creatorEmail: "a@b.com",
      settings: { primaryColor: "blue" },
    }).success,
    false
  );
});

test("patchOrganizationApiSchema requires id or slug and allows clearing masterCallboard", () => {
  assert.equal(patchOrganizationApiSchema.safeParse({ name: "Renamed" }).success, false);
  assert.equal(
    patchOrganizationApiSchema.safeParse({
      slug: "mvhs",
      settings: { masterCallboard: null },
      addAdminEmail: "co-director@mvhs.edu",
    }).success,
    true
  );
  assert.equal(
    patchOrganizationApiSchema.safeParse({
      id: 42,
      enabledModules: { worship: false },
      isHidden: true,
    }).success,
    true
  );
});

test("canManageOrganizationsViaApi admits only PAT or SuperAdmin", () => {
  assert.equal(canManageOrganizationsViaApi({ tokenAuthorized: true }), true);
  assert.equal(canManageOrganizationsViaApi({ tokenAuthorized: false, authenticated: false }), false);
  assert.equal(
    canManageOrganizationsViaApi({
      tokenAuthorized: false,
      authenticated: true,
      sessionRole: "Admin",
    }),
    false
  );
  assert.equal(
    canManageOrganizationsViaApi({
      tokenAuthorized: false,
      authenticated: true,
      sessionRole: "SuperAdmin",
    }),
    true
  );
});
