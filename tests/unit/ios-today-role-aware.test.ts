import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("iOS Today tab role-aware cards", () => {
  it("hides staff check-in on FamilyHubView unless the viewer is staff", () => {
    const view = readFileSync("apple/Apps/iOS/FamilyHubView.swift", "utf8");
    assert.match(view, /if showsStaffCheckIn\(hub\)/);
    assert.match(view, /ViewerAccess\.showsStaffCheckIn/);
    assert.match(view, /ViewerAccess\.visibleRehearsals/);
    assert.match(view, /stagedHeroAccentBar/);
    assert.doesNotMatch(view, /\.overlay\(alignment: \.leading\)/);
  });

  it("loads cast-wide check-in counts only for staff family hub requests", () => {
    const route = readFileSync("app/api/v1/family/hub/route.ts", "utf8");
    const schedule = readFileSync("app/api/v1/schedule/route.ts", "utf8");
    assert.match(route, /principal\.scope === "staff"/);
    assert.match(schedule, /includeCheckInCounts: principal\.scope === "staff"/);
  });
});
