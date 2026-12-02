#!/usr/bin/env node

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import {
  copyFile,
  mkdir,
  readFile,
  readlink,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import { createWriteStream, existsSync } from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import dotenv from "dotenv";
import pg from "pg";
import {
  createShardPlan,
  isNextDevCommandForPort,
  isSafeGeneratedDatabaseName,
  parseShardArguments,
  validateRunId,
  type ShardCommandOptions,
  type ShardPlan,
} from "./playwright-shards-lib.ts";

const SOURCE_DATABASE = "staged_dev";
const DEFAULT_LOG_ROOT =
  "/data/austin.fitzhugh@rdte.nswc.navy.mil/staged-run-logs";
const DEFAULT_PG_CONTAINER = "staged-postgres";

interface SourceMetadata {
  exists: boolean;
  databaseSizeBytes: string;
  otherSessions: number;
  schemaFingerprint: string;
  dataFingerprint: string;
  tableCount: number;
}

interface ShardResult {
  shard: number;
  exitCode: number;
  durationMilliseconds: number;
  logFile: string;
}

interface ReportCounts {
  passed: number | null;
  failed: number | null;
  flaky: number | null;
  skipped: number | null;
}

const activeChildren = new Set<ChildProcess>();
let interruptedSignal: NodeJS.Signals | null = null;
let stoppingChildren: Promise<void> | null = null;

function usage(): string {
  return [
    "Usage:",
    "  npm run test:e2e:sharded -- [options]",
    "",
    "Options:",
    "  --shards N                       Number of Playwright shards",
    "  --workers N                      Workers within each shard",
    "  --base-port PORT                 First shard port; default 3101",
    "  --project NAME                   Playwright project; default smoke",
    "  --keep-databases-on-failure      Retain generated DBs after failure",
    "  --dry-run                        Print the resource plan only",
    "  --list                           List tests without creating databases",
    "  --allow-over-16                  Override aggregate worker cap",
    "  --help                           Show this help",
    "",
    "Environment:",
    "  STAGED_LOG_ROOT                  Persistent log/report root",
    "  PLAYWRIGHT_PG_RUNTIME            podman or docker; default podman",
    "  PLAYWRIGHT_PG_CONTAINER          PostgreSQL container name",
  ].join("\n");
}

function createRunId(): string {
  const timestamp = new Date()
    .toISOString()
    .replace(/[-:.]/g, "")
    .replace("T", "t")
    .replace("Z", "z")
    .toLowerCase();
  const suffix = randomBytes(4).toString("hex");
  const runId = `${timestamp}${process.pid}${suffix}`;
  validateRunId(runId);
  return runId;
}

function databaseUrlFor(
  sourceConnectionString: string,
  databaseName: string
): string {
  const url = new URL(sourceConnectionString);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

function databaseNameFromUrl(connectionString: string): string {
  const url = new URL(connectionString);
  return decodeURIComponent(url.pathname.replace(/^\/+/, ""));
}

function requireLocalSourceUrl(connectionString: string): URL {
  const url = new URL(connectionString);
  const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("DATABASE_URL must use postgres or postgresql.");
  }

  if (url.hostname && !localHosts.has(url.hostname)) {
    throw new Error(
      "Sharded execution is restricted to a local PostgreSQL source."
    );
  }

  if (databaseNameFromUrl(connectionString) !== SOURCE_DATABASE) {
    throw new Error(
      `DATABASE_URL must point to the read-only source database ${SOURCE_DATABASE}.`
    );
  }

  return url;
}

function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}

function errorCode(error: unknown): string | undefined {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    return error.code;
  }
  return undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function sanitizeText(text: string, secrets: readonly string[]): string {
  let result = text;
  for (const secret of secrets) {
    if (secret) result = result.split(secret).join("[REDACTED]");
  }
  return result;
}

function gitCommit(): string {
  const result = spawnSync("git", ["rev-parse", "HEAD"], {
    cwd: process.cwd(),
    encoding: "utf8",
  });

  if (result.status !== 0) {
    throw new Error("Unable to resolve the current Git commit.");
  }

  return result.stdout.trim();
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
        else if (signal) resolve(128);
        else resolve(1);
      })
    );
  });
}

function terminateChild(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid || child.exitCode !== null) return;

  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      // Process already exited.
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
      await delay(3_000);
    }

    for (const child of activeChildren) {
      terminateChild(child, "SIGKILL");
    }
  })();

  return stoppingChildren;
}

interface ShardServerProcess {
  pid: number;
  processGroupId: number;
  port: number;
}

function currentProcessGroupId(): number | null {
  const result = spawnSync(
    "ps",
    ["-o", "pgid=", "-p", String(process.pid)],
    { encoding: "utf8" }
  );

  if (result.status !== 0) return null;

  const value = Number.parseInt(
    result.stdout.trim(),
    10
  );

  return Number.isSafeInteger(value) && value > 1
    ? value
    : null;
}

