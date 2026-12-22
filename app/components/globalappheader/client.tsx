"use client";

import { handleLogout } from '@/app/lib/actions';
import { useState, useRef, useEffect, useMemo, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useParams, useRouter } from 'next/navigation';
import { switchProductionDirect } from '@/app/actions';
import { useSimulation } from '@/app/context/SimulationContext';
import { isAdminRole, isPlatformAdminRole } from '@/app/lib/permissions';
import ModuleWaffleSwitcher, { useActiveOrgModule } from '@/app/components/ModuleWaffleSwitcher';
import { DEFAULT_ORG_MODULES, type OrgModules } from '@/app/lib/org-modules';
import {
  getItemDisplayLabel,
  getNavIcon,
  getVisibleNavSections,
  isNavItemActive,
  openQuickJumpPalette,
  resolveNavHref,
  type NavZone,
  type ResolvedNavSection,
} from '@/app/lib/nav-config';
import {
  classifyShowBucket,
  filterShowsByQuery,
  sortShowsBySession,
  type SwitcherShow,
} from '@/app/lib/show-switcher-helpers';
import {
  Menu,
  X,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  Calendar,
  Clock,
  Rocket,
  Bug,
  Wrench,
  Settings,
  LogOut,
  Search,
  History,
  RotateCcw,
  Loader2,
  Check,
  Eye,
  Camera,
} from 'lucide-react';

