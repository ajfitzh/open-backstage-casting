// app/[tenant]/(main)/layout.tsx

import React from 'react';
import { cookies } from 'next/headers';
import { auth } from "@/auth";
import { 
  getUserProfile, 
  getUserProductionRole,
} from "@/app/lib/baserow";
import { getSelectedProduction } from "@/app/lib/production-context";
import { getUnreadMailboxCountPg } from "@/app/lib/db/messaging-repo";
import { isAdminRole } from "@/app/lib/permissions";
import { SIM_GLOBAL_ROLE_COOKIE, SIM_PROD_ROLE_COOKIE } from "@/app/lib/simulation-cookies";
import { SimulationProvider } from '@/app/context/SimulationContext';
import { TenantProvider } from '@/app/components/TenantProvider';
import GlobalHeader from '@/app/components/globalappheader/globalappheader';
import StaffSidebar from '@/app/components/StaffSidebar';
import SidebarShell from '@/app/components/SidebarShell';

export default async function MainLayout({ 
  children,
  modal,
  params 
}: { 
  children: React.ReactNode,
  modal: React.ReactNode, 
  params: Promise<{ tenant: string }> | { tenant: string } 
}) {
  const resolvedParams = await params;
  const currentTenant = resolvedParams.tenant;
  
  const session = await auth();
  const email = session?.user?.email;
  
  // 1. Resolve User Identity & Unread Mailbox Count
  const [userProfile, unreadMailboxCount] = email
    ? await Promise.all([
        getUserProfile(currentTenant, email),
        getUnreadMailboxCountPg(currentTenant, email),
      ])
    : [null, 0]; 

  // Resolve selected production from active_production_id cookie, falling back to active show
  const { show: selectedProduction } = await getSelectedProduction(currentTenant);
  const activeId = selectedProduction?.id;
  
  // 3. Resolve Production-Specific Role
  let productionRole = null;
  if (userProfile && activeId) {
      productionRole = await getUserProductionRole(currentTenant, Number(userProfile.id), activeId);
  }

  const sessionRole = (session?.user as { role?: string } | undefined)?.role;
  const globalRole = userProfile?.role || sessionRole || "Student";
  const rawGroups = (session?.user as any)?.groups || "";
  const userGroups = typeof rawGroups === 'string' 
    ? rawGroups.split(',').map((g: string) => g.trim()).filter(Boolean) 
    : rawGroups;

  const cookieStore = await cookies();
  const canSimulate = isAdminRole(globalRole);
  const initialSimGlobalRole = canSimulate
    ? cookieStore.get(SIM_GLOBAL_ROLE_COOKIE)?.value || null
    : null;
  const initialSimProdRole = canSimulate
    ? cookieStore.get(SIM_PROD_ROLE_COOKIE)?.value || null
    : null;
  
  return (
    <TenantProvider tenant={currentTenant}>
      <div className="flex h-[100dvh] bg-zinc-950 text-white overflow-hidden font-sans">
        <SimulationProvider
          realGlobalRole={globalRole}
          realProductionRole={productionRole}
          initialSimGlobalRole={initialSimGlobalRole}
          initialSimProdRole={initialSimProdRole}
        >
            <SidebarShell>
              <StaffSidebar 
                activeProductionId={activeId} 
                userGroups={userGroups} 
                unreadMailboxCount={unreadMailboxCount}
              />
            </SidebarShell>

            <div className="flex-1 flex flex-col min-w-0 relative">
              <div className="shrink-0 z-30">
                <GlobalHeader tenant={currentTenant} />
              </div>
              <main className="flex-1 overflow-y-auto relative custom-scrollbar bg-zinc-950 safe-bottom">
                {children}
              </main>
              {modal}
            </div>
        </SimulationProvider>
      </div>
    </TenantProvider>
  );
}