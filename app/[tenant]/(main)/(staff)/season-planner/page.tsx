import Link from "next/link";
import { Archive } from "lucide-react";
import { getSeasonPlannerDataPg } from "@/app/lib/db/season-planner-repo";
import { enforcePagePermission, resolveProductionIdForGuard } from "@/app/lib/page-access";
import { hasPermission } from "@/app/lib/permissions";
import SeasonPlannerClient from "./SeasonPlannerClient";

export const dynamic = "force-dynamic";

export default async function SeasonPlannerPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;
  const productionId = await resolveProductionIdForGuard(tenant);
  const access = await enforcePagePermission(tenant, "view_cast_list", productionId, {
    title: "Season Planner Restricted",
    message: "You need cast-list access to view the season plan and show catalog.",
  });
  if (!access.ok) return access.denied;

  const data = await getSeasonPlannerDataPg(tenant);
  const canViewArchiveVault = hasPermission(access.user.role, null, "manage_casting");

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      {canViewArchiveVault && (
        <div className="px-4 sm:px-6 lg:px-8 pt-4 flex justify-end">
          <Link
            href="/archive-vault"
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-zinc-200 transition-colors"
          >
            <Archive size={14} className="text-blue-400" />
            Open Archive Vault
          </Link>
        </div>
      )}
      <SeasonPlannerClient
        tenant={tenant}
        initialSeasons={data.seasons}
        catalog={data.catalog}
        initialProductions={data.productions}
        currentYear={data.currentYear}
      />
    </main>
  );
}
