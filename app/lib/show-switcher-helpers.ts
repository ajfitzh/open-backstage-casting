// Pure helpers for Production Context Switcher routing, bucketing, and search.

export interface SwitcherShow {
  id: number;
  title: string;
  season?: string;
  status?: string;
  isActive?: boolean;
  location?: string;
  productionSession?: string;
  image?: string | null;
  openingNight?: string | null;
  closingNight?: string | null;
}

export type ShowBucket = "active" | "upcoming" | "archive";

export function classifyShowBucket(show: Pick<SwitcherShow, "isActive" | "status">): ShowBucket {
  if (show.isActive || show.status === "Active") return "active";
  if (show.status === "Upcoming" || show.status === "Pre-Production") return "upcoming";
  return "archive";
}

/**
 * Given the current browser pathname, tenant slug, and target production ID,
 * returns the clean destination URL for switching production context.
 *
 * IMPORTANT: On subdomain hosts (e.g. `cytfred.open-backstage.org`), middleware
 * automatically rewrites `/...` -> `/cytfred/...`, so browser URLs must NOT have
 * `/${tenant}` prepended (otherwise middleware rewrites `/cytfred` -> `/cytfred/cytfred` 404).
 *
 * - Preserves `/${tenant}` ONLY when `currentPath` already starts with `/${tenant}`
 *   (path-based local routing like `localhost:3001/cytfred/...`).
 * - On `/production/12/schedule` (or `/cytfred/production/12/schedule`), swaps the
 *   production ID to `targetProductionId` and preserves the sub-route.
 * - On `/` or global routes (`/box-office`, `/reports`, `/production`), stays on
 *   that exact path so the server re-renders using the updated `active_production_id` cookie.
 */
/**
 * Ensures a redirect path is a safe single-slash relative path (`^/(?!/)`).
 * Rejects protocol-relative paths (`//...`), URL schemes (`://`), backslashes,
 * and ASCII control characters (including CR/LF/NUL).
 */
export function sanitizeRelativeRedirectPath(rawPath: string | null | undefined): string {
  const trimmed = (rawPath || "").trim();
  if (!trimmed) return "/";
  if (/[\u0000-\u001f\u007f\\]/.test(trimmed)) return "/";
  if (trimmed.includes("://")) return "/";
  if (!/^\/(?!\/)/.test(trimmed)) return "/";
  return trimmed;
}

export function resolveShowSwitchPath(
  currentPath: string,
  tenant: string,
  targetProductionId: number
): string {
  const cleanTenant = tenant.trim().replace(/^\/+|\/+$/g, "");
  const safePath = sanitizeRelativeRedirectPath(currentPath);

  const hasTenantPrefix =
    Boolean(cleanTenant) &&
    (safePath === `/${cleanTenant}` ||
      safePath.startsWith(`/${cleanTenant}/`));

  // Match `/[tenant]/production/[id]/...` or `/production/[id]/...`
  const prodMatch = safePath.match(
    /^(?:\/([^/]+))?\/production\/(\d+)(\/.*)?$/
  );

  if (prodMatch) {
    const matchedPrefix = prodMatch[1];
    const suffix = prodMatch[3] || "";
    if (matchedPrefix) {
      return sanitizeRelativeRedirectPath(`/${matchedPrefix}/production/${targetProductionId}${suffix}`);
    }
    return sanitizeRelativeRedirectPath(`/production/${targetProductionId}${suffix}`);
  }

  // Non-production routes: keep the exact path format the browser is already on
  if (hasTenantPrefix) {
    return safePath;
  }

  return safePath;
}

/**
 * Orders shows within a theater season chronologically: Fall -> Winter -> Spring -> Summer.
 */
export function getSessionSortRank(sessionLabel?: string | null): number {
  const s = (sessionLabel || "").trim().toLowerCase();
  if (s.includes("fall")) return 0;
  if (s.includes("winter")) return 1;
  if (s.includes("spring")) return 2;
  if (s.includes("summer")) return 3;
  return 4;
}

export function sortShowsBySession<T extends SwitcherShow>(shows: T[]): T[] {
  return [...shows].sort((a, b) => {
    const rankDiff =
      getSessionSortRank(a.productionSession) - getSessionSortRank(b.productionSession);
    if (rankDiff !== 0) return rankDiff;
    return (a.title || "").localeCompare(b.title || "");
  });
}

/**
 * Picks the chronologically NEXT upcoming production (earliest openingNight,
 * falling back to season session order Fall -> Winter -> Spring -> Summer,
 * then lowest production ID).
 */
export function pickNextUpcomingShow<T extends SwitcherShow>(shows: T[]): T | null {
  const upcoming = shows.filter((s) => s.status === "Upcoming");
  if (upcoming.length === 0) return null;

  const parseDate = (d?: string | null): number => {
    if (!d) return Number.POSITIVE_INFINITY;
    const t = Date.parse(d);
    return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
  };

  return [...upcoming].sort((a, b) => {
    const dateA = parseDate(a.openingNight);
    const dateB = parseDate(b.openingNight);
    if (dateA !== dateB) return dateA - dateB;

    const sessionDiff =
      getSessionSortRank(a.productionSession) - getSessionSortRank(b.productionSession);
    if (sessionDiff !== 0) return sessionDiff;

    return Number(a.id) - Number(b.id);
  })[0];
}

/**
 * Case-insensitive filter across show title, season, location, status, and session label.
 */
export function filterShowsByQuery<T extends SwitcherShow>(shows: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return shows;
  return shows.filter((s) => {
    const haystack = [
      s.title,
      s.season,
      s.location,
      s.status,
      s.productionSession,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  });
}
