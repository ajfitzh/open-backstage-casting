import assert from "node:assert/strict";

export interface TimingMeasurement<T> {
  result: T;
  elapsedMs: number;
}

/**
 * Measures synchronous execution time in milliseconds using `performance.now()`.
 */
export function measureMs<T>(fn: () => T): TimingMeasurement<T> {
  const start = performance.now();
  const result = fn();
  const elapsedMs = performance.now() - start;
  return { result, elapsedMs };
}

/**
 * Measures a synchronous operation, logs its elapsed time, and asserts that it
 * stays within a soft latency budget (with a generous CI multiplier) so slow
 * regressions are flagged early without flaky failures.
 */
export function assertSoftLatencyBudget<T>(
  label: string,
  budgetMs: number,
  fn: () => T
): TimingMeasurement<T> {
  const measurement = measureMs(fn);
  const formatted = measurement.elapsedMs.toFixed(2);
  console.log(`[perf] ${label}: ${formatted}ms (budget: ${budgetMs}ms)`);

  assert.ok(
    measurement.elapsedMs <= budgetMs,
    `[perf] ${label} took ${formatted}ms, exceeding soft latency budget of ${budgetMs}ms`
  );

  return measurement;
}
