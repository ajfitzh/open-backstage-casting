import { eq, sql } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";

export interface RateLimitResult {
  allowed: boolean;
  blockedUntil?: Date;
  remainingAttempts?: number;
}

interface MemoryBucket {
  attempts: number;
  firstAttemptAt: number;
  blockedUntil?: number;
}

const memoryStore = new Map<string, MemoryBucket>();

export function resetMemoryRateLimits(): void {
  memoryStore.clear();
}

function checkMemoryRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
  now: Date
): RateLimitResult {
  const record = memoryStore.get(key);
  if (!record) return { allowed: true, remainingAttempts: maxAttempts };

  if (record.blockedUntil && record.blockedUntil > now.getTime()) {
    return {
      allowed: false,
      blockedUntil: new Date(record.blockedUntil),
      remainingAttempts: 0,
    };
  }

  if (now.getTime() - record.firstAttemptAt > windowMs) {
    memoryStore.delete(key);
    return { allowed: true, remainingAttempts: maxAttempts };
  }

  const remaining = Math.max(0, maxAttempts - record.attempts);
  return {
    allowed: record.attempts < maxAttempts,
    remainingAttempts: remaining,
  };
}

function recordMemoryFailedAttempt(
  key: string,
  maxAttempts: number,
  windowMs: number,
  blockDurationMs: number,
  now: Date
): RateLimitResult {
  let bucket = memoryStore.get(key);
  if (!bucket || now.getTime() - bucket.firstAttemptAt > windowMs) {
    bucket = { attempts: 1, firstAttemptAt: now.getTime() };
  } else {
    bucket.attempts += 1;
  }

  if (bucket.attempts >= maxAttempts) {
    bucket.blockedUntil = now.getTime() + blockDurationMs;
    memoryStore.set(key, bucket);
    return {
      allowed: false,
      blockedUntil: new Date(bucket.blockedUntil),
      remainingAttempts: 0,
    };
  }

  memoryStore.set(key, bucket);
  return {
    allowed: true,
    remainingAttempts: Math.max(0, maxAttempts - bucket.attempts),
  };
}

export async function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number
): Promise<RateLimitResult> {
  const now = new Date();

  if (!isPostgresEnabled()) {
    return checkMemoryRateLimit(key, maxAttempts, windowMs, now);
  }

  try {
    const db = getDb();
    const [record] = await db
      .select()
      .from(schema.authRateLimits)
      .where(eq(schema.authRateLimits.key, key))
      .limit(1);

    if (!record) return { allowed: true, remainingAttempts: maxAttempts };

    if (record.blockedUntil && record.blockedUntil.getTime() > now.getTime()) {
      return {
        allowed: false,
        blockedUntil: record.blockedUntil,
        remainingAttempts: 0,
      };
    }

    const windowExpired = now.getTime() - record.firstAttemptAt.getTime() > windowMs;
    if (windowExpired) {
      return { allowed: true, remainingAttempts: maxAttempts };
    }

    const remaining = Math.max(0, maxAttempts - record.attempts);
    return {
      allowed: record.attempts < maxAttempts,
      remainingAttempts: remaining,
    };
  } catch {
    return checkMemoryRateLimit(key, maxAttempts, windowMs, now);
  }
}

export async function recordFailedAttempt(
  key: string,
  maxAttempts: number,
  windowMs: number,
  blockDurationMs: number
): Promise<RateLimitResult> {
  const now = new Date();

  if (!isPostgresEnabled()) {
    return recordMemoryFailedAttempt(key, maxAttempts, windowMs, blockDurationMs, now);
  }

  try {
    const db = getDb();
    const [existing] = await db
      .select()
      .from(schema.authRateLimits)
      .where(eq(schema.authRateLimits.key, key))
      .limit(1);

    const windowExpired =
      !existing || now.getTime() - existing.firstAttemptAt.getTime() > windowMs;
    const attempts = windowExpired ? 1 : existing.attempts + 1;
    const blockedUntil =
      attempts >= maxAttempts ? new Date(now.getTime() + blockDurationMs) : null;

    await db
      .insert(schema.authRateLimits)
      .values({
        key,
        attempts,
        firstAttemptAt: windowExpired ? now : existing.firstAttemptAt,
        lastAttemptAt: now,
        blockedUntil,
      })
      .onConflictDoUpdate({
        target: schema.authRateLimits.key,
        set: {
          attempts: windowExpired ? 1 : sql`${schema.authRateLimits.attempts} + 1`,
          firstAttemptAt: windowExpired
            ? now
            : sql`${schema.authRateLimits.firstAttemptAt}`,
          lastAttemptAt: now,
          blockedUntil,
        },
      });

    return {
      allowed: attempts < maxAttempts,
      blockedUntil: blockedUntil ?? undefined,
      remainingAttempts: Math.max(0, maxAttempts - attempts),
    };
  } catch {
    return recordMemoryFailedAttempt(key, maxAttempts, windowMs, blockDurationMs, now);
  }
}

export async function clearRateLimit(key: string): Promise<void> {
  memoryStore.delete(key);
  if (!isPostgresEnabled()) return;

  try {
    const db = getDb();
    await db.delete(schema.authRateLimits).where(eq(schema.authRateLimits.key, key));
  } catch {
    // Graceful no-op on DB failure
  }
}
