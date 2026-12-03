import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PARENT_THEME_OPTIONS,
  PARENT_THEME_STORAGE_KEY,
  SEMANTIC_BUTTON_CLASSES,
  getParentThemeInitScript,
  getSemanticButtonClass,
  parseParentThemePreference,
  resolveParentTheme,
  resolveThemeSurface,
} from "../../app/lib/parent-theme.ts";

describe("parent-theme preference parsing and resolution", () => {
  it("defaults unset or invalid values to light mode for parent-facing pages", () => {
    assert.equal(parseParentThemePreference(null), "light");
    assert.equal(parseParentThemePreference(undefined), "light");
    assert.equal(parseParentThemePreference(""), "light");
    assert.equal(parseParentThemePreference("sepia"), "light");
  });

  it("parses valid Light, Dark, and System preferences", () => {
    assert.equal(parseParentThemePreference("light"), "light");
    assert.equal(parseParentThemePreference("dark"), "dark");
    assert.equal(parseParentThemePreference("system"), "system");
    assert.deepEqual(
      PARENT_THEME_OPTIONS.map((o) => o.value),
      ["light", "dark", "system"]
    );
  });

  it("resolves explicit and system preferences accurately", () => {
    assert.equal(resolveParentTheme("light", false), "light");
    assert.equal(resolveParentTheme("light", true), "light");
    assert.equal(resolveParentTheme("dark", false), "dark");
    assert.equal(resolveParentTheme("dark", true), "dark");
    assert.equal(resolveParentTheme("system", false), "light");
    assert.equal(resolveParentTheme("system", true), "dark");
  });
});

describe("resolveThemeSurface", () => {
  it("uses parent surface for non-staff users on Family Hub and Parent Settings", () => {
    assert.equal(resolveThemeSurface({ pathname: "/cytfred", isStaff: false }), "parent");
    assert.equal(resolveThemeSurface({ pathname: "/cytfred/settings", isStaff: false }), "parent");
    assert.equal(
      resolveThemeSurface({ pathname: "/cytfred/settings/family", isStaff: false }),
      "parent"
    );
  });

  it("always uses parent surface on explicit parent routes even when visited by staff", () => {
    assert.equal(
      resolveThemeSurface({ pathname: "/cytfred/audition-form", isStaff: true }),
      "parent"
    );
    assert.equal(
      resolveThemeSurface({ pathname: "/cytfred/settings/family", isStaff: true }),
      "parent"
    );
  });

  it("preserves staff dark surface on staff dashboard and tech/booth routes", () => {
    assert.equal(resolveThemeSurface({ pathname: "/cytfred", isStaff: true }), "staff");
    assert.equal(resolveThemeSurface({ pathname: "/cytfred/settings", isStaff: true }), "staff");
    assert.equal(
      resolveThemeSurface({ pathname: "/cytfred/production/42/blocking", isStaff: false }),
      "staff"
    );
    assert.equal(
      resolveThemeSurface({ pathname: "/cytfred/production/42/box-office", isStaff: false }),
      "staff"
    );
    assert.equal(resolveThemeSurface({ pathname: "/cytfred/intercom", isStaff: false }), "staff");
    assert.equal(resolveThemeSurface({ pathname: "/cytfred/stage-feed", isStaff: false }), "staff");
  });
});

describe("getParentThemeInitScript (FOUC prevention)", () => {
  function runInitScript({
    stored,
    systemDark = false,
    throwStorage = false,
  }: {
    stored?: string | null;
    systemDark?: boolean;
    throwStorage?: boolean;
  }) {
    const dataset: Record<string, string> = {};
    const mockDocument = { documentElement: { dataset } };
    const mockWindow = {
      matchMedia: () => ({ matches: systemDark }),
    };
    const mockLocalStorage = {
      getItem: (key: string) => {
        if (throwStorage) throw new Error("SecurityError");
        return key === PARENT_THEME_STORAGE_KEY ? (stored ?? null) : null;
      },
    };
    const fn = new Function(
      "window",
      "document",
      "localStorage",
      getParentThemeInitScript()
    );
    fn(mockWindow, mockDocument, mockLocalStorage);
    return dataset;
  }

  it("defaults to light mode before hydration when nothing is stored", () => {
    const dataset = runInitScript({ stored: null, systemDark: true });
    assert.equal(dataset.parentThemePref, "light");
    assert.equal(dataset.parentTheme, "light");
  });

  it("applies stored dark preference immediately before paint", () => {
    const dataset = runInitScript({ stored: "dark", systemDark: false });
    assert.equal(dataset.parentThemePref, "dark");
    assert.equal(dataset.parentTheme, "dark");
  });

  it("resolves stored system preference against prefers-color-scheme", () => {
    const darkDataset = runInitScript({ stored: "system", systemDark: true });
    assert.equal(darkDataset.parentThemePref, "system");
    assert.equal(darkDataset.parentTheme, "dark");

    const lightDataset = runInitScript({ stored: "system", systemDark: false });
    assert.equal(lightDataset.parentThemePref, "system");
    assert.equal(lightDataset.parentTheme, "light");
  });

  it("falls back safely to light when localStorage throws", () => {
    const dataset = runInitScript({ throwStorage: true, systemDark: true });
    assert.equal(dataset.parentThemePref, "light");
    assert.equal(dataset.parentTheme, "light");
  });
});

describe("semantic button classes", () => {
  it("maps each semantic tone to its designated color family", () => {
    assert.match(SEMANTIC_BUTTON_CLASSES.primary, /bg-blue-600/);
    assert.doesNotMatch(SEMANTIC_BUTTON_CLASSES.primary, /red-/);

    assert.match(SEMANTIC_BUTTON_CLASSES.secondary, /bg-white/);
    assert.match(SEMANTIC_BUTTON_CLASSES.secondary, /border-slate-300/);
    assert.doesNotMatch(SEMANTIC_BUTTON_CLASSES.secondary, /red-/);

    assert.match(SEMANTIC_BUTTON_CLASSES.warning, /amber-/);
    assert.doesNotMatch(SEMANTIC_BUTTON_CLASSES.warning, /red-/);

    assert.match(SEMANTIC_BUTTON_CLASSES.destructive, /red-/);
  });

  it("appends extra utility classes cleanly", () => {
    const cls = getSemanticButtonClass("primary", "px-4 py-2 rounded-xl");
    assert.ok(cls.includes("bg-blue-600"));
    assert.ok(cls.endsWith("px-4 py-2 rounded-xl"));
  });
});
