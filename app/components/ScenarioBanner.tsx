import { areTestScenariosEnabled } from "@/app/lib/test-scenarios-gate";

export default function ScenarioBanner({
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

  return (
    <div className="shrink-0 z-40 bg-amber-500 text-zinc-950 px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
      <span>
        Scenario tenant {tenantSlug}: {scenarioName}
      </span>
      <span>Fake date: {clockNow}</span>
    </div>
  );
}
