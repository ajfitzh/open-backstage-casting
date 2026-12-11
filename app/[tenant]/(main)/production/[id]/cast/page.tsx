// app/[tenant]/(main)/production/[id]/casting/page.tsx
import { BaserowClient } from '@/app/lib/BaserowClient';
import CastGridClient from '@/app/components/casting/CastingClient';
import type { AssignmentRow } from '@/app/components/casting/AutoCastButton';
import { enforcePagePermission } from '@/app/lib/page-access'; 

export const dynamic = 'force-dynamic';

export default async function CastGridPage({ 
  params 
}: { 
  params: Promise<{ tenant: string; id: string }> 
}) {
  const { tenant, id } = await params;
  const showId = parseInt(id, 10);
  if (!Number.isFinite(showId)) {
    return <div className="p-10 text-zinc-500">Production context lost.</div>;
  }

  const access = await enforcePagePermission(tenant, "manage_casting", showId, {
    title: "Casting Access Restricted",
    message: "You need casting management access for this production to view the cast grid.",
  });
  if (!access.ok) return access.denied;

  const [production, assignments, roles, scenes, roster] = await Promise.all([
      BaserowClient.getProduction(tenant, showId),
      BaserowClient.getAssignmentsForShow(tenant, showId),
      BaserowClient.getRolesForShow(tenant, showId),
      BaserowClient.getScenesForShow(tenant, showId),
      BaserowClient.getRosterForShow(tenant, showId)
  ]);

  if (!production) return <div className="p-10 text-zinc-500">Production context lost.</div>;

  return (
    <div className="h-full bg-zinc-950">
      <CastGridClient 
        tenant={tenant}
        activeId={showId}               // 🟢 Renamed from 'id' to 'activeId'
        assignments={(assignments || []) as AssignmentRow[]}
        blueprintRoles={roles || []}    // 🟢 Renamed from 'roles'
        allScenes={scenes || []}        // 🟢 Added missing scenes
        roster={roster || []}           // 🟢 Added missing roster
      />
    </div>
  );
}