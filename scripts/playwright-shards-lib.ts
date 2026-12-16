import net from "node:net";
import path from "node:path";
import { randomBytes } from "node:crypto";

export interface ShardCommandOptions {
  shards: number;
  workers: number;
  basePort: number;
  project: string;
  keepDatabasesOnFailure: boolean;
  dryRun: boolean;
  list: boolean;
  allowOver16: boolean;
  help: boolean;
}

export interface ShardPlan {
  shard: number;
  totalShards: number;
  port: number;
  databaseName: string;
  origin: string;
  nextDistDir: string;
  tsconfigPath: string;
  outputDir: string;
  blobDir: string;
  logFile: string;
}

const DEFAULT_OPTIONS: ShardCommandOptions = {
  shards: 1,
  workers: 1,
  basePort: 3101,
  project: "smoke",
  keepDatabasesOnFailure: false,
  dryRun: false,
  list: false,
  allowOver16: false,
  help: false,
};

function parseInteger(
  value: string,
  optionName: string,
  minimum: number,
  maximum: number
): number {
  if (!/^[0-9]+$/.test(value)) {
    throw new Error(`${optionName} must be an integer.`);
  }

  const parsed = Number.parseInt(value, 10);
  if (
    !Number.isSafeInteger(parsed) ||
    parsed < minimum ||
    parsed > maximum
  ) {
    throw new Error(
      `${optionName} must be between ${minimum} and ${maximum}.`
    );
  }

  return parsed;
}

function optionValue(
  args: readonly string[],
  index: number,
  inlineValue: string | undefined,
  optionName: string
): { value: string; nextIndex: number } {
  if (inlineValue !== undefined) {
    if (!inlineValue) throw new Error(`${optionName} requires a value.`);
    return { value: inlineValue, nextIndex: index };
  }

  const value = args[index + 1];
  if (!value || value.startsWith("--")) {
    throw new Error(`${optionName} requires a value.`);
  }

  return { value, nextIndex: index + 1 };
}

export function resolveFullyParallel(
  isolated: boolean,
  configuredValue?: string
): boolean {
  const normalized =
    configuredValue?.trim().toLowerCase();

  if (!normalized) {
    return !isolated;
  }

  if (
    normalized === "1" ||
    normalized === "true" ||
    normalized === "yes"
  ) {
    return true;
  }

  if (
    normalized === "0" ||
    normalized === "false" ||
    normalized === "no"
  ) {
    return false;
  }

  throw new Error(
    "PLAYWRIGHT_FULLY_PARALLEL must be one of: " +
      "0, 1, false, true, no, yes."
  );
}

export function parseShardArguments(
  args: readonly string[]
): ShardCommandOptions {
  const options = { ...DEFAULT_OPTIONS };

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (!argument.startsWith("--")) {
      throw new Error(`Unexpected positional argument: ${argument}`);
    }

    const equalsIndex = argument.indexOf("=");
    const name =
      equalsIndex === -1 ? argument : argument.slice(0, equalsIndex);
    const inlineValue =
      equalsIndex === -1 ? undefined : argument.slice(equalsIndex + 1);

    switch (name) {
      case "--shards": {
        const parsed = optionValue(
          args,
          index,
          inlineValue,
          "--shards"
        );
        options.shards = parseInteger(
          parsed.value,
          "--shards",
          1,
          256
        );
        index = parsed.nextIndex;
        break;
      }

      case "--workers": {
        const parsed = optionValue(
          args,
          index,
          inlineValue,
          "--workers"
        );
        options.workers = parseInteger(
          parsed.value,
          "--workers",
          1,
          256
        );
        index = parsed.nextIndex;
        break;
      }

      case "--base-port": {
        const parsed = optionValue(
          args,
          index,
          inlineValue,
          "--base-port"
        );
        options.basePort = parseInteger(
          parsed.value,
          "--base-port",
          1024,
          65_535
        );
        index = parsed.nextIndex;
        break;
      }

      case "--project": {
        const parsed = optionValue(
          args,
          index,
          inlineValue,
          "--project"
        );
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(parsed.value)) {
          throw new Error(
            "--project may contain only letters, numbers, underscores, and hyphens."
          );
        }
        options.project = parsed.value;
        index = parsed.nextIndex;
        break;
      }

      case "--keep-databases-on-failure":
        if (inlineValue !== undefined) {
          throw new Error(
            "--keep-databases-on-failure does not accept a value."
          );
        }
        options.keepDatabasesOnFailure = true;
        break;

      case "--dry-run":
        if (inlineValue !== undefined) {
          throw new Error("--dry-run does not accept a value.");
        }
        options.dryRun = true;
        break;

      case "--list":
        if (inlineValue !== undefined) {
          throw new Error("--list does not accept a value.");
        }
        options.list = true;
        break;

      case "--allow-over-16":
        if (inlineValue !== undefined) {
          throw new Error("--allow-over-16 does not accept a value.");
        }
        options.allowOver16 = true;
        break;

      case "--help":
      case "-h":
        options.help = true;
        break;

      default:
        throw new Error(`Unknown option: ${name}`);
    }
  }

  if (options.basePort + options.shards - 1 > 65_535) {
    throw new Error("The shard port range exceeds port 65535.");
  }

  const aggregateWorkers = options.shards * options.workers;
  if (!options.allowOver16 && aggregateWorkers > 16) {
    throw new Error(
      `Requested aggregate concurrency ${aggregateWorkers} exceeds the supported cap of 16. ` +
        "Pass --allow-over-16 to override explicitly."
    );
  }

  return options;
}