async function findShardServerProcesses(
  plans: readonly ShardPlan[]
): Promise<ShardServerProcess[]> {
  const result = spawnSync(
    "ps",
    ["-eo", "pid=,pgid=,args="],
    {
      encoding: "utf8",
      timeout: 10_000,
    }
  );

  if (result.status !== 0) {
    throw new Error(
      "Unable to inspect shard server processes."
    );
  }

  const repositoryRoot = path.resolve(process.cwd());
  const ownProcessGroup = currentProcessGroupId();
  const matches: ShardServerProcess[] = [];

  for (const line of result.stdout.split("\n")) {
    const match =
      /^\s*(\d+)\s+(\d+)\s+(.*)$/.exec(line);

    if (!match) continue;

    const pid = Number.parseInt(match[1], 10);
    const processGroupId =
      Number.parseInt(match[2], 10);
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

    const plan = plans.find((candidate) =>
      isNextDevCommandForPort(
        command,
        candidate.port
      )
    );

    if (!plan) continue;

    let processCwd: string;
    try {
      processCwd = await readlink(
        `/proc/${pid}/cwd`
      );
    } catch {
      continue;
    }

    if (path.resolve(processCwd) !== repositoryRoot) {
      continue;
    }

    matches.push({
      pid,
      processGroupId,
      port: plan.port,
    });
  }

  return matches;
}

async function stopEscapedShardServers(
  plans: readonly ShardPlan[]
): Promise<ShardServerProcess[]> {
  const initial = await findShardServerProcesses(
    plans
  );

  const processGroups = new Set(
    initial.map(
      (candidate) => candidate.processGroupId
    )
  );

  for (const processGroupId of processGroups) {
    try {
      process.kill(-processGroupId, "SIGTERM");
    } catch {
      // The process group may have exited between discovery and signal.
    }
  }

  if (processGroups.size > 0) {
    await delay(2_000);
  }

  let remaining = await findShardServerProcesses(
    plans
  );

  const remainingGroups = new Set(
    remaining.map(
      (candidate) => candidate.processGroupId
    )
  );

  for (const processGroupId of remainingGroups) {
    try {
      process.kill(-processGroupId, "SIGKILL");
    } catch {
      // The process group may already be gone.
    }
  }

  if (remainingGroups.size > 0) {
    await delay(500);
  }

  remaining = await findShardServerProcesses(
    plans
  );

  return remaining;
}

function installSignalHandlers(): void {
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.on(signal, () => {
      if (!interruptedSignal) {
        interruptedSignal = signal;
        console.error(
          `Received ${signal}; terminating shard processes and starting cleanup.`
        );
      }
      void stopActiveChildren();
    });
  }
}

async function runLoggedCommand(
  command: string,
  args: readonly string[],
  logFile: string,
  environment: NodeJS.ProcessEnv = process.env
): Promise<number> {
  await mkdir(path.dirname(logFile), { recursive: true });

  const stream = createWriteStream(logFile, {
    flags: "a",
    encoding: "utf8",
  });

  stream.write(
    `\n$ ${command} ${args.join(" ")}\nstarted=${new Date().toISOString()}\n`
  );

  const child = spawn(command, args, {
    cwd: process.cwd(),
    env: environment,
    detached: true,
    stdio: ["ignore", "pipe", "pipe"],
  });

  activeChildren.add(child);
  child.stdout?.pipe(stream, { end: false });
  child.stderr?.pipe(stream, { end: false });

  let exitCode: number;
  try {
    exitCode = await waitForChild(child);
  } finally {
    await new Promise<void>((resolve) => {
      stream.end(
        `finished=${new Date().toISOString()}\n`,
        () => resolve()
      );
    });
  }

  return exitCode;
}

async function databaseDataFingerprint(
  client: pg.Client
): Promise<string> {
  const tables = await client.query<{
    table_schema: string;
    table_name: string;
  }>(`
    SELECT table_schema, table_name
    FROM information_schema.tables
    WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
      AND table_type = 'BASE TABLE'
    ORDER BY table_schema, table_name
  `);

  const fingerprints: string[] = [];

  for (const table of tables.rows) {
    const qualifiedName =
      `${quoteIdentifier(table.table_schema)}.` +
      `${quoteIdentifier(table.table_name)}`;

    const result = await client.query<{ fingerprint: string }>(`
      SELECT md5(
        COALESCE(
          string_agg(
            md5(row_to_json(source_row)::text),
            ''
            ORDER BY md5(row_to_json(source_row)::text)
          ),
          ''
        )
      ) AS fingerprint
      FROM ${qualifiedName} AS source_row
    `);

    fingerprints.push(
      `${table.table_schema}.${table.table_name}:` +
        `${result.rows[0]?.fingerprint || "missing"}`
    );
  }

  return createHash("sha256")
    .update(fingerprints.join("\n"))
    .digest("hex");
}

