/* eslint-disable react-hooks/exhaustive-deps */
"use client";

import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname, useParams } from 'next/navigation';
import { Settings, ChevronDown, ChevronRight, Home, Layers } from 'lucide-react';
import { canPublishLiveFeed, getAllowedWatchFeeds, hasPermission, isAdminRole, isStaffRole, Permission } from '@/app/lib/permissions'; 
import { useSimulation } from '@/app/context/SimulationContext'; 
import { NAV_CONFIG } from '@/app/lib/nav-config'; 
import { useSidebar } from '@/app/components/SidebarShell';

interface StaffSidebarProps {
  activeProductionId?: string | number;
  userGroups?: string[];
  unreadMailboxCount?: number;
  isOnShowTeam?: boolean;
}

export default function StaffSidebar({ activeProductionId, userGroups = [], unreadMailboxCount = 0, isOnShowTeam = false }: StaffSidebarProps) {
  const pathname = usePathname();
  const params = useParams(); 
  
  const { role: globalRole, productionRole, isSimulating } = useSimulation();
  const { isCollapsed } = useSidebar(); 

  const isStaff = isStaffRole(globalRole, productionRole);
  const canSeeSystemSettings = isAdminRole(globalRole);

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  // 🟢 SMART FALLBACK: Remember the last seen ID even on global routes
  const [lastKnownId, setLastKnownId] = useState<number | null>(
    activeProductionId ? Number(activeProductionId) : null
  );

  useEffect(() => {
    // URL param takes priority, then server-selected activeProductionId (from cookie), then localStorage
    if (params?.id) {
      const currentId = parseInt(params.id as string, 10);
      if (!Number.isNaN(currentId)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setLastKnownId(currentId);
        localStorage.setItem('openBackstage_lastActiveId', currentId.toString());
      }
    } else if (activeProductionId) {
      const propId = Number(activeProductionId);
      if (!Number.isNaN(propId) && propId > 0) {
        setLastKnownId(propId);
        localStorage.setItem('openBackstage_lastActiveId', propId.toString());
      }
    } else {
      const stored = localStorage.getItem('openBackstage_lastActiveId');
      if (stored && !lastKnownId) {
        setLastKnownId(parseInt(stored, 10));
      }
    }
  }, [params?.id, activeProductionId]);

  const effectiveShowTeam = isSimulating ? false : isOnShowTeam;

  const canSee = (entity: any) => {
      if (entity.requiresLiveMonitors) {
        return (
          getAllowedWatchFeeds(globalRole, null, productionRole, effectiveShowTeam).length > 0 ||
          (!isSimulating && userGroups.includes("Check In Team"))
        );
      }
      if (entity.requiresLiveBroadcast) {
        return canPublishLiveFeed(globalRole, productionRole, effectiveShowTeam);
      }
      if (!entity.permission && !entity.group) return true;
      if (entity.permission && hasPermission(globalRole, productionRole, entity.permission as Permission)) return true;
      if (entity.group && userGroups.includes(entity.group)) return true;
      return false;
  };

  // Determine the effective ID using params first, then last known ID
  const effectiveActiveId = params?.id ? parseInt(params.id as string) : lastKnownId;

  const getFinalHref = (href: string) => {
    if (!href) return "/";
    
    // If this is a production-aware link requiring an ID
    if (href.includes('/active/')) {
      if (effectiveActiveId) {
        // Swap /active/ with the actual ID
        return href.replace('/active/', `/${effectiveActiveId}/`);
      } else {
        // SAFE FALLBACK: If we have absolutely no ID, route them to the Production Hub 
        // to select a show, rather than 404ing on a broken URL.
        return `/${params?.tenant || 'default'}/production`; 
      }
    }
    return href;
  };

  const isPathActive = (href: string) => {
      if (!pathname) return false;
      if (href === '/') return pathname === '/';

      const targetPath = getFinalHref(href);
      // Prevent false positives on the fallback route
      if (targetPath.endsWith('/production') && pathname !== targetPath) return false;
      
      return pathname.includes(targetPath);
  };

  useEffect(() => {
    NAV_CONFIG.forEach(section => {
        section.items.forEach((item: any) => {
            if (item.children) {
                const isChildActive = item.children.some((child: any) => isPathActive(child.href));
                if (isChildActive) {
                    setOpenGroups(prev => ({ ...prev, [item.label]: true }));
                }
            }
        });
    });
  }, [pathname, effectiveActiveId]);

  const toggleGroup = (label: string) => {
    setOpenGroups(prev => ({ ...prev, [label]: !prev[label] }));
  };

  return (
    <nav className={`w-full flex flex-col h-full bg-white dark:bg-zinc-900 transition-all duration-300 ${isSimulating ? 'border-r-4 border-amber-500/50 dark:border-red-500/30' : ''}`}>
      
      {/* HEADER LOGO */}
      <Link href="/" className={`h-16 flex items-center border-b border-slate-200 dark:border-white/5 mb-4 shrink-0 hover:bg-slate-50 dark:hover:bg-white/5 transition-colors group ${isCollapsed ? 'justify-center px-0' : 'px-6'}`}>
        {isCollapsed ? (
            <div className="flex items-center justify-center w-10 h-10 bg-blue-600/10 dark:bg-blue-500/10 rounded-lg text-blue-600 dark:text-blue-500">
                <Layers size={24} />
            </div>
        ) : (
            <div className="flex flex-col">
                <h1 className="text-sm font-black tracking-tighter text-blue-600 dark:text-blue-500 group-hover:text-blue-700 dark:group-hover:text-blue-400 transition-colors">
                OPEN<span className="text-slate-900 dark:text-white">BACKSTAGE</span>
                </h1>
                <span className="text-[9px] font-bold text-slate-500 dark:text-zinc-600 uppercase tracking-widest group-hover:text-slate-700 dark:group-hover:text-zinc-500">
                    {isSimulating ? (
                        <span className="text-amber-600 dark:text-red-500 animate-pulse">GOD MODE ACTIVE</span>
                    ) : isStaff ? (
                        "Staff Portal"
                    ) : (
                        "Family Portal" 
                    )}
                </span>
            </div>
        )}
      </Link>

      <div className="flex-1 overflow-y-auto px-3 space-y-6 custom-scrollbar">
        {NAV_CONFIG.map((section, idx) => {
           if (!canSee(section)) return null;
           const visibleItems = section.items.filter((item: any) => {
             if (!canSee(item)) return false;
             if (item.isCollapsible && item.children) {
               return item.children.some((child: any) => canSee(child));
             }
             return true;
           });
           if (visibleItems.length === 0) return null;

           return (
             <div key={idx} className="animate-in slide-in-from-left-2 duration-300">
                {!isCollapsed && (
                    <div className={`text-[10px] font-black uppercase tracking-widest mb-2 px-2 flex items-center gap-2 truncate ${section.color || 'text-slate-500 dark:text-zinc-500'}`}>
                        {section.title}
                    </div>
                )}
                {isCollapsed && <div className="h-px bg-slate-200 dark:bg-white/5 w-1/2 mx-auto mb-2" />}

                <div className="space-y-1">
                    {section.items.map((item: any) => {
                        if (!canSee(item)) return null;

                        const itemHref = getFinalHref(item.href);

                        if (item.isCollapsible && item.children) {
                            const isGroupOpen = openGroups[item.label] || false;
                            const isGroupActive = item.children.some((child: any) => isPathActive(child.href));
                            const validChildren = item.children.filter((child: any) => canSee(child));

                            if (validChildren.length === 0) return null;

                            if (isCollapsed) {
                                return (
                                    <FlyoutMenu 
                                        key={item.label}
                                        label={item.label}
                                        icon={item.icon}
                                        active={isGroupActive}
                                        items={validChildren.map((c: any) => ({ ...c, href: getFinalHref(c.href) }))}
                                        pathname={pathname}
                                    />
                                );
                            }

                            return (
                                <div key={item.label}>
                                    <button 
                                        onClick={() => toggleGroup(item.label)}
                                        className={`w-full flex items-center px-3 py-2 rounded-lg text-xs font-bold transition-all justify-between ${isGroupActive ? 'text-slate-900 dark:text-white' : 'text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-white/5 hover:text-slate-900 dark:hover:text-zinc-200'}`}
                                    >
                                        <div className="flex items-center">
                                            <item.icon size={18} className={`shrink-0 ${isGroupActive ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-zinc-500"}`}/>
                                            <span className="ml-3 truncate">{item.label}</span>
                                        </div>
                                        {isGroupOpen ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}
                                    </button>
                                    {isGroupOpen && (
                                        <div className="mt-1 space-y-1 ml-4 pl-4 border-l border-slate-200 dark:border-white/10 animate-in slide-in-from-left-2 duration-200">
                                            {validChildren.map((child: any) => (
                                                <SubNavItem key={child.href} href={getFinalHref(child.href)} icon={<child.icon size={14}/>} label={child.label} active={isPathActive(child.href)} isCollapsed={false} />
                                            ))}
                                        </div>
                                    )}
                                </div>
                            );
                        }

                        return (
                            <NavItem
                                key={itemHref}
                                href={itemHref}
                                icon={<item.icon size={18}/>}
                                label={item.label}
                                active={isPathActive(item.href)}
                                isCollapsed={isCollapsed}
                                badge={item.showUnreadBadge && unreadMailboxCount > 0 ? unreadMailboxCount : undefined}
                            />
                        );
                    })}
                </div>
             </div>
           );
        })}
      </div>

      {canSeeSystemSettings && (
        <div className="p-3 border-t border-slate-200 dark:border-white/5">
          <NavItem href="/settings" icon={<Settings size={18}/>} label="System Settings" active={isPathActive('/settings')} isCollapsed={isCollapsed} />
        </div>
      )}
    </nav>
  );
}