export const CI_PLAYWRIGHT_WORKERS = 2;
export const CI_WEB_SERVER_TIMEOUT_MS = 120_000;

export interface PlaywrightWebServerPlan {
  mode: "dev" | "production";
  command: string;
  timeout?: number;
}

/**
 * CI serves the production build (`next build` in the workflow, then
 * `next start`) so the first hit of a route does not compile on demand.
 * The hermetic local harness stays on `next dev` even if CI is set, because
 * its cleanup matches that command and it uses an isolated dist directory.
 */
export function resolvePlaywrightWebServer(input: {
  ci: boolean;
  isolated: boolean;
  port: number;
}): PlaywrightWebServerPlan {
  if (
    !Number.isSafeInteger(input.port) ||
    input.port < 1 ||
    input.port > 65_535
  ) {
    throw new Error(
      "Playwright web server port must be between 1 and 65535."
    );
  }

  const devCommand = `./node_modules/.bin/next dev --port ${input.port}`;
  if (!input.ci || input.isolated) {
    return { mode: "dev", command: devCommand };
  }

  return {
    mode: "production",
    command: `./node_modules/.bin/next start --port ${input.port}`,
    timeout: CI_WEB_SERVER_TIMEOUT_MS,
  };
}

export function isNextDevCommandForPort(
  command: string,
  port: number
): boolean {
  if (
    !Number.isSafeInteger(port) ||
    port < 1 ||
    port > 65_535
  ) {
    return false;
  }

  const normalized = command
    .replaceAll("\0", " ")
    .replace(/\s+/g, " ")
    .trim();

  const escapedPort = String(port).replace(
    /[.*+?^${}()|[\]\\]/g,
    "\\$&"
  );

  return new RegExp(
    `(?:^|[ /])next dev --port(?:=| )${escapedPort}(?: |$)`
  ).test(normalized);
}

export function validateRunId(runId: string): void {
  if (!/^[a-z0-9]+$/.test(runId)) {
    throw new Error(
      "Run ID must contain only lowercase ASCII letters and digits."
    );
  }
}

export function generatedDatabaseName(
  runId: string,
  shard: number
): string {
  validateRunId(runId);

  if (!Number.isSafeInteger(shard) || shard < 1 || shard > 256) {
    throw new Error("Shard number must be between 1 and 256.");
  }

  const name = `staged_pw_${runId}_${shard}`;
  if (name.length > 63) {
    throw new Error("Generated database name exceeds PostgreSQL's limit.");
  }

  if (!isSafeGeneratedDatabaseName(name, runId)) {
    throw new Error(`Unsafe generated database name: ${name}`);
  }

  return name;
}

export function isSafeGeneratedDatabaseName(
  name: string,
  expectedRunId?: string
): boolean {
  const match = /^staged_pw_([a-z0-9]+)_([1-9][0-9]*)$/.exec(name);
  if (!match) return false;
  if (name.length > 63) return false;
  if (expectedRunId && match[1] !== expectedRunId) return false;

  const shard = Number.parseInt(match[2], 10);
  return Number.isSafeInteger(shard) && shard >= 1 && shard <= 256;
}

