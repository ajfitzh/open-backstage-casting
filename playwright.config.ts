import { defineConfig, devices } from "@playwright/test";
import dotenv from "dotenv";
import path from "node:path";
import {
  E2E_ORIGIN,
  resolvePlaywrightOrigin,
  resolvePlaywrightPort,
} from "./tests/helpers/playwright-origin.ts";
import { resolveFullyParallel } from "./scripts/playwright-shards-lib.ts";

dotenv.config({
  path: path.resolve(__dirname, ".env.local"),
  quiet: true,
});

/**
 * Presigning is local cryptographic work and does not contact this endpoint.
 * Real environment values, when supplied, always take precedence.
 */
process.env.DO_SPACES_BUCKET ||= "staged-playwright";
process.env.DO_SPACES_ENDPOINT ||= "http://localhost:9";
process.env.DO_SPACES_REGION ||= "us-east-1";
process.env.DO_SPACES_KEY ||= "playwright-access-key";
process.env.DO_SPACES_SECRET ||= "playwright-secret-key";
process.env.NEXT_TELEMETRY_DISABLED ||= "1";

const port = resolvePlaywrightPort(process.env);
const origin = resolvePlaywrightOrigin(process.env);
const outputDir =
  process.env.PLAYWRIGHT_OUTPUT_DIR?.trim() || "test-results";
const blobDir = process.env.PLAYWRIGHT_BLOB_DIR?.trim();
const nextDistDir = process.env.NEXT_DIST_DIR?.trim() || ".next";
const isolated = process.env.PLAYWRIGHT_ISOLATED === "1";

const fullyParallel = resolveFullyParallel(
  isolated,
  process.env.PLAYWRIGHT_FULLY_PARALLEL
);
const configuredWorkers = process.env.PLAYWRIGHT_WORKERS?.trim();
const workers = configuredWorkers
  ? Number.parseInt(configuredWorkers, 10)
  : process.env.CI
    ? 1
    : undefined;

if (
  configuredWorkers &&
  (!/^[0-9]+$/.test(configuredWorkers) ||
    !Number.isSafeInteger(workers) ||
    (workers ?? 0) < 1)
) {
  throw new Error("PLAYWRIGHT_WORKERS must be a positive integer.");
}

const serverEnvironment = Object.fromEntries(
  Object.entries({
    ...process.env,
    PLAYWRIGHT_PORT: String(port),
    PLAYWRIGHT_ORIGIN: origin,
    NEXT_DIST_DIR: nextDistDir,
    NEXT_TSCONFIG_PATH:
      process.env.NEXT_TSCONFIG_PATH,
    DATABASE_URL: process.env.DATABASE_URL,
    DATABASE_URL_UNPOOLED:
      process.env.DATABASE_URL_UNPOOLED ||
      process.env.DATABASE_URL,
  }).filter((entry): entry is [string, string] => entry[1] !== undefined)
);

export default defineConfig({
  testDir: "./tests",
  testIgnore: "**/unit/**",
  fullyParallel,
  forbidOnly: Boolean(process.env.CI),
  retries: isolated ? 0 : process.env.CI ? 2 : 0,
  workers,
  outputDir,
  reporter: blobDir
    ? [["blob", { outputDir: blobDir }]]
    : [
        [
          "html",
          {
            outputFolder:
              process.env.PLAYWRIGHT_HTML_DIR?.trim() ||
              "playwright-report",
            open: "never",
          },
        ],
      ],
  use: {
    baseURL: E2E_ORIGIN,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "smoke",
      testMatch: /ui-.*\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.CI || isolated
          ? {}
          : { channel: "chrome" as const }),
        baseURL: origin,
      },
    },
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.CI || isolated
          ? {}
          : { channel: "chrome" as const }),
      },
    },
    {
      name: "chromium",
      testIgnore: ["**/unit/**", "**/ui-*.spec.ts"],
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.CI || isolated
          ? {}
          : { channel: "chrome" as const }),
      },
      dependencies: ["setup"],
    },
  ],
  webServer: {
    command: `./node_modules/.bin/next dev --port ${port}`,
    url: origin,
    env: serverEnvironment,
    reuseExistingServer: !isolated && !process.env.CI,
  },
});
