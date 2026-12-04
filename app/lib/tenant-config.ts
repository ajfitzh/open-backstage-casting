// app/lib/tenant-config.ts

const MASTER_REGISTRY_TABLE_ID = process.env.NEXT_PUBLIC_MASTER_REGISTRY_TABLE_ID; 
const BASE_URL = (process.env.NEXT_PUBLIC_BASEROW_URL || "https://api.baserow.io").replace(/\/$/, "");
const API_TOKEN = process.env.BASEROW_API_TOKEN || process.env.NEXT_PUBLIC_BASEROW_TOKEN;

// 🟢 THE BYPASS: A safe dummy configuration for non-tenant routes
const SYSTEM_DUMMY_CONFIG = {
    TENANT_NAME: null as string | null,
    PEOPLE: "0", PRODUCTIONS: "0", ASSIGNMENTS: "0", COMMITTEE_PREFS: "0",
    COMMITTEE_REPORTS: "0", STAFF_INTEREST: "0",
    CONFLICTS: "0", EVENTS: "0", SCENES: "0", SCENE_ASSIGNMENTS: "0",
    AUDITIONS: "0", CLASSES: "0", VENUES: "0", PERFORMANCES: "0",
    SPACES: "0", RENTAL_RATES: "0", SEASONS: "0", BLUEPRINT_ROLES: "0",
    SCHEDULE_SLOTS: "0", ASSETS: "0", SHOW_TEAM: "0", MASTER_SHOW_DB: "0",
    SIGNATURES: "0", STATS: "0", ROLES_POSITIONS: "0", MEASUREMENTS: "0",
    GARMENT_INVENTORY: "0", STUDENT_BIO: "0", ATTENDANCE: "0",
    REQUIREMENTS: "0", FAMILIES: "0", SEATS: "0",
    AUDITION_SLOTS: "0", // 🟢 Added to dummy config
};

