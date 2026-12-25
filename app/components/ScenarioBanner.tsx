import { cookies, headers } from "next/headers";
import { areTestScenariosEnabled } from "@/app/lib/test-scenarios-gate";
import { isDemoTenantHost } from "@/app/lib/tenant-utils";
import { isDemoModeEnabled, DEMO_PERSONA_COOKIE } from "@/app/lib/demo-mode";
import {
  SCENARIO_PERSONA_SPECS,
  getScenarioCatalogEntry,
  isScenarioName,
  isScenarioPersona,
} from "@/lib/test-scenarios/catalog";
import {
  backToDemoHomeAction,
  startOverScenarioAction,
  switchScenarioRoleAction,
} from "@/app/demo-site/actions";

export default async function ScenarioBanner({
  tenantSlug,
  scenarioName,
  clockNow,
}: {
  tenantSlug: string;
  scenarioName?: string | null;
  clockNow?: string | null;
}) {
  if (!areTestScenariosEnabled() || !scenarioName || !clockNow) {
    return null;
  }

  const headerStore = await headers();
  const host = headerStore.get("x-forwarded-host") || headerStore.get("host") || "";
  const demo = isDemoModeEnabled() && isDemoTenantHost(host);
  const catalog = isScenarioName(scenarioName)
    ? getScenarioCatalogEntry(scenarioName)
    : null;
  const cookieStore = await cookies();
  const currentPersona = cookieStore.get(DEMO_PERSONA_COOKIE)?.value || "";
  const personaLabel = new Map(SCENARIO_PERSONA_SPECS.map((spec) => [spec.key, spec.label]));

  return (
    <div className="shrink-0 z-40 bg-amber-500 text-zinc-950 px-4 py-2 text-xs font-bold">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          Scenario tenant {tenantSlug}: {scenarioName}
        </span>
        <span>Fake date: {clockNow}</span>
      </div>
      {demo ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 font-bold">
          <form action={startOverScenarioAction}>
            <input type="hidden" name="name" value={scenarioName} />
            {isScenarioPersona(currentPersona) ? (
              <input type="hidden" name="persona" value={currentPersona} />
            ) : null}
            <button
              type="submit"
              className="rounded-lg bg-zinc-950 text-amber-100 px-3 py-1.5"
            >
              Start over with a fresh theater
            </button>
          </form>
          {catalog ? (
            <form action={switchScenarioRoleAction} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="tenant" value={tenantSlug} />
              <label className="sr-only" htmlFor="demo-switch-role">
                Switch to another role in this theater
              </label>
              <select
                id="demo-switch-role"
                name="persona"
                defaultValue={
                  isScenarioPersona(currentPersona) ? currentPersona : catalog.personas[0]
                }
                className="rounded-lg border border-zinc-950/20 bg-amber-50 px-2 py-1.5 font-semibold"
              >
                {catalog.personas.map((persona) => (
                  <option key={persona} value={persona}>
                    {personaLabel.get(persona) || persona}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="rounded-lg bg-zinc-950 text-amber-100 px-3 py-1.5"
              >
                Switch to another role in this theater
              </button>
            </form>
          ) : null}
          <form action={backToDemoHomeAction}>
            <button
              type="submit"
              className="rounded-lg border border-zinc-950/30 px-3 py-1.5"
            >
              Back to demo home
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
