import { NextRequest } from "next/server";
import { cleanupExpiredScenarioTenants } from "@/lib/test-scenarios/builders";
import { rejectIfGated, testScenarioJson } from "@/app/lib/test-scenarios-http";
import { areTestScenariosEnabled } from "@/app/lib/test-scenarios-gate";

export const dynamic = "force-dynamic";

function authorizeCleanup(req: NextRequest) {
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  const authorization = req.headers.get("authorization") || "";
  if (cronSecret && authorization === `Bearer ${cronSecret}` && areTestScenariosEnabled()) {
    return null;
  }
  return rejectIfGated(req);
}

async function runCleanup() {
  try {
    const result = await cleanupExpiredScenarioTenants();
    return testScenarioJson({ ok: true, deleted: result.deleted });
  } catch (error) {
    console.error(
      "scenario cleanup failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return testScenarioJson({ ok: false, error: "Unable to clean up scenarios." }, 500);
  }
}

export async function POST(req: NextRequest) {
  const denied = authorizeCleanup(req);
  if (denied) return denied;
  return runCleanup();
}

export async function GET(req: NextRequest) {
  const denied = authorizeCleanup(req);
  if (denied) return denied;
  return runCleanup();
}