// ... Sub-components ...
function FlyoutMenu({ label, icon: Icon, active, items, pathname }: any) {
    const [isOpen, setIsOpen] = useState(false);
    const [coords, setCoords] = useState({ x: 0, y: 0 });
    const timeoutRef = useRef<NodeJS.Timeout | null>(null);

    const handleMouseEnter = (e: React.MouseEvent) => {
        if (timeoutRef.current) clearTimeout(timeoutRef.current);
        const rect = e.currentTarget.getBoundingClientRect();
        setCoords({ x: rect.right + 8, y: rect.top });
        setIsOpen(true);
    };

    const handleMouseLeave = () => {
        timeoutRef.current = setTimeout(() => setIsOpen(false), 100); 
    };

    return (
        <div onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave} className="w-full relative">
            <button className={`w-full flex items-center justify-center px-3 py-2 rounded-lg text-xs font-bold transition-all ${active ? 'text-slate-900 bg-slate-100 dark:text-white dark:bg-white/5' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-zinc-200'}`}>
                <Icon size={18} className={active ? "text-blue-600 dark:text-blue-400" : "text-slate-500 dark:text-zinc-500"}/>
            </button>
            {isOpen && createPortal(
                <div 
                    onMouseEnter={() => { if (timeoutRef.current) clearTimeout(timeoutRef.current); }}
                    onMouseLeave={() => setIsOpen(false)}
                    style={{ top: coords.y, left: coords.x }}
                    className="fixed z-[9999] bg-zinc-900 border border-zinc-700 rounded-lg shadow-2xl p-2 w-48 animate-in fade-in zoom-in-95 duration-100"
                >
                    <div className="px-3 py-2 text-xs font-black text-zinc-500 uppercase tracking-widest border-b border-white/5 mb-1">
                        {label}
                    </div>
                    <div className="flex flex-col gap-1">
                        {items.map((child: any) => {
                            const isActive = pathname?.includes(child.href);
                            const ChildIcon = child.icon;
                            return (
                                <Link 
                                    key={child.href}
                                    href={child.href}
                                    prefetch
                                    onClick={() => setIsOpen(false)}
                                    className={`flex items-center gap-3 px-3 py-2 rounded-md text-xs font-medium transition-colors ${isActive ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'}`}
                                >
                                    <ChildIcon size={14} />
                                    {child.label}
                                </Link>
                            )
                        })}
                    </div>
                    <div className="absolute top-4 -left-1 w-2 h-2 bg-zinc-900 border-l border-b border-zinc-700 rotate-45" />
                </div>,
                document.body
            )}
        </div>
    );
}

