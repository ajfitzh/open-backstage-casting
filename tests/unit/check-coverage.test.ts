import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  evaluateCoverage,
  parseCoverageReport,
  DEFAULT_THRESHOLDS,
} from "../../scripts/check-coverage.ts";

describe("check-coverage script logic", () => {
  it("parses valid coverage report tables", () => {
    const sampleOutput = `
------------------------------------------------------------------------------------------------
all files                                             |   92.45 |    70.12 |    85.34 |
------------------------------------------------------------------------------------------------
`;
    const parsed = parseCoverageReport(sampleOutput);
    assert.ok(parsed);
    assert.equal(parsed.lines, 92.45);
    assert.equal(parsed.branches, 70.12);
    assert.equal(parsed.functions, 85.34);
  });

  it("handles missing or malformed coverage reports gracefully", () => {
    assert.equal(parseCoverageReport(""), null);
    assert.equal(parseCoverageReport("all files | NaN | invalid | None |"), null);
  });

  it("passes evaluation when all metrics exceed thresholds", () => {
    const result = evaluateCoverage(
      { lines: 85, branches: 70, functions: 80 },
      DEFAULT_THRESHOLDS
    );
    assert.equal(result.ok, true);
    assert.equal(result.errors.length, 0);
  });

  it("flags violations when any metric drops below threshold", () => {
    const result = evaluateCoverage(
      { lines: 75, branches: 60, functions: 70 },
      DEFAULT_THRESHOLDS
    );
    assert.equal(result.ok, false);
    assert.equal(result.errors.length, 3);
  });
});
