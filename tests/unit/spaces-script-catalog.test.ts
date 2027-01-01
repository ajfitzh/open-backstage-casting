import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSpacesScriptCatalog,
  canBrowseScriptLibrary,
  canManageScriptLibrary,
  formatSlugAsTitle,
} from "../../app/lib/spaces-script-catalog.ts";

test("formatSlugAsTitle formats theatrical script slugs cleanly", () => {
  assert.equal(formatSlugAsTitle("wc-full-script"), "WC Full Script");
  assert.equal(formatSlugAsTitle("trolls-jr-mti-actor-s-script"), "Trolls Jr. MTI Actor S Script");
  assert.equal(formatSlugAsTitle("dear-evan-hansen"), "Dear Evan Hansen");
});

test("buildSpacesScriptCatalog filters non-script objects, marks linked items, and sorts newest first", () => {
  const catalog = buildSpacesScriptCatalog(
    [
      { key: "scripts/music/song.musicxml", size: 500, lastModified: "2026-12-01T00:00:00Z" },
      { key: "scripts/wc-full-script.report.json", size: 200, lastModified: "2026-12-02T00:00:00Z" },
      { key: "scripts/foo.template.json", size: 200, lastModified: "2026-12-03T00:00:00Z" },
      { key: "scripts/frozen-libretto.json", size: 42000, lastModified: "2026-12-01T00:00:00Z" },
      { key: "scripts/dear-evan-hansen.json", size: 88000, lastModified: "2026-12-10T00:00:00Z" },
    ],
    ["Frozen Libretto"]
  );

  assert.equal(catalog.length, 2);
  assert.equal(catalog[0].slug, "dear-evan-hansen");
  assert.equal(catalog[0].inLibrary, false);
  assert.equal(catalog[1].slug, "frozen-libretto");
  assert.equal(catalog[1].inLibrary, true);
});

test("canBrowseScriptLibrary admits staff, admins, and authorized volunteers while blocking parents", () => {
  assert.equal(canBrowseScriptLibrary({ tenantRoles: "Admin" }), true);
  assert.equal(canBrowseScriptLibrary({ tenantRoles: "Staff" }), true);
  assert.equal(canBrowseScriptLibrary({ tenantRoles: "Finance Manager" }), true);
  assert.equal(canBrowseScriptLibrary({ tenantRoles: "Committee Team" }), true);
  assert.equal(canBrowseScriptLibrary({ tenantRoles: "Check In Team" }), true);
  assert.equal(canBrowseScriptLibrary({ tenantRoles: "Contractor" }), true);
  assert.equal(canBrowseScriptLibrary({ sessionRole: "SuperAdmin", tenantRoles: [] }), true);
  assert.equal(canBrowseScriptLibrary({ tenantRoles: "Parent/Guardian" }), false);
  assert.equal(canBrowseScriptLibrary({ tenantRoles: [] }), false);
});

test("canManageScriptLibrary keeps write permissions restricted to manage_casting and platform admins", () => {
  assert.equal(canManageScriptLibrary({ tenantRoles: "Admin" }), true);
  assert.equal(canManageScriptLibrary({ tenantRoles: "Director" }), true);
  assert.equal(canManageScriptLibrary({ tenantRoles: "Staff" }), true);
  assert.equal(canManageScriptLibrary({ sessionRole: "SuperAdmin", tenantRoles: [] }), true);
  assert.equal(canManageScriptLibrary({ tenantRoles: "Committee Team" }), false);
  assert.equal(canManageScriptLibrary({ tenantRoles: "Check In Team" }), false);
  assert.equal(canManageScriptLibrary({ tenantRoles: "Finance Manager" }), false);
  assert.equal(canManageScriptLibrary({ tenantRoles: "Contractor" }), false);
});
