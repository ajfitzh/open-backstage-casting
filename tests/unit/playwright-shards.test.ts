import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  CYTFRED_ORIGIN,
  originPattern,
  resolvePlaywrightOrigin,
  resolvePlaywrightPort,
  tenantOrigin,
} from "../helpers/playwright-origin.ts";
import {
  allocateLocalSmokePorts,
  assertLocalEnvironmentSafety,
  assertLoopbackDatabaseUrl,
  createLocalSmokePlan,
  createRunId,
  createShardPlan,
  evaluateChromiumInstallation,
  FORBIDDEN_FIXED_PORTS,
  formatLocalSmokeSummary,
  generatedDatabaseName,
  generatedLocalContainerName,
  generatedLocalDatabaseName,
  isAllowedRandomPort,
  CI_PLAYWRIGHT_WORKERS,
  CI_WEB_SERVER_TIMEOUT_MS,
  isNextDevCommandForPort,
  isSafeGeneratedDatabaseName,
  isSafeLocalContainerName,
  isSafeLocalDatabaseName,
  LOCAL_SMOKE_TESTS,
  LocalCleanupRegistry,
  parseLocalSmokeArguments,
  parseShardArguments,
  resolveFullyParallel,
  resolvePlaywrightWebServer,
  sanitizeSecrets,
} from "../../scripts/playwright-shards-lib.ts";

describe("Playwright origin construction", () => {
  it("preserves the current local port 3001 by default", () => {
    assert.equal(resolvePlaywrightPort({}), 3001);
    assert.equal(resolvePlaywrightOrigin({}), "http://localhost:3001");
  });

  it("constructs origins from PLAYWRIGHT_PORT", () => {
    const environment = { PLAYWRIGHT_PORT: "3107" };
    assert.equal(resolvePlaywrightPort(environment), 3107);
    assert.equal(
      resolvePlaywrightOrigin(environment),
      "http://localhost:3107"
    );
  });

  it("accepts a matching explicit origin and rejects mismatches", () => {
    const environment = {
      PLAYWRIGHT_PORT: "3110",
      PLAYWRIGHT_ORIGIN: "http://localhost:3110",
    };

    assert.equal(
      resolvePlaywrightOrigin(environment),
      "http://localhost:3110"
    );

    assert.throws(
      () =>
        resolvePlaywrightOrigin({
          PLAYWRIGHT_PORT: "3111",
          PLAYWRIGHT_ORIGIN: "http://localhost:3110",
        }),
      /does not match/
    );
  });

  it("preserves tenant subdomains on the configured port", () => {
    assert.equal(
      tenantOrigin("qa", "http://localhost:3120"),
      "http://qa.localhost:3120"
    );
    assert.equal(
      tenantOrigin("cytfred", "http://e2e.localhost:3121"),
      "http://cytfred.localhost:3121"
    );
  });

  it("builds dynamic URL patterns", () => {
    const pattern = originPattern(
      "http://qa.localhost:3130",
      "/login"
    );
    assert.match("http://qa.localhost:3130/login", pattern);
    assert.doesNotMatch("http://qa.localhost:3001/login", pattern);
    assert.equal(
      CYTFRED_ORIGIN,
      tenantOrigin("cytfred", resolvePlaywrightOrigin())
    );
  });
});

describe("isolated Playwright parallel mode", () => {
  it("keeps normal local mode fully parallel by default", () => {
    assert.equal(resolveFullyParallel(false), true);
  });

  it("uses file-level parallelism for isolated shards", () => {
    assert.equal(resolveFullyParallel(true), false);
    assert.equal(
      resolveFullyParallel(true, "0"),
      false
    );
  });

  it("supports explicit values and rejects invalid values", () => {
    assert.equal(
      resolveFullyParallel(true, "true"),
      true
    );
    assert.equal(
      resolveFullyParallel(false, "no"),
      false
    );
    assert.throws(
      () => resolveFullyParallel(true, "sometimes"),
      /must be one of/
    );
  });
});

