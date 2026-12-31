import QaReseedButton from "@/app/components/settings/QaReseedButton";
import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { 
  getUserProfile, 
  getAllShows, 
  getActiveProduction, 
  getUserProductionRole,
  getPeople,
  getSeasons,
  getMasterShows,
  getStaffPositions,
  getAuditionSlots,
  getCreativeTeam
} from "@/app/lib/baserow";
import { isAdminRole, isStaffRole } from "@/app/lib/permissions";
import { isPostgresEnabled } from "@/db";
import { getOrganizationBillingPg, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { normalizeOrgModules } from "@/app/lib/org-modules";
import { getFamilySignedAgreementsPg } from "@/app/lib/db/casting-repo";
import SettingsClient from "@/app/components/settings/SettingsClient";
import PlatformAdminPanel from "@/app/components/settings/PlatformAdminPanel";
import DuplicatePeoplePanel from "@/app/components/settings/DuplicatePeoplePanel";

// 🟢 FIX 1: Add `params` to the component signature
export default async function SettingsPage(
  props: { 
    params: Promise<{ tenant: string }> 
  }
) {
  const params = await props.params;
  const session = await auth();

  if (!session?.user?.email) {
    redirect("/login");
  }

  // 🟢 FIX 2: Extract the tenant from the URL parameters
  // Note: If you upgrade to Next.js 15 later, params becomes a Promise (e.g., await params)
  const tenant = params.tenant;

  const cookieStore = await cookies();
  const activeIdCookie = cookieStore.get('active_production_id')?.value;
  const activeId = activeIdCookie ? Number(activeIdCookie) : null;

  // 🟢 FIX 3: Pass the tenant string to EVERY Baserow function
  const [userProfile, allShows, defaultShow] = await Promise.all([
    getUserProfile(tenant, session.user.email),
    getAllShows(tenant),
    !activeId ? getActiveProduction(tenant) : Promise.resolve(null)
  ]);

  const effectiveActiveId = activeId || defaultShow?.id || 0;

  const isAdmin = Boolean(userProfile && isAdminRole(userProfile.role));
  const isStaff = Boolean(userProfile && isStaffRole(userProfile.role));

  const [
    productionRole,
    directoryPeople,
    seasons,
    masterShows,
    staffPositions,
    auditionSlots,
    showTeam,
    orgBilling,
    orgRow,
    signedAgreementsData,
  ] = await Promise.all([
    userProfile && effectiveActiveId
      ? getUserProductionRole(tenant, Number(userProfile.id), effectiveActiveId)
      : Promise.resolve(null),
    isAdmin || isStaff ? getPeople(tenant) : Promise.resolve([]),
    isAdmin ? getSeasons(tenant) : Promise.resolve([]),
    isAdmin ? getMasterShows(tenant) : Promise.resolve([]),
    isAdmin ? getStaffPositions(tenant) : Promise.resolve([]),
    isAdmin && effectiveActiveId ? getAuditionSlots(tenant, effectiveActiveId) : Promise.resolve([]),
    isAdmin && effectiveActiveId ? getCreativeTeam(tenant, effectiveActiveId) : Promise.resolve([]),
    isAdmin && isPostgresEnabled() ? getOrganizationBillingPg(tenant).catch(() => null) : Promise.resolve(null),
    isPostgresEnabled() ? getOrganizationBySlugPg(tenant).catch(() => null) : Promise.resolve(null),
    isPostgresEnabled()
      ? getFamilySignedAgreementsPg(tenant, session.user.email).catch(() => ({
          agreements: [],
          organizationWaiverText: null,
        }))
      : Promise.resolve({ agreements: [], organizationWaiverText: null }),
  ]);

  if (!userProfile) {
    return (
        <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 flex items-center justify-center text-slate-900 dark:text-white">
            <div className="text-center">
                <h1 className="text-xl font-bold">Profile Not Found</h1>
                <p className="text-slate-600 dark:text-zinc-500">Could not find a record for {session.user.email} in this workspace.</p>
                <p className="text-xs text-slate-500 dark:text-zinc-600 mt-2">Please contact your administrator.</p>
            </div>
        </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 p-4 sm:p-6 lg:p-12 text-slate-900 dark:text-white">
      <SettingsClient 
        tenant={tenant}
        shows={allShows} 
        activeId={effectiveActiveId} 
        initialUser={userProfile} 
        realProductionRole={productionRole}
        directoryPeople={directoryPeople}
        seasons={seasons.map((s) => ({ id: s.id, name: s.name }))}
        masterShows={masterShows}
        staffPositions={staffPositions}
        initialSlots={auditionSlots.map((s) => ({
          id: Number(s.id),
          label: `${s.day || ''} ${s.time || ''}`.trim() || 'Slot',
          capacity: s.capacity ?? 0,
          taken: s.taken ?? 0,
          remaining: s.remaining ?? 0,
          isFull: Boolean(s.isFull),
        }))}
        initialTeam={showTeam.map((t) => ({
          id: t.id,
          name: t.name,
          role: t.role,
        }))}
        orgBilling={orgBilling}
        orgEnabledModules={normalizeOrgModules(orgRow?.enabledModules)}
        signedAgreements={signedAgreementsData.agreements}
        organizationWaiverText={signedAgreementsData.organizationWaiverText}
      />
      {isAdmin && (
        <div className="mt-8 space-y-8">
          {tenant === "qa" && process.env.ENABLE_QA_TESTER_LOGIN === "true" && (
            <QaReseedButton tenant={tenant} />
          )}
          <DuplicatePeoplePanel tenant={tenant} />
          <PlatformAdminPanel tenant={tenant} />
        </div>
      )}
    </div>
  );
}