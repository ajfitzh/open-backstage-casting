import { BaserowClient } from "@/app/lib/BaserowClient";
import { enforcePagePermission, resolveProductionIdForGuard } from "@/app/lib/page-access";
import ProposalsClient from "@/app/components/education/ProposalsClient";

export const dynamic = "force-dynamic";

// 🟢 1. Add params to the page signature
export default async function ProposalsPage(props: { params: Promise<{ tenant: string }> }) {
  const params = await props.params;
  // 🟢 2. Extract the tenant
  const tenant = params.tenant;
  const productionId = await resolveProductionIdForGuard(tenant);
  const access = await enforcePagePermission(tenant, "edit_compliance", productionId, {
    title: "Proposals Access Restricted",
    message: "You need compliance access to review class proposals and teaching bounties.",
  });
  if (!access.ok) return access.denied;

  const proposals = await BaserowClient.getProposals(tenant);

  return (
    <div className="flex flex-col h-full bg-zinc-950 text-white overflow-hidden">
      <div className="p-8 border-b border-white/5 bg-zinc-900/30 shrink-0">
        <h1 className="text-3xl font-black uppercase italic tracking-tighter">Proposals & Bounties</h1>
        <p className="text-zinc-400">Review class ideas or claim open teaching slots.</p>
      </div>
      <div className="flex-1 overflow-y-auto p-8 custom-scrollbar">
         {/* Render our new component! */}
         <ProposalsClient tenant={tenant} proposals={proposals} />
      </div>
    </div>
  );
}