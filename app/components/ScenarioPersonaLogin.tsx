import {
  SCENARIO_PERSONA_SPECS,
  getScenarioCatalogEntry,
  isScenarioName,
} from "@/lib/test-scenarios/catalog";

export default function ScenarioPersonaLogin({
  tenantSlug,
  scenarioName,
}: {
  tenantSlug: string;
  scenarioName: string;
}) {
  const catalog = isScenarioName(scenarioName)
    ? getScenarioCatalogEntry(scenarioName)
    : null;
  const personas = catalog?.personas ?? SCENARIO_PERSONA_SPECS.map((spec) => spec.key);
  const personaLabel = new Map(SCENARIO_PERSONA_SPECS.map((spec) => [spec.key, spec.label]));

  return (
    <div className="min-h-screen bg-zinc-950 text-white flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <header className="text-center space-y-2">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-300">
            Practice theater
          </p>
          <h1 className="text-3xl font-black tracking-tight">Who are you today?</h1>
          <p className="text-sm text-zinc-300">
            Pick a role to sign back in. You do not need a password.
          </p>
        </header>
        <div className="space-y-2">
          {personas.map((persona) => (
            <form key={persona} method="post" action="/demo-site/enter">
              <input type="hidden" name="intent" value="reenter" />
              <input type="hidden" name="tenant" value={tenantSlug} />
              <input type="hidden" name="persona" value={persona} />
              <button
                type="submit"
                className="w-full rounded-2xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 px-4 py-4 text-left font-bold"
              >
                Continue as {personaLabel.get(persona) || persona}
              </button>
            </form>
          ))}
        </div>
        <form method="post" action="/demo-site/enter" className="text-center">
          <input type="hidden" name="intent" value="home" />
          <button type="submit" className="text-sm text-blue-300 underline">
            Back to demo home
          </button>
        </form>
      </div>
    </div>
  );
}
