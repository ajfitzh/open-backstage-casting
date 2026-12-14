import Link from 'next/link';
import type { ReactNode } from 'react';
import { cookies } from 'next/headers';
import { auth } from "@/auth";
import { 
  Users, Calendar, 
  ChevronRight, Cat, 
  Theater, Waves, GraduationCap,
  Ticket, Mic, Scissors, LayoutGrid, Heart, BookOpen
} from 'lucide-react';
import FamilyHubStudentCard from '@/app/components/casting/FamilyHubStudentCard';
import FamilyRehearsalScheduleSection from '@/app/components/casting/FamilyRehearsalScheduleSection';
import FamilyConflictsSection from '@/app/components/casting/FamilyConflictsSection';
import SignedAgreementsSection from '@/app/components/casting/SignedAgreementsSection';
import ChairLogbook from '@/app/components/committees/ChairLogbook';
import ParentThemeToggle from '@/app/components/ParentThemeToggle';
import { 
  getAssignments, 
  getCreativeTeam, 
  getClasses,
  getAuditionees,     
  getScenes,        
  getProductionEvents,
  getSeasons,
  getAllShows,
  getCommitteeData,
  getExistingAuditions,
  getUserProfile,
  getUserProductionRole
} from '@/app/lib/baserow';
import { getSelectedProduction } from '@/app/lib/production-context';
import { pickNextUpcomingShow } from '@/app/lib/show-switcher-helpers';
import { resolveProductionCastSize } from '@/app/lib/cast-size';
import { evaluateHouseholdEligibility } from '@/app/lib/household-eligibility';
import { SIM_GLOBAL_ROLE_COOKIE, SIM_PROD_ROLE_COOKIE } from '@/app/lib/simulation-cookies';
import { getFamilyMembers } from '@/app/actions/family';
import { switchProduction } from '@/app/actions';
import { isPostgresEnabled } from '@/db';
import { getOrgLeadershipPg } from '@/app/lib/db/productions-repo';
import { getProductionAssetsPg } from '@/app/lib/db/operations-repo';
import { getSharedBlockingProductionIdsPg } from '@/app/lib/db/blocking-repo';
import { getProductionLiveStatePg, getStudentShowPlotsForFamilyPg } from '@/app/lib/db/show-week-repo';
import { getFamilyHubRehearsalSchedulePg, getFamilyConflictsPg } from '@/app/lib/db/phase2-repo';
import { getFamilySignedAgreementsPg } from '@/app/lib/db/casting-repo';
import FamilyPickupBanner from '@/app/components/show-week/FamilyPickupBanner';
import { getTenantTableConfig } from '@/app/lib/tenant-config';
import { formatTenantDisplayName } from '@/app/lib/tenant-utils';
import { canAccessShowScript, canViewContactInfo, isStaffRole } from '@/app/lib/permissions';
import { canSimulateInTenant, resolveTenantScopedRole } from '@/app/lib/p0-auth';
import { buildCalendarFeedPath } from '@/app/lib/phase1-helpers';
import { buildShowSlug, isResolvedScriptUnlocked } from '@/app/lib/script-loader';
import {
  extractDriveFallbackUrl,
  resolveProductionScriptWithDb,
} from '@/app/lib/script-page-loader';

import CreativeTeam from '@/app/components/dashboard/CreativeTeam';
import SeasonContext from '@/app/components/dashboard/SeasonContext';
import WorkflowProgress from '@/app/components/dashboard/WorkflowProgress';
import ShowGallerySection from '@/app/components/production/ShowGallerySection';

export const dynamic = 'force-dynamic';

interface SessionUser {
  role?: string;
  id?: string | number;
  email?: string | null;
}

interface FamilyShowRef {
  id: number;
  title?: string;
  image?: string | null;
  season?: string;
  status?: string;
}

interface FamilyAudition {
  id: number;
  studentId?: number;
  personId?: number;
  name?: string;
  status?: string;
  role?: string;
  _show: FamilyShowRef;
}

interface CommitteeRecord {
  email?: string;
  isChair?: boolean;
  assignedPreShow?: string | null;
  assignedShowWeek?: string | null;
  studentName?: string | null;
}

interface AssignmentRow {
  personId?: number | string | null;
}

interface AuditioneeRow {
  studentId?: number | string | null;
}

interface ShowAssetRow {
  id?: number;
  name?: string;
  link?: string;
  type?: string;
}

interface DashboardTeamMember {
  id: number;
  personId?: number | null;
  name: string;
  role: string;
  email?: string;
  phone?: string;
  headshot?: string | null;
  initials: string;
  color: string;
}

function readWorkflowTag(tag: unknown): string | undefined {
  if (typeof tag === "object" && tag !== null && "value" in tag) {
    const value = tag.value;
    return typeof value === "string" && value ? value : undefined;
  }
  return undefined;
}

