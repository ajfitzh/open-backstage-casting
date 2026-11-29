import { auth } from '@/auth';
import { getScenes, getCastDemographics, getAuditionees, getAssignments, getProductionEvents, getUserProfile, getUserProductionRole } from '@/app/lib/baserow';
import { BaserowClient } from '@/app/lib/BaserowClient';
import { getSelectedProduction } from '@/app/lib/production-context';
import { getShowCallerBootstrapPg, getStudentShowPlotsPg } from '@/app/lib/db/show-week-repo';
import { canControlShowWeek, isAdminRole } from '@/app/lib/permissions';
import DashboardClient, { type ShowHubCastMember } from '@/app/components/dashboard/DashboardClient';
import WorkflowProgress from '@/app/components/dashboard/WorkflowProgress';
import ShowCallerDrawer from '@/app/components/show-week/ShowCallerDrawer';

export const dynamic = 'force-dynamic';

export default async function ProductionHubPage({ params }: { params: Promise<{ tenant: string }> | { tenant: string } }) {
  const { tenant } = await params;

  const { show: production } = await getSelectedProduction(tenant);
  
  if (!production) return <div className="p-10 text-zinc-500">No Active Production</div>;

  const session = await auth();
  const userEmail = session?.user?.email || '';
  const sessionRole = (session?.user as { role?: string } | undefined)?.role || '';

  // 🟢 4. Pass the tenant string to ALL the parallel fetchers
  const [scenes, demographics, auditionees, assignments, events, roster, showPlots, userProfile] = await Promise.all([
      getScenes(tenant, production.id),
      getCastDemographics(tenant),
      getAuditionees(tenant, production.id),
      getAssignments(tenant, production.id),
      getProductionEvents(tenant, production.id),
      BaserowClient.getRosterForShow(tenant, production.id).catch(() => []),
      getStudentShowPlotsPg(tenant, production.id).catch(() => []),
      userEmail ? getUserProfile(tenant, userEmail).catch(() => null) : Promise.resolve(null),
  ]);

  const effectiveGlobalRole = userProfile?.role || (isAdminRole(sessionRole) ? sessionRole : '');
  const prodRole =
    userProfile?.id && Number.isFinite(Number(userProfile.id))
      ? await getUserProductionRole(tenant, Number(userProfile.id), production.id).catch(() => null)
      : null;
  const canControlCues = canControlShowWeek(effectiveGlobalRole, prodRole);
  const showCallerData = canControlCues
    ? await getShowCallerBootstrapPg(tenant, production.id).catch(() => null)
    : null;

  const plotByPersonId = new Map<number, { micNumber: string | null; personalProps: string | null; quickChanges: string | null }>();
  for (const plot of showPlots) {
    plotByPersonId.set(plot.personId, {
      micNumber: plot.micNumber,
      personalProps: plot.personalProps,
      quickChanges: plot.quickChanges,
    });
    plotByPersonId.set(plot.externalPersonId, {
      micNumber: plot.micNumber,
      personalProps: plot.personalProps,
      quickChanges: plot.quickChanges,
    });
  }

  // Build deduplicated cast list with headshots and roles for the Show Hub Cast & Roster tab
  const rosterById = new Map<number, any>();
  const rosterByName = new Map<string, any>();
  (roster || []).forEach((member: any) => {
    const idNum = Number(member.id);
    if (Number.isFinite(idNum) && idNum > 0) rosterById.set(idNum, member);
    if (typeof member.name === 'string' && member.name.trim()) {
      rosterByName.set(member.name.trim().toLowerCase(), member);
    }
  });

  const castMap = new Map<string, ShowHubCastMember>();
  (assignments || []).forEach((a: any) => {
    const pid = Number(a.personId);
    const pname = typeof a.personName === 'string' ? a.personName.trim() : '';
    const roleLabel = typeof a.assignment === 'string' ? a.assignment.trim() : '';
    if (!pname && !(Number.isFinite(pid) && pid > 0)) return;

    const matchedRoster =
      (Number.isFinite(pid) && pid > 0 ? rosterById.get(pid) : undefined) ||
      (pname ? rosterByName.get(pname.toLowerCase()) : undefined);

    const key = Number.isFinite(pid) && pid > 0 ? `id:${pid}` : `name:${pname.toLowerCase()}`;
    const existing = castMap.get(key);
    if (existing) {
      if (roleLabel && roleLabel !== 'Unknown Role' && !existing.roles.includes(roleLabel)) {
        existing.roles.push(roleLabel);
      }
    } else {
      const rawAvatar = matchedRoster?.headshotSubmitted ? matchedRoster?.avatar : matchedRoster?.auditionInfo?.avatar ?? null;
      const resolvedId = Number.isFinite(pid) && pid > 0 ? pid : matchedRoster?.id ?? key;
      const numericResolvedId = Number(resolvedId);
      const matchedPlot =
        Number.isFinite(numericResolvedId) && numericResolvedId > 0
          ? plotByPersonId.get(numericResolvedId) ?? null
          : null;
      castMap.set(key, {
        id: resolvedId,
        name: matchedRoster?.name || pname || 'Unknown Actor',
        avatar: rawAvatar || null,
        roles: roleLabel && roleLabel !== 'Unknown Role' ? [roleLabel] : [],
        status: matchedRoster?.status || 'Cast',
        showPlot: matchedPlot,
      });
    }
  });

  const castMembers: ShowHubCastMember[] = Array.from(castMap.values()).sort((a, b) =>
    a.name.localeCompare(b.name)
  );

  const hasOverride = (key: string) => {
     return production.workflowOverrides?.some((tag: any) => tag.value === key);
  };

  const workflowStatus = {
      hasAuditions: auditionees.length > 5 || hasOverride('Auditions'),
      hasCallbacks: assignments.length > 0 || hasOverride('Callbacks'), 
      hasCast: assignments.length > 0 || hasOverride('Casting'),
      hasPoints: scenes.some((s: any) => s.load && (s.load.music > 0 || s.load.dance > 0 || s.load.block > 0)) || hasOverride('Calibration'),
      hasSchedule: events.length > 0 || hasOverride('Scheduling')
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 bg-zinc-950 min-h-full text-white pb-24">
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6 sm:mb-8">
         <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{production.title} Production Hub</h1>
            <p className="text-zinc-400 text-sm mt-1">Real-time status tracking and analytics</p>
         </div>
         {showCallerData && (
           <ShowCallerDrawer
             tenant={tenant}
             productionId={production.id}
             productionTitle={production.title}
             scenes={showCallerData.scenes}
             cast={showCallerData.cast}
             initialLiveState={showCallerData.liveState}
           />
         )}
      </div>

      <DashboardClient 
        scenes={scenes} 
        demographics={demographics}
        castMembers={castMembers}
        productionId={production.id}
        tenant={tenant}
        canEditTechPlot={canControlCues}
      />
      
      <div className="mt-12 pt-10 border-t border-white/10">
         <h3 className="text-xs font-semibold uppercase text-zinc-400 mb-4 tracking-wider">Global Progress</h3>
         <WorkflowProgress status={workflowStatus} productionId={production.id} />
      </div>
    </div>
  );
}