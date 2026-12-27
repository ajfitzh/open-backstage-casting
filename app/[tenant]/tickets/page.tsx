// app/[tenant]/tickets/page.tsx
import { cookies } from "next/headers";
import { isPostgresEnabled } from "@/db";
import { listPublicBoxOfficePg } from "@/app/lib/db/tickets-repo";
import { getOrganizationBrandingPg } from "@/app/lib/db/phase4-repo";
import Link from "next/link";
import PublicBoxOfficeClient from "@/app/components/tickets/PublicBoxOfficeClient";
import ParentThemeToggle from "@/app/components/ParentThemeToggle";

export const dynamic = "force-dynamic";

export default async function PublicTicketsPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams?: Promise<{ canceled?: string; show?: string }>;
}) {
  const { tenant } = await params;
  const resolvedSearch = searchParams ? await searchParams : {};
  const cookieStore = await cookies();
  const requestedShowId = Number(
    resolvedSearch?.show || cookieStore.get("active_production_id")?.value || ""
  );
  const initialProductionId =
    Number.isFinite(requestedShowId) && requestedShowId > 0 ? requestedShowId : null;

  if (!isPostgresEnabled()) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center focus:outline-none"
      >
        Box office ticketing is temporarily unavailable.
      </main>
    );
  }

  const [data, branding] = await Promise.all([
    listPublicBoxOfficePg(tenant),
    getOrganizationBrandingPg(tenant),
  ]);

  if (!data) {
    return (
      <main
        id="main-content"
        tabIndex={-1}
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center focus:outline-none"
      >
        Organization not found.
      </main>
    );
  }

  return (
    <div data-theme-surface="parent" className="min-h-screen bg-slate-50 dark:bg-zinc-950">
      <header className="max-w-6xl mx-auto px-4 pt-3 pb-1 flex items-center justify-between gap-3">
        <Link
          href="/"
          className="text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
        >
          ← Back to Hub
        </Link>
        <ParentThemeToggle variant="compact" />
      </header>
      <main id="main-content" tabIndex={-1} className="focus:outline-none">
        <PublicBoxOfficeClient
          tenant={tenant}
          orgName={data.orgName}
          shows={data.shows}
          initialProductionId={initialProductionId}
          wasCanceled={resolvedSearch?.canceled === "1"}
          logoUrl={branding?.logoUrl || ""}
          primaryColor={branding?.primaryColor || ""}
          timeZone={branding?.timezone || ""}
        />
      </main>
    </div>
  );
}
