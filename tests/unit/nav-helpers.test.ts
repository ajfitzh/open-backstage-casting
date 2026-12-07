import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  filterQuickJumpItems,
  getDefaultOpenSectionMap,
  getItemDisplayLabel,
  getVisibleNavSections,
  getVisibleQuickJumpItems,
  isNavItemActive,
  normalizeAppPath,
  resolveNavHref,
  type NavVisibilityContext,
} from "../../app/lib/nav-helpers.ts";

function visibleHrefs(ctx: NavVisibilityContext, prodId = 42): string[] {
  return getVisibleNavSections(ctx).flatMap((section) =>
    section.items.map((item) => resolveNavHref(item.href, prodId))
  );
}

function visibleSectionIds(ctx: NavVisibilityContext): string[] {
  return getVisibleNavSections(ctx).map((s) => s.id);
}

describe("resolveNavHref & normalizeAppPath", () => {
  it("replaces /active/ with numeric production id and falls back to /production without tenant double-prefix", () => {
    assert.equal(resolveNavHref("/production/active/schedule", 42), "/production/42/schedule");
    assert.equal(resolveNavHref("/production/active/schedule", "17"), "/production/17/schedule");
    assert.equal(resolveNavHref("/production/active/schedule", null), "/production");
    assert.equal(resolveNavHref("/production/active/schedule", 0), "/production");
    assert.equal(resolveNavHref("/inventory", 42), "/inventory");
  });

  it("strips tenant prefix cleanly for consistent desktop/mobile path matching", () => {
    assert.equal(normalizeAppPath("/cytfred/reports/ledgers", "cytfred"), "/reports/ledgers");
    assert.equal(normalizeAppPath("/cytfred", "cytfred"), "/");
    assert.equal(normalizeAppPath("/reports/ledgers", "cytfred"), "/reports/ledgers");
    assert.equal(normalizeAppPath("/settings/family?tab=1", "cytfred"), "/settings/family");
  });
});

describe("isNavItemActive exact and hub-tab matching", () => {
  it("prevents false double-highlights on sibling prefix routes", () => {
    assert.equal(isNavItemActive({ href: "/settings", exact: true }, "/settings/family", 42, "cytfred"), false);
    assert.equal(isNavItemActive({ href: "/settings", exact: true }, "/cytfred/settings", 42, "cytfred"), true);

    assert.equal(isNavItemActive({ href: "/reports", exact: true }, "/reports/ledgers", 42, "cytfred"), false);
    assert.equal(isNavItemActive({ href: "/reports", exact: true }, "/reports", 42, "cytfred"), true);

    assert.equal(isNavItemActive({ href: "/education", exact: true }, "/education/portal", 42, "cytfred"), false);
    assert.equal(isNavItemActive({ href: "/stage-feed", exact: true }, "/stage-feed/broadcast", 42, "cytfred"), false);
    assert.equal(
      isNavItemActive({ href: "/production/active/committees", exact: true }, "/production/42/committees/reports", 42, "cytfred"),
      false
    );
  });

  it("highlights hub entries when visiting sub-tab routes via alsoMatches", () => {
    const invItem = {
      href: "/inventory",
      alsoMatches: ["/inventory/props", "/rentals/orders", "/rentals/customers"],
    };
    assert.equal(isNavItemActive(invItem, "/inventory", 42, "cytfred"), true);
    assert.equal(isNavItemActive(invItem, "/inventory/props", 42, "cytfred"), true);
    assert.equal(isNavItemActive(invItem, "/rentals/orders", 42, "cytfred"), true);
    assert.equal(isNavItemActive(invItem, "/rentals/customers", 42, "cytfred"), true);

    const presetItem = {
      href: "/production/active/presets",
      alsoMatches: ["/production/active/quick-changes"],
    };
    assert.equal(isNavItemActive(presetItem, "/production/42/quick-changes", 42, "cytfred"), true);
    assert.equal(isNavItemActive(presetItem, "/production/42/costumes", 42, "cytfred"), false);
  });

  it("does not highlight /active/ links when falling back to /production", () => {
    assert.equal(
      isNavItemActive({ href: "/production/active/schedule" }, "/production", null, "cytfred"),
      false
    );
    assert.equal(
      isNavItemActive({ href: "/production", exact: true }, "/production", null, "cytfred"),
      true
    );
  });
});