function NavItem({ href, icon, label, active, isCollapsed, badge }: any) {
    return (
        <SidebarTooltip text={badge ? `${label} (${badge} unread)` : label} isCollapsed={isCollapsed}>
            <Link 
                href={href} 
                prefetch
                className={`flex items-center px-3 py-2 rounded-lg text-xs font-bold transition-all relative ${isCollapsed ? 'justify-center' : ''} ${active ? 'bg-blue-50 text-blue-700 border border-blue-200 dark:bg-zinc-800 dark:text-white dark:border-white/5 shadow-xs' : 'text-slate-700 hover:bg-slate-100 hover:text-slate-950 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-zinc-200 border border-transparent'}`}
            >
                <div className="shrink-0 relative">
                    {icon}
                    {isCollapsed && badge ? (
                        <span className="absolute -top-1.5 -right-1.5 min-w-[14px] h-[14px] px-1 rounded-full bg-blue-600 dark:bg-blue-500 text-white text-[9px] font-black flex items-center justify-center">
                            {badge > 9 ? '9+' : badge}
                        </span>
                    ) : null}
                </div>
                <span className={`overflow-hidden whitespace-nowrap transition-all duration-300 ease-in-out ${isCollapsed ? 'w-0 opacity-0 ml-0' : 'w-auto opacity-100 ml-3 flex-1'}`}>
                    {label}
                </span>
                {!isCollapsed && badge ? (
                    <span className="ml-2 px-1.5 py-0.5 rounded-full bg-blue-600 dark:bg-blue-500 text-white text-[10px] font-black leading-none">
                        {badge > 99 ? '99+' : badge}
                    </span>
                ) : null}
            </Link>
        </SidebarTooltip>
    )
}