async function sourceMetadata(
  adminClient: pg.Client,
  sourceConnectionString: string
): Promise<SourceMetadata> {
  const databaseResult = await adminClient.query<{
    exists: boolean;
    database_size_bytes: string | null;
    other_sessions: number;
  }>(
    `
      SELECT
        EXISTS (
          SELECT 1 FROM pg_database WHERE datname = $1
        ) AS exists,
        (
          SELECT pg_database_size(datname)::text
          FROM pg_database
          WHERE datname = $1
        ) AS database_size_bytes,
        (
          SELECT count(*)::integer
          FROM pg_stat_activity
          WHERE datname = $1
            AND pid <> pg_backend_pid()
        ) AS other_sessions
    `,
    [SOURCE_DATABASE]
  );

  const sourceClient = new pg.Client({
    connectionString: sourceConnectionString,
    application_name: "playwright-sharding-source-verification",
    statement_timeout: 15_000,
    query_timeout: 15_000,
    options: "-c default_transaction_read_only=on",
  });

  await sourceClient.connect();
  try {
    const schemaResult = await sourceClient.query<{
      schema_fingerprint: string;
      table_count: number;
    }>(`
      SELECT
        md5(
          COALESCE(
            string_agg(
              table_schema || '.' || table_name || '.' ||
              column_name || '.' || data_type || '.' ||
              is_nullable || '.' || ordinal_position::text,
              '|' ORDER BY
                table_schema,
                table_name,
                ordinal_position
            ),
            ''
          )
        ) AS schema_fingerprint,
        (
          SELECT count(*)::integer
          FROM information_schema.tables
          WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
        ) AS table_count
      FROM information_schema.columns
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
    `);

    const databaseRow = databaseResult.rows[0];
    const schemaRow = schemaResult.rows[0];
    const dataFingerprint =
      await databaseDataFingerprint(sourceClient);

    return {
      exists: databaseRow.exists,
      databaseSizeBytes: databaseRow.database_size_bytes || "missing",
      otherSessions: databaseRow.other_sessions,
      schemaFingerprint: schemaRow.schema_fingerprint,
      dataFingerprint,
      tableCount: schemaRow.table_count,
    };
  } finally {
    await sourceClient.end();
  }
}

async function verifyCreateDatabasePrivilege(
  adminClient: pg.Client
): Promise<void> {
  const result = await adminClient.query<{ allowed: boolean }>(`
    SELECT rolcreatedb OR rolsuper AS allowed
    FROM pg_roles
    WHERE rolname = current_user
  `);

  if (!result.rows[0]?.allowed) {
    throw new Error(
      "The configured local PostgreSQL role cannot create databases."
    );
  }
}

async function databaseExists(
  adminClient: pg.Client,
  databaseName: string
): Promise<boolean> {
  const result = await adminClient.query<{ exists: boolean }>(
    "SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1) AS exists",
    [databaseName]
  );
  return result.rows[0].exists;
}

function containerRuntime(): {
  runtime: string;
  container: string;
} {
  const runtime =
    process.env.PLAYWRIGHT_PG_RUNTIME?.trim() || "podman";
  const container =
    process.env.PLAYWRIGHT_PG_CONTAINER?.trim() ||
    DEFAULT_PG_CONTAINER;

  if (runtime !== "podman" && runtime !== "docker") {
    throw new Error(
      "PLAYWRIGHT_PG_RUNTIME must be podman or docker."
    );
  }

  return { runtime, container };
}

function verifyContainerMapping(sourceUrl: URL): {
  runtime: string;
  container: string;
} {
  const selected = containerRuntime();
  const sourcePort =
    sourceUrl.port ||
    (sourceUrl.protocol === "postgresql:" ? "5432" : "5432");

  const result = spawnSync(
    selected.runtime,
    ["port", selected.container, "5432/tcp"],
    {
      encoding: "utf8",
      timeout: 10_000,
    }
  );

  if (result.status !== 0) {
    throw new Error(
      `Unable to inspect PostgreSQL container ${selected.container}.`
    );
  }

  if (!result.stdout.includes(`:${sourcePort}`)) {
    throw new Error(
      `Container ${selected.container} is not mapped to source port ${sourcePort}.`
    );
  }

  return selected;
}

