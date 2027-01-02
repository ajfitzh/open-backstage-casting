// Household reads for the native Family Hub and Schedule JSON routes.
// Projects only the allowlisted keys from docs/APPLE_EXPANSION_PLAN.md.

import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getFamilyMembersPg } from "@/app/lib/db/casting-repo";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  getFamilyConflictsPg,
  getFamilyHubRehearsalSchedulePg,
} from "@/app/lib/db/phase2-repo";
import { formatTenantDisplayName } from "@/app/lib/tenant-utils";
import {
  EMPTY_CHECK_IN_COUNTS,
  loadEventCheckInCounts,
  type CheckInCountSummary,
} from "@/app/lib/family-hub-check-in";

export interface MobileFamilyMember {
  id: number;
  name: string;
  roles: string[];
}

export interface MobileCalledStudent {
  studentId: number;
  studentName: string;
  roleName: string;
}

export interface MobileRehearsalItem {
  eventId: number;
  productionId: number;
  productionTitle: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  eventType: string;
  location: string;
  calledStudents: MobileCalledStudent[];
  checkedInCount?: number;
  totalCastCount?: number;
}

export interface MobileConflictItem {
  id: number;
  productionId: number;
  productionTitle: string;
  studentId: number;
  studentName: string;
  eventId: number | null;
  eventDate: string | null;
  conflictType: string;
  notes: string;
  submittedVia: string;
  createdAtIso: string;
}

export interface MobileProductionSummary {
  id: number;
  title: string;
  status: string | null;
}

export interface MobileFamilyHub {
  orgName: string;
  members: MobileFamilyMember[];
  rehearsals: MobileRehearsalItem[];
  conflicts: MobileConflictItem[];
  productions?: MobileProductionSummary[];
  checkedInCount: number;
  totalCastCount: number;
}

function personDisplayName(member: {
  fullName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}): string {
  const fullName = (member.fullName || "").trim();
  if (fullName) return fullName;
  const combined = `${member.firstName || ""} ${member.lastName || ""}`.trim();
  return combined || "Student";
}

function projectMember(member: {
  id: number;
  fullName: string;
  firstName: string;
  lastName: string;
  roles: string[] | null;
}): MobileFamilyMember {
  const roles = Array.isArray(member.roles)
    ? member.roles.filter((role) => typeof role === "string" && role.trim().length > 0)
    : [];
  return {
    id: member.id,
    name: personDisplayName(member),
    roles,
  };
}

function projectCalledStudents(
  calledStudents: Array<{
    studentId: number;
    studentName: string;
    roleName: string;
  }>
): MobileCalledStudent[] {
  return calledStudents.map((student) => ({
    studentId: student.studentId,
    studentName: student.studentName,
    roleName: student.roleName,
  }));
}

function projectRehearsal(item: {
  eventId: number;
  productionId: number;
  productionTitle: string;
  eventDate: string;
  startTime: string;
  endTime: string;
  eventType: string;
  location: string;
  calledStudents: Array<{
    studentId: number;
    studentName: string;
    roleName: string;
  }>;
}): MobileRehearsalItem {
  return {
    eventId: item.eventId,
    productionId: item.productionId,
    productionTitle: item.productionTitle,
    eventDate: item.eventDate,
    startTime: item.startTime,
    endTime: item.endTime,
    eventType: item.eventType,
    location: item.location,
    calledStudents: projectCalledStudents(item.calledStudents),
  };
}

function projectConflict(conflict: {
  id: number;
  productionId: number;
  productionTitle: string;
  studentId: number;
  studentName: string;
  eventId: number | null;
  eventDate: string | null;
  conflictType: string;
  notes: string;
  submittedVia: string;
  createdAtIso: string;
}): MobileConflictItem {
  return {
    id: conflict.id,
    productionId: conflict.productionId,
    productionTitle: conflict.productionTitle,
    studentId: conflict.studentId,
    studentName: conflict.studentName,
    eventId: conflict.eventId,
    eventDate: conflict.eventDate,
    conflictType: conflict.conflictType,
    notes: conflict.notes,
    submittedVia: conflict.submittedVia,
    createdAtIso: conflict.createdAtIso,
  };
}

/**
 * Production external ids for the household: the production `baserowId` when
 * set, otherwise the production `id`. Resolved from `schema.assignments` for
 * the people returned by `getFamilyMembersPg`.
 */