function SubNavItem({ href, icon, label, active, isCollapsed }: any) {
    return (
        <Link 
            href={href} 
            prefetch
            className={`flex items-center px-3 py-2 rounded-lg text-xs font-medium transition-all relative ${isCollapsed ? 'justify-center w-full' : ''} ${active ? 'text-blue-700 bg-blue-50 dark:text-white dark:bg-white/5' : 'text-slate-600 hover:text-slate-950 dark:text-zinc-500 dark:hover:text-zinc-300'}`}
        >
            <div className="shrink-0">{icon}</div>
            <span className="ml-3 truncate">{label}</span>
        </Link>
    )
}

function SidebarTooltip({ children, text, isCollapsed }: { children: React.ReactElement, text: string, isCollapsed: boolean }) {
    const [coords, setCoords] = useState<{ x: number, y: number } | null>(null);
    const [isHovered, setIsHovered] = useState(false);

    if (!isCollapsed) return children;

    return (
        <div 
            onMouseEnter={(e: React.MouseEvent) => {
                const rect = e.currentTarget.getBoundingClientRect();
                setCoords({ x: rect.right + 10, y: rect.top + (rect.height / 2) });
                setIsHovered(true);
            }}
            onMouseLeave={() => setIsHovered(false)}
            className="w-full relative"
        >
            {children}
            {isHovered && coords && createPortal(
                <div 
                    className="fixed z-[9999] px-2 py-1 bg-zinc-900 text-white text-[10px] font-bold rounded border border-white/10 shadow-xl animate-in fade-in zoom-in-95 duration-100 whitespace-nowrap pointer-events-none"
                    style={{ top: coords.y, left: coords.x, transform: 'translateY(-50%)' }}
                >
                    {text}
                    <div className="absolute top-1/2 -left-1 w-2 h-2 bg-zinc-900 border-l border-b border-white/10 -translate-y-1/2 rotate-45" />
                </div>,
                document.body
            )}
        </div>
    );
}