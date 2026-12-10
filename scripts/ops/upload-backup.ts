// scripts/ops/upload-backup.ts
// Uploads a gzipped PostgreSQL dump to DigitalOcean Spaces under
// `backups/postgres/<filename>` and prunes expired backups using
// `scripts/ops/backup-retention.ts`.
//
// Usage:
//   npx tsx scripts/ops/upload-backup.ts --file /tmp/staged-pg-2026-12-06-0800.sql.gz
//   npx tsx scripts/ops/upload-backup.ts --file /tmp/backup.sql.gz --retention-days 30 --dry-run

import fs from "node:fs";
import path from "node:path";
import { config } from "dotenv";
import {
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import {
  BACKUP_PREFIX,
  DEFAULT_MIN_KEEP,
  DEFAULT_RETENTION_DAYS,
  selectExpiredBackupKeys,
  selectTieredBackupKeys,
  type RemoteBackupObject,
} from "./backup-retention.ts";

// Load local env files without overriding already-exported shell vars
config({ path: ".env.backup", quiet: true });
config({ path: ".env.local", quiet: true });
config({ quiet: true });

interface CliOptions {
  filePath: string;
  retentionDays: number;
  minKeep: number;
  dryRun: boolean;
  legacyRetention: boolean;
}

function parseCliArgs(argv: string[]): CliOptions {
  let filePath = "";
  let retentionDays = DEFAULT_RETENTION_DAYS;
  let minKeep = DEFAULT_MIN_KEEP;
  let dryRun = false;
  let legacyRetention = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--file" && argv[i + 1]) {
      filePath = argv[++i];
    } else if (arg === "--retention-days" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed > 0) {
        retentionDays = parsed;
        legacyRetention = true;
      }
    } else if (arg === "--min-keep" && argv[i + 1]) {
      const parsed = Number.parseInt(argv[++i], 10);
      if (Number.isFinite(parsed) && parsed >= 0) minKeep = parsed;
    } else if (arg === "--dry-run") {
      dryRun = true;
    }
  }

  if (!filePath) {
    throw new Error("Missing required --file <path> argument.");
  }

  return { filePath, retentionDays, minKeep, dryRun, legacyRetention };
}

function createSpacesClient(): { client: S3Client; bucket: string; endpoint: string } {
  const bucket = (process.env.DO_SPACES_BUCKET || "").trim();
  const accessKeyId = (process.env.DO_SPACES_KEY || "").trim();
  const secretAccessKey = (process.env.DO_SPACES_SECRET || "").trim();
  const region = (process.env.DO_SPACES_REGION || "us-east-1").trim();
  const rawEndpoint = (
    process.env.DO_SPACES_ENDPOINT || "nyc3.digitaloceanspaces.com"
  ).trim();
  const cleanEndpoint = rawEndpoint.replace(/^https?:\/\//, "").replace(/\/+$/, "");

  if (!bucket || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Missing DO_SPACES_BUCKET, DO_SPACES_KEY, or DO_SPACES_SECRET environment variables."
    );
  }

  const client = new S3Client({
    region,
    endpoint: `https://${cleanEndpoint}`,
    credentials: { accessKeyId, secretAccessKey },
  });

  return { client, bucket, endpoint: cleanEndpoint };
}

async function listAllBackupObjects(
  client: S3Client,
  bucket: string
): Promise<RemoteBackupObject[]> {
  const objects: RemoteBackupObject[] = [];
  let continuationToken: string | undefined;

  do {
    const res = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: BACKUP_PREFIX,
        ContinuationToken: continuationToken,
      })
    );
    for (const item of res.Contents || []) {
      if (item.Key) {
        objects.push({
          key: item.Key,
          lastModified: item.LastModified,
        });
      }
    }
    continuationToken = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (continuationToken);

  return objects;
}

async function main() {
  const opts = parseCliArgs(process.argv.slice(2));
  const resolvedPath = path.resolve(opts.filePath);

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(`Backup file not found: ${resolvedPath}`);
  }

  const stat = fs.statSync(resolvedPath);
  if (stat.size <= 0) {
    throw new Error(`Backup file is empty: ${resolvedPath}`);
  }

  const filename = path.basename(resolvedPath);
  const objectKey = `${BACKUP_PREFIX}${filename}`;
  const { client, bucket } = createSpacesClient();

  console.log(
    `[Backup] Target: s3://${bucket}/${objectKey} (${(stat.size / 1024).toFixed(1)} KB)`
  );

  if (opts.dryRun) {
    console.log("[Backup] --dry-run enabled: skipping PutObject upload.");
  } else {
    const body = fs.readFileSync(resolvedPath);
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        Body: body,
        ContentType: filename.endsWith(".gpg") ? "application/octet-stream" : "application/gzip",
        ACL: "private",
      })
    );
    console.log(`[Backup] Uploaded ${objectKey} successfully.`);
  }

  // List existing remote backups and apply retention policy
  const remoteObjects = await listAllBackupObjects(client, bucket);
  // Default policy: 7 daily + 4 weekly copies. Pass --retention-days N to use the legacy N-day window instead.
  const plan = opts.legacyRetention
    ? selectExpiredBackupKeys(remoteObjects, {
        retentionDays: opts.retentionDays,
        minKeep: opts.minKeep,
      })
    : selectTieredBackupKeys(remoteObjects, { daily: 7, weekly: 4, minKeep: opts.minKeep });

  console.log(
    `[Backup] Retention (${opts.legacyRetention ? `${opts.retentionDays}d` : "7 daily + 4 weekly"}, minKeep=${opts.minKeep}): keep=${plan.keep.length}, prune=${plan.prune.length}, ignored=${plan.ignored.length}`
  );

  if (plan.prune.length === 0) {
    return;
  }

  if (opts.dryRun) {
    console.log("[Backup] --dry-run would prune:", plan.prune);
    return;
  }

  // Delete in chunks of 1000 (S3 DeleteObjects limit)
  for (let i = 0; i < plan.prune.length; i += 1000) {
    const chunk = plan.prune.slice(i, i + 1000);
    await client.send(
      new DeleteObjectsCommand({
        Bucket: bucket,
        Delete: {
          Objects: chunk.map((Key) => ({ Key })),
          Quiet: true,
        },
      })
    );
  }

  console.log(`[Backup] Pruned ${plan.prune.length} expired backup(s).`);
}

main().catch((err) => {
  console.error("[Backup] ERROR:", err instanceof Error ? err.message : err);
  process.exit(1);
});
