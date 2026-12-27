import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isPostgresEnabled } from "@/db";
import { getPublicDigitalPlaybillPg } from "@/app/lib/db/digital-playbill-repo";
import DigitalPlaybillView from "@/app/components/playbill/DigitalPlaybillView";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}): Promise<Metadata> {
  const { tenant, id } = await params;
  const productionId = Number(id);
  if (!Number.isInteger(productionId) || productionId <= 0 || !isPostgresEnabled()) {
    return { title: "Digital Playbill | Staged" };
  }
  const bundle = await getPublicDigitalPlaybillPg(tenant, productionId).catch(() => null);
  if (!bundle) {
    return { title: "Digital Playbill | Staged" };
  }
  const { title, organizationName } = bundle.playbill.cover;
  return {
    title: `${title} — Digital Playbill | ${organizationName}`,
    description: `Mobile digital playbill for ${title} presented by ${organizationName}.`,
  };
}

export default async function PublicDigitalPlaybillPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }>;
}) {
  const { tenant, id } = await params;
  const productionId = Number(id);
  if (!Number.isInteger(productionId) || productionId <= 0) {
    notFound();
  }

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

  const bundle = await getPublicDigitalPlaybillPg(tenant, productionId);
  if (!bundle) {
    notFound();
  }

  return (
    <div data-theme-surface="parent">
      <DigitalPlaybillView playbill={bundle.playbill} />
    </div>
  );
}
