import { NextRequest } from "next/server";
import {
  createScenario,
  listScenarioTenants,
} from "@/lib/test-scenarios/builders";
import { SCENARIO_CATALOG, isScenarioName } from "@/lib/test-scenarios/catalog";
import { rejectIfGated, testScenarioJson } from "@/app/lib/test-scenarios-http";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const denied = rejectIfGated(req);
  if (denied) return denied;

  const instances = await listScenarioTenants();
  return testScenarioJson({
    ok: true,
    catalog: SCENARIO_CATALOG,
    instances,
  });
}

export async function POST(req: NextRequest) {
  const denied = rejectIfGated(req);
  if (denied) return denied;

  const body = (await req.json().catch(() => ({}))) as { name?: string };
  const name = (body.name || "").trim();
  if (!isScenarioName(name)) {
    return testScenarioJson({ ok: false, error: "Unknown scenario name." }, 400);
  }

  try {
    const scenario = await createScenario(name);
    return testScenarioJson({ ok: true, scenario }, 201);
  } catch (error) {
    console.error(
      "POST /api/test/scenarios failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return testScenarioJson({ ok: false, error: "Unable to create scenario." }, 500);
  }
}