export function createShardPlan(
  options: ShardCommandOptions,
  runId: string,
  runDirectory: string
): ShardPlan[] {
  validateRunId(runId);

  const plans: ShardPlan[] = [];

  for (let shard = 1; shard <= options.shards; shard += 1) {
    const shardDirectory = path.join(
      runDirectory,
      `shard-${shard}`
    );

    plans.push({
      shard,
      totalShards: options.shards,
      port: options.basePort + shard - 1,
      databaseName: generatedDatabaseName(runId, shard),
      origin: `http://localhost:${options.basePort + shard - 1}`,
      nextDistDir: path.posix.join(
        ".next-playwright",
        runId,
        `shard-${shard}`
      ),
      tsconfigPath:
        `.tsconfig-playwright-${runId}-shard-${shard}.json`,
      outputDir: path.join(shardDirectory, "test-results"),
      blobDir: path.join(shardDirectory, "blob-report"),
      logFile: path.join(shardDirectory, "shard.log"),
    });
  }

  return plans;
}

export const FORBIDDEN_FIXED_PORTS: ReadonlySet<number> = new Set([
  3000,
  3001,
  3101,
  5432,
  55432,
]);

export const LOCAL_SMOKE_TESTS: readonly string[] = [
  "tests/ui-smoke.spec.ts",
  "tests/ui-rbac-tenant-matrix.spec.ts",
];

export interface LocalSmokeCommandOptions {
  workers: number;
  project: string;
  runtime: "podman" | "docker" | null;
  dryRun: boolean;
  list: boolean;
  keepArtifactsOnSuccess: boolean;
  help: boolean;
}

export interface LocalSmokePlan {
  runId: string;
  project: string;
  workers: number;
  selectedTests: readonly string[];
  appPort: number;
  dbPort: number;
  origin: string;
  containerName: string;
  databaseName: string;
  nextDistDir: string;
  tsconfigPath: string;
  runDirectory: string;
  outputDir: string;
  htmlReportDir: string;
  migrateLogFile: string;
  seedLogFile: string;
  playwrightLogFile: string;
  summaryFile: string;
}

const DEFAULT_LOCAL_OPTIONS: LocalSmokeCommandOptions = {
  workers: 1,
  project: "smoke",
  runtime: null,
  dryRun: false,
  list: false,
  keepArtifactsOnSuccess: false,
  help: false,
};

export function createRunId(
  now: Date = new Date(),
  pid: number = process.pid,
  randomSuffix: string = randomBytes(4).toString("hex")
): string {
  const timestamp = now
    .toISOString()
    .replace(/[-:.]/g, "")
    .replace("T", "t")
    .replace("Z", "z")
    .toLowerCase();
  const suffix = randomSuffix.toLowerCase();
  const runId = `${timestamp}${pid}${suffix}`;
  validateRunId(runId);
  return runId;
}

export function parseLocalSmokeArguments(
  args: readonly string[]
): LocalSmokeCommandOptions {
  const options: LocalSmokeCommandOptions = {
    ...DEFAULT_LOCAL_OPTIONS,
  };

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (!argument.startsWith("--") && argument !== "-h") {
      throw new Error(`Unexpected positional argument: ${argument}`);
    }

    const equalsIndex = argument.indexOf("=");
    const name =
      equalsIndex === -1 ? argument : argument.slice(0, equalsIndex);
    const inlineValue =
      equalsIndex === -1 ? undefined : argument.slice(equalsIndex + 1);

    switch (name) {
      case "--workers": {
        const parsed = optionValue(
          args,
          index,
          inlineValue,
          "--workers"
        );
        options.workers = parseInteger(
          parsed.value,
          "--workers",
          1,
          16
        );
        index = parsed.nextIndex;
        break;
      }

      case "--project": {
        const parsed = optionValue(
          args,
          index,
          inlineValue,
          "--project"
        );
        if (!/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(parsed.value)) {
          throw new Error(
            "--project may contain only letters, numbers, underscores, and hyphens."
          );
        }
        if (parsed.value === "e2e-smoke") {
          throw new Error(
            "Local smoke mode refuses remote project e2e-smoke."
          );
        }
        options.project = parsed.value;
        index = parsed.nextIndex;
        break;
      }

      case "--runtime": {
        const parsed = optionValue(
          args,
          index,
          inlineValue,
          "--runtime"
        );
        const normalized = parsed.value.trim().toLowerCase();
        if (normalized !== "podman" && normalized !== "docker") {
          throw new Error("--runtime must be podman or docker.");
        }
        options.runtime = normalized;
        index = parsed.nextIndex;
        break;
      }

      case "--keep-artifacts-on-success":
        if (inlineValue !== undefined) {
          throw new Error(
            "--keep-artifacts-on-success does not accept a value."
          );
        }
        options.keepArtifactsOnSuccess = true;
        break;

      case "--dry-run":
        if (inlineValue !== undefined) {
          throw new Error("--dry-run does not accept a value.");
        }
        options.dryRun = true;
        break;

      case "--list":
        if (inlineValue !== undefined) {
          throw new Error("--list does not accept a value.");
        }
        options.list = true;
        break;

      case "--help":
      case "-h":
        options.help = true;
        break;

      default:
        throw new Error(`Unknown option: ${name}`);
    }
  }

  return options;
}

