// scripts/ops/backup-retention.ts
// Pure, zero-dependency key formatting, timestamp parsing, and retention
// pruning helpers for Milestone Ops-2 (Automated Droplet Postgres Backups).

export const BACKUP_PREFIX = "backups/postgres/";
export const DEFAULT_RETENTION_DAYS = 30;
export const DEFAULT_MIN_KEEP = 3;

const BACKUP_FILENAME_RE =
  /^(?:.*\/)?staged-pg-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})\.sql\.gz$/;

export interface RemoteBackupObject {
  key: string;
  lastModified?: Date | string;
}

export interface RetentionPlan {
  keep: string[];
  prune: string[];
  ignored: string[];
}

/**
 * Formats a UTC timestamped DigitalOcean Spaces object key:
 * `backups/postgres/staged-pg-YYYY-MM-DD-HHMM.sql.gz`
 */
export function buildBackupObjectKey(
  date: Date = new Date(),
  prefix: string = BACKUP_PREFIX
): string {
  const cleanPrefix = prefix.endsWith("/") ? prefix : `${prefix}/`;
  const yyyy = String(date.getUTCFullYear()).padStart(4, "0");
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(date.getUTCDate()).padStart(2, "0");
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const min = String(date.getUTCMinutes()).padStart(2, "0");
  return `${cleanPrefix}staged-pg-${yyyy}-${mm}-${dd}-${hh}${min}.sql.gz`;
}

/**
 * Parses a UTC Date from a backup key matching `staged-pg-YYYY-MM-DD-HHMM.sql.gz`.
 * Returns `null` for non-backup keys or invalid calendar dates.
 */
export function parseBackupKeyTimestamp(key: string): Date | null {
  const match = key.trim().match(BACKUP_FILENAME_RE);
  if (!match) return null;

  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const hour = Number.parseInt(match[4], 10);
  const minute = Number.parseInt(match[5], 10);

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const parsed = new Date(Date.UTC(year, month - 1, day, hour, minute, 0, 0));
  // Guard against JS Date rollover (e.g., Feb 30 -> Mar 2)
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }

  return parsed;
}

/**
 * Determines which remote backup keys to keep vs. prune based on `retentionDays`
 * (default 30), while always preserving at least the newest `minKeep` (default 3)
 * valid backups as a safety floor even if they are older than the retention window.
 * Any non-backup keys are returned in `ignored` and never pruned.
 */
export function selectExpiredBackupKeys(
  objects: readonly RemoteBackupObject[],
  options?: {
    now?: Date;
    retentionDays?: number;
    minKeep?: number;
  }
): RetentionPlan {
  const nowMs = (options?.now ?? new Date()).getTime();
  const retentionDays = Math.max(
    1,
    Math.round(options?.retentionDays ?? DEFAULT_RETENTION_DAYS)
  );
  const minKeep = Math.max(0, Math.round(options?.minKeep ?? DEFAULT_MIN_KEEP));
  const cutoffMs = nowMs - retentionDays * 24 * 60 * 60 * 1000;

  const validBackups: Array<{ key: string; timestampMs: number }> = [];
  const ignored: string[] = [];

  for (const obj of objects) {
    const parsed = parseBackupKeyTimestamp(obj.key);
    if (!parsed) {
      ignored.push(obj.key);
      continue;
    }
    validBackups.push({ key: obj.key, timestampMs: parsed.getTime() });
  }

  // Sort newest-first so index 0..minKeep-1 are always protected by the safety floor
  validBackups.sort((a, b) => b.timestampMs - a.timestampMs || b.key.localeCompare(a.key));

  const keep: string[] = [];
  const prune: string[] = [];

  validBackups.forEach((entry, index) => {
    if (index < minKeep || entry.timestampMs >= cutoffMs) {
      keep.push(entry.key);
    } else {
      prune.push(entry.key);
    }
  });

  return { keep, prune, ignored };
}
