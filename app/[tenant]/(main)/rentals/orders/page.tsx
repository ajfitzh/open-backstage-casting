import { enforcePagePermission } from "@/app/lib/page-access";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  listPropInventoryPg,
  listRentalCustomersPg,
  listRentalItemRatesPg,
  listRentalOrdersPg,
} from "@/app/lib/db/rentals-repo";
import RentalOrdersClient from "./RentalOrdersClient";

export const dynamic = "force-dynamic";

export default async function RentalOrdersPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;

  const access = await enforcePagePermission(tenant, "view_cast_list", undefined, {
    title: "Rental Orders Restricted",
    message: "You need staff access to manage rental orders and availability.",
  });
  if (!access.ok) return access.denied;

  const [org, orders, customers, propsInventory, rates] = await Promise.all([
    getOrganizationBySlugPg(tenant),
    listRentalOrdersPg(tenant),
    listRentalCustomersPg(tenant),
    listPropInventoryPg(tenant),
    listRentalItemRatesPg(tenant),
  ]);

  return (
    <RentalOrdersClient
      tenant={tenant}
      orgName={org?.name || tenant}
      initialOrders={orders}
      customers={customers}
      propsInventory={propsInventory}
      initialRates={rates}
    />
  );
}
