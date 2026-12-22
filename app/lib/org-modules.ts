// app/lib/org-modules.ts
// Pure types and helpers for org-level workspace module toggles
// and the Google Drive-style 3x3 waffle app switcher.

export const ORG_MODULE_KEYS = ["theater", "education", "rentals", "worship"] as const;
export type OrgModuleKey = (typeof ORG_MODULE_KEYS)[number];

export interface OrgModules {
  theater: boolean;
  education: boolean;
  rentals: boolean;
  worship: boolean;
}

export const DEFAULT_ORG_MODULES: OrgModules = {
  theater: true,
  education: true,
  rentals: true,
  worship: true,
};

export interface OrgModuleMeta {
  key: OrgModuleKey;
  label: string;
  shortLabel: string;
  description: string;
  landingHref: string;
  accentClass: string;
  badgeBgClass: string;
}

export const ORG_MODULE_META: Record<OrgModuleKey, OrgModuleMeta> = {
  theater: {
    key: "theater",
    label: "Theater & Productions",
    shortLabel: "Theater",
    description: "Shows, casting, rehearsals, scripts, blocking, tech week, and box office.",
    landingHref: "/",
    accentClass: "text-blue-600 dark:text-blue-400",
    badgeBgClass: "bg-blue-500/15 border-blue-500/30",
  },
  education: {
    key: "education",
    label: "Academy & Education",
    shortLabel: "Academy",
    description: "Classes, semester planner, proposals, faculty portal, and instructor hiring.",
    landingHref: "/education",
    accentClass: "text-pink-600 dark:text-pink-400",
    badgeBgClass: "bg-pink-500/15 border-pink-500/30",
  },
  rentals: {
    key: "rentals",
    label: "Rentals & Inventory",
    shortLabel: "Rentals",
    description: "Props & costume inventory, outbound rental orders, and renter CRM.",
    landingHref: "/rentals/orders",
    accentClass: "text-amber-600 dark:text-amber-400",
    badgeBgClass: "bg-amber-500/15 border-amber-500/30",
  },
  worship: {
    key: "worship",
    label: "Worship Presenter",
    shortLabel: "Worship",
    description: "Song library, service plans, live slide projection, and stage confidence displays.",
    landingHref: "/present/plan",
    accentClass: "text-indigo-600 dark:text-indigo-400",
    badgeBgClass: "bg-indigo-500/15 border-indigo-500/30",
  },
};

/**
 * Normalizes a partial or unknown DB JSONB value into a complete OrgModules object.
 * Missing keys default to `true` so existing organizations never lose access to links.
 */
export function normalizeOrgModules(input?: Partial<OrgModules> | null): OrgModules {
  if (!input || typeof input !== "object") {
    return { ...DEFAULT_ORG_MODULES };
  }
  return {
    theater: input.theater !== false,
    education: input.education !== false,
    rentals: input.rentals !== false,
    worship: input.worship !== false,
  };
}

export function isModuleEnabled(
  modules: Partial<OrgModules> | null | undefined,
  key: OrgModuleKey
): boolean {
  const normalized = normalizeOrgModules(modules);
  return Boolean(normalized[key]);
}

export function getEnabledModuleList(
  modules: Partial<OrgModules> | null | undefined
): OrgModuleKey[] {
  const normalized = normalizeOrgModules(modules);
  return ORG_MODULE_KEYS.filter((key) => normalized[key]);
}

/**
 * The 3x3 waffle app switcher only appears when 2 or more modules are enabled.
 */
export function shouldShowWaffleSwitcher(
  modules: Partial<OrgModules> | null | undefined
): boolean {
  return getEnabledModuleList(modules).length >= 2;
}

/**
 * Resolves a safe active module given the user's stored preference and the org's enabled modules.
 * Falls back to the first enabled module if the preferred one is disabled.
 */
export function resolveActiveModule(
  preferred: OrgModuleKey | string | null | undefined,
  modules: Partial<OrgModules> | null | undefined
): OrgModuleKey {
  const enabled = getEnabledModuleList(modules);
  if (
    preferred &&
    (ORG_MODULE_KEYS as readonly string[]).includes(preferred) &&
    enabled.includes(preferred as OrgModuleKey)
  ) {
    return preferred as OrgModuleKey;
  }
  return enabled[0] ?? "theater";
}

export function inferModuleFromPath(pathname: string | null | undefined): OrgModuleKey | null {
  if (!pathname) return null;
  const lower = pathname.toLowerCase();
  if (/\/education(\/|$)/.test(lower)) return "education";
  if (/\/(rentals|inventory)(\/|$)/.test(lower)) return "rentals";
  if (/\/present(\/|$)/.test(lower)) return "worship";
  return null;
}

export function getActiveModuleStorageKey(tenantSlug: string | null | undefined): string {
  const clean = (tenantSlug || "default").trim().toLowerCase() || "default";
  return `staged:active-module:${clean}`;
}
