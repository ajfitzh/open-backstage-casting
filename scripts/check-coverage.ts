import { readFileSync } from "node:fs";

export interface CoverageThresholds {
  lines: number;
  branches: number;
  functions: number;
}

export const DEFAULT_THRESHOLDS: CoverageThresholds = {
  lines: 80,
  branches: 65,
  functions: 75,
};

export function parseCoverageReport(
  content: string
): { lines: number; branches: number; functions: number } | null {
  const lines = content.split("\n");
  for (const line of lines) {
    if (line.toLowerCase().includes("all files")) {
      const parts = line.split("|").map((p) => p.trim());
      if (parts.length >= 4) {
        const linePercent = parseFloat(parts[1]);
        const branchPercent = parseFloat(parts[2]);
        const funcPercent = parseFloat(parts[3]);

        if (
          !Number.isNaN(linePercent) &&
          !Number.isNaN(branchPercent) &&
          !Number.isNaN(funcPercent)
        ) {
          return {
            lines: linePercent,
            branches: branchPercent,
            functions: funcPercent,
          };
        }
      }
    }
  }
  return null;
}

export function evaluateCoverage(
  actual: { lines: number; branches: number; functions: number },
  thresholds: CoverageThresholds = DEFAULT_THRESHOLDS
): { ok: boolean; errors: string[] } {
  const errors: string[] = [];

  if (actual.lines < thresholds.lines) {
    errors.push(
      `Lines coverage (${actual.lines}%) is below minimum threshold (${thresholds.lines}%).`
    );
  }
  if (actual.branches < thresholds.branches) {
    errors.push(
      `Branches coverage (${actual.branches}%) is below minimum threshold (${thresholds.branches}%).`
    );
  }
  if (actual.functions < thresholds.functions) {
    errors.push(
      `Functions coverage (${actual.functions}%) is below minimum threshold (${thresholds.functions}%).`
    );
  }

  return {
    ok: errors.length === 0,
    errors,
  };
}

function main(): void {
  const targetFile = process.argv[2] || "/tmp/unit-coverage.txt";
  let content = "";

  try {
    content = readFileSync(targetFile, "utf8");
  } catch (err) {
    console.error(
      `[check-coverage] Error reading coverage file from ${targetFile}:`,
      err
    );
    process.exit(1);
  }

  const result = parseCoverageReport(content);
  if (!result) {
    console.error(
      `[check-coverage] Could not locate "all files" coverage summary row in ${targetFile}`
    );
    process.exit(1);
  }

  console.log(`[check-coverage] Detected coverage metrics:`);
  console.log(
    `  - Lines:     ${result.lines}% (threshold: ${DEFAULT_THRESHOLDS.lines}%)`
  );
  console.log(
    `  - Branches:  ${result.branches}% (threshold: ${DEFAULT_THRESHOLDS.branches}%)`
  );
  console.log(
    `  - Functions: ${result.functions}% (threshold: ${DEFAULT_THRESHOLDS.functions}%)`
  );

  const evaluation = evaluateCoverage(result);
  if (!evaluation.ok) {
    console.error(`\n❌ [check-coverage] Coverage gate FAILED:`);
    for (const error of evaluation.errors) {
      console.error(`  - ${error}`);
    }
    process.exit(1);
  }

  console.log(`\n✅ [check-coverage] All coverage thresholds satisfied.`);
}

import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const isDirectRun =
  process.argv[1] &&
  (resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url)) ||
    process.argv[1].endsWith("/check-coverage.ts"));

if (isDirectRun) {
  main();
}