export function isAllowedRandomPort(
  port: number,
  excludedPorts: ReadonlySet<number> = FORBIDDEN_FIXED_PORTS
): boolean {
  if (
    !Number.isSafeInteger(port) ||
    port < 1024 ||
    port > 65_535
  ) {
    return false;
  }
  return !excludedPorts.has(port);
}

export async function allocateRandomLoopbackPort(
  excludedPorts: ReadonlySet<number> = FORBIDDEN_FIXED_PORTS,
  maxAttempts = 25
): Promise<number> {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const port = await new Promise<number>((resolve, reject) => {
      const server = net.createServer();
      server.unref();
      server.once("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        if (!address || typeof address === "string") {
          server.close(() =>
            reject(new Error("Failed to resolve bound port."))
          );
          return;
        }
        const assignedPort = address.port;
        server.close((closeErr) => {
          if (closeErr) reject(closeErr);
          else resolve(assignedPort);
        });
      });
    });

    if (isAllowedRandomPort(port, excludedPorts)) {
      return port;
    }
  }

  throw new Error(
    "Unable to allocate an available non-forbidden loopback port."
  );
}

export async function allocateLocalSmokePorts(
  additionalExcluded: readonly number[] = []
): Promise<{ appPort: number; dbPort: number }> {
  const excluded = new Set<number>([
    ...FORBIDDEN_FIXED_PORTS,
    ...additionalExcluded,
  ]);
  const dbPort = await allocateRandomLoopbackPort(excluded);
  excluded.add(dbPort);
  const appPort = await allocateRandomLoopbackPort(excluded);
  return { appPort, dbPort };
}

export function generatedLocalContainerName(runId: string): string {
  validateRunId(runId);
  const name = `staged-pw-local-pg-${runId}`;
  if (!isSafeLocalContainerName(name, runId)) {
    throw new Error(`Unsafe generated container name: ${name}`);
  }
  return name;
}

export function isSafeLocalContainerName(
  name: string,
  expectedRunId?: string
): boolean {
  const match = /^staged-pw-local-pg-([a-z0-9]+)$/.exec(name);
  if (!match) return false;
  if (name.length > 63) return false;
  if (expectedRunId && match[1] !== expectedRunId) return false;
  return true;
}

export function generatedLocalDatabaseName(runId: string): string {
  validateRunId(runId);
  const name = `staged_pw_local_${runId}`;
  if (name.length > 63) {
    throw new Error("Generated database name exceeds PostgreSQL's limit.");
  }
  if (!isSafeLocalDatabaseName(name, runId)) {
    throw new Error(`Unsafe generated local database name: ${name}`);
  }
  return name;
}

export function isSafeLocalDatabaseName(
  name: string,
  expectedRunId?: string
): boolean {
  const match = /^staged_pw_local_([a-z0-9]+)$/.exec(name);
  if (!match) return false;
  if (name.length > 63) return false;
  if (expectedRunId && match[1] !== expectedRunId) return false;
  return true;
}

