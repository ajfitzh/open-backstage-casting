#!/usr/bin/env node

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createWriteStream, existsSync, readFileSync } from "node:fs";
import {
  copyFile,
  mkdir,
  readlink,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";
import pg from "pg";
import {
  allocateLocalSmokePorts,
  assertLocalEnvironmentSafety,
  assertLoopbackDatabaseUrl,
  createLocalSmokePlan,
  createRunId,
  evaluateChromiumInstallation,
  formatLocalSmokeSummary,
  isNextDevCommandForPort,
  isSafeLocalContainerName,
  LocalCleanupRegistry,
  parseLocalSmokeArguments,
  sanitizeSecrets,
  type LocalSmokeCommandOptions,
  type LocalSmokePlan,
} from "./playwright-shards-lib.ts";

const DEFAULT_PG_IMAGE = "postgres:16-alpine";
const activeChildren = new Set<ChildProcess>();
let interruptedSignal: NodeJS.Signals | null = null;
let stoppingChildren: Promise<void> | null = null;

function usage(): string {
  return [
    "Usage:",
    "  npm run test:e2e:local -- [options]",
    "",
    "Description:",
    "  Provisions an isolated disposable PostgreSQL 16 container bound to",
    "  127.0.0.1 on a random port, applies Drizzle migrations, seeds the",
    "  deterministic QA tenant, runs the bounded local Playwright smoke +",
    "  cross-tenant RBAC suite on a random Next.js port, preserves failure",
    "  evidence under /tmp, and cleans up all disposable resources.",
    "",
    "Options:",
    "  --workers N                      Playwright worker count (1..16); default 1",
    "  --project NAME                   Playwright project; default smoke",
    "  --runtime podman|docker          Container runtime override",
    "  --keep-artifacts-on-success      Keep /tmp evidence directory on pass",
    "  --dry-run                        Print resource plan without side effects",
    "  --list                           List selected Playwright tests only",
    "  --help, -h                       Show this help",
    "",
    "Environment:",
    "  PLAYWRIGHT_PG_RUNTIME            podman or docker; default podman",
    "  PLAYWRIGHT_PG_IMAGE              PostgreSQL 16 image; default postgres:16-alpine",
    "",
    "Prerequisites:",
    "  1. Local container runtime (podman or docker) able to run postgres:16-alpine.",
    "  2. Playwright Chromium revision installed:",
    "       ./node_modules/.bin/playwright install chromium",
  ].join("\n");
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function resolveConfiguredRuntime(
  explicitRuntime: "podman" | "docker" | null
): "podman" | "docker" {
  const configured =
    explicitRuntime ||
    process.env.PLAYWRIGHT_PG_RUNTIME?.trim().toLowerCase() ||
    "podman";

  if (configured !== "podman" && configured !== "docker") {
    throw new Error(
      "PLAYWRIGHT_PG_RUNTIME must be podman or docker."
    );
  }

  return configured;
}

function verifyRuntimeAvailable(
  preferred: "podman" | "docker",
  explicitOverride: boolean
): "podman" | "docker" {
  const candidates: Array<"podman" | "docker"> = explicitOverride
    ? [preferred]
    : preferred === "podman"
      ? ["podman", "docker"]
      : ["docker", "podman"];

  for (const candidate of candidates) {
    const check = spawnSync(candidate, ["--version"], {
      encoding: "utf8",
      timeout: 5_000,
    });
    if (check.status === 0) {
      return candidate;
    }
  }

  throw new Error(
    `Container runtime (${candidates.join(" or ")}) is not installed or not on PATH. ` +
      "Install podman or docker, or run with --dry-run / --list."
  );
}

function resolveRequiredChromiumRevision(): {
  revision: string;
  browserVersion: string;
} {
  const browsersJsonPath = path.resolve(
    process.cwd(),
    "node_modules",
    "playwright-core",
    "browsers.json"
  );

  if (!existsSync(browsersJsonPath)) {
    return { revision: "unknown", browserVersion: "unknown" };
  }

  try {
    const parsed = JSON.parse(
      readFileSync(browsersJsonPath, "utf8")
    ) as {
      browsers?: Array<{
        name?: string;
        revision?: string;
        browserVersion?: string;
      }>;
    };
    const entry = parsed.browsers?.find(
      (browser) => browser.name === "chromium"
    );
    return {
      revision: entry?.revision || "unknown",
      browserVersion: entry?.browserVersion || "unknown",
    };
  } catch {
    return { revision: "unknown", browserVersion: "unknown" };
  }
}

function verifyChromiumBrowserInstalled(): string {
  const { revision, browserVersion } =
    resolveRequiredChromiumRevision();
  let executablePath = "";

  try {
    executablePath = chromium.executablePath();
  } catch (error) {
    throw new Error(
      `Unable to resolve Playwright Chromium executable (revision ${revision}, version ${browserVersion}): ${errorMessage(error)}. ` +
        "Install it manually with: ./node_modules/.bin/playwright install chromium"
    );
  }

  const result = evaluateChromiumInstallation({
    executablePath,
    exists: Boolean(executablePath && existsSync(executablePath)),
    revision,
    browserVersion,
  });

  if (!result.installed) {
    throw new Error(result.message);
  }

  return result.executablePath;
}

async function waitForChild(child: ChildProcess): Promise<number> {
  return new Promise((resolve, reject) => {
    let settled = false;

    const finish = (callback: () => void) => {
      if (settled) return;
      settled = true;
      activeChildren.delete(child);
      callback();
    };

    child.once("error", (error) => finish(() => reject(error)));
    child.once("close", (code, signal) =>
      finish(() => {
        if (code !== null) resolve(code);
        else if (signal === "SIGINT") resolve(130);
        else if (signal === "SIGTERM") resolve(143);
        else if (signal) resolve(128);
        else resolve(1);
      })
    );
  });
}

function terminateChild(
  child: ChildProcess,
  signal: NodeJS.Signals
): void {
  if (!child.pid || child.exitCode !== null) return;

  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // Child already exited.
    }
  }
}

