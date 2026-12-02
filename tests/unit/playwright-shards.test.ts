import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  CYTFRED_ORIGIN,
  originPattern,
  resolvePlaywrightOrigin,
  resolvePlaywrightPort,
  tenantOrigin,
} from "../helpers/playwright-origin.ts";
import {
  createShardPlan,
  generatedDatabaseName,
  isNextDevCommandForPort,
  isSafeGeneratedDatabaseName,
  parseShardArguments,
  resolveFullyParallel,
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
