import { notFound } from "next/navigation";
import { areTestScenariosEnabled } from "@/app/lib/test-scenarios-gate";
import { SCENARIO_CATALOG, SCENARIO_PERSONA_SPECS } from "@/lib/test-scenarios/catalog";
import { listScenarioTenants } from "@/lib/test-scenarios/builders";
import { createAndEnterScenarioAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function TestScenariosPage() {
  if (!areTestScenariosEnabled()) {
    notFound();
  }

  const instances = await listScenarioTenants().catch(() => []);
  const personaLabel = new Map(SCENARIO_PERSONA_SPECS.map((spec) => [spec.key, spec.label]));

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100 px-6 py-10">
      <div className="mx-auto max-w-5xl space-y-8">
        <header className="space-y-2">
          <p className="text-xs font-black uppercase tracking-[0.2em] text-indigo-300">
            Test scenarios
          </p>
          <h1 className="text-3xl font-black tracking-tight">Enter a lifecycle scenario</h1>
          <p className="text-sm text-zinc-400 max-w-2xl">
            Each button creates a throwaway tenant with fake data, then signs you in as that
            persona through the normal session handoff. Scenario tenants expire after 24 hours.
          </p>
        </header>

        <section className="grid gap-4">
          {SCENARIO_CATALOG.map((scenario) => (
            <article
              key={scenario.name}
              className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 space-y-3"
            >
              <div>
                <h2 className="text-lg font-bold">{scenario.title}</h2>
                <p className="text-sm text-zinc-400">{scenario.summary}</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Fake clock: {scenario.clockNow} · id: {scenario.name}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                {scenario.personas.map((persona) => (
                  <form key={persona} action={createAndEnterScenarioAction}>
                    <input type="hidden" name="name" value={scenario.name} />
                    <input type="hidden" name="persona" value={persona} />
                    <button
                      type="submit"
                      className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-3 py-2 text-xs font-bold uppercase tracking-wider"
                    >
                      Create & enter as {personaLabel.get(persona) || persona}
                    </button>
                  </form>
                ))}
              </div>
            </article>
          ))}
        </section>

        <section className="space-y-2">
          <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-400">
            Active scenario tenants
          </h2>
          {instances.length === 0 ? (
            <p className="text-sm text-zinc-500">None yet.</p>
          ) : (
            <ul className="text-sm text-zinc-300 space-y-1">
              {instances.map((instance) => (
                <li key={instance.tenantSlug}>
                  {instance.tenantSlug} · {instance.name} · expires {instance.expiresAt}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
