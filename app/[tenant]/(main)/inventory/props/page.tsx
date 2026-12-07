import { enforcePagePermission } from "@/app/lib/page-access";
import { listPropInventoryPg } from "@/app/lib/db/rentals-repo";
import InventoryHubTabs from "@/app/components/inventory/InventoryHubTabs";
import PropInventoryClient from "./PropInventoryClient";

export const dynamic = "force-dynamic";

export default async function PropInventoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
  searchParams?: Promise<{ item?: string }> | { item?: string };
}) {
  const { tenant } = await params;
  const sp = searchParams ? await searchParams : {};
  const highlightItemId = sp.item ? Number(sp.item) : null;

  const access = await enforcePagePermission(tenant, "view_cast_list", undefined, {
    title: "Prop & Tech Inventory Restricted",
    message: "You need staff access to manage the Prop & Tech Inventory catalog.",
  });
  if (!access.ok) return access.denied;

  const items = await listPropInventoryPg(tenant);

  return (
    <div className="min-h-screen bg-zinc-950">
      <div className="px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6">
        <InventoryHubTabs activeTab="props" />
      </div>
      <PropInventoryClient
        tenant={tenant}
        initialItems={items}
        initialHighlightId={
          highlightItemId && Number.isFinite(highlightItemId) ? highlightItemId : null
        }
      />
    </div>
  );
}
