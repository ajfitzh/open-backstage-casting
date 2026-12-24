import { NextRequest } from "next/server";
import { deleteScenarioTenant } from "@/lib/test-scenarios/builders";
import { isScenarioTenantSlug } from "@/app/lib/test-scenarios-gate";
import { rejectIfGated, testScenarioJson } from "@/app/lib/test-scenarios-http";

export const dynamic = "force-dynamic";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ tenant: string }> }
) {
  const denied = rejectIfGated(req);
  if (denied) return denied;

  const { tenant } = await context.params;
  const slug = (tenant || "").trim().toLowerCase();
  if (!isScenarioTenantSlug(slug)) {
    return testScenarioJson({ ok: false, error: "Not a scenario tenant." }, 400);
  }

  try {
    const deleted = await deleteScenarioTenant(slug);
    if (!deleted) {
      return testScenarioJson({ ok: false, error: "Scenario tenant not found." }, 404);
    }
    return testScenarioJson({ ok: true, deleted: slug });
  } catch (error) {
    console.error(
      "DELETE /api/test/scenarios failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return testScenarioJson({ ok: false, error: "Unable to delete scenario." }, 500);
  }
}
