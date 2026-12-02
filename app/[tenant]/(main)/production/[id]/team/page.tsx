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

export const dynamic = "force-dynamic";

export default async function TeamListPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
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

  const extractString = (val: any) => {
    if (!val) return "";
    if (typeof val === "string") return val;
    if (Array.isArray(val)) return val.map((item: any) => item.value || item).join(", ");
    if (typeof val === "object") return val.value || "";
    return String(val);
  };

  const teamList: TeamMemberItem[] = (team || []).map((member: any) => {
    let headshotUrl = null;
    const rawHeadshot = member.headshot || member.Headshot;
    if (Array.isArray(rawHeadshot) && rawHeadshot.length > 0) {
      headshotUrl = rawHeadshot[0].url;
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
    <ProductionTeamManager
      tenant={tenant}
      productionId={productionId}
      showTitle={show?.title || "Production"}
      canManage={canManage}
      initialTeam={teamList}
      people={
        canManage
          ? (people || []).map((p: any) => ({
              id: Number(p.id),
              name: p.name || "Unnamed",
              email: p.email || "",
              phone: p.phone || "",
            }))
          : []
      }
      staffPositions={(staffPositions || []).map((pos: any) => ({
        id: Number(pos.id),
        name: pos.name || pos.roleName || "Staff",
        department: pos.department || "",
      }))}
    />
  );
}
