// app/lib/batch10.ts
// Pure helpers for Batch 10: workspace switching (TASK-140),
// offline sync conflict resolution (TASK-143), and rate-limit keys (TASK-147).

export interface AuthorizedWorkspace {
  slug: string;
  name: string;
  role: string;
}

export function canSwitchToWorkspace(
  authorized: AuthorizedWorkspace[],
  targetSlug: string
): boolean {
  const normalized = targetSlug.trim().toLowerCase();
  if (!normalized) return false;
  return authorized.some((w) => w.slug.toLowerCase() === normalized);
}

export type SyncResolution = "keep_local" | "accept_server" | "merge";

export function parseSyncResolution(
  body: unknown
): { ok: true; resolution: SyncResolution } | { ok: false; error: string } {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Request body must be a JSON object." };
  }
  const resolution = (body as Record<string, unknown>).resolution;
  if (
    resolution !== "keep_local" &&
    resolution !== "accept_server" &&
    resolution !== "merge"
  ) {
    return {
      ok: false,
      error: "resolution must be keep_local, accept_server, or merge.",
    };
  }
  return { ok: true, resolution };
}

export function buildWriteRateLimitKey(input: {
  tenant: string;
  actorEmail: string;
  routeKey: string;
}): string {
  const tenant = input.tenant.trim().toLowerCase();
  const actor = input.actorEmail.trim().toLowerCase();
  const route = input.routeKey.trim().toLowerCase();
  return `rl:${tenant}:${actor}:${route}`;
}
