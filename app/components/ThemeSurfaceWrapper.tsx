"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useSimulation } from "@/app/context/SimulationContext";
import { isStaffRole } from "@/app/lib/permissions";
import { resolveThemeSurface, type ThemeSurface } from "@/app/lib/parent-theme";
import { useParentTheme } from "@/app/components/ParentThemeToggle";

export default function ThemeSurfaceWrapper({
  initialSurface,
  className,
  children,
}: {
  initialSurface: ThemeSurface;
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { role: effectiveGlobalRole, productionRole: effectiveProdRole } = useSimulation();

  // Keep OS prefers-color-scheme listener active for "system" mode across routes.
  useParentTheme();

  const effectiveIsStaff = isStaffRole(effectiveGlobalRole, effectiveProdRole);
  const surface = pathname
    ? resolveThemeSurface({ pathname, isStaff: effectiveIsStaff })
    : initialSurface;

  return (
    <div data-theme-surface={surface} className={className}>
      {children}
    </div>
  );
}
