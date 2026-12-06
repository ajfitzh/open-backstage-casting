import { notFound } from "next/navigation";
import {
  enforcePagePermission,
  resolveProductionIdForGuard,
} from "@/app/lib/page-access";
import { isPostgresEnabled } from "@/db";
import { getFohCheckInDashboardPg } from "@/app/lib/db/foh-lobby-repo";
import FohControlClient from "./FohControlClient";

export const dynamic = "force-dynamic";

export default async function ProductionFohPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
}) {
  const { tenant, id } = await params;
  const showId = await resolveProductionIdForGuard(tenant, id);
  if (!showId) {
    notFound();
  }

  const access = await enforcePagePermission(tenant, "view_checkin", showId, {
    title: "Front-of-House Restricted",
    message:
      "You need check-in access to manage patron ticket check-in and lobby TV displays.",
  });
  if (!access.ok) return access.denied;

  if (!isPostgresEnabled()) {
    return (
      <main className="min-h-screen bg-zinc-950 p-10 text-center text-zinc-400">
        Front-of-House Check-In &amp; Lobby Control requires PostgreSQL.
      </main>
    );
  }

  const dashboard = await getFohCheckInDashboardPg(tenant, showId);
  if (!dashboard) {
    notFound();
  }

  return <FohControlClient initialDashboard={dashboard} />;
}
