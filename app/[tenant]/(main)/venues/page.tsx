import { isPostgresEnabled } from "@/db";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { getVenueExplorerBundlePg } from "@/app/lib/db/phase3-repo";
import { enforcePagePermission, resolveProductionIdForGuard } from "@/app/lib/page-access";
import { normalizeVenueLeases } from "@/app/lib/venue-lease-helpers";
import VenueExplorerClient from "@/app/components/venues/VenueExplorerClient";

export const dynamic = "force-dynamic";

export default async function VenuesPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;
  const productionId = await resolveProductionIdForGuard(tenant);
  const access = await enforcePagePermission(tenant, "view_cast_list", productionId, {
    title: "Venue Explorer Restricted",
    message: "You need cast-list access to view venues, household areas, and cost estimates.",
  });
  if (!access.ok) return access.denied;

  if (!isPostgresEnabled()) {
    return (
      <div className="p-12 text-center text-zinc-500 font-bold">
        Venue Explorer requires PostgreSQL.
      </div>
    );
  }

  const [bundle, org] = await Promise.all([
    getVenueExplorerBundlePg(tenant),
    getOrganizationBySlugPg(tenant),
  ]);

  const savedCostsRaw = org?.settings?.venueCostEstimates || {};
  const initialCostEstimates: Record<number, number> = {};
  for (const [k, v] of Object.entries(savedCostsRaw)) {
    const numId = Number(k);
    if (Number.isFinite(numId) && typeof v === "number") {
      initialCostEstimates[numId] = v;
    }
  }

  const initialVenueLeases = normalizeVenueLeases(org?.settings?.venueLeases);

  return (
    <main className="min-h-screen bg-zinc-950 p-4 sm:p-6 lg:p-8">
      <VenueExplorerClient
        tenant={tenant}
        venues={bundle.venues}
        marketSummary={bundle.marketSummary}
        householdZipCounts={bundle.householdZipCounts}
        initialCostEstimates={initialCostEstimates}
        initialVenueLeases={initialVenueLeases}
      />
    </main>
  );
}
