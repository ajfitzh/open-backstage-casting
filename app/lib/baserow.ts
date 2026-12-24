// app/lib/baserow.ts
// Legacy-named data access facade backed strictly by PostgreSQL (Neon + Drizzle).
// Prefer importing directly from `@/app/lib/db/*` in new code.

import {
  createGoogleUserPg,
  findUserByEmailPg,
  getPeoplePg,
  getUserProfilePg,
} from "@/app/lib/db/core-repo";
import {
  getActiveProductionPg,
  getAllShowsPg,
  getAuditionProductionPg,
  getCreativeTeamPg,
  getMasterShowsPg,
  getSeasonsPg,
  getShowByIdPg,
  getStaffPositionsPg,
  getUserProductionRolePg,
} from "@/app/lib/db/productions-repo";
import {
  getAssignmentsPg,
  getAuditioneesPg,
  getAuditionSlotsPg,
  getExistingAuditionsPg,
} from "@/app/lib/db/casting-repo";
import {
  getCastDemographicsPg,
  getCommitteeDataPg,
  getComplianceDataPg,
  getProductionAssetsPg,
  getProductionConflictsPg,
  getProductionEventsPg,
  getScenesPg,
  saveScheduleBatchPg,
} from "@/app/lib/db/operations-repo";
import {
  getClassesPg,
  getClassRosterPg,
} from "@/app/lib/db/wardrobe-academy-repo";

// ==============================================================================
// 🎓 EDUCATION & VENUES
// ==============================================================================

export async function getClasses(tenant: string) {
  return (await getClassesPg(tenant)) ?? [];
}

export async function getClassRoster(tenant: string, classId: string) {
  if (!classId) return [];
  return (await getClassRosterPg(tenant, Number(classId))) ?? [];
}

// ==============================================================================
// 🎭 PRODUCTIONS & SEASONS
// ==============================================================================

export async function getAuditionProduction(tenant: string) {
  return (await getAuditionProductionPg(tenant)) ?? null;
}

export async function getActiveProduction(tenant: string) {
  return (await getActiveProductionPg(tenant)) ?? null;
}

export async function getSeasons(tenant: string) {
  return (await getSeasonsPg(tenant)) ?? [];
}

export async function getShowById(tenant: string, id: string | number) {
  return (await getShowByIdPg(tenant, id)) ?? null;
}

export async function getAllShows(tenant: string) {
  return (await getAllShowsPg(tenant)) ?? [];
}

// ==============================================================================
// 👥 PEOPLE DIRECTORY (with short in-memory TTL cache)
// ==============================================================================

const PEOPLE_CACHE_TTL_MS = 30_000;
type PeopleDirectory = NonNullable<Awaited<ReturnType<typeof getPeoplePg>>>;
const peopleCache = new Map<string, { expiresAt: number; data: PeopleDirectory }>();

export function invalidatePeopleCache(tenant?: string) {
  if (tenant) peopleCache.delete(tenant);
  else peopleCache.clear();
}

export async function getPeople(tenant: string) {
  const cached = peopleCache.get(tenant);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const pgPeople = (await getPeoplePg(tenant)) ?? [];
  peopleCache.set(tenant, { expiresAt: Date.now() + PEOPLE_CACHE_TTL_MS, data: pgPeople });
  return pgPeople;
}

// ==============================================================================
// 🎬 CASTING, ROLES, SCENES & SCHEDULE
// ==============================================================================

export async function saveScheduleBatch(
  tenant: string,
  productionId: number,
  newSlots: Parameters<typeof saveScheduleBatchPg>[2]
) {
  const res = await saveScheduleBatchPg(tenant, productionId, newSlots);
  return Boolean(res?.success);
}

export async function getScenes(tenant: string, productionId?: number) {
  return (await getScenesPg(tenant, productionId)) ?? [];
}

export async function getProductionEvents(tenant: string, productionId: number) {
  return (await getProductionEventsPg(tenant, productionId)) ?? [];
}

export async function getProductionAssets(tenant: string, productionId?: number) {
  return (await getProductionAssetsPg(tenant, productionId)) ?? [];
}

export async function getCastDemographics(tenant: string) {
  return (await getCastDemographicsPg(tenant)) ?? [];
}

export async function getAssignments(tenant: string, productionId?: number) {
  return (await getAssignmentsPg(tenant, productionId)) ?? [];
}

export async function getCreativeTeam(tenant: string, productionId?: number) {
  return (await getCreativeTeamPg(tenant, productionId)) ?? [];
}

export async function getProductionConflicts(tenant: string, productionId: number) {
  return (await getProductionConflictsPg(tenant, productionId)) ?? [];
}

export async function getCommitteeData(tenant: string, productionId?: number) {
  return (await getCommitteeDataPg(tenant, productionId)) ?? [];
}

export async function getCommitteePreferences(tenant: string) {
  return (await getCommitteeDataPg(tenant)) ?? [];
}

export async function getConflicts(tenant: string, id?: string | number) {
  return (await getProductionConflictsPg(tenant, id ? Number(id) : undefined)) ?? [];
}

export async function getComplianceData(tenant: string, productionId?: number) {
  return (await getComplianceDataPg(tenant, productionId)) ?? [];
}

// ==============================================================================
// 🎤 AUDITIONS (READ & WRITE)
// ==============================================================================

export async function getAuditionSlots(tenant: string, productionId: number) {
  return (await getAuditionSlotsPg(tenant, productionId)) ?? [];
}

export async function getAuditionees(tenant: string, productionId?: number) {
  return (await getAuditioneesPg(tenant, productionId)) ?? [];
}

export async function updateAuditionSlot(
  tenant: string,
  rowId: number,
  data: Record<string, unknown>
) {
  const { updateAuditionSlotLegacyPg } = await import("@/app/lib/db/audition-panel-repo");
  return await updateAuditionSlotLegacyPg(tenant, rowId, data);
}

// ==============================================================================
// 🔐 AUTHENTICATION & USER
// ==============================================================================

export async function findUserByEmail(tenant: string, email: string) {
  return (await findUserByEmailPg(tenant, email)) ?? null;
}

export async function verifyUserCredentials(tenant: string, email: string, _password: string) {
  const user = await findUserByEmail(tenant, email);
  if (!user) return null;
  return user;
}

export async function getUserProfile(tenant: string, email: string) {
  return (await getUserProfilePg(tenant, email)) ?? null;
}

export async function getUserProductionRole(
  tenant: string,
  userId: number,
  productionId: number
) {
  return (await getUserProductionRolePg(tenant, userId, productionId)) ?? null;
}

export async function createGoogleUser(
  tenant: string,
  googleUser: Parameters<typeof createGoogleUserPg>[1]
) {
  return (await createGoogleUserPg(tenant, googleUser)) ?? null;
}

export async function getExistingAuditions(tenant: string, email: string, productionId: number) {
  if (!email) return [];
  return (await getExistingAuditionsPg(tenant, email, productionId)) ?? [];
}

export async function getMasterShows(tenant: string) {
  return (await getMasterShowsPg(tenant)) ?? [];
}

export async function getStaffPositions(tenant: string) {
  return (await getStaffPositionsPg(tenant)) ?? [];
}