export default async function DashboardPage({ params }: { params: Promise<{ tenant: string }> | { tenant: string } }) {
  // Handle Next.js 15 params promise (safely unwrapping if needed)
  const resolvedParams = await params;
  const tenant = resolvedParams.tenant; 
  
  const session = await auth();
  
  // 1. Check the Real Role AND get the Email
  const sessionUser = session?.user as SessionUser | undefined;
  const realSessionRole = sessionUser?.role || "Guest";
  const userEmail = session?.user?.email || "";

  // Respect the active_production_id cookie (historical/upcoming switcher), falling back to the active show
  const { show, defaultActiveShow, isViewingHistorical } = await getSelectedProduction(tenant).catch(() => ({
    show: null,
    defaultActiveShow: null,
    isViewingHistorical: false,
  }));

  if (!show) {
      return <div className="p-20 text-center text-zinc-500 font-bold uppercase tracking-widest">No Active Show Found</div>;
  }

  // Check real global role (also checking profile if session role is generic) and show-specific production role
  const sessionUserId = Number(sessionUser?.id);
  const [userProfile, realProductionRole, tenantTables, allShows] = await Promise.all([
    userEmail ? getUserProfile(tenant, userEmail).catch(() => null) : Promise.resolve(null),
    !isStaffRole(realSessionRole) && !Number.isNaN(sessionUserId) && sessionUserId > 0
      ? getUserProductionRole(tenant, sessionUserId, show.id).catch(() => null)
      : Promise.resolve(null),
    getTenantTableConfig(tenant).catch(() => null),
    getAllShows(tenant).catch(() => []),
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
  const effectiveProductionRole =
    simProdCookie !== null
      ? simProdCookie === "None"
        ? null
        : simProdCookie
      : simGlobalCookie
      ? null
      : realProductionRole;

  const isStaff = isStaffRole(effectiveGlobalRole, effectiveProductionRole);
  const canSeeContact = canViewContactInfo(effectiveGlobalRole, effectiveProductionRole);
  const tenantDisplayName = formatTenantDisplayName(tenant, tenantTables?.TENANT_NAME);

  // Household context (used for Family Hub AND dual-role Staff/Admin parents)
  const upcomingShow = pickNextUpcomingShow(allShows);
  const [activeShowAuditions, upcomingShowAuditions, familyMembers] = userEmail
    ? await Promise.all([
        getExistingAuditions(tenant, userEmail, show.id)
          .then((list): FamilyAudition[] => list.map((a) => ({ ...a, _show: show })))
          .catch(() => []),
        upcomingShow && upcomingShow.id !== show.id
          ? getExistingAuditions(tenant, userEmail, upcomingShow.id)
              .then((list): FamilyAudition[] => list.map((a) => ({ ...a, _show: upcomingShow })))
              .catch(() => [])
          : Promise.resolve([]),
        getFamilyMembers(tenant, userEmail).catch(() => []),
      ])
    : [[], [], []];

  const myAuditions = [...activeShowAuditions, ...upcomingShowAuditions];
  const myShowIds = Array.from(
    new Set(myAuditions.map((a) => Number(a._show?.id)).filter((id) => Number.isFinite(id) && id > 0))
  );
  const myStudentPersonIds = Array.from(
    new Set(
      myAuditions
        .flatMap((a) => [Number(a.studentId), Number(a.personId), Number(a.id)])
        .filter((id) => Number.isFinite(id) && id > 0)
    )
  );
  const allFamilyShowIds = Array.from(
    new Set([Number(show.id), ...myShowIds].filter((id) => Number.isFinite(id) && id > 0))
  );
  const [
    sharedBlockingIdsArr,
    familyShowPlots,
    activeLiveState,
    familyRehearsals,
    familyConflicts,
    signedAgreementsData,
  ] = await Promise.all([
    myShowIds.length > 0 && isPostgresEnabled()
      ? getSharedBlockingProductionIdsPg(tenant, myShowIds).catch(() => [])
      : Promise.resolve([]),
    myShowIds.length > 0 && myStudentPersonIds.length > 0 && isPostgresEnabled()
      ? getStudentShowPlotsForFamilyPg(tenant, myShowIds, myStudentPersonIds).catch(() => [])
      : Promise.resolve([]),
    isPostgresEnabled()
      ? getProductionLiveStatePg(tenant, show.id).catch(() => null)
      : Promise.resolve(null),
    userEmail && allFamilyShowIds.length > 0 && isPostgresEnabled()
      ? getFamilyHubRehearsalSchedulePg(tenant, userEmail, allFamilyShowIds).catch(() => [])
      : Promise.resolve([]),
    userEmail && allFamilyShowIds.length > 0 && isPostgresEnabled()
      ? getFamilyConflictsPg(tenant, userEmail, allFamilyShowIds).catch(() => [])
      : Promise.resolve([]),
    userEmail && isPostgresEnabled()
      ? getFamilySignedAgreementsPg(tenant, userEmail).catch(() => ({
          agreements: [],
          organizationWaiverText: null,
        }))
      : Promise.resolve({ agreements: [], organizationWaiverText: null }),
  ]);
  const sharedBlockingShowIds = new Set<number>(sharedBlockingIdsArr);
  const uniqueMyShows = Array.from(
    new Map(
      myAuditions
        .filter((a) => a._show?.id != null)
        .map((a) => [Number(a._show.id), a._show])
    ).values()
  );
  const scriptChecks = await Promise.all(
    uniqueMyShows.map(async (s) => {
      const assets =
        isPostgresEnabled() && Number(s?.id) > 0
          ? await getProductionAssetsPg(tenant, Number(s.id)).catch(() => [])
          : [];
      const fallbackDriveUrl = extractDriveFallbackUrl(Array.isArray(assets) ? assets : []);
      const res = await resolveProductionScriptWithDb(tenant, s, {
        fallbackDriveUrl,
      }).catch(() => null);
      return isResolvedScriptUnlocked(res) ? Number(s.id) : null;
    })
  );
  const scriptAvailableShowIds = new Set<number>(
    scriptChecks.filter((id): id is number => typeof id === 'number' && Number.isFinite(id))
  );
  const showPlotLookup = new Map<string, { micNumber: string | null; personalProps: string | null; quickChanges: string | null }>();
  for (const plot of familyShowPlots) {
    const val = {
      micNumber: plot.micNumber,
      personalProps: plot.personalProps,
      quickChanges: plot.quickChanges,
    };
    showPlotLookup.set(`${plot.productionId}:${plot.personId}`, val);
    showPlotLookup.set(`${plot.productionId}:${plot.externalPersonId}`, val);
  }
  const resolveFamilyShowPlot = (student: FamilyAudition) => {
    const prodId = Number(student._show?.id);
    if (!Number.isFinite(prodId) || prodId <= 0) return null;
    for (const candidate of [student.studentId, student.personId, student.id]) {
      const cid = Number(candidate);
      if (Number.isFinite(cid) && cid > 0) {
        const hit = showPlotLookup.get(`${prodId}:${cid}`);
        if (hit) return hit;
      }
    }
    return null;
  };
  const eligibility = evaluateHouseholdEligibility({
    familyMembers,
    activeAuditions: myAuditions,
    upcomingShow,
  });
  const uniqueFamilyStudents = Array.from(
    new Map(
      myAuditions
        .map((s) => ({
          studentId: Number(s.studentId || s.id),
          name: String(s.name || "Student"),
        }))
        .filter((s) => Number.isFinite(s.studentId) && s.studentId > 0)
        .map((s) => [s.studentId, s])
    ).values()
  );
  const hasCastStudents = myAuditions.some(
    (s) => String(s.status || "").toLowerCase() === "cast"
  );

  // ==========================================
  // 👨‍👩‍👧‍👦 THE FAMILY HUB (Parents & Students)
  // ==========================================
  if (!isStaff) {
      // CHAIR LOGBOOK LOGIC: Check if this parent is a Committee Chair
      const myPersonId = userProfile?.id ? parseInt(userProfile.id) : null;
      const allCommitteeData = await getCommitteeData(tenant, show.id).catch(() => []);
      const chairRecord = (allCommitteeData || []).find((c: CommitteeRecord) => c.email === userEmail && c.isChair);
      const showFamilyAuditionBanner =
        Boolean(upcomingShow) && (eligibility.showAuditionBanner || !eligibility.hasAnyDobOnFile);

      return (
        <div className="min-h-screen bg-slate-50 dark:bg-zinc-950 p-4 sm:p-6 pb-20">
           <div className="max-w-4xl mx-auto space-y-8">
              
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                 <div>
                    <h1 className="text-3xl font-black text-slate-900 dark:text-white uppercase italic tracking-tighter">Family Hub</h1>
                    <p className="text-slate-600 dark:text-zinc-400 text-sm font-medium">Logged in as {userEmail}</p>
                 </div>
                 <div className="flex flex-wrap items-center gap-2.5">
                    <ParentThemeToggle variant="compact" />
                    <span className="px-3 py-1.5 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 rounded-full text-[10px] text-slate-700 dark:text-zinc-300 font-black uppercase tracking-widest shadow-xs">
                       {tenantDisplayName}
                    </span>
                 </div>
              </div>

              {/* LIVE REHEARSAL DISMISSAL / READY FOR PICKUP BANNER */}
              <FamilyPickupBanner
                tenantSlug={tenant}
                productionId={show.id}
                productionTitle={show.title}
                initialDismissed={Boolean(activeLiveState?.rehearsalDismissed)}
                initialUpdatedAt={activeLiveState?.updatedAt ?? null}
              />

              {/* THE CHAIR LOGBOOK (Only renders if they are a Chair!) */}
              {chairRecord && myPersonId && (
                 <div className="animate-in fade-in slide-in-from-top-4">
                    <ChairLogbook 
                       tenant={tenant}
                       productionId={show.id}
                       submitterId={myPersonId}
                       committeeName={chairRecord.assignedPreShow || chairRecord.assignedShowWeek || "Committee"}
                    />
                 </div>
              )}

              <div className="space-y-4">
                 <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-zinc-800 pb-2.5">
                   <h2 className="text-[11px] font-bold uppercase text-slate-600 dark:text-zinc-400 tracking-wider">My Students</h2>
                 </div>
                 
                 {myAuditions.length === 0 ? (
                    <div className="bg-white dark:bg-zinc-900/50 border border-dashed border-slate-300 dark:border-zinc-800 p-10 rounded-3xl text-center">
                       <p className="text-slate-600 dark:text-zinc-400 font-bold">No students registered for active shows.</p>
                    </div>
                 ) : (
                    <div className="grid gap-4">
                       {myAuditions.map((student) => (
                          <FamilyHubStudentCard 
                             key={`${student._show.id}-${student.id}`} 
                             student={{ ...student, name: student.name || "" }} 
                             show={{ id: student._show.id, title: student._show.title || "", image: student._show.image }} 
                             tenant={tenant} 
                             userEmail={userEmail}
                             hasSharedBlocking={sharedBlockingShowIds.has(Number(student._show.id))}
                             hasScript={scriptAvailableShowIds.has(Number(student._show.id))}
                             showPlot={resolveFamilyShowPlot(student)}
                             organizationWaiverText={signedAgreementsData.organizationWaiverText}
                             calendarFeedPath={buildCalendarFeedPath({
                               tenant,
                               productionId: Number(student._show?.id),
                               studentId: Number(student.studentId || student.id),
                             })}
                          />
                       ))}
                    </div>
                 )}
              </div>

              {/* PARENT REHEARSAL SCHEDULE (Filtered to cast students in this household) */}
              <FamilyRehearsalScheduleSection
                rehearsals={familyRehearsals}
                hasCastStudents={hasCastStudents}
              />

              {/* SUBMITTED REHEARSAL CONFLICTS (Persistent list + Edit / Withdraw) */}
              <FamilyConflictsSection
                tenant={tenant}
                productionId={show.id}
                students={uniqueFamilyStudents}
                initialConflicts={familyConflicts}
                rehearsals={familyRehearsals}
              />

              {/* SIGNED AGREEMENTS & WAIVERS ARCHIVE */}
              <SignedAgreementsSection
                agreements={signedAgreementsData.agreements}
                organizationWaiverText={signedAgreementsData.organizationWaiverText}
              />

              {/* UPCOMING SHOW BANNER FOR PARENTS */}
              {upcomingShow && showFamilyAuditionBanner && (
                 <div className="bg-gradient-to-r from-blue-50 via-white to-indigo-50 dark:from-blue-900/40 dark:via-blue-950/50 dark:to-indigo-900/40 border border-blue-200 dark:border-blue-500/30 rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 relative overflow-hidden group shadow-sm dark:shadow-xl">
                    {upcomingShow.image && (
                       
                      <img
                        src={upcomingShow.image}
                        alt=""
                        aria-hidden="true"
                        className="absolute inset-0 w-full h-full object-cover opacity-5 dark:opacity-15 pointer-events-none"
                      />
                    )}
                    <div className="relative z-10 flex items-center gap-4">
                       {upcomingShow.image && (
                         <div className="h-14 w-28 sm:w-32 rounded-2xl bg-white dark:bg-black/50 border border-slate-200 dark:border-white/15 p-1.5 shadow-sm dark:shadow-lg shrink-0 flex items-center justify-center">
                           { }
                           <img
                             src={upcomingShow.image}
                             alt={upcomingShow.title}
                             className="w-full h-full object-contain rounded-lg"
                           />
                         </div>
                       )}
                       <div>
                         <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-700 dark:text-blue-400 mb-1 flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-blue-600 dark:bg-blue-500 animate-ping"></span> Upcoming Auditions
                         </h3>
                         <h2 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-white italic tracking-tighter">{upcomingShow.title}</h2>
                         {eligibility.eligibleChildNames.length > 0 && (
                           <p className="text-xs text-slate-700 dark:text-blue-200/80 font-medium mt-1">
                             Eligible in your household: {eligibility.eligibleChildNames.join(", ")}
                           </p>
                         )}
                       </div>
                    </div>
                    <Link 
                        href="/audition-form"
                        className="relative z-10 flex items-center justify-center gap-2 px-8 py-4 bg-blue-600 hover:bg-blue-700 dark:bg-blue-600 dark:hover:bg-blue-500 text-white rounded-2xl font-black uppercase tracking-widest shadow-sm transition-all w-full md:w-auto text-xs shrink-0"
                    >
                        Sign Up <ChevronRight size={16} />
                    </Link>
                 </div>
              )}
           </div>
        </div>
      );
  }

  // ==========================================
  // 📋 THE STAFF DASHBOARD (Admin/Director/Staff)
  // ==========================================

  const [
    assignments, 
    creativeTeam, 
    allClasses,
    auditionees,
    scenes,
    events,
    allSeasons,
    committeeData,
    orgLeaders,
    showAssets
  ] = await Promise.all([
      getAssignments(tenant, show.id).catch(() => []),
      getCreativeTeam(tenant, show.id).catch(() => []),
      getClasses(tenant).catch(() => []),
      getAuditionees(tenant, show.id).catch(() => []),
      getScenes(tenant, show.id).catch(() => []),
      getProductionEvents(tenant, show.id).catch(() => []),
      getSeasons(tenant).catch(() => []),
      getCommitteeData(tenant, show.id).catch(() => []),
      isPostgresEnabled() ? getOrgLeadershipPg(tenant, 4).catch(() => []) : Promise.resolve([]),
      isPostgresEnabled() ? getProductionAssetsPg(tenant, show.id).catch(() => []) : Promise.resolve([])
  ]);

  const galleryItems = (showAssets || [])
    .filter(
      (a: ShowAssetRow) =>
        a.link && (/^https?:\/\//i.test(a.link) || a.link.startsWith("/api/media/"))
    )
    .map((a) => ({
      id: Number(a.id),
      name: String(a.name || "Photo"),
      url: String(a.link),
      type: String(a.type || "Photo"),
    }));

  // SMART PHASE DETECTION
  const uniqueCast = new Set((assignments || []).filter((a: AssignmentRow) => a?.personId).map((a) => a.personId));
  const uniqueAuditionees = new Set((auditionees || []).filter((a: AuditioneeRow) => a?.studentId).map((a) => a.studentId));
  const uniqueRegistered = new Set((committeeData || []).filter((c: CommitteeRecord) => c?.studentName).map((c) => c.studentName));

  let displayCount = 0;
  let displayLabel = "Cast";

  if (uniqueCast.size > 0) {
      displayCount = uniqueCast.size;
      displayLabel = "Cast";
  } else if (uniqueAuditionees.size > 0) {
      displayCount = uniqueAuditionees.size;
      displayLabel = "Auditioning";
  } else if (uniqueRegistered.size > 0) {
      displayCount = uniqueRegistered.size;
      displayLabel = "Registered";
  } else {
      const historicalCast = resolveProductionCastSize(0, show?.historicalCastSize);
      displayCount = historicalCast ?? 0;
      displayLabel = historicalCast ? "Cast" : "Registered";
  }

  const workflowOverrideTags: unknown[] = Array.isArray(show.workflowOverrides) ? show.workflowOverrides : [];
  const rawTags = workflowOverrideTags
    .map((tag) => readWorkflowTag(tag))
    .filter((tag): tag is string => Boolean(tag));
  const workflowStatus = { tags: rawTags };

  const getShowTheme = (title: string) => {
    const t = (title || "").toLowerCase();
    if (t.includes('lion')) return { icon: <Cat size={220} />, color: 'text-orange-500', bg: 'from-orange-900/40 to-red-900/20', accent: 'text-orange-400' };
    if (t.includes('mermaid')) return { icon: <Waves size={220} />, color: 'text-cyan-500', bg: 'from-cyan-900/30 to-blue-900/20', accent: 'text-cyan-400' };
    return { icon: <Theater size={220} />, color: 'text-blue-500', bg: 'from-zinc-900 to-zinc-900', accent: 'text-blue-500' };
  };

  const theme = getShowTheme(show?.title);
  const scriptDriveFallback = extractDriveFallbackUrl(Array.isArray(showAssets) ? showAssets : []);
  const resolvedShowScript = await resolveProductionScriptWithDb(tenant, show, {
    fallbackDriveUrl: scriptDriveFallback,
  }).catch(() => ({
    script: null,
    fallbackDriveUrl: scriptDriveFallback || '',
    isTemplate: false,
    source: "none" as const,
  }));
  const hasScriptOrFallback = isResolvedScriptUnlocked(resolvedShowScript);
  const canViewScript = canAccessShowScript({
    isAuthenticated: Boolean(session?.user),
    globalRole: effectiveGlobalRole,
    productionRole: effectiveProductionRole,
    isCastForProduction: myAuditions.some(
      (a) => Number(a._show?.id) === Number(show.id) && String(a.status || '').toLowerCase() === 'cast'
    ),
  });
  const showSlug = buildShowSlug(show);

  return (
    <div className="min-h-screen bg-zinc-950 p-5 md:p-6 pb-20 overflow-y-auto custom-scrollbar space-y-5">
      
      {/* HISTORICAL PRODUCTION BANNER */}
      {isViewingHistorical && (
        <div className="bg-blue-950/50 border border-blue-500/30 rounded-2xl px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="px-2.5 py-1 rounded-lg bg-blue-500/20 border border-blue-500/30 text-[10px] font-black uppercase tracking-widest text-blue-300 shrink-0">
              Historical Archive
            </span>
            <p className="text-xs text-zinc-300 truncate">
              Viewing <span className="font-bold text-white">{show.title}</span>
              {show.season ? ` (${show.season})` : ''}. All dashboard cards and sidebar links reflect this production.
            </p>
          </div>
          {defaultActiveShow && defaultActiveShow.id !== show.id && (
            <form action={switchProduction} className="shrink-0">
              <input type="hidden" name="productionId" value={defaultActiveShow.id} />
              <input type="hidden" name="tenant" value={tenant} />
              <input type="hidden" name="redirectPath" value="/" />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black uppercase tracking-wider transition-colors"
              >
                Return to {defaultActiveShow.title}
              </button>
            </form>
          )}
        </div>
      )}

      {/* 1. HERO */}
      <div className={`relative overflow-hidden bg-zinc-900 border border-white/10 rounded-3xl p-6 md:p-8 shadow-2xl transition-all duration-1000 bg-gradient-to-br ${theme.bg}`}>
         {show?.image ? (
           <>
             { }
             <img
               src={show.image}
               alt=""
               aria-hidden="true"
               className="absolute inset-0 w-full h-full object-cover opacity-20 scale-105 blur-[2px] pointer-events-none"
             />
             <div className="absolute inset-0 bg-gradient-to-r from-zinc-950/90 via-zinc-950/75 to-zinc-950/40 pointer-events-none" />
           </>
         ) : (
           <div className={`absolute -top-12 -right-12 p-8 opacity-10 rotate-12 transition-all duration-1000 ${theme.color}`}>
              {theme.icon}
           </div>
         )}
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 max-w-6xl">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-3 mb-2.5">
                <span className={`text-[10px] font-black uppercase tracking-[0.2em] transition-colors duration-1000 ${isViewingHistorical ? 'text-blue-400' : theme.accent}`}>
                  {isViewingHistorical ? 'Historical Production' : show?.status === 'Upcoming' ? 'Upcoming Production' : 'Active Production'}
                </span>
                <span className="w-1 h-1 rounded-full bg-white/20"></span>
                <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">{show?.season}</span>
            </div>
            <h1 className="text-3xl md:text-5xl font-black uppercase italic tracking-tighter text-white mb-5 drop-shadow-2xl max-w-3xl leading-[0.95]">{show?.title}</h1>
            <div className="flex flex-col xl:flex-row xl:items-center gap-4 xl:gap-6">
                
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <div
                        data-testid="show-hub-info-links"
                        className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-black/30 rounded-full border border-white/10 backdrop-blur-xl shadow-lg"
                    >
                        <Link 
                            href={`/production/${show.id}/cast`}
                            className="group inline-flex items-center gap-1.5 text-xs font-black text-white hover:text-blue-300 transition-colors"
                        >
                            <Users size={14} className="text-zinc-400 group-hover:text-white transition-colors"/>
                            <span className="group-hover:underline decoration-white/30 underline-offset-4">
                                {displayCount} {displayLabel}
                            </span>
                        </Link>
                        <span className="text-white/25 text-xs select-none" aria-hidden="true">•</span>
                        <Link
                            href={`/production/${show.id}/team`}
                            className="text-xs font-black text-zinc-200 hover:text-white hover:underline decoration-white/30 underline-offset-4 transition-colors"
                        >
                            Team
                        </Link>
                        {canViewScript && hasScriptOrFallback && (
                            <>
                                <span className="text-white/25 text-xs select-none" aria-hidden="true">•</span>
                                <Link
                                    href={`/shows/${showSlug}/script`}
                                    data-testid="show-hub-script-link"
                                    className="inline-flex items-center gap-1 text-xs font-black text-emerald-300 hover:text-emerald-200 hover:underline decoration-emerald-400/40 underline-offset-4 transition-colors"
                                >
                                    <BookOpen size={13} />
                                    Script &amp; Songs
                                </Link>
                            </>
                        )}
                        {canViewScript && !hasScriptOrFallback && isStaff && (
                            <>
                                <span className="text-white/25 text-xs select-none" aria-hidden="true">•</span>
                                <span
                                    data-testid="show-hub-script-pending"
                                    aria-disabled="true"
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/5 border border-white/10 text-[10px] font-bold text-zinc-500 cursor-not-allowed select-none"
                                >
                                    Script (Pending)
                                </span>
                            </>
                        )}
                    </div>

                    <Link 
                        href={isStaff ? `/box-office` : `/tickets?show=${show.id}`}
                        className="group flex items-center gap-2 px-3.5 py-1.5 bg-black/30 rounded-full border border-white/10 backdrop-blur-xl shadow-lg hover:bg-black/50 hover:scale-105 transition-all cursor-pointer"
                    >
                         <Ticket size={15} className={`${theme.accent} group-hover:text-white transition-colors`}/>
                         <span className={`text-xs font-black ${theme.accent} group-hover:text-white group-hover:underline decoration-white/30 underline-offset-4 transition-colors`}>
                            {isStaff ? "Box Office & Tickets" : "Get Tickets"}
                         </span>
                    </Link>
                </div>

                <div className="hidden xl:block w-px h-7 bg-white/10"></div>
                {creativeTeam && (
                  <CreativeTeam
                    productionId={show.id}
                    team={(creativeTeam || []).map((member: DashboardTeamMember) =>
                      canSeeContact
                        ? member
                        : {
                            ...member,
                            email: undefined,
                            phone: undefined,
                          }
                    )}
                  />
                )}
            </div>
          </div>
          {show?.image && (
            <div className="hidden sm:flex shrink-0 items-center justify-center max-w-[240px] md:max-w-[300px] max-h-44 rounded-2xl bg-black/45 border border-white/15 p-2 shadow-2xl">
              { }
              <img
                src={show.image}
                alt={show.title}
                className="max-h-40 w-auto max-w-full object-contain rounded-xl"
              />
            </div>
          )}
        </div>
      </div>

      {/* 1B. DUAL-ROLE STAFF PARENT STRIP: MY FAMILY & CAST */}
      {eligibility.showCastHeader && myAuditions.length > 0 && (
        <details className="group bg-zinc-900/70 border border-emerald-500/25 rounded-2xl overflow-hidden shadow-lg">
          <summary className="list-none cursor-pointer px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-zinc-900 transition-colors">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0">
                <Heart size={15} className="text-emerald-400" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black uppercase tracking-widest text-white">
                    My Family &amp; Cast
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-black text-emerald-300">
                    {myAuditions.length} {myAuditions.length === 1 ? "Student" : "Students"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  {myAuditions.map((student) => (
                    <span
                      key={`pill-${student._show.id}-${student.id}`}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-950 border border-white/10 text-[11px] font-semibold text-zinc-300"
                    >
                      <span className="text-white font-bold">{student.name}</span>
                      <span className="text-zinc-600">•</span>
                      <span className={student.status === "Cast" ? "text-emerald-400" : "text-amber-300"}>
                        {student.status === "Cast" ? student.role || "Cast" : student.status || "Auditioning"}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-widest text-zinc-400 group-hover:text-white transition-colors shrink-0">
              <span className="group-open:hidden">View Tasks</span>
              <span className="hidden group-open:inline">Hide</span>
              <ChevronRight size={14} className="transition-transform duration-200 group-open:rotate-90" />
            </div>
          </summary>

          <div className="px-5 pb-5 pt-3 border-t border-white/5 space-y-5 bg-zinc-950/40">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Household Cast &amp; Audition Tasks
              </p>
            </div>
            <div className="grid gap-4">
              {myAuditions.map((student) => (
                <FamilyHubStudentCard
                  key={`staff-family-${student._show.id}-${student.id}`}
                  student={{ ...student, name: student.name || "" }}
                  show={{ id: student._show.id, title: student._show.title || "", image: student._show.image }}
                  tenant={tenant}
                  userEmail={userEmail}
                  hasSharedBlocking={sharedBlockingShowIds.has(Number(student._show.id))}
                  hasScript={scriptAvailableShowIds.has(Number(student._show.id))}
                  showPlot={resolveFamilyShowPlot(student)}
                  organizationWaiverText={signedAgreementsData.organizationWaiverText}
                  calendarFeedPath={buildCalendarFeedPath({
                    tenant,
                    productionId: Number(student._show?.id),
                    studentId: Number(student.studentId || student.id),
                  })}
                />
              ))}
            </div>
            <FamilyConflictsSection
              tenant={tenant}
              productionId={show.id}
              students={uniqueFamilyStudents}
              initialConflicts={familyConflicts}
              rehearsals={familyRehearsals}
            />
          </div>
        </details>
      )}

      {/* 2. COMPACT SHOW PROGRESS TIMELINE */}
      <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
         <WorkflowProgress status={workflowStatus} productionId={show.id} />
      </div>

      {/* 3. SLIM UPCOMING AUDITIONS RIBBON (Only when household has an eligible unregistered child) */}
      {upcomingShow && eligibility.showAuditionBanner && (
        <div className="bg-gradient-to-r from-blue-900/35 to-indigo-900/35 border border-blue-500/25 rounded-2xl px-5 py-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative overflow-hidden group shadow-lg">
           {upcomingShow.image && (
              
             <img
               src={upcomingShow.image}
               alt=""
               aria-hidden="true"
               className="absolute inset-0 w-full h-full object-cover opacity-10 pointer-events-none"
             />
           )}
           <div className="relative z-10 flex items-center gap-3.5 min-w-0">
              {upcomingShow.image ? (
                <div className="h-11 w-24 sm:w-28 rounded-xl bg-black/50 border border-white/15 p-1 shadow shrink-0 flex items-center justify-center">
                  { }
                  <img
                    src={upcomingShow.image}
                    alt={upcomingShow.title}
                    className="w-full h-full object-contain rounded-lg"
                  />
                </div>
              ) : (
                <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center shrink-0">
                   <Mic size={18} className="text-white" />
                </div>
              )}
              <div className="min-w-0">
                 <div className="text-[10px] font-black uppercase tracking-[0.2em] text-blue-400 flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-ping"></span> Upcoming Auditions
                 </div>
                 <h2 className="text-base md:text-lg font-black text-white italic tracking-tight truncate">{upcomingShow.title}</h2>
                 {eligibility.eligibleChildNames.length > 0 && (
                   <p className="text-[11px] text-blue-200/80 font-medium truncate">
                     Eligible: {eligibility.eligibleChildNames.join(", ")}
                   </p>
                 )}
              </div>
           </div>
           
           <Link 
               href="/audition-form"
               className="relative z-10 inline-flex items-center justify-center gap-1.5 px-5 py-2.5 bg-white text-blue-950 rounded-xl font-black uppercase tracking-wider shadow hover:bg-blue-50 transition-all w-full sm:w-auto text-[11px] shrink-0"
           >
               Sign Up <ChevronRight size={14} />
           </Link>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="space-y-2.5">
             <h3 className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-2 flex items-center gap-2"><div className="w-1 h-1 rounded-full bg-blue-500" /> Daily Workspace</h3>
             <ActionCard href={`/production/${show.id}/schedule`} title="Rehearsal Schedule" desc="View and create calls, times, and conflicts" icon={<Calendar size={18} className="text-blue-400"/>} color="bg-blue-400"/>
             <ActionCard href={`/production/${show.id}/casting`} title="Casting & Auditions" desc="Manage auditions, callbacks and cast grid" icon={<Users size={18} className="text-indigo-400"/>} color="bg-indigo-400"/>
        </div>
        <div className="space-y-2.5">
            <h3 className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-2 flex items-center gap-2"><div className="w-1 h-1 rounded-full bg-emerald-500" /> Logistics &amp; Wardrobe</h3>
            <ActionCard href={`/production/${show.id}/roster`} title="Master Roster" desc="Contact info, compliance and status tracker" icon={<Users size={18} className="text-emerald-400"/>} color="bg-emerald-400"/>
            <ActionCard href={`/production/${show.id}/costumes`} title="Wardrobe & QR Inventory" desc="Measurements, garment stock, QR labels & scanner" icon={<Scissors size={18} className="text-pink-400"/>} color="bg-pink-400"/>
        </div>
        <div className="space-y-2.5">
             <h3 className="text-[10px] font-black uppercase tracking-widest text-zinc-500 ml-2 flex items-center gap-2"><div className="w-1 h-1 rounded-full bg-amber-500" /> Academy &amp; Season</h3>
             <ActionCard href="/education" title="Class Manager" desc="Weekly attendance status and enrollment" icon={<GraduationCap size={18} className="text-pink-400"/>} color="bg-pink-400"/>
             <ActionCard href="/season-planner" title="Season Planner" desc="Plan multi-show seasons, staffing & reports" icon={<LayoutGrid size={18} className="text-purple-400"/>} color="bg-purple-400"/>
        </div>
      </div>

      <ShowGallerySection
          key={show.id}
          tenant={tenant}
          productionId={show.id}
          showTitle={show.title}
          coverImageUrl={show.image}
          initialItems={galleryItems}
          canUpload={isStaff}
      />

      <SeasonContext 
          activeSeasonName={show?.season} 
          seasons={allSeasons}
          allClasses={allClasses} 
          allShows={allShows} 
          activeShowStats={{ castCount: displayCount }}
          orgLeaders={orgLeaders}
      />

      <div className="pt-6 border-t border-white/5 flex flex-col items-center gap-3">
          <div className="text-[10px] font-black uppercase tracking-[0.5em] text-zinc-700">Staged</div>
          <div className="flex gap-2">
            <div className="px-3 py-1 bg-zinc-900 border border-white/5 rounded-full text-[9px] text-zinc-500 font-black uppercase tracking-widest">{tenantDisplayName}</div>
            <div className="px-3 py-1 bg-blue-500/10 border border-blue-500/20 rounded-full text-[9px] text-blue-500 font-black uppercase tracking-widest">{effectiveGlobalRole}</div>
          </div>
      </div>
    </div>
  );
}

function ActionCard({ href, title, desc, icon, color }: {
    href: string;
    title: string;
    desc: string;
    icon: ReactNode;
    color: string;
}) {
    return (
        <Link href={href} className="group relative block bg-zinc-900/50 border border-white/5 p-4 rounded-2xl hover:bg-zinc-900 hover:border-white/10 transition-all duration-300 shadow-lg overflow-hidden backdrop-blur-sm">
            <div className={`absolute -right-6 -bottom-6 w-20 h-20 rounded-full opacity-0 group-hover:opacity-10 blur-2xl transition-all duration-500 ${color}`} />
            <div className="flex items-center gap-3.5 relative z-10">
                <div className="p-3 bg-black/40 rounded-xl border border-white/5 group-hover:scale-105 group-hover:bg-black/60 transition-all duration-300 shrink-0">{icon}</div>
                <div className="flex-1 min-w-0">
                    <h4 className="font-black text-white text-sm group-hover:text-white transition-colors tracking-tight">{title}</h4>
                    <p className="text-[11px] text-zinc-500 font-medium line-clamp-1">{desc}</p>
                </div>
                <ChevronRight size={16} className="text-zinc-800 group-hover:text-white transition-all transform group-hover:translate-x-1 shrink-0" />
            </div>
        </Link>
    )
}