// app/[tenant]/(main)/production/[id]/callbacks/page.tsx
import { BaserowClient } from '@/app/lib/BaserowClient';
import { getAuditionDeckDataPg } from '@/app/lib/db/audition-panel-repo';
import { enforcePagePermission } from '@/app/lib/page-access';
import CallbacksClient from '@/app/components/auditions/CallbacksClient';

export const dynamic = 'force-dynamic';

export default async function CallbacksPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}) {
  const { tenant, id } = await params;
  const showId = Number.parseInt(id, 10);
  if (!Number.isFinite(showId)) {
    return <div className="p-10 text-zinc-500 text-center">Production Not Found.</div>;
  }

  const access = await enforcePagePermission(tenant, "manage_casting", showId, {
    title: "Callbacks Room Access Restricted",
    message: "You need casting access for this production to view callback scores and performers.",
  });
  if (!access.ok) return access.denied;

  const [production, deckData] = await Promise.all([
    BaserowClient.getProduction(tenant, showId),
    getAuditionDeckDataPg(tenant, showId),
  ]);

  if (!production) {
    return <div className="p-10 text-zinc-500 text-center">Production Not Found.</div>;
  }

  return (
    <div className="h-full bg-zinc-950">
      <CallbacksClient
        tenant={tenant}
        productionId={showId}
        productionTitle={String(production.title || 'Active Production')}
        serverJudgeName={access.user.name || access.user.email || 'Judge'}
        serverJudgeEmail={access.user.email || ''}
        serverJudgeRole={access.user.role || 'Judge'}
        initialPerformers={deckData?.performers || []}
        blueprintRoles={deckData?.blueprintRoles || []}
      />
    </div>
  );
}
