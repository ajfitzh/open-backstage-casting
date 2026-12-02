import path from "node:path";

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
