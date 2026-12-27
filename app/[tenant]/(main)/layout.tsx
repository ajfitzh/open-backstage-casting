// app/[tenant]/(main)/layout.tsx

import React from 'react';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { auth } from "@/auth";
import { 
  getUserProfile, 
  getUserProductionRole,
} from "@/app/lib/baserow";
import { getSelectedProduction } from "@/app/lib/production-context";
import { getUnreadMailboxCountPg } from "@/app/lib/db/messaging-repo";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import { canAccessIntercom, canPageDownstairs, isStaffRole } from "@/app/lib/permissions";
import { PermissionDenied } from "@/app/lib/page-access";
import { RestrictedAccessActions } from "@/app/components/RestrictedAccessActions";
import {
  canSimulateInTenant,
  resolveTenantScopedRole,
  resolveTenantWorkspaceAdmission,
} from "@/app/lib/p0-auth";
import { SIM_GLOBAL_ROLE_COOKIE, SIM_PROD_ROLE_COOKIE } from "@/app/lib/simulation-cookies";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { SimulationProvider } from '@/app/context/SimulationContext';
import { TenantProvider } from '@/app/components/TenantProvider';
import ThemeSurfaceWrapper from '@/app/components/ThemeSurfaceWrapper';
import GlobalHeader from '@/app/components/globalappheader/globalappheader';
import StaffSidebar from '@/app/components/StaffSidebar';
import SidebarShell from '@/app/components/SidebarShell';
import QuickJumpPalette from '@/app/components/QuickJumpPalette';
import IntercomMiniBar from '@/app/components/intercom/IntercomMiniBar';
import LiveShowBanner from '@/app/components/show-week/LiveShowBanner';
import ScenarioBanner from '@/app/components/ScenarioBanner';
import KioskChromeGate from '@/app/components/KioskChromeGate';
import { normalizeOrgModules } from '@/app/lib/org-modules';