export default function GlobalHeaderClient({
  tenant: tenantProp,
  shows,
  activeId,
  defaultActiveShowId,
  user,
  isOnShowTeam = false,
  unreadMailboxCount = 0,
  allowParentStageFeed = false,
  enabledModules = DEFAULT_ORG_MODULES,
}: {
  tenant?: string;
  shows: SwitcherShow[];
  activeId: number;
  defaultActiveShowId?: number;
  user?: { name?: string | null; email?: string | null; image?: string | null };
  userGroups?: string[];
  isOnShowTeam?: boolean;
  unreadMailboxCount?: number;
  allowParentStageFeed?: boolean;
  enabledModules?: OrgModules;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useParams();
  const tenant = tenantProp || (params?.tenant as string) || '';
  const [activeModule] = useActiveOrgModule(tenant, enabledModules);

  const [isNavOpen, setIsNavOpen] = useState(false);
  const [isContextOpen, setIsContextOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showDebug, setShowDebug] = useState(false);
  const [switchingToId, setSwitchingToId] = useState<number | null>(null);
  const [mobileSectionOverrides, setMobileSectionOverrides] = useState<Record<string, boolean>>({});
  const [isPending, startTransition] = useTransition();

  const { role: effectiveRole, productionRole, isSimulating, reset } = useSimulation();
  const previewRoleLabel =
    productionRole && productionRole !== 'None'
      ? `${effectiveRole} · ${productionRole}`
      : effectiveRole || 'Guest';

  const navRef = useRef<HTMLDivElement>(null);
  const contextRef = useRef<HTMLDivElement>(null);
  const profileRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // URL param takes precedence over cookie so header always matches the current route
  const urlId = params?.id ? parseInt(String(params.id), 10) : NaN;
  const resolvedShowId =
    Number.isInteger(urlId) && urlId > 0 && shows.some((s) => s.id === urlId)
      ? urlId
      : activeId || shows[0]?.id || 0;

  const navContext = useMemo(
    () => ({
      globalRole: effectiveRole,
      productionRole,
      isOnShowTeam,
      isSimulating,
      productionSettings: { allowParentStageFeed },
      enabledModules,
      activeModule,
    }),
    [
      effectiveRole,
      productionRole,
      isOnShowTeam,
      isSimulating,
      allowParentStageFeed,
      enabledModules,
      activeModule,
    ]
  );

  const visibleNavSections = useMemo(
    () => getVisibleNavSections(navContext),
    [navContext]
  );

  const mobileZoneGroups = useMemo(() => {
    const order: NavZone[] = ['home', 'production', 'live', 'organization', 'public'];
    return order
      .map((zone) => ({
        zone,
        sections: visibleNavSections.filter((s) => s.zone === zone),
      }))
      .filter((group) => group.sections.length > 0);
  }, [visibleNavSections]);

  const isAdmin = isAdminRole(effectiveRole) || isPlatformAdminRole(effectiveRole);

  const toggleMobileSection = (section: ResolvedNavSection, currentlyOpen: boolean) => {
    if (!section.collapsible) return;
    setMobileSectionOverrides((prev) => ({
      ...prev,
      [section.id]: !currentlyOpen,
    }));
  };

  const activeShow =
    shows.find((s) => s.id === resolvedShowId) ||
    shows[0] || { id: 0, title: 'Select Production', location: 'Unknown', status: '' };

  const activeBucket = classifyShowBucket(activeShow);
  const isViewingHistorical = activeBucket === 'archive';
  const defaultActiveShow =
    shows.find((s) => s.id === defaultActiveShowId) ||
    shows.find((s) => classifyShowBucket(s) === 'active') ||
    null;

  const [viewMode, setViewMode] = useState<'current' | 'archive'>(
    isViewingHistorical ? 'archive' : 'current'
  );

  // Close menus on click outside or Escape
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (navRef.current && !navRef.current.contains(event.target as Node)) setIsNavOpen(false);
      if (contextRef.current && !contextRef.current.contains(event.target as Node)) setIsContextOpen(false);
      if (profileRef.current && !profileRef.current.contains(event.target as Node)) setIsProfileOpen(false);
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsContextOpen(false);
        setIsProfileOpen(false);
        setIsNavOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const openContextMenu = () => {
    const nextOpen = !isContextOpen;
    setIsContextOpen(nextOpen);
    if (nextOpen) {
      setViewMode(isViewingHistorical ? 'archive' : 'current');
      setSearchQuery('');
      setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  };

  // --- DYNAMIC DATA BUCKETING ---
  const groupedData = useMemo(() => {
    const active: Record<string, SwitcherShow[]> = {};
    const upcoming: Record<string, SwitcherShow[]> = {};
    const archive: Record<string, SwitcherShow[]> = {};
    const allSeasons = new Set<string>();
    let currentCount = 0;
    let archiveCount = 0;

    shows.forEach((show) => {
      const season = show.season || 'Other';
      allSeasons.add(season);
      const bucket = classifyShowBucket(show);

      if (bucket === 'active') {
        if (!active[season]) active[season] = [];
        active[season].push(show);
        currentCount++;
      } else if (bucket === 'upcoming') {
        if (!upcoming[season]) upcoming[season] = [];
        upcoming[season].push(show);
        currentCount++;
      } else {
        if (!archive[season]) archive[season] = [];
        archive[season].push(show);
        archiveCount++;
      }
    });

    const seasons = Array.from(allSeasons).sort((a, b) =>
      b.localeCompare(a, undefined, { numeric: true })
    );

    for (const season of seasons) {
      if (active[season]) active[season] = sortShowsBySession(active[season]);
      if (upcoming[season]) upcoming[season] = sortShowsBySession(upcoming[season]);
      if (archive[season]) archive[season] = sortShowsBySession(archive[season]);
    }

    return { active, upcoming, archive, seasons, currentCount, archiveCount };
  }, [shows]);

  const searchResults = useMemo(() => {
    if (!searchQuery.trim()) return [];
    return filterShowsByQuery(shows, searchQuery);
  }, [shows, searchQuery]);

  const handleSelectShow = (targetId: number) => {
    if (!targetId || switchingToId === targetId) return;
    setSwitchingToId(targetId);

    try {
      localStorage.setItem('openBackstage_lastActiveId', String(targetId));
    } catch {
      // ignore storage errors
    }

    startTransition(async () => {
      try {
        const res = await switchProductionDirect(targetId, tenant, pathname);
        setIsContextOpen(false);
        setSearchQuery('');
        if (res.targetUrl && res.targetUrl !== pathname) {
          router.push(res.targetUrl);
        }
        router.refresh();
      } finally {
        setSwitchingToId(null);
      }
    });
  };

  const userInitials = user?.name
    ? user.name
        .split(' ')
        .map((n: string) => n[0])
        .join('')
        .substring(0, 2)
        .toUpperCase()
    : '??';

  return (
    <>
      <header data-production-header="" className="safe-header pt-[env(safe-area-inset-top)] w-full max-w-[100vw] bg-white dark:bg-zinc-950 border-b border-slate-200 dark:border-zinc-800 flex items-center justify-between gap-2 px-4 shrink-0 relative z-50">
        {/* LEFT: NAV & CONTEXT */}
        <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-0">
          <button
            onClick={() => setIsNavOpen(!isNavOpen)}
            className="p-2 -ml-2 text-slate-600 hover:text-slate-950 dark:text-zinc-400 dark:hover:text-white md:hidden shrink-0"
            aria-label="Toggle navigation"
          >
            {isNavOpen ? <X size={24} /> : <Menu size={24} />}
          </button>

          {tenant && (
            <div className="md:hidden shrink-0">
              <ModuleWaffleSwitcher tenant={tenant} enabledModules={enabledModules} compact />
            </div>
          )}

          <div className="relative flex-1 min-w-0" ref={contextRef}>
            <button
              type="button"
              onClick={openContextMenu}
              aria-expanded={isContextOpen}
              aria-haspopup="listbox"
              className={`flex flex-col items-start max-w-full min-w-0 px-2.5 py-1.5 rounded-xl border transition-all text-left ${
                isViewingHistorical
                  ? 'bg-blue-50 border-blue-200 hover:bg-blue-100/70 dark:bg-blue-950/40 dark:border-blue-500/30 dark:hover:bg-blue-950/60'
                  : isContextOpen
                  ? 'bg-slate-100 border-slate-300 dark:bg-zinc-900 dark:border-zinc-700'
                  : 'border-transparent hover:bg-slate-100 hover:border-slate-200 dark:hover:bg-zinc-900/70 dark:hover:border-zinc-800'
              }`}
            >
              <div className="flex items-center gap-1.5 max-w-full min-w-0">
                <span className="text-[10px] font-black text-slate-500 dark:text-zinc-500 uppercase tracking-widest shrink-0">
                  Production
                </span>
                {isViewingHistorical ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-100 border border-blue-300 text-blue-800 dark:bg-blue-500/20 dark:border-blue-500/30 text-[9px] font-black uppercase tracking-wider dark:text-blue-300 shrink-0">
                    <History size={9} /> Historical
                  </span>
                ) : activeBucket === 'upcoming' ? (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 text-amber-900 dark:bg-amber-500/15 dark:border-amber-500/30 text-[9px] font-black uppercase tracking-wider dark:text-amber-300 shrink-0">
                    Upcoming
                  </span>
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                )}
              </div>
              <div className="flex items-center gap-2 mt-0.5 w-full min-w-0">
                <span className="text-sm font-bold text-slate-900 dark:text-white min-w-0 truncate sm:max-w-[260px] md:max-w-[340px]">
                  {activeShow.title}
                </span>
                {activeShow.season && (
                  <span className="hidden sm:inline text-[11px] font-semibold text-slate-600 dark:text-zinc-400 shrink-0">
                    ({activeShow.season})
                  </span>
                )}
                {isPending ? (
                  <Loader2 size={13} className="text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
                ) : (
                  <ChevronsUpDown size={13} className="text-slate-500 dark:text-zinc-500 shrink-0" />
                )}
              </div>
            </button>

            {isContextOpen && (
              <div className="absolute top-full left-0 mt-2 w-[min(22rem,calc(100vw-2rem))] bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-2xl shadow-2xl overflow-hidden z-50 flex flex-col max-h-[78vh] animate-in fade-in slide-in-from-top-2 duration-150">
                {/* RETURN TO ACTIVE SHOW BANNER */}
                {isViewingHistorical && defaultActiveShow && defaultActiveShow.id !== resolvedShowId && (
                  <div className="px-3 py-2.5 bg-blue-50 dark:bg-blue-950/60 border-b border-blue-200 dark:border-blue-500/20 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[9px] font-black uppercase tracking-widest text-blue-700 dark:text-blue-300">
                        Viewing Archive
                      </p>
                      <p className="text-[11px] text-slate-700 dark:text-zinc-300 truncate">
                        Active: <span className="font-bold text-slate-950 dark:text-white">{defaultActiveShow.title}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleSelectShow(defaultActiveShow.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[10px] font-black uppercase tracking-wider shrink-0 transition-colors disabled:opacity-50"
                    >
                      <RotateCcw size={11} /> Active
                    </button>
                  </div>
                )}

                {/* SEARCH INPUT */}
                <div className="p-2.5 bg-slate-50 dark:bg-zinc-950/80 border-b border-slate-200 dark:border-white/5">
                  <div className="relative">
                    <Search
                      size={13}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-zinc-500 pointer-events-none"
                    />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search shows or seasons..."
                      className="w-full pl-8 pr-7 py-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-300 dark:border-zinc-800 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-900 dark:text-zinc-500 dark:hover:text-white"
                        aria-label="Clear search"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                </div>

                {/* TABS (hidden while searching) */}
                {!searchQuery.trim() && (
                  <div className="bg-slate-50 dark:bg-zinc-950/60 px-2.5 py-2 border-b border-slate-200 dark:border-white/5 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setViewMode('current')}
                      className={`py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-1.5 ${
                        viewMode === 'current'
                          ? 'bg-blue-600 text-white shadow-sm dark:bg-emerald-600'
                          : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-950 dark:border-transparent dark:bg-zinc-800/80 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      Current
                      <span className={`px-1.5 py-0.5 rounded text-[9px] ${viewMode === 'current' ? 'bg-black/20' : 'bg-slate-100 dark:bg-black/25'}`}>
                        {groupedData.currentCount}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode('archive')}
                      className={`py-2 rounded-lg text-[10px] font-black uppercase tracking-widest transition-all flex items-center justify-center gap-1.5 ${
                        viewMode === 'archive'
                          ? 'bg-blue-600 text-white shadow-sm'
                          : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-950 dark:border-transparent dark:bg-zinc-800/80 dark:text-zinc-400 dark:hover:text-zinc-200'
                      }`}
                    >
                      History
                      <span className={`px-1.5 py-0.5 rounded text-[9px] ${viewMode === 'archive' ? 'bg-black/20' : 'bg-slate-100 dark:bg-black/25'}`}>
                        {groupedData.archiveCount}
                      </span>
                    </button>
                  </div>
                )}

                <div className="p-2 overflow-y-auto flex-1 custom-scrollbar">
                  {/* SEARCH RESULTS MODE */}
                  {searchQuery.trim() ? (
                    <div className="space-y-1">
                      {searchResults.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-500 dark:text-zinc-500">
                          No productions match &ldquo;{searchQuery.trim()}&rdquo;
                        </div>
                      ) : (
                        searchResults.map((prod) => (
                          <ContextButton
                            key={prod.id}
                            prod={prod}
                            isActive={prod.id === resolvedShowId}
                            isLoading={switchingToId === prod.id}
                            showSeason
                            onSelect={() => handleSelectShow(prod.id)}
                          />
                        ))
                      )}
                    </div>
                  ) : viewMode === 'current' ? (
                    /* TAB: CURRENT */
                    <div className="space-y-5">
                      {groupedData.currentCount === 0 && (
                        <div className="py-6 text-center text-xs text-slate-500 dark:text-zinc-500">
                          No active or upcoming productions. Switch to History to browse past shows.
                        </div>
                      )}
                      {groupedData.seasons.map((season) => {
                        const hasActive = groupedData.active[season]?.length > 0;
                        const hasUpcoming = groupedData.upcoming[season]?.length > 0;
                        if (!hasActive && !hasUpcoming) return null;

                        return (
                          <div key={season} className="space-y-2.5">
                            <div className="px-3 py-1 text-[9px] font-black text-slate-600 dark:text-zinc-400 uppercase tracking-widest bg-slate-100 dark:bg-zinc-950/60 rounded-md">
                              Season {season}
                            </div>

                            {hasActive && (
                              <div className="space-y-1">
                                <div className="px-3 flex items-center gap-1.5 text-[9px] font-bold text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                                  <Clock size={10} /> Now Playing
                                </div>
                                {groupedData.active[season].map((prod) => (
                                  <ContextButton
                                    key={prod.id}
                                    prod={prod}
                                    isActive={prod.id === resolvedShowId}
                                    isLoading={switchingToId === prod.id}
                                    onSelect={() => handleSelectShow(prod.id)}
                                  />
                                ))}
                              </div>
                            )}

                            {hasUpcoming && (
                              <div className="space-y-1">
                                <div className="px-3 flex items-center gap-1.5 text-[9px] font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                                  <Rocket size={10} /> Pre-Production
                                </div>
                                {groupedData.upcoming[season].map((prod) => (
                                  <ContextButton
                                    key={prod.id}
                                    prod={prod}
                                    isActive={prod.id === resolvedShowId}
                                    isLoading={switchingToId === prod.id}
                                    onSelect={() => handleSelectShow(prod.id)}
                                  />
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    /* TAB: HISTORY */
                    <div className="space-y-1.5">
                      {groupedData.archiveCount === 0 && (
                        <div className="py-6 text-center text-xs text-slate-500 dark:text-zinc-500">
                          No historical productions archived yet.
                        </div>
                      )}
                      {groupedData.seasons.map((season, idx) => {
                        const seasonShows = groupedData.archive[season];
                        if (!seasonShows || seasonShows.length === 0) return null;
                        const containsActiveShow = seasonShows.some((s) => s.id === resolvedShowId);
                        const defaultOpen = containsActiveShow || idx === 0;

                        return (
                          <details
                            key={season}
                            open={defaultOpen}
                            className="group rounded-xl border border-slate-200 dark:border-white/5 bg-slate-50/70 dark:bg-zinc-950/30 overflow-hidden"
                          >
                            <summary className="flex items-center justify-between px-3 py-2.5 text-[10px] font-black text-slate-700 dark:text-zinc-300 uppercase tracking-wider bg-slate-100/80 dark:bg-zinc-950/60 cursor-pointer hover:bg-slate-200/70 dark:hover:bg-zinc-800/80 list-none transition-colors">
                              <div className="flex items-center gap-2 min-w-0">
                                <Calendar size={12} className="text-blue-600 dark:text-blue-400 shrink-0" />
                                <span className="truncate">{season}</span>
                                <span className="px-1.5 py-0.5 rounded bg-white dark:bg-zinc-800 border border-slate-200 dark:border-transparent text-[9px] font-bold text-slate-600 dark:text-zinc-400">
                                  {seasonShows.length}
                                </span>
                                {containsActiveShow && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600 dark:bg-blue-400 shrink-0" />
                                )}
                              </div>
                              <ChevronRight
                                size={13}
                                className="text-slate-500 dark:text-zinc-500 group-open:rotate-90 transition-transform duration-200 shrink-0"
                              />
                            </summary>
                            <div className="p-1.5 space-y-1">
                              {seasonShows.map((prod) => (
                                <ContextButton
                                  key={prod.id}
                                  prod={prod}
                                  isActive={prod.id === resolvedShowId}
                                  isLoading={switchingToId === prod.id}
                                  onSelect={() => handleSelectShow(prod.id)}
                                />
                              ))}
                            </div>
                          </details>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT: TOOLS & PROFILE */}
        <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
          {isSimulating && (
            <div
              role="status"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-950 dark:bg-amber-500/15 dark:border-amber-500/40 dark:text-amber-300 text-[11px] font-bold shadow-sm"
            >
              <Eye size={12} className="text-amber-700 dark:text-amber-400 shrink-0" />
              <span className="max-w-[140px] sm:max-w-[220px] truncate">
                Previewing as <strong className="text-amber-950 dark:text-amber-100">{previewRoleLabel}</strong>
              </span>
              <span className="text-amber-600/60 dark:text-amber-500/60" aria-hidden="true">•</span>
              <button
                type="button"
                onClick={reset}
                className="text-amber-900 hover:text-amber-950 dark:text-amber-200 dark:hover:text-white underline underline-offset-2 font-black uppercase tracking-wider text-[10px] transition-colors shrink-0"
              >
                Reset
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={openQuickJumpPalette}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 hover:bg-slate-100 dark:bg-zinc-900 dark:hover:bg-zinc-800 text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white transition-colors"
            aria-label="Open Quick Jump"
          >
            <Search size={14} />
            <span className="hidden sm:inline text-xs font-semibold">Jump</span>
            <kbd className="hidden sm:inline px-1 py-0.5 text-[9px] font-mono font-bold rounded bg-white dark:bg-zinc-950 border border-slate-200 dark:border-zinc-700 text-slate-500 dark:text-zinc-500">
              ⌘K
            </kbd>
          </button>

          <button
            onClick={() => setShowDebug(!showDebug)}
            className={`hidden md:block p-2 rounded-full transition-all ${
              showDebug
                ? 'text-amber-700 bg-amber-100 dark:text-amber-500 dark:bg-amber-500/10'
                : 'text-slate-400 hover:text-slate-700 dark:text-zinc-700 dark:hover:text-zinc-400'
            }`}
            aria-label="Toggle data stream debug"
          >
            <Wrench size={18} />
          </button>

          <div className="relative" ref={profileRef}>
            <button onClick={() => setIsProfileOpen(!isProfileOpen)} className="flex items-center gap-3 group">
              <div className="hidden md:flex flex-col items-end leading-tight text-right">
                <span className="text-xs font-bold text-slate-800 group-hover:text-slate-950 dark:text-zinc-200 dark:group-hover:text-white transition-colors">
                  {user?.name || 'Sign In'}
                </span>
                <span
                  className={`text-[10px] font-black uppercase tracking-tighter ${
                    isSimulating ? 'text-amber-600 dark:text-amber-400 animate-pulse' : 'text-slate-500 dark:text-zinc-500'
                  }`}
                >
                  {effectiveRole || 'Guest'}
                </span>
              </div>
              <div
                className={`w-8 h-8 rounded-full bg-slate-100 dark:bg-zinc-800 border flex items-center justify-center text-xs font-bold text-slate-700 dark:text-zinc-400 group-hover:border-blue-500/60 dark:group-hover:border-emerald-500/50 transition-all ${
                  isSimulating ? 'border-amber-500/60 ring-2 ring-amber-500/20' : 'border-slate-300 dark:border-zinc-700'
                }`}
              >
                {user?.image ? (
                   
                  <img src={user.image} alt="User Avatar" className="w-full h-full rounded-full object-cover" />
                ) : (
                  userInitials
                )}
              </div>
            </button>

            {isProfileOpen && (
              <div className="absolute top-full right-0 mt-2 w-52 bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-700 rounded-xl shadow-2xl p-1 z-50 animate-in fade-in slide-in-from-top-2">
                <div className="px-3 py-2 border-b border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-zinc-950/50 rounded-t-lg mb-1">
                  <p className="text-[9px] font-black text-slate-500 dark:text-zinc-500 uppercase tracking-widest mb-0.5">
                    Session Account
                  </p>
                  <p className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                    {user?.email || 'No email linked'}
                  </p>
                </div>
                <Link
                  href="/settings#avatar"
                  onClick={() => setIsProfileOpen(false)}
                  className="flex items-center gap-2 w-full p-2 text-xs font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white rounded-lg transition-colors"
                >
                  <Camera size={14} /> Change Photo
                </Link>
                <Link
                  href="/settings"
                  onClick={() => setIsProfileOpen(false)}
                  className="flex items-center gap-2 w-full p-2 text-xs font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white rounded-lg transition-colors"
                >
                  <Settings size={14} /> {isAdmin ? 'System Settings' : 'Account Settings'}
                </Link>
                <button
                  type="button"
                  onClick={() => handleLogout()}
                  className="flex items-center gap-2 w-full p-2 text-xs font-bold text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white rounded-lg transition-colors"
                >
                  <LogOut size={14} /> Sign Out
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* MOBILE NAV DRAWER */}
      {isNavOpen && (
        <div className="fixed inset-0 z-[100] flex md:hidden">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setIsNavOpen(false)} />
          <div
            ref={navRef}
            className="relative w-72 max-w-[85vw] bg-white dark:bg-zinc-900 h-full border-r border-slate-200 dark:border-zinc-800 shadow-2xl flex flex-col animate-in slide-in-from-left duration-300"
          >
            <div className="safe-header px-5 border-b border-slate-200 dark:border-white/5 flex items-center justify-between shrink-0">
              <span className="text-sm font-black tracking-tighter text-blue-600 dark:text-blue-500">
                OPEN<span className="text-slate-900 dark:text-white">BACKSTAGE</span>
              </span>
              <button
                type="button"
                onClick={() => setIsNavOpen(false)}
                className="p-2 rounded-lg text-slate-600 hover:text-slate-950 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800"
                aria-label="Close navigation menu"
              >
                <X size={18} />
              </button>
            </div>

            {/* Quick Jump trigger inside mobile drawer */}
            <div className="px-4 pt-3 pb-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setIsNavOpen(false);
                  openQuickJumpPalette();
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-zinc-950/70 border border-slate-200 dark:border-white/10 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:text-slate-950 dark:hover:text-white transition-colors"
              >
                <Search size={15} className="shrink-0" />
                <span className="truncate">Quick Jump to any page...</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-y-contain p-4 space-y-5">
              {mobileZoneGroups.map(({ zone, sections }, zoneIdx) => (
                <div
                  key={zone}
                  className={
                    zoneIdx > 0
                      ? 'pt-4 border-t border-slate-200 dark:border-white/5 space-y-3'
                      : 'space-y-3'
                  }
                >
                  {zone === 'production' && (
                    <div className="px-2 flex items-center justify-between gap-2">
                      <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 dark:text-zinc-500 shrink-0">
                        Active Production
                      </span>
                      {activeShow?.title && (
                        <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/20 px-1.5 py-0.5 rounded truncate max-w-[125px]">
                          {activeShow.title}
                        </span>
                      )}
                    </div>
                  )}
                  {zone === 'live' && (
                    <div className="px-2 flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                      <span className="text-[9px] font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                        Live &amp; Show-Week
                      </span>
                    </div>
                  )}
                  {zone === 'organization' && (
                    <div className="px-2">
                      <span className="text-[9px] font-black uppercase tracking-widest text-slate-400 dark:text-zinc-500">
                        Organization
                      </span>
                    </div>
                  )}

                  {sections.map((section) => {
                    const containsActive = section.items.some((item) =>
                      isNavItemActive(item, pathname, resolvedShowId, tenant)
                    );
                    const isOpen =
                      !section.collapsible ||
                      containsActive ||
                      (mobileSectionOverrides[section.id] ?? section.defaultOpen);

                    return (
                      <div key={section.id} className="space-y-1">
                        {section.collapsible ? (
                          <button
                            type="button"
                            onClick={() => toggleMobileSection(section, isOpen)}
                            aria-expanded={isOpen}
                            className="w-full flex items-center justify-between px-2 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                          >
                            <span className={`truncate ${section.accent}`}>{section.title}</span>
                            <span className="text-slate-400 dark:text-zinc-500 shrink-0">
                              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </span>
                          </button>
                        ) : (
                          section.zone !== 'home' && (
                            <div
                              className={`px-2 py-1 text-[10px] font-black uppercase tracking-widest ${section.accent}`}
                            >
                              {section.title}
                            </div>
                          )
                        )}

                        {isOpen && (
                          <div className="space-y-1">
                            {section.items.map((item) => {
                              const Icon = getNavIcon(item.icon);
                              const resolvedItemHref = resolveNavHref(item.href, resolvedShowId);
                              const label = getItemDisplayLabel(item, navContext);
                              const active = isNavItemActive(
                                item,
                                pathname,
                                resolvedShowId,
                                tenant
                              );
                              return (
                                <MenuLink
                                  key={item.id}
                                  onClick={() => setIsNavOpen(false)}
                                  href={resolvedItemHref}
                                  icon={<Icon size={18} />}
                                  label={label}
                                  active={active}
                                  badge={
                                    item.showUnreadBadge && unreadMailboxCount > 0
                                      ? unreadMailboxCount
                                      : undefined
                                  }
                                />
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div className="p-3 safe-bottom border-t border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-zinc-950/50 space-y-1">
              <MenuLink
                onClick={() => setIsNavOpen(false)}
                href="/settings"
                icon={<Settings size={17} />}
                label={isAdmin ? 'System Settings' : 'Account Settings'}
                active={isNavItemActive(
                  { href: '/settings', exact: true },
                  pathname,
                  resolvedShowId,
                  tenant
                )}
              />
              <button
                type="button"
                onClick={() => handleLogout()}
                className="flex items-center gap-3 w-full px-3 py-2.5 rounded-xl text-slate-600 hover:bg-slate-200/60 hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white transition-colors"
              >
                <LogOut size={16} /> <span className="text-xs font-bold uppercase">Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DEBUG CONSOLE */}
      {showDebug && (
        <div className="fixed bottom-4 right-4 w-80 bg-black/90 border border-amber-500/50 rounded-xl p-4 font-mono text-[10px] text-amber-500 z-[100] shadow-2xl backdrop-blur-xl animate-in zoom-in-95">
          <p className="font-black border-b border-amber-500/20 mb-2 pb-1 flex items-center gap-2">
            <Bug size={12} /> DATA STREAM DEBUG
          </p>
          <div className="space-y-1">
            <p>Total Records: {shows.length}</p>
            <p>Resolved Show ID: {resolvedShowId}</p>
            <p className="mt-2 text-white font-black italic">ACTIVE / UPCOMING MAP:</p>
            {shows
              .filter((s) => classifyShowBucket(s) !== 'archive')
              .map((s) => (
                <div key={s.id}>
                  • {s.title} (Status: {s.status})
                </div>
              ))}
          </div>
        </div>
      )}
    </>
  );
}

// --- SUB COMPONENTS ---

function MenuLink({
  href,
  icon,
  label,
  active,
  onClick,
  badge,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  badge?: number;
}) {
  return (
    <Link
      href={href}
      prefetch
      onClick={onClick}
      className={`flex items-center gap-3.5 px-3 py-2.5 rounded-xl transition-all min-w-0 select-none [-webkit-touch-callout:none] ${
        active
          ? 'bg-blue-600 text-white shadow-sm dark:bg-emerald-600'
          : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white'
      }`}
    >
      <span className="shrink-0">{icon}</span>
      <span className="font-bold text-sm min-w-0 flex-1 truncate">{label}</span>
      {badge ? (
        <span
          className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none shrink-0 ${
            active
              ? 'bg-white/20 text-white'
              : 'bg-blue-600 dark:bg-blue-500 text-white'
          }`}
        >
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
      {active && <ChevronRight size={14} className="ml-auto opacity-70 shrink-0" />}
    </Link>
  );
}

function ContextButton({
  prod,
  isActive,
  isLoading,
  showSeason,
  onSelect,
}: {
  prod: SwitcherShow;
  isActive: boolean;
  isLoading?: boolean;
  showSeason?: boolean;
  onSelect: () => void;
}) {
  const bucket = classifyShowBucket(prod);
  const dotColor =
    bucket === 'active'
      ? 'bg-emerald-500'
      : bucket === 'upcoming'
      ? 'bg-amber-400'
      : 'bg-blue-400/70';

  return (
    <button
      type="button"
      disabled={isLoading}
      onClick={onSelect}
      className={`w-full flex items-center gap-2.5 p-2 rounded-lg transition-all text-left group ${
        isActive
          ? 'bg-blue-50 ring-1 ring-blue-500/40 dark:bg-zinc-800 dark:ring-blue-500/40'
          : 'hover:bg-slate-100 dark:hover:bg-zinc-800/60'
      } disabled:opacity-60`}
    >
      <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
      <div className="flex-1 min-w-0">
        <div
          className={`text-xs truncate ${
            isActive
              ? 'text-blue-950 font-bold dark:text-white'
              : 'text-slate-800 group-hover:text-slate-950 dark:text-zinc-200 dark:group-hover:text-white'
          }`}
        >
          {prod.title}
        </div>
        <div className="text-[10px] font-semibold text-slate-500 dark:text-zinc-500 truncate flex items-center gap-1.5">
          {prod.productionSession && (
            <span className="text-[9px] font-black uppercase tracking-wider text-slate-600 dark:text-zinc-400">
              {prod.productionSession}
            </span>
          )}
          {prod.productionSession && <span>•</span>}
          <span className="truncate">
            {showSeason && prod.season ? `${prod.season} • ` : ''}
            {prod.location || 'General'} • {prod.status || 'Archived'}
          </span>
        </div>
      </div>
      {isLoading ? (
        <Loader2 size={13} className="text-blue-600 dark:text-blue-400 animate-spin shrink-0" />
      ) : isActive ? (
        <Check size={13} className="text-blue-600 dark:text-blue-400 shrink-0" />
      ) : null}
    </button>
  );
}