async function dumpRestoreViaContainer(
  sourceUrl: URL,
  targetDatabase: string,
  logFile: string
): Promise<void> {
  const { runtime, container } = verifyContainerMapping(sourceUrl);
  const databaseUser = decodeURIComponent(sourceUrl.username);

  if (!databaseUser) {
    throw new Error(
      "DATABASE_URL must include a PostgreSQL username for dump/restore fallback."
    );
  }

  await mkdir(path.dirname(logFile), { recursive: true });
  const stream = createWriteStream(logFile, {
    flags: "a",
    encoding: "utf8",
  });

  stream.write(
    `fallback=pg_dump_pg_restore\ncontainer=${container}\ntarget=${targetDatabase}\n`
  );

  const dump = spawn(
    runtime,
    [
      "exec",
      container,
      "pg_dump",
      "--username",
      databaseUser,
      "--dbname",
      SOURCE_DATABASE,
      "--format=custom",
      "--no-owner",
      "--no-privileges",
    ],
    {
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    }
  );

  const restore = spawn(
    runtime,
    [
      "exec",
      "-i",
      container,
      "pg_restore",
      "--username",
      databaseUser,
      "--dbname",
      targetDatabase,
      "--no-owner",
      "--no-privileges",
      "--exit-on-error",
      "--single-transaction",
    ],
    {
      detached: true,
      stdio: ["pipe", "pipe", "pipe"],
    }
  );

  activeChildren.add(dump);
  activeChildren.add(restore);

  dump.stdout?.pipe(restore.stdin!);
  dump.stderr?.pipe(stream, { end: false });
  restore.stdout?.pipe(stream, { end: false });
  restore.stderr?.pipe(stream, { end: false });

  let dumpExit = 1;
  let restoreExit = 1;

  try {
    [dumpExit, restoreExit] = await Promise.all([
      waitForChild(dump),
      waitForChild(restore),
    ]);
  } finally {
    await new Promise<void>((resolve) => {
      stream.end(
        `pg_dump_exit=${dumpExit}\npg_restore_exit=${restoreExit}\n`,
        () => resolve()
      );
    });
  }

  if (dumpExit !== 0 || restoreExit !== 0) {
    throw new Error(
      `pg_dump/pg_restore fallback failed: dump=${dumpExit}, restore=${restoreExit}`
    );
  }
}

async function cloneDatabase(
  adminClient: pg.Client,
  sourceUrl: URL,
  targetDatabase: string,
  runId: string,
  logFile: string
): Promise<"template" | "dump-restore"> {
  if (!isSafeGeneratedDatabaseName(targetDatabase, runId)) {
    throw new Error(
      `Refusing to create unsafe database name: ${targetDatabase}`
    );
  }

  if (await databaseExists(adminClient, targetDatabase)) {
    throw new Error(
      `Generated database already exists unexpectedly: ${targetDatabase}`
    );
  }

  try {
    await adminClient.query(
      `CREATE DATABASE ${quoteIdentifier(targetDatabase)} ` +
        `WITH TEMPLATE ${quoteIdentifier(SOURCE_DATABASE)}`
    );
    return "template";
  } catch (error) {
    if (errorCode(error) !== "55006") {
      throw error;
    }
  }

  await adminClient.query(
    `CREATE DATABASE ${quoteIdentifier(targetDatabase)} ` +
      "WITH TEMPLATE template0"
  );

  try {
    await dumpRestoreViaContainer(
      sourceUrl,
      targetDatabase,
      logFile
    );
  } catch (error) {
    await dropGeneratedDatabase(
      adminClient,
      targetDatabase,
      runId
    ).catch(() => {});
    throw error;
  }

  return "dump-restore";
}

async function dropGeneratedDatabase(
  adminClient: pg.Client,
  databaseName: string,
  runId: string
): Promise<void> {
  if (!isSafeGeneratedDatabaseName(databaseName, runId)) {
    throw new Error(
      `Refusing to drop unsafe database name: ${databaseName}`
    );
  }

  if (!(await databaseExists(adminClient, databaseName))) {
    return;
  }

  await adminClient.query(
    `
      SELECT pg_terminate_backend(pid)
      FROM pg_stat_activity
      WHERE datname = $1
        AND pid <> pg_backend_pid()
    `,
    [databaseName]
  );

  // Validate again immediately before the destructive statement.
  if (!isSafeGeneratedDatabaseName(databaseName, runId)) {
    throw new Error(
      `Database name failed final drop validation: ${databaseName}`
    );
  }

  await adminClient.query(
    `DROP DATABASE ${quoteIdentifier(databaseName)}`
  );
}

async function remainingGeneratedDatabases(
  adminClient: pg.Client,
  databaseNames: readonly string[]
): Promise<string[]> {
  if (databaseNames.length === 0) return [];

  const result = await adminClient.query<{ datname: string }>(
    `
      SELECT datname
      FROM pg_database
      WHERE datname = ANY($1::text[])
      ORDER BY datname
    `,
    [databaseNames]
  );

  return result.rows.map((row) => row.datname);
}

