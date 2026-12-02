// app/[tenant]/(main)/production/[id]/auditions/page.tsx
import { BaserowClient } from '@/app/lib/BaserowClient';
import { getAuditionDeckDataPg } from '@/app/lib/db/audition-panel-repo';
import { enforcePagePermission } from '@/app/lib/page-access';
import AuditionsClient from '@/app/components/auditions/AuditionsClient';

export const dynamic = 'force-dynamic';

export default async function AuditionsPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}) {
  const { tenant, id } = await params;
  const showId = Number.parseInt(id, 10);
  if (!Number.isFinite(showId)) {
    return <div className="p-10 text-zinc-500">Production #{id} not found.</div>;
  }

  const access = await enforcePagePermission(tenant, "view_auditions", showId, {
    title: "Access Restricted",
    message:
      "Audition Deck Access Restricted. You need a staff or judging role on this production to view the audition panel.",
  });
  if (!access.ok) return access.denied;

  const [production, deckData] = await Promise.all([
    BaserowClient.getProduction(tenant, showId),
    getAuditionDeckDataPg(tenant, showId),
  ]);

  if (!production) {
    return <div className="p-10 text-zinc-500">Production #{showId} not found.</div>;
  }

  return (
    <div className="h-full bg-zinc-950">
      <AuditionsClient 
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
