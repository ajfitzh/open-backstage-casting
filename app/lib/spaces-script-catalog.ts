import {
  hasPermission,
  isPlatformAdminRole,
  isStaffRole,
} from "./permissions.ts";
import type { PrivateSpacesObjectSummary } from "./spaces-private.ts";

export interface SpacesScriptCatalogItem {
  key: string;
  slug: string;
  title: string;
  sizeBytes: number;
  updatedAt: string | null;
  inLibrary: boolean;
}

const UPPERCASE_WORDS = new Set(["wc", "hs", "mti", "jr", "ii", "iii", "iv"]);

export function formatSlugAsTitle(slug: string): string {
  return String(slug || "")
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => {
      const lower = word.toLowerCase();
      if (UPPERCASE_WORDS.has(lower)) {
        return lower === "jr" ? "Jr." : lower.toUpperCase();
      }
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

function normalizeMatchKey(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
}

/**
 * Filters raw Spaces `scripts/` object metadata down to top-level structured script JSONs
 * (ignoring `scripts/music/*`, `*.report.json`, and `*.template.json`), sorted newest first.
 */
export function buildSpacesScriptCatalog(
  objects: ReadonlyArray<PrivateSpacesObjectSummary>,
  existingLibraryTitles: ReadonlyArray<string> = []
): SpacesScriptCatalogItem[] {
  const existingKeys = new Set(existingLibraryTitles.map(normalizeMatchKey).filter(Boolean));
  const items: SpacesScriptCatalogItem[] = [];

  for (const obj of objects) {
    const key = String(obj.key || "").trim();
    const match = key.match(/^scripts\/([^/]+)\.json$/i);
    if (!match) continue;
    const slug = match[1];
    if (slug.endsWith(".report") || slug.endsWith(".template")) continue;

    const title = formatSlugAsTitle(slug);
    items.push({
      key,
      slug,
      title,
      sizeBytes: Math.max(0, Number(obj.size) || 0),
      updatedAt: obj.lastModified ?? null,
      inLibrary: existingKeys.has(normalizeMatchKey(slug)) || existingKeys.has(normalizeMatchKey(title)),
    });
  }

  return items.sort((a, b) => {
    const at = a.updatedAt ? Date.parse(a.updatedAt) : 0;
    const bt = b.updatedAt ? Date.parse(b.updatedAt) : 0;
    if (bt !== at) return bt - at;
    return a.title.localeCompare(b.title);
  });
}

/**
 * Read-only Script Library browse access for staff, admins, and authorized volunteers
 * (excludes plain Parent/Guardian accounts and anonymous users).
 */
export function canBrowseScriptLibrary(input: {
  sessionRole?: string | string[] | null;
  tenantRoles?: string | string[] | null;
}): boolean {
  if (isPlatformAdminRole(input.sessionRole)) return true;
  if (isPlatformAdminRole(input.tenantRoles)) return true;
  return isStaffRole(input.tenantRoles);
}

/**
 * Write access (upload, attach, archive, delete) stays restricted to admins & manage_casting roles.
 */
export function canManageScriptLibrary(input: {
  sessionRole?: string | string[] | null;
  tenantRoles?: string | string[] | null;
}): boolean {
  if (isPlatformAdminRole(input.sessionRole)) return true;
  if (isPlatformAdminRole(input.tenantRoles)) return true;
  return hasPermission(input.tenantRoles ?? [], null, "manage_casting");
}
