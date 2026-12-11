import { cookies } from "next/headers";
import { auth } from "@/auth";
import {
  getAllShows,
  getAssignments,
  getExistingAuditions,
  getShowById,
  getUserProductionRole,
  getUserProfile,
} from "@/app/lib/baserow";
import { BaserowClient } from "@/app/lib/BaserowClient";
import { getSelectedProduction } from "@/app/lib/production-context";
import { getProductionScriptDocumentPg } from "@/app/lib/db/productions-repo";
import { getFamilyMembers } from "@/app/actions/family";
import { isPostgresEnabled } from "@/db";
import { getProductionAssetsPg } from "@/app/lib/db/operations-repo";
import { getScriptCueFlagsPg } from "@/app/lib/db/show-week-repo";
import { getScriptRevisionsPg } from "@/app/actions/script-revisions";
import { canAccessShowScript, isStaffRole } from "@/app/lib/permissions";
import { canSimulateInTenant, resolveTenantScopedRole } from "@/app/lib/p0-auth";
import { SIM_GLOBAL_ROLE_COOKIE, SIM_PROD_ROLE_COOKIE } from "@/app/lib/simulation-cookies";
import {
  buildCastAttributionMap,
  extractProductionIdFromSlug,
  findAssignedCharacterIdsForUser,
  resolveScriptForProduction,
  slugifyShowTitle,
  type RawCastAssignment,
  type RawRosterEntry,
} from "@/app/lib/script-loader";
import type { ScriptCueFlag } from "@/app/lib/script-cue-helpers";
import type { ScriptRevisionSnapshot } from "@/app/lib/script-revision-helpers";
import type { CharacterCastAttributionMap, ShowScriptDocument } from "@/src/types/script";

export type ScriptPageLoadResult =
  | { status: "unauthenticated" }
  | { status: "forbidden"; productionTitle: string }
  | { status: "not_found" }
  | {
      status: "ok";
      productionId: number | null;
      productionTitle: string;
      script: ShowScriptDocument | null;
      fallbackDriveUrl: string;
      attributionMap: CharacterCastAttributionMap;
      assignedCharacterIds: string[];
      isStaff: boolean;
      cueFlags: ScriptCueFlag[];
      revisions: ScriptRevisionSnapshot[];
    };

