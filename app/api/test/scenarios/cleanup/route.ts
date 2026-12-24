import { NextRequest } from "next/server";
import { cleanupExpiredScenarioTenants } from "@/lib/test-scenarios/builders";
import { rejectIfGated, testScenarioJson } from "@/app/lib/test-scenarios-http";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const denied = rejectIfGated(req);
  if (denied) return denied;

  try {
    const result = await cleanupExpiredScenarioTenants();
    return testScenarioJson({ ok: true, deleted: result.deleted });
  } catch (error) {
    console.error(
      "POST /api/test/scenarios/cleanup failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return testScenarioJson({ ok: false, error: "Unable to clean up scenarios." }, 500);
  }
}