export async function getTenantTableConfig(tenantSlug: string) {
  const cleanSlug = (tenantSlug || "").trim();

  // 🟢 1. CATCH MARKETING & SYSTEM ROUTES
  // If the middleware feeds us these system routes, return the dummy config
  if (!cleanSlug || ["(marketing)", "marketing", "www", "home", "login", "api"].includes(cleanSlug)) {
    return SYSTEM_DUMMY_CONFIG;
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  const usePostgresFirst =
    Boolean(databaseUrl) &&
    process.env.DATA_BACKEND?.trim().toLowerCase() !== "baserow";

  // 🟢 2. POSTGRES-FIRST TENANT LOOKUP (with tagged Next.js cache)
  // Whenever DATABASE_URL is set, query the Postgres organizations table first
  // without requiring legacy Baserow Master Registry env vars or calling api.baserow.io.
  if (usePostgresFirst) {
    try {
      const normalizedSlug = cleanSlug.toLowerCase();
      const {
        TENANT_CONFIG_REVALIDATE_SECONDS,
        runWithTaggedCache,
        tenantConfigCacheTag,
      } = await import("./cache-tags.ts");

      const org = await runWithTaggedCache(
        ["tenant-config", normalizedSlug],
        [tenantConfigCacheTag(normalizedSlug)],
        TENANT_CONFIG_REVALIDATE_SECONDS,
        async () => {
          const [{ getDb, schema }, { eq }] = await Promise.all([
            import("../../db/index.ts"),
            import("drizzle-orm"),
          ]);
          const db = getDb();
          const [row] = await db
            .select({ name: schema.organizations.name })
            .from(schema.organizations)
            .where(eq(schema.organizations.slug, normalizedSlug))
            .limit(1);
          return row ? { name: row.name?.trim() || null } : null;
        }
      );

      if (org) {
        return {
          ...SYSTEM_DUMMY_CONFIG,
          TENANT_NAME: org.name,
        };
      }
    } catch (err) {
      console.error(`[Tenant Config] Postgres lookup failed for ${cleanSlug}:`, err);
    }
  }

  // 🟢 3. BASEROW REST FALLBACK
  // Only fall back to Baserow REST if DATABASE_URL is unset, or if Postgres returned no match
  // and Baserow env vars are present.
  const masterRegistryTableId =
    process.env.NEXT_PUBLIC_MASTER_REGISTRY_TABLE_ID?.trim() || MASTER_REGISTRY_TABLE_ID;
  const baseUrl = (
    process.env.NEXT_PUBLIC_BASEROW_URL || BASE_URL || "https://api.baserow.io"
  ).replace(/\/$/, "");
  const apiToken =
    process.env.BASEROW_API_TOKEN?.trim() ||
    process.env.NEXT_PUBLIC_BASEROW_TOKEN?.trim() ||
    API_TOKEN;

  if (usePostgresFirst) {
    if (!masterRegistryTableId || !apiToken) {
      throw new Error(`[Tenant Config Error] Tenant "${cleanSlug}" not found in Master Registry.`);
    }
  } else if (!masterRegistryTableId) {
    throw new Error("Missing NEXT_PUBLIC_MASTER_REGISTRY_TABLE_ID");
  }

  const url = `${baseUrl}/api/database/rows/table/${masterRegistryTableId}/?filter__Slug__equal=${encodeURIComponent(cleanSlug)}&user_field_names=true`;

  const res = await fetch(url, {
    headers: { "Authorization": `Token ${apiToken}` },
    next: { revalidate: 3600 } 
  });

  if (!res.ok) throw new Error(`Failed to fetch tenant registry for ${cleanSlug}`);

  const data = await res.json();

  if (!data.results || data.results.length === 0) {
    throw new Error(`[Tenant Config Error] Tenant "${cleanSlug}" not found in Master Registry.`);
  }

  const tenantRow = data.results[0];

  // Perfectly mapped to your specific schema keys, while aliasing to match baserow.ts
  return {
    ...SYSTEM_DUMMY_CONFIG,
    TENANT_NAME: tenantRow.Name || tenantRow.NAME || null,

    // Direct matches
    PEOPLE: tenantRow.PEOPLE || null,
    PRODUCTIONS: tenantRow.PRODUCTIONS || null,
    ASSIGNMENTS: tenantRow.ASSIGNMENTS || null,
    COMMITTEE_PREFS: tenantRow.COMMITTEE_PREFS || null,
    COMMITTEE_REPORTS: tenantRow.COMMITTEE_REPORTS || null,
    STAFF_INTEREST: tenantRow.STAFF_INTEREST || null,
    CONFLICTS: tenantRow.CONFLICTS || null,
    EVENTS: tenantRow.EVENTS || null,
    SCENES: tenantRow.SCENES || null,
    SCENE_ASSIGNMENTS: tenantRow.SCENE_ASSIGNMENTS || null,
    AUDITIONS: tenantRow.AUDITIONS || null,
    CLASSES: tenantRow.CLASSES || null,
    VENUES: tenantRow.VENUES || null,
    PERFORMANCES: tenantRow.PERFORMANCES || null,
    SPACES: tenantRow.SPACES || null,

    // 🟢 NEW TABLE ADDED: Will check the registry first, but safely fall back to 772
    AUDITION_SLOTS: tenantRow.AUDITION_SLOTS || 772,

    // ALIASES (These fix the TypeScript errors!)
    RENTAL_RATES: tenantRow.RATES || null,
    SEASONS: tenantRow.SESSIONS || null,
    BLUEPRINT_ROLES: tenantRow.ROLES || null,
    SCHEDULE_SLOTS: tenantRow.SLOTS || null,
    ASSETS: tenantRow.RESOURCES || null,
    SHOW_TEAM: tenantRow.TEAM_ASSIGNMENTS || null,

    // Extras you might need later
    MASTER_SHOW_DB: tenantRow.MASTER_SHOW_DB || null,
    SIGNATURES: tenantRow.SIGNATURES || null,
    STATS: tenantRow.STATS || null,
    ROLES_POSITIONS: tenantRow.ROLES_POSITIONS || null,
    MEASUREMENTS: tenantRow.MEASUREMENTS || null,
    GARMENT_INVENTORY: tenantRow.GARMENT_INVENTORY || null,
    STUDENT_BIO: tenantRow.STUDENT_BIO || null,
    ATTENDANCE: tenantRow.ATTENDANCE || null,
    REQUIREMENTS: tenantRow.REQUIREMENTS || null,
    FAMILIES: tenantRow.FAMILIES || null,
    SEATS: tenantRow.SEATS || null,
  };
}