import { enforcePagePermission } from "@/app/lib/page-access";
import { listPropInventoryPg } from "@/app/lib/db/rentals-repo";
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
    <PropInventoryClient
      tenant={tenant}
      initialItems={items}
      initialHighlightId={
        highlightItemId && Number.isFinite(highlightItemId) ? highlightItemId : null
      }
    />
  );
}
