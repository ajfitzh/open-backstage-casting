import { notFound } from "next/navigation";
import { enforcePagePermission } from "@/app/lib/page-access";
import { getQuickChangeBundlePg } from "@/app/lib/db/show-week-repo";
import BackstageDeckTabs from "@/app/components/production/BackstageDeckTabs";
import QuickChangeClient from "./QuickChangeClient";

export const dynamic = "force-dynamic";

export default async function QuickChangesPage({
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
    title: "Quick-Change Calculator Restricted",
    message: "You need production access to view quick-change and dresser tracks.",
  });
  if (!access.ok) return access.denied;

  const bundle = await getQuickChangeBundlePg(tenant, showId);
  if (!bundle) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-zinc-950">
      <BackstageDeckTabs productionId={bundle.productionId} activeTab="quick-changes" />
      <QuickChangeClient
        tenant={tenant}
        productionId={bundle.productionId}
        productionTitle={bundle.productionTitle}
        scenes={bundle.scenes}
        cast={bundle.cast}
        avgDurationBySceneId={bundle.avgDurationBySceneId}
        initialConfig={bundle.config}
      />
    </div>
  );
}