async function runShard(
  plan: ShardPlan,
  options: ShardCommandOptions,
  sourceConnectionString: string
): Promise<ShardResult> {
  const started = Date.now();

  await mkdir(path.dirname(plan.logFile), { recursive: true });
  await mkdir(plan.outputDir, { recursive: true });
  await mkdir(plan.blobDir, { recursive: true });
  await mkdir(plan.nextDistDir, { recursive: true });
  const rootTsconfig = path.resolve(
    process.cwd(),
    "tsconfig.json"
  );
  const absoluteShardTsconfig = path.resolve(
    process.cwd(),
    plan.tsconfigPath
  );
  const repositoryRoot = `${path.resolve(process.cwd())}${path.sep}`;

  if (
    !absoluteShardTsconfig.startsWith(repositoryRoot) ||
    path.dirname(absoluteShardTsconfig) !==
      path.resolve(process.cwd()) ||
    !/^\.tsconfig-playwright-[a-z0-9]+-shard-[1-9][0-9]*\.json$/.test(
      path.basename(absoluteShardTsconfig)
    )
  ) {
    throw new Error(
      `Unsafe temporary tsconfig path: ${plan.tsconfigPath}`
    );
  }

  await copyFile(rootTsconfig, absoluteShardTsconfig);

  const targetConnectionString = databaseUrlFor(
    sourceConnectionString,
    plan.databaseName
  );

  await writeFile(
    plan.logFile,
    [
      `run_shard=${plan.shard}/${plan.totalShards}`,
      `port=${plan.port}`,
      `database=${plan.databaseName}`,
      `origin=${plan.origin}`,
      `next_dist_dir=${plan.nextDistDir}`,
      `next_tsconfig=${plan.tsconfigPath}`,
      `output_dir=${plan.outputDir}`,
      `blob_dir=${plan.blobDir}`,
      `workers=${options.workers}`,
      "fully_parallel=false",
      "",
    ].join("\n"),
    "utf8"
  );

  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    PLAYWRIGHT_ISOLATED: "1",
    PLAYWRIGHT_FULLY_PARALLEL: "0",
    PLAYWRIGHT_PORT: String(plan.port),
    PLAYWRIGHT_ORIGIN: plan.origin,
    PLAYWRIGHT_OUTPUT_DIR: plan.outputDir,
    PLAYWRIGHT_BLOB_DIR: plan.blobDir,
    PLAYWRIGHT_WORKERS: String(options.workers),
    NEXT_DIST_DIR: plan.nextDistDir,
    NEXT_TSCONFIG_PATH: plan.tsconfigPath,
    DATABASE_URL: targetConnectionString,
    DATABASE_URL_UNPOOLED: targetConnectionString,
  };

  const exitCode = await runLoggedCommand(
    path.join("node_modules", ".bin", "playwright"),
    [
      "test",
      `--project=${options.project}`,
      `--shard=${plan.shard}/${plan.totalShards}`,
      `--workers=${options.workers}`,
    ],
    plan.logFile,
    environment
  );

  return {
    shard: plan.shard,
    exitCode,
    durationMilliseconds: Date.now() - started,
    logFile: plan.logFile,
  };
}

async function collectFiles(
  directory: string,
  suffix: string
): Promise<string[]> {
  if (!existsSync(directory)) return [];

  const entries = await readdir(directory, {
    withFileTypes: true,
  });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectFiles(fullPath, suffix)));
    } else if (entry.isFile() && entry.name.endsWith(suffix)) {
      files.push(fullPath);
    }
  }

  return files;
}

async function mergeBlobReports(
  plans: readonly ShardPlan[],
  runDirectory: string
): Promise<{
  exitCode: number;
  htmlDirectory: string;
  jsonFile: string;
  mergeLog: string;
  blobCount: number;
}> {
  const collectedDirectory = path.join(
    runDirectory,
    "all-blob-reports"
  );
  const htmlDirectory = path.join(
    runDirectory,
    "playwright-report"
  );
  const jsonFile = path.join(
    runDirectory,
    "merged-results.json"
  );
  const mergeLog = path.join(runDirectory, "merge-reports.log");

  await mkdir(collectedDirectory, { recursive: true });

  let blobCount = 0;
  for (const plan of plans) {
    const blobs = await collectFiles(plan.blobDir, ".zip");
    for (const blob of blobs) {
      blobCount += 1;
      const destination = path.join(
        collectedDirectory,
        `shard-${plan.shard}-${path.basename(blob)}`
      );
      await copyFile(blob, destination);
    }
  }

  if (blobCount === 0) {
    throw new Error("No blob report archives were produced.");
  }

  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    PLAYWRIGHT_MERGED_HTML_DIR: htmlDirectory,
    PLAYWRIGHT_MERGED_JSON_FILE: jsonFile,
  };

  const exitCode = await runLoggedCommand(
    path.join("node_modules", ".bin", "playwright"),
    [
      "merge-reports",
      "--config=playwright.merge.config.ts",
      collectedDirectory,
    ],
    mergeLog,
    environment
  );

  return {
    exitCode,
    htmlDirectory,
    jsonFile,
    mergeLog,
    blobCount,
  };
}

