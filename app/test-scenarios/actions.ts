"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { notFound } from "next/navigation";
import { createHandoffToken } from "@/app/lib/workspace-handoff";
import { buildTenantUrl } from "@/app/lib/tenant-utils";
import { areTestScenariosEnabled } from "@/app/lib/test-scenarios-gate";
import { createScenario, loadScenarioPersona } from "@/lib/test-scenarios/builders";
import { isScenarioName, isScenarioPersona } from "@/lib/test-scenarios/catalog";

function assertEnabled() {
  if (!areTestScenariosEnabled()) {
    notFound();
  }
}

export async function createAndEnterScenarioAction(formData: FormData) {
  assertEnabled();
  const name = String(formData.get("name") || "");
  const persona = String(formData.get("persona") || "");
  if (!isScenarioName(name) || !isScenarioPersona(persona)) {
    throw new Error("Unknown scenario or persona.");
  }

  const scenario = await createScenario(name);
  const account = await loadScenarioPersona(scenario.tenantSlug, persona);
  if (!account) {
    throw new Error("Scenario persona was not created.");
  }

  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") || headerStore.get("host") || "localhost:3001";
  const proto =
    headerStore.get("x-forwarded-proto") ||
    (host.includes("localhost") ? "http" : "https");
  const token = createHandoffToken(
    { email: account.email, name: account.name, tenant: scenario.tenantSlug },
    { ttlSeconds: 120 }
  );
  redirect(
    buildTenantUrl(
      scenario.tenantSlug,
      host,
      proto,
      `/api/auth/handoff?token=${encodeURIComponent(token)}`
    )
  );
}
