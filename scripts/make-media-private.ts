import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  GetObjectAclCommand,
  ListObjectsV2Command,
  PutObjectAclCommand,
  S3Client,
  type GetObjectAclCommandOutput,
  type Grant,
  type ListObjectsV2CommandOutput,
  type PutObjectAclCommandOutput,
} from "@aws-sdk/client-s3";

const CONTROL_CHAR_RE = /[\x00-\x1f\x7f]/;
const TENANT_SEGMENT_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const LEGACY_ROOT_IMAGE_VIDEO_RE =
  /^\d+-.+\.(jpe?g|png|webp|gif|heic|heif|avif|mp4|mov|webm|m4v|avi|mkv|3gp|ogv)$/i;

export type MigrationTargetCategory =
  | "legacy-headshots"
  | "tenant-headshots"
  | "tenant-auditions"
  | "tenant-present-slides"
  | "tenant-uploads"
  | "tenant-gallery"
  | "legacy-root-media";

export type MigrationScope = "all" | "personal";

export type MigrationSkipCategory =
  | "invalid"
  | "protected:backups"
  | "protected:scripts"
  | "protected:tracks"
  | "protected:mailbox-private"
  | "protected:playbills"
  | "protected:equipment"
  | `non-target:tenants/${string}`
  | "non-target:other";

export type MigrationKeyClassification =
  | { action: "target"; category: MigrationTargetCategory }
  | { action: "skip"; category: MigrationSkipCategory };

export interface SpacesAclMigrationClient {
  send(command: ListObjectsV2Command): Promise<ListObjectsV2CommandOutput>;
  send(command: GetObjectAclCommand): Promise<GetObjectAclCommandOutput>;
  send(command: PutObjectAclCommand): Promise<PutObjectAclCommandOutput>;
}

export interface RunMakeMediaPrivateOptions {
  client: SpacesAclMigrationClient;
  bucket: string;
  apply: boolean;
  prefix?: string;
  scope?: MigrationScope;
  limit?: number;
  log?: (line: string) => void;
}

export interface MakeMediaPrivateReport {
  bucket: string;
  prefix: string;
  scope: MigrationScope;
  limit?: number;
  limitReached: boolean;
  apply: boolean;
  pagesListed: number;
  totalScanned: number;
  targeted: number;
  alreadyPrivate: number;
  needsPrivatizing: number;
  updatedToPrivate: number;
  skippedNonTarget: number;
  countsByCategory: Record<string, number>;
  targetedKeys: string[];
  updatedKeys: string[];
}

export interface MigrationCliArgs {
  apply: boolean;
  prefix: string;
  scope: MigrationScope;
  limit?: number;
}

/**
 * Parses CLI flags for `scripts/make-media-private.ts`.
 * Defaults to dry-run (`apply: false`, `scope: "all"`) unless `--apply` is explicitly passed.
 */
export function parseMigrationCliArgs(argv: readonly string[]): MigrationCliArgs {
  let apply = false;
  let prefix = "";
  let scope: MigrationScope = "all";
  let limit: number | undefined;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") {
      apply = true;
    } else if (arg.startsWith("--prefix=")) {
      prefix = arg.slice("--prefix=".length).replace(/^\/+/, "");
    } else if (arg === "--prefix") {
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        throw new Error("Missing value for --prefix.");
      }
      prefix = next.replace(/^\/+/, "");
      i += 1;
    } else if (arg.startsWith("--scope=")) {
      const rawScope = arg.slice("--scope=".length).trim().toLowerCase();
      if (rawScope !== "all" && rawScope !== "personal") {
        throw new Error(`Invalid --scope value: ${rawScope}. Expected "all" or "personal".`);
      }
      scope = rawScope;
    } else if (arg === "--scope") {
      const next = argv[i + 1]?.trim().toLowerCase();
      if (next !== "all" && next !== "personal") {
        throw new Error(`Invalid --scope value: ${next || "<missing>"}. Expected "all" or "personal".`);
      }
      scope = next;
      i += 1;
    } else if (arg.startsWith("--limit=")) {
      const parsed = Number(arg.slice("--limit=".length).trim());
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new Error(`Invalid --limit value: ${arg.slice("--limit=".length)}. Expected a positive integer.`);
      }
      limit = parsed;
    } else if (arg === "--limit") {
      const next = argv[i + 1];
      const parsed = Number(next?.trim());
      if (!next || !Number.isInteger(parsed) || parsed <= 0) {
        throw new Error(`Invalid --limit value: ${next || "<missing>"}. Expected a positive integer.`);
      }
      limit = parsed;
      i += 1;
    } else {
      throw new Error(
        `Unknown argument: ${arg}. Supported flags: --apply, --prefix=<prefix>, --scope=all|personal, --limit=<n>`
      );
    }
  }

  return { apply, prefix, scope, ...(limit !== undefined ? { limit } : {}) };
}

