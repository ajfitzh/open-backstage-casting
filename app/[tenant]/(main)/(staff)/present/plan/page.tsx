import {
  enforcePagePermission,
  resolveProductionIdForGuard,
} from "@/app/lib/page-access";
import { isPostgresEnabled } from "@/db";
import { getWorshipPresenterDashboardPg } from "@/app/lib/db/worship-presenter-repo";
import WorshipPresenterClient from "./WorshipPresenterClient";

export const dynamic = "force-dynamic";

export default async function WorshipPresenterPlanPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;
  const productionId = await resolveProductionIdForGuard(tenant);

  const access = await enforcePagePermission(
    tenant,
    "manage_casting",
    productionId,
    {
      title: "Worship Presenter Restricted",
      message:
        "You need creative staff or director permissions to manage the Worship Song Library and Order of Service.",
    }
  );
  if (!access.ok) return access.denied;

  if (!isPostgresEnabled()) {
    return (
      <main className="min-h-screen bg-zinc-950 p-10 text-center text-zinc-400">
        Worship Song Library &amp; Order of Service Builder requires PostgreSQL.
      </main>
    );
  }

  const dashboard = await getWorshipPresenterDashboardPg(tenant);
  if (!dashboard) {
    return (
      <main className="min-h-screen bg-zinc-950 p-10 text-center text-zinc-400">
        Organization worship presenter data could not be loaded.
      </main>
    );
  }

  return <WorshipPresenterClient initialDashboard={dashboard} />;
}