export default async function MainLayout({ 
  children,
  modal,
  params 
}: { 
  children: React.ReactNode,
  modal: React.ReactNode, 
  params: Promise<{ tenant: string }> 
}) {
  const resolvedParams = await params;
  const currentTenant = resolvedParams.tenant;
  
  const session = await auth();
  const email = session?.user?.email;
  if (!email) {
    redirect("/login");
  }

  const org = await getOrganizationBySlugPg(currentTenant);
  if (!org) {
    notFound();
  }

  const sessionRole = (session?.user as { role?: string } | undefined)?.role;
  const userProfile = await getUserProfile(currentTenant, email).catch(() => null);
  const admission = resolveTenantWorkspaceAdmission({
    sessionRole,
    profileRole: userProfile?.role,
  });
  if (!admission.ok) {
    return (
      <PermissionDenied
        title="Workspace Access Restricted"
        message="You do not have a member profile in this organization workspace."
        actions={<RestrictedAccessActions />}
      />
    );
  }

  // 1. Resolve Unread Mailbox Count & Selected Production
  const [unreadMailboxCount, { show: selectedProduction }] = await Promise.all([
    getUnreadMailboxCountPg(currentTenant, email).catch(() => 0),
    getSelectedProduction(currentTenant).catch(() => ({
      show: null,
      defaultActiveShow: null,
      isViewingHistorical: false,
    })),
  ]);
  const activeId = selectedProduction?.id;
  
  // 3. Resolve Production-Specific Role
  let productionRole = null;
  if (userProfile && activeId) {
      productionRole = await getUserProductionRole(currentTenant, Number(userProfile.id), activeId).catch(() => null);
  }

  const globalRole = resolveTenantScopedRole({
    sessionRole,
    profileRole: userProfile?.role,
  });
        const rawGroups = (session?.user as { groups?: string } | undefined)?.groups || "";
  const userGroups = typeof rawGroups === 'string' 
    ? rawGroups.split(',').map((g: string) => g.trim()).filter(Boolean) 
    : rawGroups;

  const cookieStore = await cookies();
  const canSimulate = canSimulateInTenant({
    sessionRole,
    profileRole: userProfile?.role,
  });
  const initialSimGlobalRole = canSimulate
    ? cookieStore.get(SIM_GLOBAL_ROLE_COOKIE)?.value || null
    : null;
  const initialSimProdRole = canSimulate
    ? cookieStore.get(SIM_PROD_ROLE_COOKIE)?.value || null
    : null;

  const effectiveGlobalRole = initialSimGlobalRole || globalRole;
  const effectiveProductionRole =
    initialSimProdRole !== null
      ? initialSimProdRole === "None"
        ? null
        : initialSimProdRole
      : initialSimGlobalRole
      ? null
      : productionRole;
  const initialSurface = isStaffRole(effectiveGlobalRole, effectiveProductionRole)
    ? "staff"
    : "parent";

  let isOnShowTeam = false;
  if (userProfile?.id && !canPageDownstairs(globalRole, productionRole)) {
    const numericId = Number(userProfile.id);
    if (!Number.isNaN(numericId) && numericId > 0) {
      const db = getDb();
      const rows = await db
        .select({ id: schema.showTeam.id })
        .from(schema.showTeam)
        .where(
          and(
            eq(schema.showTeam.organizationId, org.id),
            eq(schema.showTeam.personId, numericId)
          )
        )
        .limit(1)
        .catch(() => []);
      isOnShowTeam = rows.length > 0;
    }
  }

  let allowParentStageFeed = false;
  if (activeId && Number(activeId) > 0) {
    const prodRow = await resolveOrgRowByPkThenBaserowId(
      getDb(),
      schema.productions,
      org.id,
      Number(activeId)
    ).catch(() => null);
    allowParentStageFeed = Boolean(prodRow?.allowParentStageFeed);
  }

  const showIntercomBar =
    Boolean(email) && canAccessIntercom(globalRole, productionRole, isOnShowTeam);
  const activeProductionTitle = selectedProduction?.title || null;
  const enabledModules = normalizeOrgModules(org.enabledModules);
  
  return (
    <TenantProvider tenant={currentTenant}>
      <SimulationProvider
        realGlobalRole={globalRole}
        realProductionRole={productionRole}
        initialSimGlobalRole={initialSimGlobalRole}
        initialSimProdRole={initialSimProdRole}
      >
        <ThemeSurfaceWrapper
          initialSurface={initialSurface}
          tenant={currentTenant}
          enabledModules={enabledModules}
          className="app-shell-lock flex h-[100dvh] w-full max-w-[100vw] bg-[#faf6f1] dark:bg-zinc-950 text-slate-900 dark:text-white overflow-hidden font-sans"
        >
            <KioskChromeGate>
              <SidebarShell>
                <StaffSidebar 
                  activeProductionId={activeId} 
                  activeProductionTitle={activeProductionTitle}
                  userGroups={userGroups} 
                  unreadMailboxCount={unreadMailboxCount}
                  isOnShowTeam={isOnShowTeam}
                  allowParentStageFeed={allowParentStageFeed}
                  enabledModules={enabledModules}
                />
              </SidebarShell>
            </KioskChromeGate>

            <div className="flex-1 flex flex-col min-w-0 max-w-full relative">
              <KioskChromeGate>
                <div className="shrink-0 z-30">
                  <GlobalHeader
                    tenant={currentTenant}
                    userGroups={userGroups}
                    isOnShowTeam={isOnShowTeam}
                    unreadMailboxCount={unreadMailboxCount}
                    allowParentStageFeed={allowParentStageFeed}
                    enabledModules={enabledModules}
                  />
                </div>
                <ScenarioBanner
                  tenantSlug={currentTenant}
                  scenarioName={org.settings?.testScenario?.name}
                  clockNow={org.settings?.testScenario?.clockNow}
                />
                {Boolean(email) && activeId && Number(activeId) > 0 && (
                  <LiveShowBanner
                    tenantSlug={currentTenant}
                    productionId={Number(activeId)}
                    isOnShowTeam={isOnShowTeam}
                    variant="workspace"
                  />
                )}
              </KioskChromeGate>
              <main id="main-content" tabIndex={-1} data-app-scroll-root="" className="flex-1 overflow-y-auto overflow-x-hidden overscroll-y-contain relative custom-scrollbar bg-[#faf6f1] dark:bg-zinc-950 safe-bottom focus:outline-none">
                {children}
              </main>
              {modal}
            </div>

            <KioskChromeGate>
              <QuickJumpPalette
                activeProductionId={activeId}
                activeProductionTitle={activeProductionTitle}
                isOnShowTeam={isOnShowTeam}
                allowParentStageFeed={allowParentStageFeed}
                enabledModules={enabledModules}
              />
            </KioskChromeGate>

            {showIntercomBar && (
              <KioskChromeGate>
                <IntercomMiniBar
                  tenantSlug={currentTenant}
                  isOnShowTeam={isOnShowTeam}
                />
              </KioskChromeGate>
            )}
        </ThemeSurfaceWrapper>
      </SimulationProvider>
    </TenantProvider>
  );
}