export function assertLoopbackDatabaseUrl(
  connectionString: string
): URL {
  if (!connectionString || !connectionString.trim()) {
    throw new Error("DATABASE_URL is required.");
  }

  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL must be a valid URL.");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use postgres or postgresql.");
  }

  const hostname = url.hostname.toLowerCase();
  const loopbackHosts = new Set([
    "127.0.0.1",
    "localhost",
    "::1",
    "[::1]",
  ]);

  if (!hostname || !loopbackHosts.has(hostname)) {
    throw new Error(
      `Refusing non-loopback database target (${hostname || "empty"}). Hermetic local smoke requires 127.0.0.1 or localhost.`
    );
  }

  const dbName = decodeURIComponent(url.pathname.replace(/^\/+/, ""));
  if (!dbName || dbName === "staged_dev" || dbName === "neondb" || dbName === "production") {
    throw new Error(
      `Refusing protected or non-disposable database name: ${dbName || "empty"}.`
    );
  }

  return url;
}

export function assertLocalEnvironmentSafety(
  env: Readonly<Record<string, string | undefined>>
): void {
  const configuredBaseUrl = env.PLAYWRIGHT_BASE_URL?.trim();
  if (configuredBaseUrl) {
    let parsed: URL;
    try {
      parsed = new URL(configuredBaseUrl);
    } catch {
      throw new Error("PLAYWRIGHT_BASE_URL is invalid.");
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host !== "localhost" &&
      host !== "127.0.0.1" &&
      !host.endsWith(".localhost")
    ) {
      throw new Error(
        `Refusing remote PLAYWRIGHT_BASE_URL (${host}) in hermetic local mode.`
      );
    }
  }

  for (const key of [
    "PLAYWRIGHT_LOCAL_DATABASE_URL",
    "DATABASE_URL",
    "DATABASE_URL_UNPOOLED",
  ] as const) {
    const rawValue = env[key]?.trim();
    if (!rawValue) continue;

    let parsed: URL;
    try {
      parsed = new URL(rawValue);
    } catch {
      throw new Error(`${key} must be a valid URL.`);
    }

    const host = parsed.hostname.toLowerCase();
    const loopbackHosts = new Set([
      "127.0.0.1",
      "localhost",
      "::1",
      "[::1]",
    ]);

    if (!host || !loopbackHosts.has(host)) {
      throw new Error(
        `Refusing non-loopback ${key} target (${host || "empty"}) in hermetic local mode.`
      );
    }

    if (key === "PLAYWRIGHT_LOCAL_DATABASE_URL") {
      assertLoopbackDatabaseUrl(rawValue);
    }
  }
}

export function createLocalSmokePlan(
  options: LocalSmokeCommandOptions,
  runId: string,
  ports: { appPort: number; dbPort: number },
  tmpRoot = "/tmp"
): LocalSmokePlan {
  validateRunId(runId);

  if (!isAllowedRandomPort(ports.appPort)) {
    throw new Error(
      `App port ${ports.appPort} is not an allowed non-fixed port.`
    );
  }
  if (!isAllowedRandomPort(ports.dbPort)) {
    throw new Error(
      `Database port ${ports.dbPort} is not an allowed non-fixed port.`
    );
  }
  if (ports.appPort === ports.dbPort) {
    throw new Error("App port and database port must be distinct.");
  }

  const normalizedTmpRoot = path.resolve(tmpRoot);
  if (
    normalizedTmpRoot !== "/tmp" &&
    !normalizedTmpRoot.startsWith("/tmp/")
  ) {
    throw new Error(
      `Playwright local output root must reside under /tmp (received ${normalizedTmpRoot}).`
    );
  }

  const runDirectory = path.join(
    normalizedTmpRoot,
    `staged-playwright-local-${runId}`
  );

  return {
    runId,
    project: options.project,
    workers: options.workers,
    selectedTests: [...LOCAL_SMOKE_TESTS],
    appPort: ports.appPort,
    dbPort: ports.dbPort,
    origin: `http://localhost:${ports.appPort}`,
    containerName: generatedLocalContainerName(runId),
    databaseName: generatedLocalDatabaseName(runId),
    nextDistDir: path.posix.join(
      ".next-playwright",
      `local-${runId}`
    ),
    tsconfigPath: `.tsconfig-playwright-local-${runId}.json`,
    runDirectory,
    outputDir: path.join(runDirectory, "test-results"),
    htmlReportDir: path.join(runDirectory, "playwright-report"),
    migrateLogFile: path.join(runDirectory, "migrate.log"),
    seedLogFile: path.join(runDirectory, "seed-qa.log"),
    playwrightLogFile: path.join(runDirectory, "playwright.log"),
    summaryFile: path.join(runDirectory, "summary.txt"),
  };
}

