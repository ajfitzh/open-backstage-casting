import fs from "node:fs";
import path from "node:path";
import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

export const WCAG_22_AA_TAGS = ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] as const;

export const A11Y_BASELINE_PATH = path.resolve(
  process.cwd(),
  "tests/a11y-baseline.json"
);

export interface AxeViolationNodeSummary {
  target: string[];
}

export interface AxeViolationSummary {
  id: string;
  impact: string | null;
  help: string;
  nodes: AxeViolationNodeSummary[];
}

export interface A11yBaseline {
  version: 1;
  fingerprints: string[];
}

export interface RunAxeOptions {
  include?: string | string[];
  disableRules?: string[];
}

export async function runAxe(
  page: Page,
  options: RunAxeOptions = {}
): Promise<AxeViolationSummary[]> {
  let builder = new AxeBuilder({ page }).withTags([...WCAG_22_AA_TAGS]);

  if (options.include) {
    const selectors = Array.isArray(options.include)
      ? options.include
      : [options.include];
    for (const selector of selectors) {
      builder = builder.include(selector);
    }
  }

  if (options.disableRules && options.disableRules.length > 0) {
    builder = builder.disableRules(options.disableRules);
  }

  const results = await builder.analyze();
  return results.violations.map((v) => ({
    id: v.id,
    impact: v.impact ?? null,
    help: v.help,
    nodes: v.nodes.map((n) => ({
      target: n.target.map((t) => (typeof t === "string" ? t : JSON.stringify(t))),
    })),
  }));
}

export function normalizeTargetSelector(target: string[]): string {
  return target
    .join(" ")
    .replace(/\[value="\d{4}-\d{2}-\d{2}"\]/g, '[value="<date>"]');
}

export function violationFingerprints(
  pageId: string,
  violations: AxeViolationSummary[]
): string[] {
  const out = new Set<string>();
  for (const v of violations) {
    for (const node of v.nodes) {
      const targetKey = normalizeTargetSelector(node.target);
      out.add(`${pageId}::${v.id}::${targetKey}`);
    }
  }
  return Array.from(out).sort();
}

export function readBaseline(filePath = A11Y_BASELINE_PATH): A11yBaseline {
  if (!fs.existsSync(filePath)) {
    return { version: 1, fingerprints: [] };
  }
  const raw = fs.readFileSync(filePath, "utf8");
  const parsed = JSON.parse(raw) as Partial<A11yBaseline>;
  return {
    version: 1,
    fingerprints: Array.isArray(parsed.fingerprints)
      ? Array.from(new Set(parsed.fingerprints)).sort()
      : [],
  };
}

export function writeBaseline(
  pageId: string,
  violations: AxeViolationSummary[],
  filePath = A11Y_BASELINE_PATH
): A11yBaseline {
  if (process.env.A11Y_UPDATE_BASELINE !== "1") {
    return readBaseline(filePath);
  }
  const current = readBaseline(filePath);
  const prefix = `${pageId}::`;
  const kept = current.fingerprints.filter((fp) => !fp.startsWith(prefix));
  const next = Array.from(
    new Set([...kept, ...violationFingerprints(pageId, violations)])
  ).sort();
  const payload: A11yBaseline = { version: 1, fingerprints: next };
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return payload;
}

export function assertAgainstBaseline(
  pageId: string,
  violations: AxeViolationSummary[],
  filePath = A11Y_BASELINE_PATH
): void {
  const baseline = readBaseline(filePath);
  const allowed = new Set(baseline.fingerprints);
  const unexpected: string[] = [];

  for (const v of violations) {
    for (const node of v.nodes) {
      const targetKey = normalizeTargetSelector(node.target);
      const fp = `${pageId}::${v.id}::${targetKey}`;
      if (!allowed.has(fp)) {
        unexpected.push(`${fp} (${v.impact ?? "unknown"}: ${v.help})`);
      }
    }
  }

  if (unexpected.length > 0) {
    const hasBaselineForPage = baseline.fingerprints.some((fp) =>
      fp.startsWith(`${pageId}::`)
    );
    throw new Error(
      hasBaselineForPage
        ? [
            `New accessibility violation(s) on "${pageId}" not in tests/a11y-baseline.json:`,
            ...unexpected.map((line) => `  - ${line}`),
            `Run with A11Y_UPDATE_BASELINE=1 to record intentionally during burn-down.`,
          ].join("\n")
        : [
            `Accessibility violation(s) on "${pageId}" (zero-violation gate):`,
            ...unexpected.map((line) => `  - ${line}`),
          ].join("\n")
    );
  }
}