describe("Role-aware persona sidebar visibility", () => {
  it("Admin / Executive Director sees all staff zones with flat 1-level sections and formerly orphaned tech/stage tools", () => {
    const ctx: NavVisibilityContext = { globalRole: "Admin" };
    const sectionIds = visibleSectionIds(ctx);
    assert.deepEqual(sectionIds, [
      "home",
      "show-creative",
      "casting-roster",
      "tech-backstage",
      "committees",
      "live-ops",
      "org-ops",
      "finance",
      "academy",
    ]);

    const hrefs = visibleHrefs(ctx, 7);
    assert.ok(hrefs.includes("/production/7/daily-call"));
    assert.ok(hrefs.includes("/production/7/tech-roster"));
    assert.ok(hrefs.includes("/production/7/mic-plot"));
    assert.ok(hrefs.includes("/production/7/presets"));
    assert.ok(hrefs.includes("/stage-clock"));
    // Low-frequency routes moved out of primary sidebar to Cmd+K / Hubs
    assert.equal(hrefs.includes("/archive-vault"), false);
    assert.equal(hrefs.includes("/present/plan"), false);
    assert.equal(hrefs.includes("/production/7/analysis"), false);
    assert.equal(hrefs.includes("/tickets"), false);

    const defaultOpen = getDefaultOpenSectionMap(getVisibleNavSections(ctx), "/", 7, "cytfred");
    assert.equal(defaultOpen["home"], true);
    assert.equal(defaultOpen["show-creative"], true);
    assert.equal(defaultOpen["live-ops"], true);
    assert.equal(defaultOpen["casting-roster"], false);
    assert.equal(defaultOpen["tech-backstage"], false);
    assert.equal(defaultOpen["finance"], false);
    assert.equal(defaultOpen["academy"], false);
  });

  it("Director (global) and Stage Manager (production on Parent) stay focused without Academy or Finance clutter", () => {
    const directorSections = visibleSectionIds({ globalRole: "Director" });
    assert.deepEqual(directorSections, [
      "home",
      "show-creative",
      "casting-roster",
      "tech-backstage",
      "live-ops",
      "org-ops",
    ]);

    // Parent with production-level Stage Manager role must NOT see (staff)-layout-only Org/Finance/Academy sections
    const prodSmSections = visibleSectionIds({
      globalRole: "Parent/Guardian",
      productionRole: "Stage Manager",
    });
    assert.deepEqual(prodSmSections, [
      "home",
      "show-creative",
      "casting-roster",
      "tech-backstage",
      "committees",
      "live-ops",
    ]);
    assert.equal(prodSmSections.includes("org-ops"), false);
    assert.equal(prodSmSections.includes("academy"), false);
  });

  it("Check In Team sees only Home + Live & Check-In (no creative/admin/broadcast clutter)", () => {
    const ctx: NavVisibilityContext = { globalRole: "Check In Team" };
    assert.deepEqual(visibleSectionIds(ctx), ["home", "live-ops"]);
    const hrefs = visibleHrefs(ctx, 5);
    assert.deepEqual(hrefs, [
      "/",
      "/messages",
      "/settings/family",
      "/production/5/rehearsal-check-in",
      "/production/5/audition-check-in",
      "/box-office",
      "/production/5/foh",
      "/stage-feed",
    ]);
  });

  it("Finance Manager sees Home + Finance & Reports expanded by default, with no Live Monitors or Broadcast Camera", () => {
    const ctx: NavVisibilityContext = { globalRole: "Finance Manager" };
    const sections = getVisibleNavSections(ctx);
    assert.deepEqual(sections.map((s) => s.id), ["home", "finance"]);
    assert.equal(sections.find((s) => s.id === "finance")?.defaultOpen, true);
  });

  it("Education Coordinator sees Academy expanded, no Master Roster lock-screen link; Teacher sees Faculty Portal", () => {
    const edCtx: NavVisibilityContext = { globalRole: "Education Coordinator" };
    const edSections = getVisibleNavSections(edCtx);
    assert.equal(edSections.find((s) => s.id === "academy")?.defaultOpen, true);
    assert.equal(edSections.find((s) => s.id === "show-creative")?.defaultOpen, false);
    const edHrefs = visibleHrefs(edCtx, 9);
    assert.equal(edHrefs.includes("/production/9/roster"), false); // Fixes manage_casting lock-screen bug
    assert.ok(edHrefs.includes("/education"));
    assert.ok(edHrefs.includes("/education/portal"));

    const teacherCtx: NavVisibilityContext = { globalRole: "Teacher" };
    const teacherSections = getVisibleNavSections(teacherCtx);
    assert.deepEqual(teacherSections.map((s) => s.id), ["home", "academy"]);
    assert.deepEqual(visibleHrefs(teacherCtx, 9), [
      "/",
      "/messages",
      "/settings/family",
      "/education/portal",
    ]);
  });

  it("Parent/Guardian sees Family Hub + Explore public links, and only sees Live Monitors when allowParentStageFeed is enabled", () => {
    const parentDefault: NavVisibilityContext = {
      globalRole: "Parent/Guardian",
      productionSettings: { allowParentStageFeed: false },
    };
    assert.deepEqual(visibleSectionIds(parentDefault), ["home", "explore-public"]);
    const homeItem = getVisibleNavSections(parentDefault)[0].items[0];
    assert.equal(getItemDisplayLabel(homeItem, parentDefault), "Family Hub");

    const parentWithFeed: NavVisibilityContext = {
      globalRole: "Parent/Guardian",
      productionSettings: { allowParentStageFeed: true },
    };
    assert.deepEqual(visibleSectionIds(parentWithFeed), ["home", "live-ops", "explore-public"]);
    assert.ok(visibleHrefs(parentWithFeed, 3).includes("/stage-feed"));
  });
});

