"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useSimulation } from "@/app/context/SimulationContext";
import { isStaffRole } from "@/app/lib/permissions";
import { resolveThemeSurface, type ThemeSurface } from "@/app/lib/parent-theme";
import { useParentTheme } from "@/app/components/ParentThemeToggle";
import { useActiveOrgModule } from "@/app/components/ModuleWaffleSwitcher";
import { DEFAULT_ORG_MODULES, type OrgModules } from "@/app/lib/org-modules";

export default function ThemeSurfaceWrapper({
  initialSurface,
  tenant,
  enabledModules = DEFAULT_ORG_MODULES,
  className,
  children,
}: {
  initialSurface: ThemeSurface;
  tenant?: string;
  enabledModules?: OrgModules;
  className?: string;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { role: effectiveGlobalRole, productionRole: effectiveProdRole } = useSimulation();
  const [activeModule] = useActiveOrgModule(tenant, enabledModules);

  // Keep OS prefers-color-scheme listener active for "system" mode across routes.
  useParentTheme();

  const effectiveIsStaff = isStaffRole(effectiveGlobalRole, effectiveProdRole);
  const surface = pathname
    ? resolveThemeSurface({ pathname, isStaff: effectiveIsStaff })
    : initialSurface;

  return (
    <div data-theme-surface={surface} data-module={activeModule} className={className}>
      {children}
    </div>
  );
}
