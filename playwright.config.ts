import { defineConfig, devices } from "@playwright/test";
import dotenv from "dotenv";
import path from "node:path";
import {
  E2E_ORIGIN,
  resolvePlaywrightOrigin,
  resolvePlaywrightPort,
} from "./tests/helpers/playwright-origin.ts";
import {
  CI_PLAYWRIGHT_WORKERS,
  resolveFullyParallel,
  resolvePlaywrightWebServer,
} from "./scripts/playwright-shards-lib.ts";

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
const webServerPlan = resolvePlaywrightWebServer({
  ci: Boolean(process.env.CI),
  isolated,
  port,
});
const configuredWorkers = process.env.PLAYWRIGHT_WORKERS?.trim();
const workers = configuredWorkers
  ? Number.parseInt(configuredWorkers, 10)
  : process.env.CI
    ? CI_PLAYWRIGHT_WORKERS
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

const smokeBaseUrl =
  process.env.PLAYWRIGHT_BASE_URL?.trim() || "https://qa.open-backstage.org";
const isRemoteSmokeRun =
  Boolean(process.env.PLAYWRIGHT_BASE_URL?.trim()) ||
  process.argv.some(
    (arg) =>
      arg.includes("e2e/smoke.spec.ts") ||
      arg.includes("e2e-smoke")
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
        ["list"],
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
    baseURL: isRemoteSmokeRun ? smokeBaseUrl : E2E_ORIGIN,
    trace: isolated ? "retain-on-failure" : "on-first-retry",
  },
  projects: [
    {
      name: "e2e-smoke",
      testMatch: /e2e\/smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: smokeBaseUrl,
        trace: "on-first-retry",
      },
    },
    {
      name: "e2e-smoke-firefox",
      testMatch: /e2e\/smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Firefox"],
        baseURL: smokeBaseUrl,
        trace: "on-first-retry",
      },
    },
    {
      name: "e2e-smoke-webkit",
      testMatch: /e2e\/smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Safari"],
        baseURL: smokeBaseUrl,
        trace: "on-first-retry",
      },
    },
    {
      name: "smoke",
      testMatch: /ui-.*\.spec\.ts/,
      testIgnore: /ui-phone-.*\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.CI || isolated
          ? {}
          : { channel: "chrome" as const }),
        baseURL: origin,
      },
    },
    {
      name: "phone",
      testMatch: /ui-phone-.*\.spec\.ts/,
      use: {
        ...devices["iPhone 13"],
        defaultBrowserType: "chromium",
        ...(process.env.CI || isolated
          ? {}
          : { channel: "chrome" as const }),
        baseURL: origin,
      },
    },
    {
      name: "smoke-chromium",
      testMatch: /ui-smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        baseURL: origin,
      },
    },
    {
      name: "smoke-firefox",
      testMatch: /ui-smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Firefox"],
        baseURL: origin,
      },
    },
    {
      name: "smoke-webkit",
      testMatch: /ui-smoke\.spec\.ts/,
      use: {
        ...devices["Desktop Safari"],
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
      name: "scenarios",
      testMatch: /e2e\/scenarios.*\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.CI || isolated
          ? {}
          : { channel: "chrome" as const }),
        baseURL: origin,
      },
    },
    {
      name: "chromium",
      testIgnore: [
        "**/unit/**",
        "**/ui-*.spec.ts",
        "**/e2e/smoke.spec.ts",
        "**/e2e/scenarios*.spec.ts",
      ],
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.CI || isolated
          ? {}
          : { channel: "chrome" as const }),
      },
      dependencies: ["setup"],
    },
  ],
  ...(isRemoteSmokeRun
    ? {}
    : {
        webServer: {
          command: webServerPlan.command,
          url: origin,
          ...(webServerPlan.timeout
            ? { timeout: webServerPlan.timeout }
            : {}),
          env: {
            ...serverEnvironment,
            ...(webServerPlan.mode === "production"
              ? { PLAYWRIGHT_HTTP_ORIGIN: "1" }
              : {}),
          },
          reuseExistingServer: !isolated && !process.env.CI,
        },
      }),
});