/**
 * Classifies a Spaces object key for ACL migration.
 * Protected prefixes (`backups/`, `scripts/`, `tracks/`, `**\/mailbox-private/`,
 * `playbills/`, `tenants/*\/playbills/`, `equipment/`) are always skipped, even if `--prefix=` matches.
 * In `scope="personal"`, only sensitive personal media (`headshots/`, `tenants/*\/headshots/`,
 * `tenants/*\/auditions/`, and legacy root `<digits>-...` image/video files) is targeted.
 * In `scope="all"` (default), `tenants/*\/present-slides/`, `tenants/*\/uploads/`, and
 * `tenants/*\/gallery/` are also targeted.
 */
export function classifyMigrationKey(
  objectKey: string,
  scope: MigrationScope = "all"
): MigrationKeyClassification {
  if (!objectKey || CONTROL_CHAR_RE.test(objectKey) || objectKey.includes("\\")) {
    return { action: "skip", category: "invalid" };
  }

  const segments = objectKey.split("/");
  if (segments.some((seg) => !seg || seg === "." || seg === "..")) {
    return { action: "skip", category: "invalid" };
  }

  if (segments.some((seg) => seg.toLowerCase() === "mailbox-private")) {
    return { action: "skip", category: "protected:mailbox-private" };
  }

  const first = segments[0].toLowerCase();

  if (first === "backups") {
    return { action: "skip", category: "protected:backups" };
  }
  if (first === "scripts") {
    return { action: "skip", category: "protected:scripts" };
  }
  if (first === "tracks") {
    return { action: "skip", category: "protected:tracks" };
  }
  if (first === "equipment") {
    return { action: "skip", category: "protected:equipment" };
  }
  if (first === "playbills") {
    return { action: "skip", category: "protected:playbills" };
  }

  if (first === "headshots" && segments.length >= 2) {
    return { action: "target", category: "legacy-headshots" };
  }

  if (first === "tenants" && segments.length >= 4) {
    const tenant = segments[1].toLowerCase();
    const folder = segments[2].toLowerCase();

    if (folder === "playbills") {
      return { action: "skip", category: "protected:playbills" };
    }

    if (TENANT_SEGMENT_RE.test(tenant)) {
      if (folder === "headshots") {
        return { action: "target", category: "tenant-headshots" };
      }
      if (folder === "auditions") {
        return { action: "target", category: "tenant-auditions" };
      }
      if (scope === "all") {
        if (folder === "present-slides") {
          return { action: "target", category: "tenant-present-slides" };
        }
        if (folder === "uploads") {
          return { action: "target", category: "tenant-uploads" };
        }
        if (folder === "gallery") {
          return { action: "target", category: "tenant-gallery" };
        }
      }
      return { action: "skip", category: `non-target:tenants/${folder}` };
    }
  }

  if (segments.length === 1 && LEGACY_ROOT_IMAGE_VIDEO_RE.test(segments[0])) {
    return { action: "target", category: "legacy-root-media" };
  }

  return { action: "skip", category: "non-target:other" };
}

/**
 * Returns true if any ACL grant permits public/authenticated group access
 * (`AllUsers` or `AuthenticatedUsers` URI).
 */
export function hasPublicAclGrant(grants: readonly Grant[] | undefined): boolean {
  if (!grants || grants.length === 0) return false;
  return grants.some((grant) => {
    if (grant.Grantee?.Type !== "Group") return false;
    const uri = grant.Grantee.URI;
    return typeof uri === "string" && /\/(AllUsers|AuthenticatedUsers)$/i.test(uri);
  });
}

function incrementCategoryCount(counts: Record<string, number>, category: string): void {
  counts[category] = (counts[category] || 0) + 1;
}

/**
 * Lists objects in `bucket` (paginating `ListObjectsV2`), checks ACLs on targeted
 * sensitive media objects, skips objects that are already private, and in `--apply`
 * mode sets `ACL: "private"` via `PutObjectAclCommand`.
 */
