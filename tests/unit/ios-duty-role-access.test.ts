import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

describe("iOS duty access without a volunteer grant", () => {
  it("treats role-derived duty entries as ready for intercom, scanning, and check-in", () => {
    const models = readFileSync(
      "apple/Packages/OpenBackstageCore/Sources/OpenBackstageCore/Batch3Models.swift",
      "utf8"
    );
    const crew = readFileSync("apple/Apps/iOS/CrewDashboardView.swift", "utf8");
    const root = readFileSync("apple/Apps/iOS/RootView.swift", "utf8");
    const attendance = readFileSync("apple/Apps/iOS/AttendanceSheetView.swift", "utf8");

    assert.match(models, /var isDutyReady: Bool/);
    assert.match(crew, /grants\.first\(where: \\.isDutyReady\)/);
    assert.match(root, /shifts\.items\.first\(where: \\.isDutyReady\)/);
    assert.match(attendance, /shifts\.items\.filter\(\\.isDutyReady\)/);
    assert.match(crew, /Accept a shift grant to use crew intercom/);
    assert.match(root, /Accept a shift grant to use crew intercom/);
    assert.match(
      crew,
      /Staff roles can use today's events; volunteers need an accepted shift grant/
    );
  });
});
