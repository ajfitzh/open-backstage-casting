import {
  enforcePagePermission,
  resolveProductionIdForGuard,
} from "@/app/lib/page-access";
import { isPostgresEnabled } from "@/db";
import { getShowArchiveVaultDashboardPg } from "@/app/lib/db/show-archive-vault-repo";
import ArchiveVaultClient from "./ArchiveVaultClient";

export const dynamic = "force-dynamic";

export default async function ShowArchiveVaultPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;
  const productionId = await resolveProductionIdForGuard(tenant);

  const access = await enforcePagePermission(
    tenant,
    "manage_casting",
    productionId,
    {
      title: "Show Archive & Revival Vault Restricted",
      message:
        "You need director or casting-management access to archive productions, inspect revival blueprints, and seed future shows.",
    }
  );
  if (!access.ok) return access.denied;

  if (!isPostgresEnabled()) {
    return (
      <main className="min-h-screen bg-zinc-950 p-10 text-center text-zinc-400">
        Show Archive &amp; Revival Vault requires PostgreSQL.
      </main>
    );
  }

  const dashboard = await getShowArchiveVaultDashboardPg(tenant);
  if (!dashboard) {
    return (
      <main className="min-h-screen bg-zinc-950 p-10 text-center text-zinc-400">
        Organization archive vault data could not be loaded.
      </main>
    );
  }

  return <ArchiveVaultClient initialDashboard={dashboard} />;
}
