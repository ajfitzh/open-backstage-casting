import { cookies } from 'next/headers';
import { BaserowClient } from '@/app/lib/BaserowClient';
import { getActiveProduction } from '@/app/lib/baserow';
import CastingClient from '@/app/components/casting/CastingClient';
import type { AssignmentRow } from '@/app/components/casting/AutoCastButton';
import { requirePermission } from '@/app/lib/auth-guard';
import { redirect } from 'next/navigation';

// 🟢 1. Add params to the page signature
export default async function CastingPage(props: { params: Promise<{ tenant: string; id?: string }> }) {
  const params = await props.params;
  // 🟢 2. Extract the tenant
  const tenant = params.tenant;

  const cookieStore = await cookies(); // Note: cookies() should be awaited in Next.js 15+

  // Prefer route [id] if numeric, then cookie, then the tenant's active production
  const routeShowId = params.id ? parseInt(params.id, 10) : NaN;
  const savedShowId = cookieStore.get('active_production_id')?.value;
  let showId = !isNaN(routeShowId) ? routeShowId : (savedShowId ? parseInt(savedShowId, 10) : NaN);

  if (isNaN(showId)) {
    const activeShow = await getActiveProduction(tenant);
    showId = activeShow?.id ?? NaN;
  }

  if (isNaN(showId)) {
    return <div className="p-10 text-white font-bold">Error: Could not determine active show.</div>;
  }

  const guard = await requirePermission(
    tenant,
    "manage_casting",
    showId
  );

  if (!guard.ok) {
    if (guard.error.startsWith("Unauthorized")) {
      redirect("/login");
    }

    return (
      <main className="min-h-[60vh] bg-zinc-950 flex flex-col items-center justify-center p-10 text-center">
        <div className="w-16 h-16 bg-zinc-900 border border-zinc-800 rounded-2xl flex items-center justify-center mb-4 text-2xl">
          🔒
        </div>
        <h1 className="text-xl font-bold text-white mb-2">
          Casting Access Restricted
        </h1>
        <p className="text-zinc-400 max-w-md">
          You need casting management access for this production to view the
          Casting Dashboard.
        </p>
      </main>
    );
  }

  // 🟢 3. Pass the tenant down into your Client methods!
  const [roles, scenes, roster, assignments] = await Promise.all([
    BaserowClient.getRolesForShow(tenant, showId),
    BaserowClient.getScenesForShow(tenant, showId),
    BaserowClient.getRosterForShow(tenant, showId),
    BaserowClient.getAssignmentsForShow(tenant, showId),
  ]);

  return (
    <CastingClient 
      tenant={tenant}
      activeId={showId}
      blueprintRoles={roles}
      allScenes={scenes}
      roster={roster}
      assignments={assignments as AssignmentRow[]} 
    />
  );
}