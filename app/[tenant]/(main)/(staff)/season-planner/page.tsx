import { getSeasonPlannerDataPg } from "@/app/lib/db/season-planner-repo";
import { enforcePagePermission, resolveProductionIdForGuard } from "@/app/lib/page-access";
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

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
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
