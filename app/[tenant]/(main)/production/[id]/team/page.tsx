import React from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  getCreativeTeam,
  getPeople,
  getShowById,
  getStaffPositions,
  getUserProductionRole,
  getUserProfile,
} from "@/app/lib/baserow";
import { requireAuthenticatedUser } from "@/app/lib/auth-guard";
import { canViewContactInfo, isAdminRole } from "@/app/lib/permissions";
import { canSimulateInTenant, resolveTenantScopedRole } from "@/app/lib/p0-auth";
import { SIM_GLOBAL_ROLE_COOKIE, SIM_PROD_ROLE_COOKIE } from "@/app/lib/simulation-cookies";
import ProductionTeamManager, {
  type TeamMemberItem,
} from "@/app/components/production/ProductionTeamManager";
import ParentThemeToggle from "@/app/components/ParentThemeToggle";

export const dynamic = "force-dynamic";

export default async function TeamListPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}) {
  const { tenant, id } = await params;
  const productionId = parseInt(id, 10);
  if (!Number.isFinite(productionId) || productionId <= 0) {
    return (
      <main className="min-h-[60vh] bg-zinc-950 flex items-center justify-center p-10 text-white">
        <p className="font-bold">Invalid production.</p>
      </main>
    );
  }

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) redirect("/login");

  const session = await auth();
  const realSessionRole = (session?.user as { role?: string } | undefined)?.role || "Guest";
  const sessionUserId = Number((session?.user as { id?: string | number } | undefined)?.id);

  const [show, team, userProfile] = await Promise.all([
    getShowById(tenant, productionId),
    getCreativeTeam(tenant, productionId),
    session?.user?.email ? getUserProfile(tenant, session.user.email) : Promise.resolve(null),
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
  const cookieStore = await cookies();
  const simGlobalCookie = canSimulate ? cookieStore.get(SIM_GLOBAL_ROLE_COOKIE)?.value || null : null;
  const simProdCookie = canSimulate ? cookieStore.get(SIM_PROD_ROLE_COOKIE)?.value || null : null;
  const effectiveGlobalRole = simGlobalCookie || realGlobalRole;

  let effectiveProductionRole: string | null = null;
  if (simProdCookie !== null) {
    effectiveProductionRole = simProdCookie === "None" ? null : simProdCookie;
  } else if (!simGlobalCookie && !canViewContactInfo(effectiveGlobalRole)) {
    const numericUserId = Number(userProfile?.id || sessionUserId);
    if (Number.isFinite(numericUserId) && numericUserId > 0 && Number.isFinite(productionId) && productionId > 0) {
      effectiveProductionRole = await getUserProductionRole(tenant, numericUserId, productionId).catch(() => null);
    }
  }

  const canManage = isAdminRole(effectiveGlobalRole);
  const canSeeContact = canViewContactInfo(effectiveGlobalRole, effectiveProductionRole);
  const [people, staffPositions] = canManage
    ? await Promise.all([
        getPeople(tenant).catch(() => []),
        getStaffPositions(tenant).catch(() => []),
      ])
    : [[], []];

  const extractString = (val: unknown): string => {
    if (!val) return "";
    if (typeof val === "string") return val;
    if (typeof val === "number" || typeof val === "boolean") return String(val);
    if (Array.isArray(val)) {
      return val
        .map((item) => {
          if (item && typeof item === "object" && "value" in item) {
            return extractString((item as { value?: unknown }).value);
          }
          return typeof item === "string" ? item : "";
        })
        .join(", ");
    }
    if (typeof val === "object" && "value" in val) {
      return extractString((val as { value?: unknown }).value);
    }
    return "";
  };

  type LegacyTeamMember = {
    id?: number | string;
    personId?: number | string | null;
    positionId?: number | string | null;
    name?: string;
    role?: unknown;
    roleName?: unknown;
    email?: unknown;
    phone?: unknown;
    Email?: unknown;
    Phone?: unknown;
    headshot?: unknown;
    Headshot?: unknown;
    personName?: unknown;
    Person?: unknown;
    person?: unknown;
    position?: unknown;
    Position?: unknown;
    assignment?: unknown;
    Assignment?: unknown;
    field_5847?: unknown;
  };

  const teamList: TeamMemberItem[] = ((team || []) as LegacyTeamMember[]).map((member) => {
    let headshotUrl: string | null = null;
    const rawHeadshot = member.headshot || member.Headshot;
    if (Array.isArray(rawHeadshot)) {
      const first = rawHeadshot[0];
      if (first && typeof first === "object" && "url" in first && typeof first.url === "string") {
        headshotUrl = first.url;
      }
    } else if (typeof rawHeadshot === "string") {
      headshotUrl = rawHeadshot;
    }

    let extractedName = extractString(member.personName || member.Person || member.person || member.name);
    let extractedRole = extractString(member.position || member.Position || member.role || member.roleName);

    if (!extractedName || !extractedRole) {
      const rawAssignment = extractString(member.assignment || member.Assignment || member.field_5847);
      if (rawAssignment) {
        const parts = rawAssignment.split(" - ");
        if (!extractedName && parts.length > 0) extractedName = parts[0].trim();
        if (!extractedRole && parts.length > 1) extractedRole = parts[1].trim();
      }
    }

    return {
      id: Number(member.id),
      personId: member.personId ? Number(member.personId) : null,
      positionId: member.positionId ? Number(member.positionId) : null,
      name: extractedName || "Unknown Team Member",
      roleName: extractedRole || "Unknown Role",
      headshot: headshotUrl,
      email: canSeeContact ? extractString(member.email || member.Email) : "",
      phone: canSeeContact ? extractString(member.phone || member.Phone) : "",
    };
  });

  return (
    <div className="space-y-2">
      <div className="max-w-7xl mx-auto px-4 md:px-6 pt-3 flex justify-end">
        <ParentThemeToggle variant="compact" />
      </div>
      <ProductionTeamManager
      tenant={tenant}
      productionId={productionId}
      showTitle={show?.title || "Production"}
      canManage={canManage}
      initialTeam={teamList}
      people={
        canManage
          ? (people || []).map((p) => ({
              id: Number(p.id),
              name: p.name || "Unnamed",
              email: p.email || "",
              phone: p.phone || "",
            }))
          : []
      }
      staffPositions={(staffPositions || []).map((pos) => ({
        id: Number(pos.id),
        name: pos.name || "Staff",
        department: pos.department || "",
      }))}
    />
    </div>
  );
}