async function stopActiveChildren(): Promise<void> {
  if (stoppingChildren) return stoppingChildren;

  stoppingChildren = (async () => {
    for (const child of activeChildren) {
      terminateChild(child, "SIGTERM");
    }

    if (activeChildren.size > 0) {
      await delay(2_500);
    }

    for (const child of activeChildren) {
      terminateChild(child, "SIGKILL");
    }
  })();

  return stoppingChildren;
}

function currentProcessGroupId(): number | null {
  const result = spawnSync(
    "ps",
    ["-o", "pgid=", "-p", String(process.pid)],
    { encoding: "utf8" }
  );

  if (result.status !== 0) return null;

  const value = Number.parseInt(result.stdout.trim(), 10);
  return Number.isSafeInteger(value) && value > 1 ? value : null;
}

interface EscapedServerProcess {
  pid: number;
  processGroupId: number;
  port: number;
}

async function findNextServerProcessesForPort(
  port: number
): Promise<EscapedServerProcess[]> {
  const result = spawnSync("ps", ["-eo", "pid=,pgid=,args="], {
    encoding: "utf8",
    timeout: 10_000,
  });

  if (result.status !== 0) {
    return [];
  }

  const repositoryRoot = path.resolve(process.cwd());
  const ownProcessGroup = currentProcessGroupId();
  const matches: EscapedServerProcess[] = [];

  for (const line of result.stdout.split("\n")) {
    const match = /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);
    if (!match) continue;

    const pid = Number.parseInt(match[1], 10);
    const processGroupId = Number.parseInt(match[2], 10);
    const command = match[3];

    if (
      !Number.isSafeInteger(pid) ||
      !Number.isSafeInteger(processGroupId) ||
      pid < 2 ||
      processGroupId < 2 ||
      processGroupId === ownProcessGroup
    ) {
      continue;
    }

    if (!isNextDevCommandForPort(command, port)) {
      continue;
    }

    let processCwd: string;
    try {
      processCwd = await readlink(`/proc/${pid}/cwd`);
    } catch {
      continue;
    }

    if (path.resolve(processCwd) !== repositoryRoot) {
      continue;
    }

    matches.push({ pid, processGroupId, port });
  }

  return matches;
}

