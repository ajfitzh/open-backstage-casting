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
      <div
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center"
      >
        Show archive is temporarily unavailable.
      </div>
    );
  }

  const [data, branding] = await Promise.all([
    getPublicShowArchivePg(tenant),
    getOrganizationBrandingPg(tenant),
  ]);
  if (!data) {
    return (
      <div
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center"
      >
        Organization not found.
      </div>
    );
  }

  return (
    <div data-theme-surface="parent">
      <PublicArchiveClient
        data={data}
        logoUrl={branding?.logoUrl || ""}
        primaryColor={branding?.primaryColor || ""}
      />
    </div>
  );
}
