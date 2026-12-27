import { isPostgresEnabled } from "@/db";
import { getPublicShowArchivePg } from "@/app/lib/db/archive-repo";
import { getOrganizationBrandingPg } from "@/app/lib/db/phase4-repo";
import PublicArchiveClient from "@/app/components/archive/PublicArchiveClient";

export const dynamic = "force-dynamic";

export default async function PublicArchivePage({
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
        Show archive is temporarily unavailable.
      </main>
    );
  }

  const [data, branding] = await Promise.all([
    getPublicShowArchivePg(tenant),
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
    <main id="main-content" tabIndex={-1} data-theme-surface="parent" className="focus:outline-none">
      <PublicArchiveClient
        data={data}
        logoUrl={branding?.logoUrl || ""}
        primaryColor={branding?.primaryColor || ""}
      />
    </main>
  );
}
