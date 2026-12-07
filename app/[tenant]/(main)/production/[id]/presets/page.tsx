import { notFound } from "next/navigation";
import { enforcePagePermission } from "@/app/lib/page-access";
import { getPresetDeckBundlePg } from "@/app/lib/db/show-week-repo";
import BackstageDeckTabs from "@/app/components/production/BackstageDeckTabs";
import PresetDeckClient from "./PresetDeckClient";

export const dynamic = "force-dynamic";

export default async function PresetDeckPage({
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
    title: "Preset Deck Sheets Restricted",
    message: "You need production access to view prop and furniture preset deck sheets.",
  });
  if (!access.ok) return access.denied;

  const bundle = await getPresetDeckBundlePg(tenant, showId);
  if (!bundle) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-zinc-950">
      <BackstageDeckTabs productionId={bundle.productionId} activeTab="presets" />
      <PresetDeckClient
        tenant={tenant}
        productionId={bundle.productionId}
        productionTitle={bundle.productionTitle}
        scenes={bundle.scenes}
        studentPlots={bundle.studentPlots}
        initialDeckState={bundle.deckState}
      />
    </div>
  );
}
