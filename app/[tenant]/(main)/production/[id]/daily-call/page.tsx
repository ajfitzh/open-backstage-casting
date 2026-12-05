import { notFound } from "next/navigation";
import { enforcePagePermission } from "@/app/lib/page-access";
import { loadDailyCallBundleInternal } from "@/app/actions/daily-call";
import DailyCallClient from "./DailyCallClient";

export const dynamic = "force-dynamic";

export default async function DailyCallPage({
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
    title: "Daily Call Restricted",
    message: "You need production staff access to view the Daily Call and conflict cross-checker.",
  });
  if (!access.ok) return access.denied;

  const loaded = await loadDailyCallBundleInternal(tenant, showId);
  if (!loaded) {
    notFound();
  }

  return <DailyCallClient tenant={tenant} bundle={loaded.bundle} />;
}
