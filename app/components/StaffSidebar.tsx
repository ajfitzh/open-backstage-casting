"use client";

import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Layers,
  Search,
  Settings,
} from "lucide-react";
import { isAdminRole, isPlatformAdminRole, isStaffRole } from "@/app/lib/permissions";
import { useSimulation } from "@/app/context/SimulationContext";
import {
  getItemDisplayLabel,
  getNavIcon,
  getVisibleNavSections,
  isNavItemActive,
  openQuickJumpPalette,
  resolveNavHref,
  type NavZone,
  type ResolvedNavSection,
} from "@/app/lib/nav-config";
import {
  getProductionPhaseFromPathname,
  getVisibleProductionPhases,
} from "@/app/lib/nav-helpers";
import { useSidebar } from "@/app/components/SidebarShell";
import ModuleWaffleSwitcher, { useActiveOrgModule } from "@/app/components/ModuleWaffleSwitcher";
import { DEFAULT_ORG_MODULES, type OrgModules } from "@/app/lib/org-modules";

interface StaffSidebarProps {
  activeProductionId?: string | number | null;
  activeProductionTitle?: string | null;
  userGroups?: string[];
  unreadMailboxCount?: number;
  isOnShowTeam?: boolean;
  allowParentStageFeed?: boolean;
  enabledModules?: OrgModules;
}

const SECTION_STORAGE_KEY = "openBackstage_navSectionOverrides_v2";

