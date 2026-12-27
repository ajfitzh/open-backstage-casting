import type { Metadata } from "next";
import { isPostgresEnabled } from "@/db";
import { getActivePublicDigitalPlaybillPg } from "@/app/lib/db/digital-playbill-repo";
import Link from "next/link";
import DigitalPlaybillView from "@/app/components/playbill/DigitalPlaybillView";
import ParentThemeToggle from "@/app/components/ParentThemeToggle";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string }>;
}): Promise<Metadata> {
  const { tenant } = await params;
  if (!isPostgresEnabled()) {
    return { title: "Digital Playbill | Staged" };
  }
  const bundle = await getActivePublicDigitalPlaybillPg(tenant).catch(() => null);
  if (!bundle) {
    return { title: "Digital Playbill | Staged" };
  }
  const { title, organizationName } = bundle.playbill.cover;
  return {
    title: `${title} — Digital Playbill | ${organizationName}`,
    description: `Mobile digital playbill for ${title} presented by ${organizationName}.`,
  };
}

export default async function ActivePublicDigitalPlaybillPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;

  if (!isPostgresEnabled()) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center focus:outline-none"
      >
        Digital Playbill is temporarily unavailable.
      </main>
    );
  }

  const bundle = await getActivePublicDigitalPlaybillPg(tenant);
  if (!bundle) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center focus:outline-none"
      >
        No published Digital Playbill was found for this organization.
      </main>
    );
  }

  return (
    <div data-theme-surface="parent" className="min-h-screen bg-slate-50 dark:bg-zinc-950">
      <nav aria-label="Back to hub" className="max-w-4xl mx-auto px-4 pt-3 pb-1 flex items-center justify-between gap-3">
        <Link
          href="/"
          className="text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
        >
          ← Back to Hub
        </Link>
        <ParentThemeToggle variant="compact" />
      </nav>
      <DigitalPlaybillView playbill={bundle.playbill} />
    </div>
  );
}