export async function runMakeMediaPrivate(
  options: RunMakeMediaPrivateOptions
): Promise<MakeMediaPrivateReport> {
  const {
    client,
    bucket,
    apply,
    prefix = "",
    scope = "all",
    limit,
    log = console.log,
  } = options;

  const countsByCategory: Record<string, number> = {};
  const targetedKeys: string[] = [];
  const updatedKeys: string[] = [];

  let pagesListed = 0;
  let totalScanned = 0;
  let targeted = 0;
  let alreadyPrivate = 0;
  let needsPrivatizing = 0;
  let updatedToPrivate = 0;
  let skippedNonTarget = 0;
  let limitReached = false;

  let continuationToken: string | undefined;

  log(
    `[make-media-private] Starting scan (mode=${
      apply ? "APPLY" : "DRY-RUN"
    }, bucket=${bucket}, scope=${scope}, prefix=${prefix || "<all>"}, limit=${
      limit !== undefined ? String(limit) : "<none>"
    })`
  );

  do {
    const listOut = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix || undefined,
        ContinuationToken: continuationToken,
      })
    );

    pagesListed += 1;
    const contents = listOut.Contents ?? [];

    for (const item of contents) {
      const key = item.Key;
      if (!key) continue;

      totalScanned += 1;
      const classification = classifyMigrationKey(key, scope);
      incrementCategoryCount(countsByCategory, classification.category);

      if (classification.action === "skip") {
        skippedNonTarget += 1;
        continue;
      }

      targeted += 1;
      targetedKeys.push(key);

      const aclOut = await client.send(
        new GetObjectAclCommand({
          Bucket: bucket,
          Key: key,
        })
      );

      if (!hasPublicAclGrant(aclOut.Grants)) {
        alreadyPrivate += 1;
        log(`[already-private] (${classification.category}) ${key}`);
        continue;
      }

      needsPrivatizing += 1;

      if (!apply) {
        log(`[dry-run] would privatize (${classification.category}) ${key}`);
      } else {
        await client.send(
          new PutObjectAclCommand({
            Bucket: bucket,
            Key: key,
            ACL: "private",
          })
        );
        updatedToPrivate += 1;
        updatedKeys.push(key);
        log(`[applied] privatized (${classification.category}) ${key}`);
      }

      if (limit !== undefined && needsPrivatizing >= limit) {
        limitReached = true;
        log(`[make-media-private] Reached --limit=${limit}; stopping early.`);
        break;
      }
    }

    if (limitReached) {
      break;
    }

    continuationToken = listOut.IsTruncated ? listOut.NextContinuationToken : undefined;
  } while (continuationToken);

  log("");
  log("[make-media-private] Summary:");
  log(`  Mode:               ${apply ? "APPLIED" : "DRY-RUN (no changes written)"}`);
  log(`  Scope:              ${scope}`);
  log(`  Prefix filter:      ${prefix || "<all>"}`);
  log(`  Limit:              ${limit !== undefined ? String(limit) : "<none>"}`);
  log(`  Pages listed:       ${pagesListed}`);
  log(`  Total objects:      ${totalScanned}`);
  log(`  Targeted sensitive: ${targeted}`);
  log(`  Already private:    ${alreadyPrivate}`);
  log(`  Public -> private:  ${needsPrivatizing}`);
  log(`  Updated to private: ${updatedToPrivate}`);
  log(`  Skipped non-target: ${skippedNonTarget}`);
  log("  Counts by category:");
  for (const category of Object.keys(countsByCategory).sort()) {
    log(`    - ${category}: ${countsByCategory[category]}`);
  }

  return {
    bucket,
    prefix,
    scope,
    ...(limit !== undefined ? { limit } : {}),
    limitReached,
    apply,
    pagesListed,
    totalScanned,
    targeted,
    alreadyPrivate,
    needsPrivatizing,
    updatedToPrivate,
    skippedNonTarget,
    countsByCategory,
    targetedKeys,
    updatedKeys,
  };
}

async function main(): Promise<void> {
  const dotenv = await import("dotenv");
  dotenv.config({ path: ".env.local" });
  dotenv.config();

  const args = parseMigrationCliArgs(process.argv.slice(2));
  const bucket = (process.env.DO_SPACES_BUCKET || "").trim();
  const rawEndpoint = (
    process.env.DO_SPACES_ENDPOINT || "nyc3.digitaloceanspaces.com"
  ).trim();
  const cleanEndpoint = rawEndpoint.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
  const accessKeyId = (process.env.DO_SPACES_KEY || "").trim();
  const secretAccessKey = (process.env.DO_SPACES_SECRET || "").trim();

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Missing DO_SPACES_BUCKET, DO_SPACES_KEY, or DO_SPACES_SECRET environment variables."
    );
  }

  const s3Client = new S3Client({
    region: process.env.DO_SPACES_REGION || "us-east-1",
    endpoint: `https://${cleanEndpoint}`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  await runMakeMediaPrivate({
    client: s3Client,
    bucket,
    apply: args.apply,
    prefix: args.prefix,
    scope: args.scope,
    limit: args.limit,
  });
}

const isDirectExecution =
  Boolean(process.argv[1]) &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  main().catch((err: unknown) => {
    console.error("[make-media-private] Failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
