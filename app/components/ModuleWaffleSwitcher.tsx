"use client";

import React, { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  Check,
  GraduationCap,
  LayoutGrid,
  Music2,
  Package,
  Theater,
} from "lucide-react";
import {
  getActiveModuleStorageKey,
  getEnabledModuleList,
  inferModuleFromPath,
  ORG_MODULE_META,
  resolveActiveModule,
  shouldShowWaffleSwitcher,
  type OrgModuleKey,
  type OrgModules,
} from "@/app/lib/org-modules";

const ACTIVE_MODULE_EVENT = "staged:active-module-change";

const MODULE_ICONS: Record<
  OrgModuleKey,
  React.ComponentType<{ size?: number; className?: string }>
> = {
  theater: Theater,
  education: GraduationCap,
  rentals: Package,
  worship: Music2,
};

export function useActiveOrgModule(
  tenantSlug: string | null | undefined,
  enabledModules: OrgModules
): [OrgModuleKey, (next: OrgModuleKey) => void] {
  const pathname = usePathname();
  const storageKey = getActiveModuleStorageKey(tenantSlug);

  const [preferred, setPreferred] = useState<OrgModuleKey | null>(() => {
    if (typeof window === "undefined") return null;
    try {
      const saved = window.localStorage.getItem(storageKey);
      return saved as OrgModuleKey | null;
    } catch {
      return null;
    }
  });

  const inferred = inferModuleFromPath(pathname);
  const inferredEnabled = inferred && enabledModules[inferred] ? inferred : null;

  // Keep localStorage aligned when navigating directly to another module route
  useEffect(() => {
    if (!inferredEnabled) return;
    try {
      window.localStorage.setItem(storageKey, inferredEnabled);
    } catch {
      // Ignore storage errors
    }
  }, [inferredEnabled, storageKey]);

  // Keep multiple switchers/sidebars in sync across the same tab & across tabs
  useEffect(() => {
    const syncFromStorage = () => {
      try {
        const saved = window.localStorage.getItem(storageKey) as OrgModuleKey | null;
        if (saved) setPreferred(saved);
      } catch {
        // Ignore storage errors
      }
    };
    window.addEventListener("storage", syncFromStorage);
    window.addEventListener(ACTIVE_MODULE_EVENT, syncFromStorage);
    return () => {
      window.removeEventListener("storage", syncFromStorage);
      window.removeEventListener(ACTIVE_MODULE_EVENT, syncFromStorage);
    };
  }, [storageKey]);

  const activeModule = resolveActiveModule(inferredEnabled ?? preferred, enabledModules);

  const setActiveModule = (next: OrgModuleKey) => {
    const resolved = resolveActiveModule(next, enabledModules);
    setPreferred(resolved);
    try {
      window.localStorage.setItem(storageKey, resolved);
      window.dispatchEvent(new Event(ACTIVE_MODULE_EVENT));
    } catch {
      // Ignore storage errors
    }
  };

  return [activeModule, setActiveModule];
}

export default function ModuleWaffleSwitcher({
  tenant,
  enabledModules,
  compact = false,
}: {
  tenant: string;
  enabledModules: OrgModules;
  compact?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [activeModule, setActiveModule] = useActiveOrgModule(tenant, enabledModules);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  // Auto-hide when only 1 module (or 0) is enabled for the organization
  if (!shouldShowWaffleSwitcher(enabledModules)) {
    return null;
  }

  const enabledList = getEnabledModuleList(enabledModules);

  const handleSelect = (key: OrgModuleKey) => {
    setActiveModule(key);
    setOpen(false);
    const meta = ORG_MODULE_META[key];
    router.push(meta.landingHref);
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label="Switch workspace module"
        aria-expanded={open}
        aria-haspopup="menu"
        title="Switch App"
        className={`inline-flex items-center justify-center rounded-xl border border-transparent text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 transition-colors ${
          compact ? "w-8 h-8" : "w-9 h-9"
        } ${open ? "bg-slate-100 dark:bg-white/10 text-slate-900 dark:text-white" : ""}`}
      >
        <LayoutGrid size={compact ? 17 : 18} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Workspace Apps"
          className="absolute left-0 top-full mt-2 z-[120] w-64 rounded-2xl bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 shadow-2xl p-3 animate-in fade-in zoom-in-95 duration-150"
        >
          <p className="px-1.5 pb-2 text-[10px] font-black uppercase tracking-widest text-slate-500 dark:text-zinc-500">
            Workspace Apps
          </p>
          <div className="grid grid-cols-2 gap-2">
            {enabledList.map((key) => {
              const meta = ORG_MODULE_META[key];
              const Icon = MODULE_ICONS[key];
              const isActive = key === activeModule;
              return (
                <button
                  key={key}
                  type="button"
                  role="menuitem"
                  onClick={() => handleSelect(key)}
                  className={`relative flex flex-col items-center justify-center gap-2 rounded-xl border p-3.5 text-center transition-all hover:scale-[1.02] active:scale-[0.99] ${
                    isActive
                      ? "bg-[var(--module-accent-soft)] border-[var(--module-accent-border)] text-slate-900 dark:text-white"
                      : "bg-slate-50/70 dark:bg-zinc-950/60 border-slate-200 dark:border-white/10 text-slate-700 dark:text-zinc-300 hover:bg-slate-100 dark:hover:bg-white/5"
                  }`}
                >
                  {isActive && (
                    <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-[var(--module-accent)] text-white flex items-center justify-center">
                      <Check size={10} strokeWidth={3} />
                    </span>
                  )}
                  <div
                    className={`w-10 h-10 rounded-xl border flex items-center justify-center ${meta.badgeBgClass} ${meta.accentClass}`}
                  >
                    <Icon size={20} />
                  </div>
                  <span className="text-xs font-black tracking-tight">
                    {meta.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
