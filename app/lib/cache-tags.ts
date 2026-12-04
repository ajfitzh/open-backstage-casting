// app/lib/cache-tags.ts

export const TENANT_CONFIG_REVALIDATE_SECONDS = 300;
export const VENUE_PROFILE_REVALIDATE_SECONDS = 300;

export function tenantConfigCacheTag(slug: string): string {
  return `tenant-config:${(slug || "").trim().toLowerCase()}`;
}

export function venueProfileCacheTag(venueId: number): string {
  return `venue-profile:${venueId}`;
}

/**
 * Wraps a read-only async lookup in Next.js `unstable_cache` with explicit
 * cache tags and TTL. Falls back to direct execution when running outside the
 * Next.js server runtime (e.g. Node unit tests or CLI scripts where
 * `incrementalCache` is not initialized).
 */
export async function runWithTaggedCache<T>(
  keyParts: string[],
  tags: string[],
  revalidateSeconds: number,
  loader: () => Promise<T>
): Promise<T> {
  try {
    const { unstable_cache } = await import("next/cache");
    const cached = unstable_cache(loader, keyParts, {
      tags,
      revalidate: revalidateSeconds,
    });
    return await cached();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (
      message.includes("incrementalCache") ||
      message.includes("Cannot find module") ||
      message.includes("ERR_MODULE_NOT_FOUND")
    ) {
      return loader();
    }
    throw err;
  }
}

/**
 * Revalidates a Next.js cache tag safely (no-op when invoked outside a Next.js
 * request context, such as unit tests or standalone maintenance scripts).
 */
export async function revalidateCacheTag(tag: string): Promise<void> {
  try {
    const { revalidateTag } = await import("next/cache");
    revalidateTag(tag);
  } catch {
    // No-op outside Next.js server runtime
  }
}