describe("shard argument parsing", () => {
  it("parses the supported command interface", () => {
    const options = parseShardArguments([
      "--shards",
      "4",
      "--workers=4",
      "--base-port",
      "3201",
      "--project",
      "smoke",
      "--keep-databases-on-failure",
    ]);

    assert.equal(options.shards, 4);
    assert.equal(options.workers, 4);
    assert.equal(options.basePort, 3201);
    assert.equal(options.project, "smoke");
    assert.equal(options.keepDatabasesOnFailure, true);
  });

  it("rejects invalid values and unsafe implicit concurrency", () => {
    assert.throws(
      () => parseShardArguments(["--shards", "0"]),
      /between 1 and 256/
    );
    assert.throws(
      () =>
        parseShardArguments([
          "--shards",
          "5",
          "--workers",
          "4",
        ]),
      /exceeds the supported cap/
    );
    assert.doesNotThrow(() =>
      parseShardArguments([
        "--shards",
        "5",
        "--workers",
        "4",
        "--allow-over-16",
      ])
    );
    assert.throws(
      () => parseShardArguments(["--project", "../smoke"]),
      /may contain only/
    );
  });
});

describe("shard Next.js process matching", () => {
  it("matches only the requested Next.js dev port", () => {
    assert.equal(
      isNextDevCommandForPort(
        "/bin/sh -c ./node_modules/.bin/next dev --port 3141",
        3141
      ),
      true
    );

    assert.equal(
      isNextDevCommandForPort(
        "node ./node_modules/.bin/next dev --port=3142",
        3142
      ),
      true
    );

    assert.equal(
      isNextDevCommandForPort(
        "node ./node_modules/.bin/next dev --port 31410",
        3141
      ),
      false
    );

    assert.equal(
      isNextDevCommandForPort(
        "next start --port 3141",
        3141
      ),
      false
    );
  });
});

describe("Playwright web server selection", () => {
  it("uses next dev locally and for the hermetic harness", () => {
    const local = resolvePlaywrightWebServer({
      ci: false,
      isolated: false,
      port: 3001,
    });
    assert.equal(local.mode, "dev");
    assert.equal(
      local.command,
      "./node_modules/.bin/next dev --port 3001"
    );
    assert.equal(local.timeout, undefined);
    assert.equal(isNextDevCommandForPort(local.command, 3001), true);

    const harness = resolvePlaywrightWebServer({
      ci: true,
      isolated: true,
      port: 42111,
    });
    assert.equal(harness.mode, "dev");
    assert.equal(
      harness.command,
      "./node_modules/.bin/next dev --port 42111"
    );
    assert.equal(isNextDevCommandForPort(harness.command, 42111), true);
  });

  it("uses next start with a bounded boot timeout in CI", () => {
    const ci = resolvePlaywrightWebServer({
      ci: true,
      isolated: false,
      port: 3001,
    });
    assert.equal(ci.mode, "production");
    assert.equal(
      ci.command,
      "./node_modules/.bin/next start --port 3001"
    );
    assert.equal(ci.timeout, CI_WEB_SERVER_TIMEOUT_MS);
    assert.equal(CI_PLAYWRIGHT_WORKERS, 2);
    assert.equal(isNextDevCommandForPort(ci.command, 3001), false);
  });

  it("rejects an invalid web server port", () => {
    assert.throws(
      () =>
        resolvePlaywrightWebServer({
          ci: true,
          isolated: false,
          port: 0,
        }),
      /port must be between/
    );
  });
});

describe("database-name safety", () => {
  it("accepts only strict run-specific database names", () => {
    const name = generatedDatabaseName("run123abc", 4);
    assert.equal(name, "staged_pw_run123abc_4");
    assert.equal(
      isSafeGeneratedDatabaseName(name, "run123abc"),
      true
    );
    assert.equal(
      isSafeGeneratedDatabaseName(name, "differentrun"),
      false
    );
  });

  it("rejects source, malformed, and injection-like names", () => {
    for (const name of [
      "staged_dev",
      "staged_pw_run-id_1",
      "staged_pw_run123_0",
      "staged_pw_run123_1;drop_database",
      "STAGED_PW_RUN123_1",
      "staged_pw__1",
    ]) {
      assert.equal(isSafeGeneratedDatabaseName(name), false, name);
    }
  });
});

