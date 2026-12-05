import { enforcePagePermission } from "@/app/lib/page-access";
import { listRentalCustomersPg } from "@/app/lib/db/rentals-repo";
import RentalCustomersClient from "./RentalCustomersClient";

export const dynamic = "force-dynamic";

export default async function RentalCustomersPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;

  const access = await enforcePagePermission(tenant, "view_cast_list", undefined, {
    title: "External Renter CRM Restricted",
    message: "You need staff access to manage external renters and sister theaters.",
  });
  if (!access.ok) return access.denied;

  const customers = await listRentalCustomersPg(tenant);

  return <RentalCustomersClient tenant={tenant} initialCustomers={customers} />;
}
