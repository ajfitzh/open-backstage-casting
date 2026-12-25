import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { DEMO_PASSCODE_COOKIE, isDemoModeEnabled } from "@/app/lib/demo-mode";
import { verifyDemoAccessCookieValue } from "@/app/lib/demo-passcode";
import { cleanupExpiredScenarioTenants } from "@/lib/test-scenarios/builders";
import { DEMO_JOURNEYS } from "@/lib/test-scenarios/demo-journeys";
import DemoPasscodeForm from "./DemoPasscodeForm";

export const dynamic = "force-dynamic";

export default async function DemoSitePage({
  searchParams,
}: {
  searchParams: Promise<{ passcode?: string; needPasscode?: string }>;
}) {
  if (!isDemoModeEnabled()) {
    notFound();
  }

  await cleanupExpiredScenarioTenants().catch(() => undefined);

  const params = await searchParams;
  const cookieStore = await cookies();
  const unlocked = verifyDemoAccessCookieValue(
    cookieStore.get(DEMO_PASSCODE_COOKIE)?.value
  );

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-50 px-4 py-10 sm:py-16">
      <div className="mx-auto w-full max-w-xl space-y-8">
        <header className="space-y-3 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-blue-300">
            Open Backstage demo
          </p>
          <h1 className="text-3xl sm:text-4xl font-black tracking-tight">
            Try a practice theater
          </h1>
          <p className="text-base text-zinc-300 leading-relaxed">
            Pick a button below. We will build a brand-new pretend theater with
            made-up people, then drop you in. You can start over anytime.
          </p>
        </header>

        {!unlocked ? (
          <section className="rounded-3xl border border-white/10 bg-zinc-900/80 p-6 sm:p-8">
            <DemoPasscodeForm status={params.passcode} />
          </section>
        ) : (
          <section className="space-y-3">
            {DEMO_JOURNEYS.map((journey) => (
              <form key={journey.id} method="post" action="/demo-site/enter">
                <input type="hidden" name="intent" value="journey" />
                <input type="hidden" name="journey" value={journey.id} />
                <button
                  type="submit"
                  className="w-full rounded-3xl border border-white/10 bg-zinc-900 hover:bg-zinc-800 text-left px-5 py-5 transition-colors"
                >
                  <span className="block text-lg font-bold text-white">
                    {journey.title}
                  </span>
                  <span className="mt-1 block text-sm text-zinc-300 leading-relaxed">
                    {journey.summary}
                  </span>
                </button>
              </form>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