describe("shard resource uniqueness", () => {
  it("assigns unique ports, databases, dist dirs, and output dirs", () => {
    const options = parseShardArguments([
      "--shards",
      "4",
      "--workers",
      "4",
      "--base-port",
      "3301",
    ]);
    const plans = createShardPlan(
      options,
      "run123abc",
      "/tmp/staged-run"
    );

    assert.deepEqual(
      plans.map((plan) => plan.port),
      [3301, 3302, 3303, 3304]
    );

    for (const field of [
      "databaseName",
      "nextDistDir",
      "tsconfigPath",
      "outputDir",
      "blobDir",
      "logFile",
    ] as const) {
      assert.equal(
        new Set(plans.map((plan) => plan[field])).size,
        plans.length,
        `${field} must be unique`
      );
    }
  });
});

describe("hermetic local Playwright smoke harness", () => {
  it("rejects remote, non-loopback, and protected database URLs", () => {
    for (const remoteUrl of [
      "postgresql://user:pass@ep-cool-meadow-123456.us-east-2.aws.neon.tech/neondb?sslmode=require",
      "postgresql://postgres:secret@qa.open-backstage.org:5432/staged_pw_local_123",
      "postgresql://postgres:secret@192.168.1.25:5432/staged_pw_local_123",
      "postgresql://postgres:secret@10.0.0.10:5432/staged_pw_local_123",
      "https://127.0.0.1:5432/staged_pw_local_123",
      "postgresql://postgres:secret@127.0.0.1:5432/staged_dev",
      "postgresql://postgres:secret@127.0.0.1:5432/neondb",
      "postgresql://postgres:secret@127.0.0.1:5432/production",
    ]) {
      assert.throws(
        () => assertLoopbackDatabaseUrl(remoteUrl),
        /Refusing|must use postgres/,
        `Expected ${remoteUrl} to be rejected`
      );
    }

    const accepted = assertLoopbackDatabaseUrl(
      "postgresql://postgres:ephemeral@127.0.0.1:43210/staged_pw_local_run123abc"
    );
    assert.equal(accepted.hostname, "127.0.0.1");
    assert.equal(accepted.port, "43210");
  });

  it("refuses remote PLAYWRIGHT_BASE_URL or remote project in local mode", () => {
    assert.throws(
      () =>
        assertLocalEnvironmentSafety({
          PLAYWRIGHT_BASE_URL: "https://qa.open-backstage.org",
        }),
      /Refusing remote PLAYWRIGHT_BASE_URL/
    );

    assert.throws(
      () =>
        assertLocalEnvironmentSafety({
          PLAYWRIGHT_LOCAL_DATABASE_URL:
            "postgresql://user:pass@db.neon.tech/staged_pw_local_1",
        }),
      /Refusing non-loopback/
    );

    assert.throws(
      () =>
        assertLocalEnvironmentSafety({
          DATABASE_URL:
            "postgresql://user:pass@ep-cool-123.us-east-2.aws.neon.tech/neondb",
        }),
      /Refusing non-loopback DATABASE_URL target/
    );

    assert.throws(
      () =>
        assertLocalEnvironmentSafety({
          DATABASE_URL_UNPOOLED:
            "postgresql://user:pass@qa.open-backstage.org:5432/postgres",
        }),
      /Refusing non-loopback DATABASE_URL_UNPOOLED target/
    );

    assert.doesNotThrow(() =>
      assertLocalEnvironmentSafety({
        PLAYWRIGHT_BASE_URL: "http://localhost:41234",
        DATABASE_URL: "postgresql://postgres:local@127.0.0.1:5432/staged_dev",
      })
    );

    assert.throws(
      () => parseLocalSmokeArguments(["--project", "e2e-smoke"]),
      /refuses remote project e2e-smoke/
    );
  });

  it("generates unique run, container, and database names and rejects fixed names", () => {
    const runA = createRunId(
      new Date("2026-12-15T12:00:00.000Z"),
      1001,
      "a1b2c3d4"
    );
    const runB = createRunId(
      new Date("2026-12-15T12:00:00.000Z"),
      1001,
      "e5f60718"
    );
    assert.notEqual(runA, runB);

    const containerA = generatedLocalContainerName(runA);
    const containerB = generatedLocalContainerName(runB);
    assert.notEqual(containerA, containerB);
    assert.equal(isSafeLocalContainerName(containerA, runA), true);
    assert.equal(isSafeLocalContainerName(containerA, runB), false);
    assert.equal(isSafeLocalContainerName("staged-postgres"), false);

    const dbA = generatedLocalDatabaseName(runA);
    const dbB = generatedLocalDatabaseName(runB);
    assert.notEqual(dbA, dbB);
    assert.equal(isSafeLocalDatabaseName(dbA, runA), true);
    assert.equal(isSafeLocalDatabaseName(dbA, runB), false);
    assert.equal(isSafeLocalDatabaseName("staged_dev"), false);
  });

  it("allocates random ports excluding fixed ports 3000, 3001, 3101, 5432, and 55432", async () => {
    for (const fixedPort of [3000, 3001, 3101, 5432, 55432]) {
      assert.equal(FORBIDDEN_FIXED_PORTS.has(fixedPort), true);
      assert.equal(isAllowedRandomPort(fixedPort), false);
    }

    const { appPort, dbPort } = await allocateLocalSmokePorts();
    assert.notEqual(appPort, dbPort);
    assert.equal(isAllowedRandomPort(appPort), true);
    assert.equal(isAllowedRandomPort(dbPort), true);

    assert.throws(
      () =>
        createLocalSmokePlan(
          parseLocalSmokeArguments([]),
          "run123abc",
          { appPort: 3001, dbPort: 45000 }
        ),
      /not an allowed non-fixed port/
    );

    assert.throws(
      () =>
        createLocalSmokePlan(
          parseLocalSmokeArguments([]),
          "run123abc",
          { appPort: 45000, dbPort: 5432 }
        ),
      /not an allowed non-fixed port/
    );
  });

  it("builds a hermetic local plan under /tmp with no fixed production or QA URL", () => {
    const options = parseLocalSmokeArguments(["--workers", "2"]);
    const plan = createLocalSmokePlan(options, "run123abc", {
      appPort: 42111,
      dbPort: 42112,
    });

    assert.deepEqual(plan.selectedTests, LOCAL_SMOKE_TESTS);
    assert.equal(plan.origin, "http://localhost:42111");
    assert.equal(plan.origin.includes("open-backstage.org"), false);
    assert.match(plan.runDirectory, /^\/tmp\/staged-playwright-local-run123abc$/);
    assert.match(plan.outputDir, /^\/tmp\/staged-playwright-local-run123abc\/test-results$/);
    assert.equal(plan.nextDistDir, ".next-playwright/local-run123abc");
    assert.equal(plan.tsconfigPath, ".tsconfig-playwright-local-run123abc.json");
  });

  it("executes registered cleanup callbacks in reverse order and survives individual failures", async () => {
    const order: string[] = [];
    const registry = new LocalCleanupRegistry();

    registry.register("first-resource", () => {
      order.push("first-resource");
    });
    registry.register("failing-resource", () => {
      order.push("failing-resource");
      throw new Error("simulated cleanup error");
    });
    registry.register("last-resource", () => {
      order.push("last-resource");
    });

    const outcome = await registry.runAll();
    assert.deepEqual(order, [
      "last-resource",
      "failing-resource",
      "first-resource",
    ]);
    assert.equal(outcome.ok, false);
    assert.deepEqual(outcome.completed, [
      "last-resource",
      "first-resource",
    ]);
    assert.equal(outcome.errors.length, 1);
    assert.equal(outcome.errors[0]?.name, "failing-resource");
  });

  it("redacts secrets, passwords, connection strings, and session cookies from summary output", () => {
    const options = parseLocalSmokeArguments([]);
    const plan = createLocalSmokePlan(options, "runsecret99", {
      appPort: 44101,
      dbPort: 44102,
    });

    const secretPassword = "super-secret-db-password-999";
    const secretAuth = "ephemeral-auth-secret-token-888";
    const connUrl = `postgresql://postgres:${secretPassword}@127.0.0.1:44102/${plan.databaseName}`;

    const summary = formatLocalSmokeSummary({
      plan,
      runtime: "podman",
      passed: false,
      exitCode: 1,
      durationMs: 1234,
      cleanupResult: "ok (postgres-container,temporary-tsconfig)",
      retainedEvidencePaths: [plan.runDirectory],
      errorMessage: `Failed connecting to ${connUrl} with auth ${secretAuth} and cookie session-token=secretcookievalue123`,
      secrets: [secretPassword, secretAuth, connUrl],
    });

    assert.equal(summary.includes(secretPassword), false);
    assert.equal(summary.includes(secretAuth), false);
    assert.equal(summary.includes("secretcookievalue123"), false);
    assert.equal(summary.includes("127.0.0.1:44102/staged_pw_local"), false);
    assert.match(summary, /run_id=runsecret99/);
    assert.match(summary, /app_port=44101/);
    assert.match(summary, /db_port=44102/);
    assert.match(summary, /result=FAIL/);
  });

  it("dry-run performs no container, database, browser, or file mutations", () => {
    const result = spawnSync(
      process.execPath,
      ["scripts/run-playwright-local.ts", "--dry-run"],
      {
        cwd: process.cwd(),
        encoding: "utf8",
        env: {
          ...process.env,
          PLAYWRIGHT_BASE_URL: "",
        },
        timeout: 15_000,
      }
    );

    assert.equal(result.status, 0, result.stderr);
    const payload = JSON.parse(result.stdout) as {
      mode: string;
      runId: string;
      selectedTests: string[];
      databaseBindHost: string;
      appPort: number;
      dbPort: number;
      origin: string;
      runDirectory: string;
      actionsPerformed: string;
    };

    assert.equal(payload.mode, "dry-run");
    assert.equal(payload.actionsPerformed, "none");
    assert.equal(payload.databaseBindHost, "127.0.0.1");
    assert.deepEqual(payload.selectedTests, LOCAL_SMOKE_TESTS);
    assert.equal(isAllowedRandomPort(payload.appPort), true);
    assert.equal(isAllowedRandomPort(payload.dbPort), true);
    assert.notEqual(payload.appPort, payload.dbPort);
    assert.equal(payload.origin, `http://localhost:${payload.appPort}`);
  });

  it("preserves existing remote test:e2e:smoke script behavior", () => {
    const pkgRaw = readFileSync(
      path.resolve(process.cwd(), "package.json"),
      "utf8"
    );
    const pkg = JSON.parse(pkgRaw) as {
      scripts?: Record<string, string>;
    };

    assert.equal(
      pkg.scripts?.["test:e2e:smoke"],
      "playwright test tests/e2e/smoke.spec.ts"
    );
    assert.equal(
      pkg.scripts?.["test:e2e:local"],
      "node scripts/run-playwright-local.ts"
    );
  });

  it("checks Playwright Chromium installation and reports manual install command when missing", () => {
    const missing = evaluateChromiumInstallation({
      executablePath:
        "/home/opencode/.cache/ms-playwright/chromium-1217/chrome-linux64/chrome",
      exists: false,
      revision: "1217",
      browserVersion: "147.0.7727.15",
    });
    assert.equal(missing.installed, false);
    assert.match(
      missing.message,
      /Playwright Chromium revision 1217/
    );
    assert.match(
      missing.message,
      /\.\/node_modules\/\.bin\/playwright install chromium/
    );

    const present = evaluateChromiumInstallation({
      executablePath:
        "/home/opencode/.cache/ms-playwright/chromium-1217/chrome-linux64/chrome",
      exists: true,
      revision: "1217",
      browserVersion: "147.0.7727.15",
    });
    assert.equal(present.installed, true);
  });
});
