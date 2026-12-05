import { notFound } from "next/navigation";
import { enforcePagePermission } from "@/app/lib/page-access";
import { getTechRosterBundlePg } from "@/app/lib/db/show-week-repo";
import TechRosterClient from "./TechRosterClient";

export const dynamic = "force-dynamic";

export default async function TechRosterPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
}) {
  const { tenant, id } = await params;
  const showId = Number(id);
  if (!Number.isFinite(showId) || showId <= 0) {
    notFound();
  }

  const access = await enforcePagePermission(tenant, "view_cast_list", showId, {
    title: "Tech Week Roster Restricted",
    message: "You need production access to view and edit the booth duty roster.",
  });
  if (!access.ok) return access.denied;

  const bundle = await getTechRosterBundlePg(tenant, showId);
  if (!bundle) {
    notFound();
  }

  return (
    <TechRosterClient
      tenant={tenant}
      productionId={bundle.productionId}
      productionTitle={bundle.productionTitle}
      events={bundle.events}
      crewOptions={bundle.crewOptions}
      initialConfig={bundle.config}
    />
  );
}
