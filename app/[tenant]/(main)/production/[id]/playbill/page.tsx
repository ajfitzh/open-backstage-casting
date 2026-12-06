import { notFound } from "next/navigation";
import {
  enforcePagePermission,
  resolveProductionIdForGuard,
} from "@/app/lib/page-access";
import { getPublicDigitalPlaybillPg } from "@/app/lib/db/digital-playbill-repo";
import PlaybillManagerClient from "./PlaybillManagerClient";

export const dynamic = "force-dynamic";

export default async function ProductionPlaybillManagerPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
}) {
  const { tenant, id } = await params;
  const showId = await resolveProductionIdForGuard(tenant, id);
  if (!showId) {
    notFound();
  }

  const access = await enforcePagePermission(tenant, "view_cast_list", showId, {
    title: "Digital Playbill Studio Restricted",
    message:
      "You need production access to configure and preview the mobile digital playbill.",
  });
  if (!access.ok) return access.denied;

  const bundle = await getPublicDigitalPlaybillPg(tenant, showId);
  if (!bundle) {
    notFound();
  }

  return (
    <PlaybillManagerClient
      tenant={tenant}
      productionId={bundle.productionId}
      input={bundle.input}
      initialConfig={bundle.config}
    />
  );
}