async function readReportCounts(
  jsonFile: string
): Promise<ReportCounts> {
  if (!existsSync(jsonFile)) {
    return {
      passed: null,
      failed: null,
      flaky: null,
      skipped: null,
    };
  }

  const report = JSON.parse(await readFile(jsonFile, "utf8")) as {
    stats?: {
      expected?: number;
      unexpected?: number;
      flaky?: number;
      skipped?: number;
    };
  };

  return {
    passed: report.stats?.expected ?? null,
    failed: report.stats?.unexpected ?? null,
    flaky: report.stats?.flaky ?? null,
    skipped: report.stats?.skipped ?? null,
  };
}

async function runList(
  options: ShardCommandOptions,
  plan: ShardPlan
): Promise<number> {
  const environment: NodeJS.ProcessEnv = {
    ...process.env,
    PLAYWRIGHT_ISOLATED: "1",
    PLAYWRIGHT_FULLY_PARALLEL: "0",
    PLAYWRIGHT_PORT: String(plan.port),
    PLAYWRIGHT_ORIGIN: plan.origin,
    PLAYWRIGHT_OUTPUT_DIR: plan.outputDir,
    PLAYWRIGHT_WORKERS: String(options.workers),
    NEXT_DIST_DIR: plan.nextDistDir,
    NEXT_TSCONFIG_PATH: plan.tsconfigPath,
  };

  const child = spawn(
    path.join("node_modules", ".bin", "playwright"),
    ["test", `--project=${options.project}`, "--list"],
    {
      cwd: process.cwd(),
      env: environment,
      stdio: "inherit",
    }
  );

  activeChildren.add(child);
  return waitForChild(child);
}

function formatCount(value: number | null): string {
  return value === null ? "unavailable" : String(value);
}

