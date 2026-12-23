import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ORG_MODULES,
  getActiveModuleStorageKey,
  getEnabledModuleList,
  inferModuleFromPath,
  isModuleEnabled,
  normalizeOrgModules,
  resolveActiveModule,
  shouldShowWaffleSwitcher,
} from "../../app/lib/org-modules.ts";
import {
  getVisibleNavSections,
  getVisibleQuickJumpItems,
} from "../../app/lib/nav-helpers.ts";

function read(relativePath: string) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

describe("org-modules defaults and normalization", () => {
  it("defaults all modules to enabled when input is missing or partial", () => {
    assert.deepEqual(DEFAULT_ORG_MODULES, {
      theater: true,
      education: true,
      rentals: true,
      worship: true,
    });
    assert.deepEqual(normalizeOrgModules(null), DEFAULT_ORG_MODULES);
    assert.deepEqual(normalizeOrgModules(undefined), DEFAULT_ORG_MODULES);
    assert.deepEqual(normalizeOrgModules({ worship: false }), {
      theater: true,
      education: true,
      rentals: true,
      worship: false,
    });
  });

  it("checks enabled status and lists enabled module keys cleanly", () => {
    const mods = { theater: true, education: false, rentals: true, worship: false };
    assert.equal(isModuleEnabled(mods, "theater"), true);
    assert.equal(isModuleEnabled(mods, "education"), false);
    assert.deepEqual(getEnabledModuleList(mods), ["theater", "rentals"]);
  });

  it("only shows waffle switcher when 2 or more modules are enabled", () => {
    assert.equal(
      shouldShowWaffleSwitcher({ theater: false, education: false, rentals: false, worship: false }),
      false
    );
    assert.equal(
      shouldShowWaffleSwitcher({ theater: true, education: false, rentals: false, worship: false }),
      false
    );
    assert.equal(
      shouldShowWaffleSwitcher({ theater: true, education: true, rentals: false, worship: false }),
      true
    );
    assert.equal(shouldShowWaffleSwitcher(DEFAULT_ORG_MODULES), true);
  });

  it("resolves active module preference with safe fallback and path inference", () => {
    const mods = { theater: false, education: true, rentals: true, worship: false };
    assert.equal(resolveActiveModule("rentals", mods), "rentals");
    assert.equal(resolveActiveModule("theater", mods), "education");
    assert.equal(resolveActiveModule("unknown", mods), "education");

    assert.equal(inferModuleFromPath("/cyt/education/planning"), "education");
    assert.equal(inferModuleFromPath("/cyt/rentals/orders"), "rentals");
    assert.equal(inferModuleFromPath("/cyt/inventory/props"), "rentals");
    assert.equal(inferModuleFromPath("/cyt/present/operator"), "worship");
    assert.equal(inferModuleFromPath("/cyt/messages"), null);

    assert.equal(getActiveModuleStorageKey("CYT-Fred"), "staged:active-module:cyt-fred");
  });
});

describe("module + RBAC filtering in nav-helpers", () => {
  it("filters sidebar sections by BOTH enabledModules and activeModule while keeping core visible", () => {
    const enabledModules = {
      theater: true,
      education: true,
      rentals: true,
      worship: false,
    };

    const theaterView = getVisibleNavSections({
      globalRole: "Admin",
      enabledModules,
      activeModule: "theater",
    });
    const theaterIds = theaterView.map((s) => s.id);
    assert.ok(theaterIds.includes("home"));
    assert.ok(theaterIds.includes("finance"));
    assert.ok(theaterIds.includes("show-creative"));
    assert.ok(theaterIds.includes("live-ops"));
    assert.equal(theaterIds.includes("academy"), false);
    assert.equal(theaterIds.includes("rentals"), false);
    assert.equal(theaterIds.includes("worship"), false);

    // Core org-inventory item should be hidden in theater mode
    const orgSection = theaterView.find((s) => s.id === "org-ops");
    assert.ok(orgSection);
    assert.equal(orgSection.items.some((i) => i.id === "org-inventory"), false);

    const educationView = getVisibleNavSections({
      globalRole: "Admin",
      enabledModules,
      activeModule: "education",
    });
    const eduIds = educationView.map((s) => s.id);
    assert.ok(eduIds.includes("home"));
    assert.ok(eduIds.includes("finance"));
    assert.ok(eduIds.includes("academy"));
    assert.equal(eduIds.includes("show-creative"), false);
    assert.equal(eduIds.includes("rentals"), false);
  });

  it("still enforces RBAC checks inside an enabled active module", () => {
    const parentInEducation = getVisibleNavSections({
      globalRole: "Parent",
      enabledModules: DEFAULT_ORG_MODULES,
      activeModule: "education",
    });
    assert.equal(parentInEducation.some((s) => s.id === "academy"), false);
    assert.ok(parentInEducation.some((s) => s.id === "home"));
  });

  it("allows QuickJumpPalette to jump across all enabled modules while hiding disabled ones", () => {
    const items = getVisibleQuickJumpItems(
      {
        globalRole: "Admin",
        enabledModules: {
          theater: true,
          education: true,
          rentals: false,
          worship: false,
        },
        activeModule: "theater",
      },
      12
    );
    const ids = new Set(items.map((i) => i.id));
    // Enabled across modules: both Theater & Academy appear in QuickJump
    assert.ok(ids.has("show-hub"));
    assert.ok(ids.has("academy-classes"));
    // Core stays visible
    assert.ok(ids.has("home-dashboard"));
    assert.ok(ids.has("qj-settings"));
    // Disabled modules are hidden from QuickJump
    assert.equal(ids.has("org-inventory"), false);
    assert.equal(ids.has("rentals-orders"), false);
    assert.equal(ids.has("qj-rental-orders"), false);
    assert.equal(ids.has("worship-plan"), false);
    assert.equal(ids.has("qj-worship-plan"), false);
    assert.equal(ids.has("qj-worship-operator"), false);
  });
});

describe("org enabled_modules migration contract", () => {
  it("adds enabled_modules JSONB column with all-true default", () => {
    const sql = read("../../drizzle/0024_org_enabled_modules.sql");
    assert.match(sql, /ALTER TABLE "organizations" ADD COLUMN IF NOT EXISTS "enabled_modules" jsonb/);
    assert.match(sql, /"theater":true/);
    assert.match(sql, /"education":true/);
    assert.match(sql, /"rentals":true/);
    assert.match(sql, /"worship":true/);
  });
});
