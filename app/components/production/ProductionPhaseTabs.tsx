"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { useSimulation } from "@/app/context/SimulationContext";
import {
  extractProductionIdFromPathname,
  getProductionPhaseFromPathname,
  getVisibleProductionPhases,
} from "@/app/lib/nav-helpers";

interface ProductionPhaseTabsProps {
  productionId?: string | number | null;
}

export default function ProductionPhaseTabs({
  productionId,
}: ProductionPhaseTabsProps) {
  const pathname = usePathname();
  const params = useParams();
  const { role: globalRole, productionRole, isSimulating } = useSimulation();

  const resolvedId = useMemo(() => {
    if (productionId && Number(productionId) > 0) return Number(productionId);
    const fromParam = params?.id ? Number.parseInt(String(params.id), 10) : Number.NaN;
    if (Number.isFinite(fromParam) && fromParam > 0) return fromParam;
    return extractProductionIdFromPathname(pathname);
  }, [productionId, params, pathname]);

  const activePhaseId = getProductionPhaseFromPathname(pathname) ?? "casting";

  const visiblePhases = useMemo(() => {
    if (!resolvedId) return [];
    return getVisibleProductionPhases(
      {
        globalRole,
        productionRole,
        isSimulating,
      },
      resolvedId
    );
  }, [resolvedId, globalRole, productionRole, isSimulating]);

  if (!resolvedId || visiblePhases.length === 0) return null;

  return (
    <div className="border-b border-slate-200 dark:border-white/10 bg-white/80 dark:bg-zinc-900/80 backdrop-blur sticky top-0 z-20">
      <nav
        aria-label="Production workflow phases"
        className="flex items-center gap-1 overflow-x-auto px-3 sm:px-6 no-scrollbar"
      >
        {visiblePhases.map((phase) => {
          const isActive = phase.id === activePhaseId;
          const href = phase.firstHref ?? `/production/${resolvedId}/auditions`;
          return (
            <Link
              key={phase.id}
              href={href}
              aria-current={isActive ? "page" : undefined}
              style={
                isActive
                  ? {
                      borderBottomColor: "var(--module-accent, #2563eb)",
                      color: "var(--module-accent, #2563eb)",
                    }
                  : undefined
              }
              className={`shrink-0 px-3 py-2.5 text-xs font-bold tracking-wide border-b-2 transition-colors whitespace-nowrap ${
                isActive
                  ? "border-blue-600 text-blue-600 dark:text-blue-400"
                  : "border-transparent text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100 hover:border-slate-300 dark:hover:border-white/20"
              }`}
            >
              <span className="hidden sm:inline">{phase.label}</span>
              <span className="sm:hidden">{phase.shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
