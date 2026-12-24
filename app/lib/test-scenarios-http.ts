import { NextResponse } from "next/server";
import {
  authorizeTestScenarioRequest,
  readTestScenarioToken,
} from "@/app/lib/test-scenarios-gate";

export const TEST_SCENARIO_NO_STORE = { "Cache-Control": "no-store" };

export function testScenarioJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: TEST_SCENARIO_NO_STORE });
}

export function gateTestScenarioApi(req: Request, requireToken = true) {
  return authorizeTestScenarioRequest({
    providedToken: readTestScenarioToken(req.headers),
    requireToken,
  });
}

export function rejectIfGated(req: Request, requireToken = true) {
  const gate = gateTestScenarioApi(req, requireToken);
  if (gate.ok) return null;
  return testScenarioJson({ ok: false, error: gate.error }, gate.status);
}
