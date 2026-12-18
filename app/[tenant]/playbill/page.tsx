import type { Metadata } from "next";
import { isPostgresEnabled } from "@/db";
import { getActivePublicDigitalPlaybillPg } from "@/app/lib/db/digital-playbill-repo";
import DigitalPlaybillView from "@/app/components/playbill/DigitalPlaybillView";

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
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center"
      >
        Digital Playbill is temporarily unavailable.
      </main>
    );
  }

  const bundle = await getActivePublicDigitalPlaybillPg(tenant);
  if (!bundle) {
    return (
      <main
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center"
      >
        No published Digital Playbill was found for this organization.
      </main>
    );
  }

  return (
    <div data-theme-surface="parent">
      <DigitalPlaybillView playbill={bundle.playbill} />
    </div>
  );
}