async function stopEscapedNextServersForPort(
  port: number
): Promise<EscapedServerProcess[]> {
  const initial = await findNextServerProcessesForPort(port);
  const processGroups = new Set(
    initial.map((candidate) => candidate.processGroupId)
  );

  for (const pgid of processGroups) {
    try {
      process.kill(-pgid, "SIGTERM");
    } catch {
      // Already exited.
    }
  }

  if (processGroups.size > 0) {
    await delay(1_500);
  }

  let remaining = await findNextServerProcessesForPort(port);
  const remainingGroups = new Set(
    remaining.map((candidate) => candidate.processGroupId)
  );

  for (const pgid of remainingGroups) {
    try {
      process.kill(-pgid, "SIGKILL");
    } catch {
      // Already exited.
    }
  }

  if (remainingGroups.size > 0) {
    await delay(300);
  }

  remaining = await findNextServerProcessesForPort(port);
  return remaining;
}

function installSignalHandlers(): void {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      if (!interruptedSignal) {
        interruptedSignal = signal;
        console.error(
          `Received ${signal}; terminating child processes and cleaning up local smoke resources.`
        );
      }
      void stopActiveChildren();
    });
  }
}

async function runLoggedChild(
  command: string,
  args: readonly string[],
  logFile: string,
  environment: NodeJS.ProcessEnv,
  secrets: readonly string[]
): Promise<number> {
  await mkdir(path.dirname(logFile), { recursive: true });

  const stream = createWriteStream(logFile, {
    flags: "a",
    encoding: "utf8",
  });

  stream.write(
    sanitizeSecrets(
      `\n$ ${command} ${args.join(" ")}\nstarted=${new Date().toISOString()}\n`,
      secrets
    )
  );

  const child = spawn(command, args, {
    cwd: process.cwd(),
    env: environment,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  activeChildren.add(child);

  const writeSanitized = (chunk: Buffer | string) => {
    const text =
      typeof chunk === "string" ? chunk : chunk.toString("utf8");
    stream.write(sanitizeSecrets(text, secrets));
  };

  child.stdout?.on("data", writeSanitized);
  child.stderr?.on("data", writeSanitized);

  let exitCode: number;
  try {
    exitCode = await waitForChild(child);
  } finally {
    await new Promise<void>((resolve) => {
      stream.end(
        `finished=${new Date().toISOString()} exit_code=${exitCode ?? "unknown"}\n`,
        () => resolve()
      );
    });
  }

  return exitCode;
}

function buildHermeticChildEnvironment(
  plan: LocalSmokePlan,
  connectionString?: string,
  authSecret?: string
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_ENV: "development",
    NEXT_TELEMETRY_DISABLED: "1",
    PLAYWRIGHT_ISOLATED: "1",
    PLAYWRIGHT_FULLY_PARALLEL: "0",
    PLAYWRIGHT_PORT: String(plan.appPort),
    PLAYWRIGHT_ORIGIN: plan.origin,
    PLAYWRIGHT_OUTPUT_DIR: plan.outputDir,
    PLAYWRIGHT_HTML_DIR: plan.htmlReportDir,
    PLAYWRIGHT_WORKERS: String(plan.workers),
    NEXT_DIST_DIR: plan.nextDistDir,
    NEXT_TSCONFIG_PATH: plan.tsconfigPath,
    DO_SPACES_BUCKET: "staged-playwright-local",
    DO_SPACES_ENDPOINT: "http://127.0.0.1:9",
    DO_SPACES_REGION: "us-east-1",
    DO_SPACES_KEY: "local-smoke-key",
    DO_SPACES_SECRET: "local-smoke-secret",
    RESEND_API_KEY: "",
    STRIPE_SECRET_KEY: "",
    STRIPE_WEBHOOK_SECRET: "",
    GEMINI_API_KEY: "",
    LIVEKIT_API_KEY: "",
    LIVEKIT_API_SECRET: "",
    LIVEKIT_URL: "",
    GOOGLE_CLIENT_ID: "local-smoke-google-client-id",
    GOOGLE_CLIENT_SECRET: "local-smoke-google-client-secret",
    APPLE_ID: "",
    PLAYWRIGHT_BASE_URL: "",
  };

  if (connectionString) {
    assertLoopbackDatabaseUrl(connectionString);
    env.DATABASE_URL = connectionString;
    env.DATABASE_URL_UNPOOLED = connectionString;
  }

  if (authSecret) {
    env.AUTH_SECRET = authSecret;
    env.NEXTAUTH_SECRET = authSecret;
  }

  return env;
}

async function runListMode(plan: LocalSmokePlan): Promise<number> {
  const env = buildHermeticChildEnvironment(plan);
  const child = spawn(
    path.join("node_modules", ".bin", "playwright"),
    [
      "test",
      `--project=${plan.project}`,
      ...plan.selectedTests,
      "--list",
    ],
    {
      cwd: process.cwd(),
      env,
      stdio: "inherit",
    }
  );

  activeChildren.add(child);
  return waitForChild(child);
}

async function startDisposablePostgresContainer(
  runtime: "podman" | "docker",
  plan: LocalSmokePlan,
  dbPassword: string
): Promise<void> {
  if (!isSafeLocalContainerName(plan.containerName, plan.runId)) {
    throw new Error(
      `Refusing to start container with unsafe name: ${plan.containerName}`
    );
  }

  const image =
    process.env.PLAYWRIGHT_PG_IMAGE?.trim() || DEFAULT_PG_IMAGE;

  const result = spawnSync(
    runtime,
    [
      "run",
      "--rm",
      "-d",
      "--name",
      plan.containerName,
      "-p",
      `127.0.0.1:${plan.dbPort}:5432`,
      "-e",
      "POSTGRES_USER=postgres",
      "-e",
      `POSTGRES_PASSWORD=${dbPassword}`,
      "-e",
      `POSTGRES_DB=${plan.databaseName}`,
      image,
    ],
    {
      encoding: "utf8",
      timeout: 60_000,
    }
  );

  if (result.status !== 0) {
    const stderr = sanitizeSecrets(result.stderr || "", [dbPassword]);
    throw new Error(
      `Failed to start disposable PostgreSQL 16 container (${plan.containerName}) via ${runtime}: ${stderr.trim() || `exit ${result.status}`}`
    );
  }
}

function stopDisposablePostgresContainer(
  runtime: "podman" | "docker",
  containerName: string,
  runId: string
): void {
  if (!isSafeLocalContainerName(containerName, runId)) {
    throw new Error(
      `Refusing to remove container with unsafe name: ${containerName}`
    );
  }

  spawnSync(runtime, ["rm", "-f", containerName], {
    encoding: "utf8",
    timeout: 20_000,
  });
}

async function waitForPostgresReady(
  connectionString: string,
  timeoutMs = 30_000
): Promise<void> {
  assertLoopbackDatabaseUrl(connectionString);
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;

  while (Date.now() < deadline) {
    if (interruptedSignal) {
      throw new Error(`Interrupted by ${interruptedSignal}.`);
    }

    const client = new pg.Client({
      connectionString,
      connectionTimeoutMillis: 2_000,
      statement_timeout: 2_000,
    });

    try {
      await client.connect();
      await client.query("SELECT 1");
      await client.end();
      return;
    } catch (error) {
      lastError = error;
      await client.end().catch(() => {});
      await delay(400);
    }
  }

  throw new Error(
    `Timed out waiting for disposable PostgreSQL to accept connections: ${errorMessage(lastError)}`
  );
}

async function main(): Promise<void> {
  installSignalHandlers();

  let options: LocalSmokeCommandOptions;
  try {
    options = parseLocalSmokeArguments(process.argv.slice(2));
  } catch (error) {
    console.error(errorMessage(error));
    console.error("");
    console.error(usage());
    process.exitCode = 2;
    return;
  }

  if (options.help) {
    console.log(usage());
    return;
  }

  assertLocalEnvironmentSafety(process.env);

  const runId = createRunId();
  const ports = await allocateLocalSmokePorts();
  const plan = createLocalSmokePlan(options, runId, ports, "/tmp");
  const preferredRuntime = resolveConfiguredRuntime(options.runtime);

  if (options.dryRun) {
    console.log(
      JSON.stringify(
        {
          mode: "dry-run",
          runId: plan.runId,
          project: plan.project,
          workers: plan.workers,
          selectedTests: plan.selectedTests,
          containerRuntime: preferredRuntime,
          containerName: plan.containerName,
          databaseName: plan.databaseName,
          databaseBindHost: "127.0.0.1",
          dbPort: plan.dbPort,
          appPort: plan.appPort,
          origin: plan.origin,
          nextDistDir: plan.nextDistDir,
          tsconfigPath: plan.tsconfigPath,
          runDirectory: plan.runDirectory,
          outputDir: plan.outputDir,
          htmlReportDir: plan.htmlReportDir,
          actionsPerformed: "none",
        },
        null,
        2
      )
    );
    return;
  }

  if (options.list) {
    process.exitCode = await runListMode(plan);
    return;
  }

  const startedAt = Date.now();
  const cleanup = new LocalCleanupRegistry();
  const ephemeralDbPassword = randomBytes(24).toString("hex");
  const ephemeralAuthSecret = randomBytes(32).toString("hex");
  const connectionString = `postgresql://postgres:${ephemeralDbPassword}@127.0.0.1:${plan.dbPort}/${plan.databaseName}`;
  const secretsToRedact = [
    ephemeralDbPassword,
    ephemeralAuthSecret,
    connectionString,
    process.env.DATABASE_URL,
    process.env.DATABASE_URL_UNPOOLED,
    process.env.AUTH_SECRET,
    process.env.NEXTAUTH_SECRET,
  ];

  assertLoopbackDatabaseUrl(connectionString);

  let resolvedRuntime: "podman" | "docker" = preferredRuntime;
  let firstExitCode = 0;
  let failureReason: string | null = null;

  await mkdir(plan.runDirectory, { recursive: true });
  await mkdir(plan.outputDir, { recursive: true });
  await mkdir(plan.htmlReportDir, { recursive: true });

  const rootTsconfig = path.resolve(process.cwd(), "tsconfig.json");
  const tempTsconfig = path.resolve(process.cwd(), plan.tsconfigPath);
  const nextDistAbsolute = path.resolve(
    process.cwd(),
    plan.nextDistDir
  );

  cleanup.register("temporary-tsconfig", async () => {
    if (
      path.dirname(tempTsconfig) === path.resolve(process.cwd()) &&
      path.basename(tempTsconfig) ===
        `.tsconfig-playwright-local-${plan.runId}.json`
    ) {
      await rm(tempTsconfig, { force: true });
    }
  });

  cleanup.register("temporary-next-dist", async () => {
    const expectedRoot = path.resolve(
      process.cwd(),
      ".next-playwright"
    );
    if (nextDistAbsolute.startsWith(`${expectedRoot}${path.sep}`)) {
      await rm(nextDistAbsolute, { recursive: true, force: true });
    }
  });

  cleanup.register("escaped-next-server", async () => {
    const remaining = await stopEscapedNextServersForPort(
      plan.appPort
    );
    if (remaining.length > 0) {
      throw new Error(
        `Remaining Next.js server processes on port ${plan.appPort}: ${remaining.map((p) => p.pid).join(",")}`
      );
    }
  });

  cleanup.register("active-children", async () => {
    await stopActiveChildren();
  });

  try {
    resolvedRuntime = verifyRuntimeAvailable(
      preferredRuntime,
      options.runtime !== null ||
        Boolean(process.env.PLAYWRIGHT_PG_RUNTIME?.trim())
    );
    verifyChromiumBrowserInstalled();

    await copyFile(rootTsconfig, tempTsconfig);
    await mkdir(nextDistAbsolute, { recursive: true });

    cleanup.register("postgres-container", () => {
      stopDisposablePostgresContainer(
        resolvedRuntime,
        plan.containerName,
        plan.runId
      );
    });

    await startDisposablePostgresContainer(
      resolvedRuntime,
      plan,
      ephemeralDbPassword
    );

    await waitForPostgresReady(connectionString);

    const childEnv = buildHermeticChildEnvironment(
      plan,
      connectionString,
      ephemeralAuthSecret
    );
    const nonVoidSecrets = secretsToRedact.filter(
      (item): item is string => Boolean(item)
    );

    const migrateExit = await runLoggedChild(
      path.join("node_modules", ".bin", "drizzle-kit"),
      ["migrate"],
      plan.migrateLogFile,
      childEnv,
      nonVoidSecrets
    );

    if (migrateExit !== 0) {
      firstExitCode = migrateExit;
      throw new Error(
        `Drizzle migration failed with exit code ${migrateExit}. See ${plan.migrateLogFile}`
      );
    }

    const seedExit = await runLoggedChild(
      path.join("node_modules", ".bin", "tsx"),
      ["scripts/seed-qa-tenant.ts"],
      plan.seedLogFile,
      childEnv,
      nonVoidSecrets
    );

    if (seedExit !== 0) {
      firstExitCode = seedExit;
      throw new Error(
        `QA tenant seed failed with exit code ${seedExit}. See ${plan.seedLogFile}`
      );
    }

    const playwrightExit = await runLoggedChild(
      path.join("node_modules", ".bin", "playwright"),
      [
        "test",
        `--project=${plan.project}`,
        ...plan.selectedTests,
        `--workers=${plan.workers}`,
      ],
      plan.playwrightLogFile,
      childEnv,
      nonVoidSecrets
    );

    if (playwrightExit !== 0) {
      firstExitCode = playwrightExit;
      throw new Error(
        `Playwright local smoke suite exited with code ${playwrightExit}. See ${plan.playwrightLogFile}`
      );
    }
  } catch (error) {
    failureReason = sanitizeSecrets(
      errorMessage(error),
      secretsToRedact
    );
    if (firstExitCode === 0) {
      firstExitCode = 1;
    }
  } finally {
    const cleanupOutcome = await cleanup.runAll();

    if (interruptedSignal === "SIGINT") {
      firstExitCode = 130;
    } else if (interruptedSignal === "SIGTERM") {
      firstExitCode = 143;
    } else if (!cleanupOutcome.ok && firstExitCode === 0) {
      firstExitCode = 1;
    }

    const passed =
      firstExitCode === 0 &&
      failureReason === null &&
      cleanupOutcome.ok &&
      interruptedSignal === null;

    const cleanupStatus = cleanupOutcome.ok
      ? `ok (${cleanupOutcome.completed.join(",")})`
      : `errors (${cleanupOutcome.errors
          .map((e) => `${e.name}:${e.error}`)
          .join("; ")})`;

    const retainedEvidencePaths: string[] = [];
    if (!passed || options.keepArtifactsOnSuccess) {
      retainedEvidencePaths.push(plan.runDirectory);
      if (existsSync(plan.playwrightLogFile)) {
        retainedEvidencePaths.push(plan.playwrightLogFile);
      }
      if (existsSync(plan.outputDir)) {
        retainedEvidencePaths.push(plan.outputDir);
      }
      if (existsSync(plan.htmlReportDir)) {
        retainedEvidencePaths.push(plan.htmlReportDir);
      }
    }

    const summary = formatLocalSmokeSummary({
      plan,
      runtime: resolvedRuntime,
      passed,
      exitCode: firstExitCode,
      durationMs: Date.now() - startedAt,
      cleanupResult: cleanupStatus,
      retainedEvidencePaths,
      errorMessage: failureReason,
      secrets: secretsToRedact,
    });

    if (!passed || options.keepArtifactsOnSuccess) {
      await writeFile(plan.summaryFile, summary, "utf8").catch(
        () => {}
      );
    } else {
      await rm(plan.runDirectory, {
        recursive: true,
        force: true,
      }).catch(() => {});
    }

    console.log(summary.trimEnd());
    process.exitCode = firstExitCode;
  }
}

main().catch((error) => {
  console.error(errorMessage(error));
  process.exitCode = 1;
});