async function loadProductionExternalIds(
  organizationId: number,
  memberExternalIds: number[]
): Promise<number[]> {
  const ids = Array.from(
    new Set(memberExternalIds.filter((id) => Number.isInteger(id) && id > 0))
  );
  if (ids.length === 0) return [];

  const db = getDb();
  const peopleRows = await db
    .select({
      id: schema.people.id,
    })
    .from(schema.people)
    .where(
      and(
        eq(schema.people.organizationId, organizationId),
        or(
          inArray(schema.people.baserowId, ids),
          and(isNull(schema.people.baserowId), inArray(schema.people.id, ids))
        )
      )
    );

  const internalPersonIds = peopleRows.map((row) => row.id);
  if (internalPersonIds.length === 0) return [];

  const assignmentRows = await db
    .select({
      productionId: schema.productions.id,
      baserowId: schema.productions.baserowId,
    })
    .from(schema.assignments)
    .innerJoin(
      schema.productions,
      eq(schema.assignments.productionId, schema.productions.id)
    )
    .where(
      and(
        eq(schema.assignments.organizationId, organizationId),
        eq(schema.productions.organizationId, organizationId),
        inArray(schema.assignments.personId, internalPersonIds)
      )
    );

  const externalIds = new Set<number>();
  for (const row of assignmentRows) {
    externalIds.add(row.baserowId ?? row.productionId);
  }
  return Array.from(externalIds);
}

async function loadOrgProductionExternalIds(organizationId: number): Promise<number[]> {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.productions.id,
      baserowId: schema.productions.baserowId,
    })
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, organizationId));

  const externalIds = new Set<number>();
  for (const row of rows) {
    externalIds.add(row.baserowId ?? row.id);
  }
  return Array.from(externalIds);
}

async function loadProductionSummaries(
  organizationId: number,
  externalIds: number[]
): Promise<MobileProductionSummary[]> {
  if (externalIds.length === 0) return [];
  const db = getDb();
  const rows = await db
    .select({
      id: schema.productions.id,
      baserowId: schema.productions.baserowId,
      title: schema.productions.title,
      status: schema.productions.status,
    })
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, organizationId));

  const wanted = new Set(externalIds);
  const seen = new Set<number>();
  const out: MobileProductionSummary[] = [];
  for (const row of rows) {
    const extId = row.baserowId ?? row.id;
    if (!wanted.has(extId) || seen.has(extId)) continue;
    seen.add(extId);
    out.push({
      id: extId,
      title: row.title || `Production ${extId}`,
      status: row.status ?? null,
    });
  }
  out.sort((a, b) => a.title.localeCompare(b.title));
  return out;
}

export async function loadMobileFamilyHub(
  tenantSlug: string,
  email: string,
  options?: { includeAllOrgProductions?: boolean; includeCheckInCounts?: boolean }
): Promise<MobileFamilyHub | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const members = (await getFamilyMembersPg(tenantSlug, email)) ?? [];
  let productionExternalIds = await loadProductionExternalIds(
    org.id,
    members.map((member) => member.id)
  );
  if (options?.includeAllOrgProductions) {
    productionExternalIds = await loadOrgProductionExternalIds(org.id);
  }

  const [rehearsalRows, conflictRows, productions] = await Promise.all([
    getFamilyHubRehearsalSchedulePg(tenantSlug, email, productionExternalIds),
    getFamilyConflictsPg(tenantSlug, email, productionExternalIds),
    loadProductionSummaries(org.id, productionExternalIds),
  ]);

  const projected = rehearsalRows.map(projectRehearsal);
  const includeCheckInCounts = options?.includeCheckInCounts === true;
  const rehearsals = includeCheckInCounts
    ? await attachCheckInCounts(org.id, projected)
    : projected;
  const nextCounts = includeCheckInCounts && rehearsals[0]
    ? {
        checkedInCount: rehearsals[0].checkedInCount ?? 0,
        totalCastCount: rehearsals[0].totalCastCount ?? 0,
      }
    : EMPTY_CHECK_IN_COUNTS;

  return {
    orgName: formatTenantDisplayName(org.slug, org.name),
    members: members.map(projectMember),
    rehearsals,
    conflicts: conflictRows.map(projectConflict),
    productions,
    checkedInCount: nextCounts.checkedInCount,
    totalCastCount: nextCounts.totalCastCount,
  };
}

async function attachCheckInCounts(
  organizationId: number,
  rehearsals: MobileRehearsalItem[]
): Promise<MobileRehearsalItem[]> {
  return Promise.all(
    rehearsals.map(async (rehearsal) => {
      const counts: CheckInCountSummary = await loadEventCheckInCounts({
        organizationId,
        eventExternalId: rehearsal.eventId,
        productionExternalId: rehearsal.productionId,
      });
      return {
        ...rehearsal,
        checkedInCount: counts.checkedInCount,
        totalCastCount: counts.totalCastCount,
      };
    })
  );
}