function loadInitialSectionOverrides(): Record<string, boolean> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(SECTION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export default function StaffSidebar({
  activeProductionId,
  activeProductionTitle,
  unreadMailboxCount = 0,
  isOnShowTeam = false,
  allowParentStageFeed = false,
  enabledModules = DEFAULT_ORG_MODULES,
}: StaffSidebarProps) {
  const pathname = usePathname();
  const params = useParams();

  const { role: globalRole, productionRole, isSimulating } = useSimulation();
  const { isCollapsed } = useSidebar();

  const tenant = typeof params?.tenant === "string" ? params.tenant : null;
  const [activeModule] = useActiveOrgModule(tenant, enabledModules);
  const effectiveShowTeam = isSimulating ? false : isOnShowTeam;
  const isStaff = isStaffRole(globalRole, productionRole) || effectiveShowTeam;
  const isAdmin = isAdminRole(globalRole) || isPlatformAdminRole(globalRole);

  const [sectionOverrides, setSectionOverrides] = useState<Record<string, boolean>>(
    loadInitialSectionOverrides
  );

  const paramId = params?.id ? Number.parseInt(String(params.id), 10) : Number.NaN;
  const propId = activeProductionId ? Number(activeProductionId) : Number.NaN;
  const effectiveActiveId =
    Number.isFinite(paramId) && paramId > 0
      ? paramId
      : Number.isFinite(propId) && propId > 0
      ? propId
      : null;

  const navContext = useMemo(
    () => ({
      globalRole,
      productionRole,
      isOnShowTeam,
      isSimulating,
      productionSettings: { allowParentStageFeed },
      enabledModules,
      activeModule,
    }),
    [
      globalRole,
      productionRole,
      isOnShowTeam,
      isSimulating,
      allowParentStageFeed,
      enabledModules,
      activeModule,
    ]
  );

  const activePhaseId = useMemo(
    () => getProductionPhaseFromPathname(pathname),
    [pathname]
  );

  const activePhase = useMemo(() => {
    if (!activePhaseId || !effectiveActiveId) return null;
    const phases = getVisibleProductionPhases(navContext, effectiveActiveId);
    return phases.find((p) => p.id === activePhaseId) ?? phases[0] ?? null;
  }, [activePhaseId, effectiveActiveId, navContext]);

  const visibleSections = useMemo(
    () => getVisibleNavSections(navContext),
    [navContext]
  );

  // Group sections by zone so Active Production, Live, and Organization have clear visual separation
  const zoneGroups = useMemo(() => {
    const order: NavZone[] = ["home", "production", "live", "organization", "public"];
    return order
      .map((zone) => ({
        zone,
        sections: visibleSections.filter((s) => s.zone === zone),
      }))
      .filter((group) => group.sections.length > 0);
  }, [visibleSections]);

  const toggleSection = (section: ResolvedNavSection, currentlyOpen: boolean) => {
    if (!section.collapsible) return;
    const nextValue = !currentlyOpen;
    setSectionOverrides((prev) => {
      const updated = { ...prev, [section.id]: nextValue };
      try {
        window.localStorage.setItem(SECTION_STORAGE_KEY, JSON.stringify(updated));
      } catch {
        // Ignore storage errors
      }
      return updated;
    });
  };

  const settingsActive = isNavItemActive(
    { href: "/settings", exact: true },
    pathname,
    effectiveActiveId,
    tenant
  );

  return (
    <nav
      aria-label="Primary Navigation"
      className={`w-full flex flex-col h-full bg-white dark:bg-zinc-900 transition-all duration-300 ${
        isSimulating ? "border-r-4 border-amber-500/50 dark:border-red-500/30" : ""
      }`}
    >
      {/* HEADER LOGO + WAFFLE APP SWITCHER */}
      <div
        className={`h-16 flex items-center border-b border-slate-200 dark:border-white/5 shrink-0 ${
          isCollapsed ? "justify-center px-0" : "justify-between gap-2 px-4"
        }`}
      >
        <Link
          href="/"
          className={`flex items-center min-w-0 hover:opacity-90 transition-opacity group ${
            isCollapsed ? "justify-center" : "flex-1 py-2 pl-2"
          }`}
        >
          {isCollapsed ? (
            <div className="flex items-center justify-center w-10 h-10 bg-blue-600/10 dark:bg-blue-500/10 rounded-lg text-blue-600 dark:text-blue-500">
              <Layers size={24} />
            </div>
          ) : (
            <div className="flex flex-col min-w-0">
              <span className="block text-sm font-black tracking-tighter text-blue-600 dark:text-blue-500 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors truncate">
                OPEN<span className="text-slate-900 dark:text-white">BACKSTAGE</span>
              </span>
              <span className="text-[9px] font-bold text-slate-600 dark:text-zinc-400 uppercase tracking-widest group-hover:text-slate-800 dark:group-hover:text-zinc-200">
                {isSimulating ? (
                  <span className="text-amber-600 dark:text-red-500 animate-pulse">
                    GOD MODE ACTIVE
                  </span>
                ) : isStaff ? (
                  "Staff Portal"
                ) : (
                  "Family Portal"
                )}
              </span>
            </div>
          )}
        </Link>
        {!isCollapsed && tenant && (
          <ModuleWaffleSwitcher tenant={tenant} enabledModules={enabledModules} compact />
        )}
      </div>

      {/* FOCUSED PRODUCTION CONTEXT OR ORG-LEVEL NAV */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-5 custom-scrollbar">
        {activePhase && effectiveActiveId ? (
          <div className="space-y-3">
            <Link
              href="/"
              className={`flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5 transition-colors ${
                isCollapsed ? "justify-center px-0" : ""
              }`}
              title="Back to Season"
            >
              <ArrowLeft size={16} className="shrink-0" />
              {!isCollapsed && <span>Back to Season</span>}
            </Link>

            {!isCollapsed && (
              <div className="px-2 pt-2 border-t border-slate-200/80 dark:border-white/5 space-y-1">
                <span className="text-[9px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 block">
                  {activePhase.label}
                </span>
                {activeProductionTitle && (
                  <span
                    className="inline-block text-[11px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/20 px-2 py-0.5 rounded truncate max-w-full"
                    title={activeProductionTitle}
                  >
                    {activeProductionTitle}
                  </span>
                )}
              </div>
            )}

            <div className="space-y-0.5">
              {activePhase.items.map((item) => {
                const Icon = getNavIcon(item.icon);
                const active = isNavItemActive(
                  { href: item.href, exact: item.exact, alsoMatches: item.alsoMatches },
                  pathname,
                  effectiveActiveId,
                  tenant
                );
                return (
                  <NavItem
                    key={item.id}
                    href={item.href}
                    icon={<Icon size={isCollapsed ? 18 : 17} />}
                    label={item.label}
                    active={active}
                    isCollapsed={isCollapsed}
                    badge={
                      item.showUnreadBadge && unreadMailboxCount > 0
                        ? unreadMailboxCount
                        : undefined
                    }
                  />
                );
              })}
            </div>
          </div>
        ) : (
        zoneGroups.map(({ zone, sections }, zoneIdx) => (
          <div
            key={zone}
            className={
              zoneIdx > 0
                ? "pt-4 border-t border-slate-200/80 dark:border-white/5 space-y-3"
                : "space-y-3"
            }
          >
            {/* Context Zone Banner (Expanded mode only) */}
            {!isCollapsed && zone === "production" && (
              <div className="px-2 flex items-center justify-between gap-2">
                <span className="text-[9px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400 shrink-0">
                  Active Production
                </span>
                {activeProductionTitle && (
                  <span
                    className="text-[10px] font-bold text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-500/10 border border-blue-200/80 dark:border-blue-500/20 px-1.5 py-0.5 rounded truncate max-w-[130px]"
                    title={activeProductionTitle}
                  >
                    {activeProductionTitle}
                  </span>
                )}
              </div>
            )}

            {!isCollapsed && zone === "live" && (
              <div className="px-2 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                <span className="text-[9px] font-black uppercase tracking-widest text-emerald-700 dark:text-emerald-400">
                  Live &amp; Show-Week
                </span>
              </div>
            )}

            {!isCollapsed && zone === "organization" && (
              <div className="px-2">
                <span className="text-[9px] font-black uppercase tracking-widest text-slate-600 dark:text-zinc-400">
                  Organization
                </span>
              </div>
            )}

            {sections.map((section) => {
              const containsActive = section.items.some((item) =>
                isNavItemActive(item, pathname, effectiveActiveId, tenant)
              );
              const isOpen =
                !section.collapsible ||
                containsActive ||
                (sectionOverrides[section.id] ?? section.defaultOpen);

              // In collapsed icon-rail mode, render flat icons for open sections
              if (isCollapsed) {
                return (
                  <div key={section.id} className="space-y-1">
                    {section.items.map((item) => {
                      const Icon = getNavIcon(item.icon);
                      const href = resolveNavHref(item.href, effectiveActiveId);
                      const label = getItemDisplayLabel(item, navContext);
                      const active = isNavItemActive(item, pathname, effectiveActiveId, tenant);
                      return (
                        <NavItem
                          key={item.id}
                          href={href}
                          icon={<Icon size={18} />}
                          label={label}
                          active={active}
                          isCollapsed={true}
                          badge={
                            item.showUnreadBadge && unreadMailboxCount > 0
                              ? unreadMailboxCount
                              : undefined
                          }
                        />
                      );
                    })}
                  </div>
                );
              }

              return (
                <div key={section.id} className="space-y-1">
                  {section.collapsible ? (
                    <button
                      type="button"
                      onClick={() => toggleSection(section, isOpen)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between px-2 py-1 rounded-md text-[10px] font-black uppercase tracking-widest hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                    >
                      <span className={`truncate ${section.accent}`}>{section.title}</span>
                      <span className="text-slate-600 dark:text-zinc-400 shrink-0">
                        {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                      </span>
                    </button>
                  ) : (
                    section.zone !== "home" && (
                      <div
                        className={`px-2 py-1 text-[10px] font-black uppercase tracking-widest ${section.accent}`}
                      >
                        {section.title}
                      </div>
                    )
                  )}

                  {isOpen && (
                    <div className="space-y-0.5">
                      {section.items.map((item) => {
                        const Icon = getNavIcon(item.icon);
                        const href = resolveNavHref(item.href, effectiveActiveId);
                        const label = getItemDisplayLabel(item, navContext);
                        const active = isNavItemActive(item, pathname, effectiveActiveId, tenant);
                        return (
                          <NavItem
                            key={item.id}
                            href={href}
                            icon={<Icon size={17} />}
                            label={label}
                            active={active}
                            isCollapsed={false}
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
        )))}
      </div>

      {/* PINNED FOOTER: QUICK JUMP + SETTINGS */}
      <div className="p-3 border-t border-slate-200 dark:border-white/5 space-y-1 shrink-0">
        <SidebarTooltip text="Quick Jump (⌘K)" isCollapsed={isCollapsed}>
          <button
            type="button"
            onClick={openQuickJumpPalette}
            className={`w-full flex items-center px-3 py-2 rounded-lg text-xs font-bold transition-all text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-zinc-100 border border-slate-200/80 dark:border-white/10 ${
              isCollapsed ? "justify-center" : "justify-between"
            }`}
            aria-label="Open Quick Jump"
          >
            <span className="flex items-center gap-3 min-w-0">
              <Search size={16} className="shrink-0" />
              {!isCollapsed && <span className="truncate">Quick Jump</span>}
            </span>
            {!isCollapsed && (
              <kbd className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300 border border-slate-200 dark:border-zinc-700">
                ⌘K
              </kbd>
            )}
          </button>
        </SidebarTooltip>

        <NavItem
          href="/settings"
          icon={<Settings size={17} />}
          label={isAdmin ? "System Settings" : "Account Settings"}
          active={settingsActive}
          isCollapsed={isCollapsed}
        />
      </div>
    </nav>
  );
}

function NavItem({
  href,
  icon,
  label,
  active,
  isCollapsed,
  badge,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
  isCollapsed: boolean;
  badge?: number;
}) {
  return (
    <SidebarTooltip text={badge ? `${label} (${badge} unread)` : label} isCollapsed={isCollapsed}>
      <Link
        href={href}
        prefetch
        className={`flex items-center px-3 py-2 rounded-lg text-xs font-bold transition-all relative border ${
          isCollapsed ? "justify-center" : ""
        } ${
          active
            ? "bg-[var(--module-accent-soft)] text-[var(--module-accent)] border-[var(--module-accent-border)] shadow-xs"
            : "text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-zinc-200 border-transparent"
        }`}
      >
        <div className="shrink-0 relative">
          {icon}
          {isCollapsed && badge ? (
            <span className="absolute -top-1.5 -right-1.5 min-w-[14px] h-[14px] px-1 rounded-full bg-blue-600 dark:bg-blue-500 text-white text-[9px] font-black flex items-center justify-center">
              {badge > 9 ? "9+" : badge}
            </span>
          ) : null}
        </div>
        <span
          className={`overflow-hidden whitespace-nowrap transition-all duration-300 ease-in-out ${
            isCollapsed ? "w-0 opacity-0 ml-0" : "w-auto opacity-100 ml-3 flex-1 truncate"
          }`}
        >
          {label}
        </span>
        {!isCollapsed && badge ? (
          <span className="ml-2 px-1.5 py-0.5 rounded-full bg-blue-600 dark:bg-blue-500 text-white text-[10px] font-black leading-none">
            {badge > 99 ? "99+" : badge}
          </span>
        ) : null}
      </Link>
    </SidebarTooltip>
  );
}

function SidebarTooltip({
  children,
  text,
  isCollapsed,
}: {
  children: React.ReactElement;
  text: string;
  isCollapsed: boolean;
}) {
  const [coords, setCoords] = useState<{ x: number; y: number } | null>(null);
  const [isHovered, setIsHovered] = useState(false);

  if (!isCollapsed) return children;

  return (
    <div
      onMouseEnter={(e: React.MouseEvent) => {
        const rect = e.currentTarget.getBoundingClientRect();
        setCoords({ x: rect.right + 10, y: rect.top + rect.height / 2 });
        setIsHovered(true);
      }}
      onMouseLeave={() => setIsHovered(false)}
      className="w-full relative"
    >
      {children}
      {isHovered &&
        coords &&
        createPortal(
          <div
            className="fixed z-[9999] px-2 py-1 bg-zinc-900 text-white text-[10px] font-bold rounded border border-white/10 shadow-xl animate-in fade-in zoom-in-95 duration-100 whitespace-nowrap pointer-events-none"
            style={{ top: coords.y, left: coords.x, transform: "translateY(-50%)" }}
          >
            {text}
            <div className="absolute top-1/2 -left-1 w-2 h-2 bg-zinc-900 border-l border-b border-white/10 -translate-y-1/2 rotate-45" />
          </div>,
          document.body
        )}
    </div>
  );
}