export function sanitizeSecrets(
  text: string,
  secrets: readonly (string | undefined | null)[]
): string {
  let sanitized = text;
  for (const secret of secrets) {
    if (secret && secret.length > 0) {
      sanitized = sanitized.split(secret).join("[REDACTED]");
    }
  }
  sanitized = sanitized.replace(
    /postgres(?:ql)?:\/\/[^\s"']+/gi,
    "postgresql://[REDACTED]"
  );
  sanitized = sanitized.replace(
    /(session-token|__Secure-authjs\.session-token|authjs\.session-token)=[^;\s"']+/gi,
    "$1=[REDACTED]"
  );
  return sanitized;
}

export interface LocalCleanupItem {
  name: string;
  run: () => Promise<void> | void;
}

export class LocalCleanupRegistry {
  private readonly items: LocalCleanupItem[] = [];
  private executed = false;

  register(name: string, run: () => Promise<void> | void): void {
    this.items.push({ name, run });
  }

  registeredNames(): string[] {
    return this.items.map((item) => item.name);
  }

  async runAll(): Promise<{
    ok: boolean;
    completed: string[];
    errors: Array<{ name: string; error: string }>;
  }> {
    if (this.executed) {
      return {
        ok: true,
        completed: this.registeredNames(),
        errors: [],
      };
    }
    this.executed = true;

    const completed: string[] = [];
    const errors: Array<{ name: string; error: string }> = [];

    for (const item of [...this.items].reverse()) {
      try {
        await item.run();
        completed.push(item.name);
      } catch (error) {
        errors.push({
          name: item.name,
          error:
            error instanceof Error ? error.message : String(error),
        });
      }
    }

    return {
      ok: errors.length === 0,
      completed,
      errors,
    };
  }
}

export interface ChromiumCheckResult {
  installed: boolean;
  executablePath: string;
  revision: string;
  browserVersion: string;
  message: string;
}

export function evaluateChromiumInstallation(params: {
  executablePath: string;
  exists: boolean;
  revision: string;
  browserVersion: string;
}): ChromiumCheckResult {
  const { executablePath, exists, revision, browserVersion } =
    params;

  if (executablePath && exists) {
    return {
      installed: true,
      executablePath,
      revision,
      browserVersion,
      message: `Playwright Chromium revision ${revision} (${browserVersion}) found at ${executablePath}`,
    };
  }

  return {
    installed: false,
    executablePath,
    revision,
    browserVersion,
    message:
      `Playwright Chromium revision ${revision} (browser ${browserVersion}) is not installed at ${executablePath || "expected cache path"}. ` +
      "Automatic downloads and system Chrome fallbacks are disabled. " +
      "Run manually: ./node_modules/.bin/playwright install chromium",
  };
}

export interface LocalSmokeSummaryInput {
  plan: LocalSmokePlan;
  runtime: string;
  passed: boolean;
  exitCode: number;
  durationMs: number;
  cleanupResult: string;
  retainedEvidencePaths: readonly string[];
  errorMessage?: string | null;
  secrets?: readonly (string | undefined | null)[];
}

export function formatLocalSmokeSummary(
  input: LocalSmokeSummaryInput
): string {
  const rawLines = [
    "PLAYWRIGHT LOCAL HERMETIC SMOKE SUMMARY",
    `run_id=${input.plan.runId}`,
    `result=${input.passed ? "PASS" : "FAIL"}`,
    `exit_code=${input.exitCode}`,
    `project=${input.plan.project}`,
    `selected_tests=${input.plan.selectedTests.join(",")}`,
    `container_runtime=${input.runtime}`,
    `container_name=${input.plan.containerName}`,
    `database_name=${input.plan.databaseName}`,
    `app_port=${input.plan.appPort}`,
    `db_port=${input.plan.dbPort}`,
    `origin=${input.plan.origin}`,
    `duration_ms=${input.durationMs}`,
    `retained_evidence=${
      input.retainedEvidencePaths.length > 0
        ? input.retainedEvidencePaths.join(",")
        : "none"
    }`,
    `cleanup_result=${input.cleanupResult}`,
    ...(input.errorMessage
      ? [`error=${input.errorMessage}`]
      : []),
  ];

  return `${sanitizeSecrets(
    rawLines.join("\n"),
    input.secrets ?? []
  )}\n`;
}
