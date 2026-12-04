// app/[tenant]/(main)/education/planning/page.tsx
import { isPostgresEnabled } from "@/db";
import { getClassroomPlannerDataPg } from "@/app/lib/db/reporting-repo";
import { enforcePagePermission, resolveProductionIdForGuard } from "@/app/lib/page-access";
import ClassPlanner from "@/app/components/education/ClassPlanner";

export const dynamic = "force-dynamic";

export default async function ClassPlanningPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;
  const productionId = await resolveProductionIdForGuard(tenant);
  const access = await enforcePagePermission(tenant, "edit_compliance", productionId, {
    title: "Class Planner Restricted",
    message: "Only education staff and administrators can access the planner.",
  });
  if (!access.ok) return access.denied;

  const plannerData = isPostgresEnabled()
    ? await getClassroomPlannerDataPg(tenant)
    : null;

  if (!plannerData) {
    return (
      <div className="p-12 text-center text-zinc-500 font-bold">
        Classroom &amp; Space Planner requires PostgreSQL.
      </div>
    );
  }

  return (
    <ClassPlanner
      tenant={tenant}
      initialVenues={plannerData.venues}
      initialSpaces={plannerData.spaces}
      sessions={plannerData.sessions}
      initialClasses={plannerData.classes}
      rehearsalEvents={plannerData.rehearsalEvents}
    />
  );
}
