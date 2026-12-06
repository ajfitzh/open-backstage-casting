import { notFound } from "next/navigation";
import {
  enforcePagePermission,
  resolveProductionIdForGuard,
} from "@/app/lib/page-access";
import { isPostgresEnabled } from "@/db";
import { getVolunteerShiftsDashboardPg } from "@/app/lib/db/volunteer-shifts-repo";
import VolunteerShiftsClient from "./VolunteerShiftsClient";

export const dynamic = "force-dynamic";

export default async function ProductionVolunteerShiftsPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
}) {
  const { tenant, id } = await params;
  const showId = await resolveProductionIdForGuard(tenant, id);
  if (!showId) {
    notFound();
  }

  const access = await enforcePagePermission(tenant, "manage_committees", showId, {
    title: "Volunteer Shift Manager Restricted",
    message:
      "You need committee management access to configure volunteer shifts and background-check clearances.",
  });
  if (!access.ok) return access.denied;

  if (!isPostgresEnabled()) {
    return (
      <main className="min-h-screen bg-zinc-950 p-10 text-center text-zinc-400">
        Volunteer Shift &amp; Compliance Manager requires PostgreSQL.
      </main>
    );
  }

  const dashboard = await getVolunteerShiftsDashboardPg(tenant, showId);
  if (!dashboard) {
    notFound();
  }

  return <VolunteerShiftsClient initialDashboard={dashboard} />;
}
