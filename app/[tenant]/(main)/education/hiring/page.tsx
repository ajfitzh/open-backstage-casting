import { BaserowClient } from "@/app/lib/BaserowClient";
import { enforcePagePermission, resolveProductionIdForGuard } from "@/app/lib/page-access";
import HiringKanban from "@/app/components/education/HiringKanban";

export const dynamic = "force-dynamic";

// 🟢 1. Add params to the page signature
export default async function HiringPage(props: { params: Promise<{ tenant: string }> }) {
  const params = await props.params;
  // 🟢 2. Extract the tenant
  const tenant = params.tenant;
  const productionId = await resolveProductionIdForGuard(tenant);
  const access = await enforcePagePermission(tenant, "edit_compliance", productionId, {
    title: "Hiring Access Restricted",
    message: "You need compliance access to view teacher applicants.",
  });
  if (!access.ok) return access.denied;

  const applicants = await BaserowClient.getTeacherApplicants(tenant);

  return <HiringKanban applicants={applicants} />;
}