async function main(): Promise<void> {
  installSignalHandlers();

  let options: ShardCommandOptions;
  try {
    options = parseShardArguments(process.argv.slice(2));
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

  dotenv.config({
    path: path.resolve(process.cwd(), ".env.local"),
    quiet: true,
  });

  const sourceConnectionString = process.env.DATABASE_URL?.trim();
  if (!sourceConnectionString) {
    throw new Error("DATABASE_URL is required.");
  }

  const sourceUrl = requireLocalSourceUrl(sourceConnectionString);
  const runId = createRunId();
  const logRoot =
    process.env.STAGED_LOG_ROOT?.trim() || DEFAULT_LOG_ROOT;
  const runDirectory = path.join(
    logRoot,
    `playwright-shards-${runId}`
  );
  const plans = createShardPlan(
    options,
    runId,
    runDirectory
  );

  if (options.dryRun) {
    console.log(
      JSON.stringify(
        {
          runId,
          commit: gitCommit(),
          options,
          logRoot,
          runDirectory,
          shards: plans,
          databaseAction: "none",
        },
        null,
        2
      )
    );
    return;
  }

  if (options.list) {
    process.exitCode = await runList(options, plans[0]);
    return;
  }

  const aggregateStarted = Date.now();
  const commit = gitCommit();
  const adminConnectionString = databaseUrlFor(
    sourceConnectionString,
    "postgres"
  );
  const adminClient = new pg.Client({
    connectionString: adminConnectionString,
    application_name: `playwright-shards-${runId}`,
    statement_timeout: 30_000,
    query_timeout: 30_000,
  });

  const cloneMethods = new Map<string, string>();
  let sourceBefore: SourceMetadata | null = null;
  let sourceAfter: SourceMetadata | null = null;
  let shardResults: ShardResult[] = [];
  let mergeResult:
    | Awaited<ReturnType<typeof mergeBlobReports>>
    | null = null;
  let counts: ReportCounts = {
    passed: null,
    failed: null,
    flaky: null,
    skipped: null,
  };
  let infrastructureError: string | null = null;
  let cleanupVerification = "not-run";
  let serverProcessCleanup = "not-run";
  let retainedDatabases: string[] = [];
  let adminConnected = false;

  await mkdir(runDirectory, { recursive: true });

  await writeFile(
    path.join(runDirectory, "run-plan.json"),
    JSON.stringify(
      {
        runId,
        commit,
        options,
        plans,
        started: new Date(aggregateStarted).toISOString(),
      },
      null,
      2
    ) + "\n",
    "utf8"
  );

  try {
    await adminClient.connect();
    adminConnected = true;
    await verifyCreateDatabasePrivilege(adminClient);

    sourceBefore = await sourceMetadata(
      adminClient,
      sourceConnectionString
    );

    if (!sourceBefore.exists) {
      throw new Error(`${SOURCE_DATABASE} does not exist.`);
    }

    for (const plan of plans) {
      if (interruptedSignal) {
        throw new Error(`Interrupted by ${interruptedSignal}.`);
      }

      const cloneLog = path.join(
        runDirectory,
        `shard-${plan.shard}`,
        "database-clone.log"
      );

      const method = await cloneDatabase(
        adminClient,
        sourceUrl,
        plan.databaseName,
        runId,
        cloneLog
      );
      cloneMethods.set(plan.databaseName, method);
      console.log(
        `Created ${plan.databaseName} using ${method}.`
      );
    }

    if (interruptedSignal) {
      throw new Error(`Interrupted by ${interruptedSignal}.`);
    }

    shardResults = await Promise.all(
      plans.map((plan) =>
        runShard(plan, options, sourceConnectionString)
      )
    );

    if (interruptedSignal) {
      throw new Error(`Interrupted by ${interruptedSignal}.`);
    }

    mergeResult = await mergeBlobReports(
      plans,
      runDirectory
    );

    if (mergeResult.exitCode !== 0) {
      throw new Error(
        `Playwright merge-reports exited ${mergeResult.exitCode}.`
      );
    }

    counts = await readReportCounts(mergeResult.jsonFile);

    const reportedTests =
      (counts.passed ?? 0) +
      (counts.failed ?? 0) +
      (counts.flaky ?? 0) +
      (counts.skipped ?? 0);

    if (
      reportedTests === 0 &&
      shardResults.some((result) => result.exitCode !== 0)
    ) {
      throw new Error(
        "Playwright executed zero tests because one or more shards failed before test execution."
      );
    }
  } catch (error) {
    infrastructureError = sanitizeText(
      errorMessage(error),
      [
        sourceConnectionString,
        sourceUrl.password,
      ]
    );
  } finally {
    await stopActiveChildren();

    try {
      const remainingServers =
        await stopEscapedShardServers(plans);

      serverProcessCleanup =
        remainingServers.length === 0
          ? "all-shard-servers-stopped"
          : `cleanup-incomplete:${remainingServers
              .map(
                (candidate) =>
                  `${candidate.port}:${candidate.pid}`
              )
              .join(",")}`;

      if (remainingServers.length > 0) {
        infrastructureError ??=
          `Shard server cleanup incomplete: ${
            serverProcessCleanup
          }`;
      }
    } catch (error) {
      serverProcessCleanup = "cleanup-error";
      infrastructureError ??=
        `Shard server cleanup failed: ${
          errorMessage(error)
        }`;
    }

    const shardFailure =
      shardResults.some((result) => result.exitCode !== 0) ||
      infrastructureError !== null ||
      interruptedSignal !== null;

    const keepDatabases =
      options.keepDatabasesOnFailure && shardFailure;

    if (adminConnected) {
      if (keepDatabases) {
        retainedDatabases = await remainingGeneratedDatabases(
          adminClient,
          plans.map((plan) => plan.databaseName)
        );
        cleanupVerification =
          retainedDatabases.length > 0
            ? "databases-retained-by-request"
            : "no-generated-databases-remained";
      } else {
        for (const plan of [...plans].reverse()) {
          try {
            await dropGeneratedDatabase(
              adminClient,
              plan.databaseName,
              runId
            );
          } catch (error) {
            infrastructureError ??=
              `Cleanup failed for ${plan.databaseName}: ${errorMessage(error)}`;
          }
        }

        const remaining = await remainingGeneratedDatabases(
          adminClient,
          plans.map((plan) => plan.databaseName)
        );

        cleanupVerification =
          remaining.length === 0
            ? "all-generated-databases-removed"
            : `cleanup-incomplete:${remaining.join(",")}`;
        retainedDatabases = remaining;
      }

      try {
        sourceAfter = await sourceMetadata(
          adminClient,
          sourceConnectionString
        );
      } catch (error) {
        infrastructureError ??=
          `Source verification failed: ${errorMessage(error)}`;
      }

      await adminClient.end().catch(() => {});
    }

    const nextRunDirectory = path.resolve(
      process.cwd(),
      ".next-playwright",
      runId
    );
    const expectedNextRoot = path.resolve(
      process.cwd(),
      ".next-playwright"
    );

    if (
      nextRunDirectory.startsWith(`${expectedNextRoot}${path.sep}`)
    ) {
      await rm(nextRunDirectory, {
        recursive: true,
        force: true,
      });
    }

    for (const plan of plans) {
      const temporaryTsconfig = path.resolve(
        process.cwd(),
        plan.tsconfigPath
      );
      const expectedName =
        `.tsconfig-playwright-${runId}-shard-${plan.shard}.json`;

      if (
        path.dirname(temporaryTsconfig) ===
          path.resolve(process.cwd()) &&
        path.basename(temporaryTsconfig) === expectedName
      ) {
        await rm(temporaryTsconfig, {
          force: true,
        });
      }
    }
  }

  const aggregateDuration = Date.now() - aggregateStarted;
  const sourceUnchanged =
    sourceBefore !== null &&
    sourceAfter !== null &&
    sourceBefore.exists &&
    sourceAfter.exists &&
    sourceBefore.databaseSizeBytes ===
      sourceAfter.databaseSizeBytes &&
    sourceBefore.schemaFingerprint ===
      sourceAfter.schemaFingerprint &&
    sourceBefore.dataFingerprint ===
      sourceAfter.dataFingerprint &&
    sourceBefore.tableCount === sourceAfter.tableCount;

  const summaryLines = [
    "PLAYWRIGHT SHARDED RUN SUMMARY",
    `run_id=${runId}`,
    `git_commit=${commit}`,
    `project=${options.project}`,
    `shards=${options.shards}`,
    `workers_per_shard=${options.workers}`,
    "fully_parallel=false",
    `aggregate_worker_limit=${options.shards * options.workers}`,
    `ports=${plans.map((plan) => plan.port).join(",")}`,
    `databases=${plans
      .map((plan) => plan.databaseName)
      .join(",")}`,
    `clone_methods=${plans
      .map(
        (plan) =>
          `${plan.databaseName}:${
            cloneMethods.get(plan.databaseName) || "not-created"
          }`
      )
      .join(",")}`,
    ...plans.map((plan) => {
      const result = shardResults.find(
        (candidate) => candidate.shard === plan.shard
      );
      return [
        `shard_${plan.shard}_port=${plan.port}`,
        `shard_${plan.shard}_database=${plan.databaseName}`,
        `shard_${plan.shard}_next_dist=${plan.nextDistDir}`,
        `shard_${plan.shard}_tsconfig=${plan.tsconfigPath}`,
        `shard_${plan.shard}_exit=${
          result?.exitCode ?? "not-run"
        }`,
        `shard_${plan.shard}_duration_ms=${
          result?.durationMilliseconds ?? "not-run"
        }`,
        `shard_${plan.shard}_log=${plan.logFile}`,
      ].join("\n");
    }),
    `aggregate_duration_ms=${aggregateDuration}`,
    `passed=${formatCount(counts.passed)}`,
    `failed=${formatCount(counts.failed)}`,
    `flaky=${formatCount(counts.flaky)}`,
    `skipped=${formatCount(counts.skipped)}`,
    `blob_count=${mergeResult?.blobCount ?? 0}`,
    `html_report=${
      mergeResult?.htmlDirectory || "not-produced"
    }`,
    `json_report=${mergeResult?.jsonFile || "not-produced"}`,
    `merge_log=${mergeResult?.mergeLog || "not-produced"}`,
    `cleanup_verification=${cleanupVerification}`,
    `server_process_cleanup=${serverProcessCleanup}`,
    `retained_databases=${
      retainedDatabases.join(",") || "none"
    }`,
    `source_before_size=${
      sourceBefore?.databaseSizeBytes || "unavailable"
    }`,
    `source_after_size=${
      sourceAfter?.databaseSizeBytes || "unavailable"
    }`,
    `source_before_schema_fingerprint=${
      sourceBefore?.schemaFingerprint || "unavailable"
    }`,
    `source_after_schema_fingerprint=${
      sourceAfter?.schemaFingerprint || "unavailable"
    }`,
    `source_before_data_fingerprint=${
      sourceBefore?.dataFingerprint || "unavailable"
    }`,
    `source_after_data_fingerprint=${
      sourceAfter?.dataFingerprint || "unavailable"
    }`,
    `source_unchanged=${sourceUnchanged}`,
    `interrupted_signal=${interruptedSignal || "none"}`,
    `infrastructure_error=${infrastructureError || "none"}`,
    `run_directory=${runDirectory}`,
  ];

  const summary = `${summaryLines.join("\n")}\n`;
  const summaryFile = path.join(runDirectory, "summary.txt");
  await writeFile(summaryFile, summary, "utf8");

  console.log("");
  console.log(summary);
  console.log(`summary_file=${summaryFile}`);

  const shardFailed = shardResults.some(
    (result) => result.exitCode !== 0
  );

  if (interruptedSignal === "SIGINT") {
    process.exitCode = 130;
  } else if (interruptedSignal === "SIGTERM") {
    process.exitCode = 143;
  } else if (
    infrastructureError ||
    shardFailed ||
    mergeResult?.exitCode !== 0
  ) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(errorMessage(error));
  process.exitCode = 1;
});
