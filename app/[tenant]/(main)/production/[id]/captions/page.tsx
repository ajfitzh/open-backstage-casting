import { notFound } from "next/navigation";
import { getShowById } from "@/app/lib/baserow";
import { getProductionLiveStatePg } from "@/app/lib/db/show-week-repo";
import CaptionsDisplayClient from "./CaptionsDisplayClient";

export const dynamic = "force-dynamic";

export default async function ProductionCaptionsPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
}) {
  const { tenant, id } = await params;
  const productionId = Number(id);
  if (!Number.isFinite(productionId) || productionId <= 0) {
    notFound();
  }

  const [show, liveState] = await Promise.all([
    getShowById(tenant, productionId).catch(() => null),
    getProductionLiveStatePg(tenant, productionId).catch(() => null),
  ]);

  if (!show) {
    notFound();
  }

  return (
    <CaptionsDisplayClient
      tenant={tenant}
      productionId={productionId}
      productionTitle={show.title || "Live Captions"}
      initialCaption={liveState?.liveCaption ?? null}
    />
  );
}
