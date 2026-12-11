import Link from 'next/link';
import { BookOpen, SlidersHorizontal } from 'lucide-react';
import { auth } from '@/auth';
import { getScenes, getCastDemographics, getAuditionees, getAssignments, getProductionEvents, getUserProfile, getUserProductionRole } from '@/app/lib/baserow';
import { BaserowClient } from '@/app/lib/BaserowClient';
import { getSelectedProduction } from '@/app/lib/production-context';
import { getShowCallerBootstrapPg, getStudentShowPlotsPg } from '@/app/lib/db/show-week-repo';
import { getProductionAssetsPg } from '@/app/lib/db/operations-repo';
import { isPostgresEnabled } from '@/db';
import { canAccessShowScript, canControlShowWeek, hasPermission, isStaffRole } from '@/app/lib/permissions';
import { resolveTenantScopedRole } from '@/app/lib/p0-auth';
import { enforcePagePermission } from '@/app/lib/page-access';
import { buildShowSlug, isResolvedScriptUnlocked } from '@/app/lib/script-loader';
import {
  extractDriveFallbackUrl,
  resolveProductionScriptWithDb,
} from '@/app/lib/script-page-loader';
import DashboardClient, { type ShowHubCastMember } from '@/app/components/dashboard/DashboardClient';
import WorkflowProgress from '@/app/components/dashboard/WorkflowProgress';
import ShowCallerDrawer from '@/app/components/show-week/ShowCallerDrawer';

export const dynamic = 'force-dynamic';

export default async function ProductionHubPage({ params }: { params: Promise<{ tenant: string }> | { tenant: string } }) {
  const { tenant } = await params;

  const { show: production } = await getSelectedProduction(tenant);
  
  if (!production) return <div className="p-10 text-zinc-500">No Active Production</div>;

  const access = await enforcePagePermission(tenant, "view_cast_list", Number(production.id), {
    title: "Show Hub Restricted",
    message: "You need cast-list access for this production to view cast, audition, and tech-plot details.",
  });
  if (!access.ok) return access.denied;

  const session = await auth();
  const userEmail = session?.user?.email || '';
  const sessionRole = (session?.user as { role?: string } | undefined)?.role || '';

  // 🟢 4. Pass the tenant string to ALL the parallel fetchers
  const [scenes, demographics, auditionees, assignments, events, roster, showPlots, userProfile, showAssets] = await Promise.all([
      getScenes(tenant, production.id),
      getCastDemographics(tenant),
      getAuditionees(tenant, production.id),
      getAssignments(tenant, production.id),
      getProductionEvents(tenant, production.id),
      BaserowClient.getRosterForShow(tenant, production.id).catch(() => []),
      getStudentShowPlotsPg(tenant, production.id).catch(() => []),
      userEmail ? getUserProfile(tenant, userEmail).catch(() => null) : Promise.resolve(null),
      isPostgresEnabled() ? getProductionAssetsPg(tenant, Number(production.id)).catch(() => []) : Promise.resolve([]),
  ]);

  const effectiveGlobalRole = resolveTenantScopedRole({
    sessionRole,
    profileRole: userProfile?.role,
  });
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
  interface HubRosterMember {
    id?: number | string;
    name?: string;
    headshotSubmitted?: boolean;
    avatar?: string | null;
    auditionInfo?: { avatar?: string | null } | null;
    status?: string;
  }
  interface HubAssignment {
    personId?: number | string | null;
    personName?: string | null;
    assignment?: string | null;
  }

  const rosterById = new Map<number, HubRosterMember>();
  const rosterByName = new Map<string, HubRosterMember>();
  (roster || []).forEach((member: HubRosterMember) => {
    const idNum = Number(member.id);
    if (Number.isFinite(idNum) && idNum > 0) rosterById.set(idNum, member);
    if (typeof member.name === 'string' && member.name.trim()) {
      rosterByName.set(member.name.trim().toLowerCase(), member);
    }
  });

  const castMap = new Map<string, ShowHubCastMember>();
  (assignments || []).forEach((a: HubAssignment) => {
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
     return production.workflowOverrides?.some((tag) => tag === key);
  };

  const workflowStatus = {
      hasAuditions: auditionees.length > 5 || hasOverride('Auditions'),
      hasCallbacks: assignments.length > 0 || hasOverride('Callbacks'), 
      hasCast: assignments.length > 0 || hasOverride('Casting'),
      hasPoints: scenes.some((s: { load?: { music?: number; dance?: number; block?: number } }) => s.load && ((s.load.music || 0) > 0 || (s.load.dance || 0) > 0 || (s.load.block || 0) > 0)) || hasOverride('Calibration'),
      hasSchedule: events.length > 0 || hasOverride('Scheduling')
  };

  const isStaff = isStaffRole(effectiveGlobalRole, prodRole);
  const driveFallback = extractDriveFallbackUrl(
    (showAssets || []) as Array<{ name?: string; link?: string; type?: string }>
  );
  const resolvedScript = await resolveProductionScriptWithDb(tenant, production, {
    fallbackDriveUrl: driveFallback,
  }).catch(() => ({
    script: null,
    fallbackDriveUrl: driveFallback,
    isTemplate: false,
    source: "none" as const,
  }));
  const hasScriptOrFallback = isResolvedScriptUnlocked(resolvedScript);
  const canViewScript = canAccessShowScript({
    isAuthenticated: Boolean(session?.user),
    globalRole: effectiveGlobalRole,
    productionRole: prodRole,
  });
  const showSlug = buildShowSlug(production);

  const canCalibrateShow = hasPermission(effectiveGlobalRole, prodRole, 'manage_casting');

  return (
    <div className="p-4 sm:p-6 lg:p-8 bg-zinc-950 min-h-full text-white pb-24">
      <div className="flex flex-wrap justify-between items-center gap-4 mb-6 sm:mb-8">
         <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{production.title} Production Hub</h1>
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-zinc-400">
              <Link href={`/production/${production.id}/cast`} className="hover:text-white transition-colors">
                Cast
              </Link>
              <span className="text-zinc-700" aria-hidden="true">•</span>
              <Link href={`/production/${production.id}/team`} className="hover:text-white transition-colors">
                Team
              </Link>
              {canCalibrateShow && (
                <>
                  <span className="text-zinc-700" aria-hidden="true">•</span>
                  <Link
                    href={`/production/${production.id}/analysis`}
                    className="inline-flex items-center gap-1 hover:text-white transition-colors"
                  >
                    <SlidersHorizontal size={12} /> Show Calibration
                  </Link>
                </>
              )}
              {canViewScript && hasScriptOrFallback && (
                <>
                  <span className="text-zinc-700" aria-hidden="true">•</span>
                  <Link
                    href={`/shows/${showSlug}/script`}
                    className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 transition-colors"
                  >
                    <BookOpen size={12} /> Script
                  </Link>
                </>
              )}
              {canViewScript && !hasScriptOrFallback && isStaff && (
                <>
                  <span className="text-zinc-700" aria-hidden="true">•</span>
                  <span
                    aria-disabled="true"
                    className="inline-flex items-center px-2 py-0.5 rounded-full bg-zinc-900 border border-white/10 text-[10px] font-bold text-zinc-500 cursor-not-allowed select-none"
                  >
                    Script (Pending)
                  </span>
                </>
              )}
            </div>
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