export function extractDriveFallbackUrl(
  assets: Array<{ name?: string; link?: string; type?: string }>
): string {
  for (const asset of assets) {
    const link = (asset.link || "").trim();
    if (!/^https?:\/\//i.test(link)) continue;
    const hay = `${asset.name || ""} ${asset.type || ""}`.toLowerCase();
    if (hay.includes("script") || hay.includes("libretto") || link.includes("drive.google.com")) {
      return link;
    }
  }
  return "";
}

export function createDatabaseScriptReader(
  tenant: string,
  productionId: number | null
): () => Promise<string | null> {
  let pending: Promise<string | null> | undefined;

  return () => {
    if (!productionId || !isPostgresEnabled()) return Promise.resolve(null);
    if (!pending) {
      pending = getProductionScriptDocumentPg(tenant, productionId)
        .then((document) => {
          if (!document) return null;
          return typeof document === "string" ? document : JSON.stringify(document);
        })
        .catch(() => null);
    }
    return pending;
  };
}

/**
 * Shared server-side resolver for Show Hub, Family Hub, Blocking Board, and Script pages.
 * Always wires the Postgres `readDatabaseScript` fallback so seeded/database scripts
 * (such as She Stoops to Conquer) agree across every page.
 */
export async function resolveProductionScriptWithDb(
  tenant: string,
  production: { id?: number | string | null; title?: string | null } | null,
  options?: { slugHint?: string | null; fallbackDriveUrl?: string | null }
) {
  const numericId = production?.id != null ? Number(production.id) : Number.NaN;
  const validProdId =
    Number.isInteger(numericId) && numericId > 0 ? numericId : null;
  return resolveScriptForProduction(
    production,
    options?.slugHint ?? null,
    options?.fallbackDriveUrl ?? null,
    { readDatabaseScript: createDatabaseScriptReader(tenant, validProdId) }
  );
}

export async function loadShowScriptPageData(
  tenant: string,
  slugOrId: string
): Promise<ScriptPageLoadResult> {
  const session = await auth();
  if (!session?.user) {
    return { status: "unauthenticated" };
  }

  const sessionUser = session.user as {
    id?: string | number;
    role?: string;
    email?: string | null;
    name?: string | null;
  };
  const userEmail = sessionUser.email || "";
  const realSessionRole = sessionUser.role || "Guest";
  const sessionUserId = Number(sessionUser.id);

  // 1. Resolve production from slug / numeric ID / "active"
  const rawSlug = decodeURIComponent(slugOrId || "").trim();
  const numericId = extractProductionIdFromSlug(rawSlug);
  const normalizedSlug = slugifyShowTitle(rawSlug);

  let production: NonNullable<Awaited<ReturnType<typeof getShowById>>> | null = null;
  if (numericId) {
    production = await getShowById(tenant, numericId).catch(() => null);
  }
  if (!production && rawSlug && rawSlug !== "active") {
    const allShows = await getAllShows(tenant).catch(() => []);
    production =
      allShows.find((s) => {
        const titleSlug = slugifyShowTitle(s.title || "");
        return (
          titleSlug === normalizedSlug ||
          titleSlug.includes(normalizedSlug) ||
          normalizedSlug.includes(titleSlug)
        );
      }) || null;
  }
  if (!production && rawSlug === "active") {
    const selected = await getSelectedProduction(tenant).catch(() => ({ show: null }));
    production = selected.show;
  }

  // Allow direct template slug preview (e.g. /shows/charlie-brown-christmas/script)
  // even before a tenant creates a matching production row. The database
  // script is loaded only after access is allowed.
  const preResolved = await resolveScriptForProduction(production, rawSlug);
  if (!production && !preResolved.script) {
    return { status: "not_found" };
  }

  const productionId = production?.id ? Number(production.id) : null;
  const productionTitle =
    production?.title || preResolved.script?.showTitle || "Production Script";

  // 2. Resolve effective RBAC role (respecting Admin role simulation cookies)
  const cookieStore = await cookies();
  const [userProfile, realProductionRole, familyAuditions, familyMembers] = await Promise.all([
    userEmail ? getUserProfile(tenant, userEmail).catch(() => null) : Promise.resolve(null),
    productionId && !isStaffRole(realSessionRole) && Number.isFinite(sessionUserId) && sessionUserId > 0
      ? getUserProductionRole(tenant, sessionUserId, productionId).catch(() => null)
      : Promise.resolve(null),
    userEmail && productionId
      ? getExistingAuditions(tenant, userEmail, productionId).catch(() => [])
      : Promise.resolve([]),
    userEmail ? getFamilyMembers(tenant, userEmail).catch(() => []) : Promise.resolve([]),
  ]);

  const realGlobalRole = resolveTenantScopedRole({
    sessionRole: realSessionRole,
    profileRole: userProfile?.role,
    preserveNonAdminSessionRole: true,
    fallback: "Guest",
  });
  const canSimulate = canSimulateInTenant({
    sessionRole: realSessionRole,
    profileRole: userProfile?.role,
  });
  const simGlobalCookie = canSimulate
    ? cookieStore.get(SIM_GLOBAL_ROLE_COOKIE)?.value || null
    : null;
  const simProdCookie = canSimulate
    ? cookieStore.get(SIM_PROD_ROLE_COOKIE)?.value || null
    : null;

  const effectiveGlobalRole = simGlobalCookie || realGlobalRole;
  const effectiveProductionRole =
    simProdCookie !== null
      ? simProdCookie === "None"
        ? null
        : simProdCookie
      : simGlobalCookie
      ? null
      : realProductionRole;

  const isStaff = isStaffRole(effectiveGlobalRole, effectiveProductionRole);

  // Determine whether this authenticated user (or one of their household students) is Cast for this production
  const [assignments, roster, showAssets] = await Promise.all([
    productionId ? getAssignments(tenant, productionId).catch(() => []) : Promise.resolve([]),
    productionId ? BaserowClient.getRosterForShow(tenant, productionId).catch(() => []) : Promise.resolve([]),
    productionId && isPostgresEnabled()
      ? getProductionAssetsPg(tenant, productionId).catch(() => [])
      : Promise.resolve([]),
  ]);

  const householdPersonIds = new Set<string>();
  const householdNames = new Set<string>();
  if (userProfile?.id != null) householdPersonIds.add(String(userProfile.id));
  if (sessionUser.id != null) householdPersonIds.add(String(sessionUser.id));
  if (sessionUser.name) householdNames.add(sessionUser.name.trim().toLowerCase());

  const householdRows = familyMembers as Array<{
    id?: number | string | null;
    personId?: number | string | null;
    name?: string | null;
  }>;
  const auditionRows = familyAuditions as Array<{
    studentId?: number | string | null;
    personId?: number | string | null;
    name?: string | null;
    status?: string | null;
  }>;
  for (const m of householdRows) {
    if (m?.id != null) householdPersonIds.add(String(m.id));
    if (m?.personId != null) householdPersonIds.add(String(m.personId));
    if (m?.name) householdNames.add(String(m.name).trim().toLowerCase());
  }
  for (const a of auditionRows) {
    if (a?.studentId != null) householdPersonIds.add(String(a.studentId));
    if (a?.personId != null) householdPersonIds.add(String(a.personId));
    if (a?.name) householdNames.add(String(a.name).trim().toLowerCase());
  }

  const isCastFromAuditions = auditionRows.some(
    (a) => String(a?.status || "").toLowerCase() === "cast"
  );
  const isCastFromAssignments = (assignments as RawCastAssignment[]).some((a) => {
    if (a?.personId != null && householdPersonIds.has(String(a.personId))) return true;
    if (a?.personName && householdNames.has(String(a.personName).trim().toLowerCase())) return true;
    return false;
  });
  const isCastForProduction = isCastFromAuditions || isCastFromAssignments;

  const allowed = canAccessShowScript({
    isAuthenticated: true,
    globalRole: effectiveGlobalRole,
    productionRole: effectiveProductionRole,
    isCastForProduction,
  });

  if (!allowed) {
    return { status: "forbidden", productionTitle };
  }

  const driveFallback = extractDriveFallbackUrl(
    showAssets as Array<{ name?: string; link?: string; type?: string }>
  );
  const readDatabaseScript = createDatabaseScriptReader(
    tenant,
    productionId && Number.isInteger(productionId) && productionId > 0 ? productionId : null
  );
  const [resolved, cueFlags, revisions] = await Promise.all([
    resolveScriptForProduction(production, rawSlug, driveFallback, {
      readDatabaseScript,
    }),
    productionId && isPostgresEnabled()
      ? getScriptCueFlagsPg(tenant, productionId).catch(() => [])
      : Promise.resolve([]),
    productionId && isPostgresEnabled()
      ? getScriptRevisionsPg(tenant, productionId).catch(() => [])
      : Promise.resolve([]),
  ]);

  const attributionMap = resolved.script
    ? buildCastAttributionMap(
        resolved.script.characters,
        assignments as RawCastAssignment[],
        roster as RawRosterEntry[]
      )
    : {};

  const assignedCharacterIds = findAssignedCharacterIdsForUser(
    attributionMap,
    Array.from(householdPersonIds),
    Array.from(householdNames)
  );

  return {
    status: "ok",
    productionId,
    productionTitle,
    script: resolved.script,
    fallbackDriveUrl: resolved.fallbackDriveUrl,
    attributionMap,
    assignedCharacterIds,
    isStaff,
    cueFlags,
    revisions,
  };
}