describe("Quick Jump (Cmd+K) items & search", () => {
  it("surfaces power-user, hub-tab, and public preview routes to authorized roles", () => {
    const adminItems = getVisibleQuickJumpItems({ globalRole: "Admin" }, 12);
    const hrefs = adminItems.map((i) => i.href);
    assert.ok(hrefs.includes("/inventory/props"));
    assert.ok(hrefs.includes("/rentals/orders"));
    assert.ok(hrefs.includes("/rentals/customers"));
    assert.ok(hrefs.includes("/production/12/quick-changes"));
    assert.ok(hrefs.includes("/production/12/analysis"));
    assert.ok(hrefs.includes("/archive-vault"));
    assert.ok(hrefs.includes("/present/plan"));
    assert.ok(hrefs.includes("/intercom/bridge"));
    assert.ok(hrefs.includes("/production/12/captions"));
    assert.ok(hrefs.includes("/tickets"));

    const matches = filterQuickJumpItems(adminItems, "rental orders");
    assert.ok(matches.some((m) => m.href === "/rentals/orders"));

    // Parent cannot see admin-only Quick Jump tools
    const parentItems = getVisibleQuickJumpItems({ globalRole: "Parent/Guardian" }, 12);
    const parentHrefs = parentItems.map((i) => i.href);
    assert.equal(parentHrefs.includes("/archive-vault"), false);
    assert.equal(parentHrefs.includes("/rentals/orders"), false);
    assert.equal(parentHrefs.includes("/intercom/bridge"), false);
    assert.ok(parentHrefs.includes("/settings"));
  });
});
