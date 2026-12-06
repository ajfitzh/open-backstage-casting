import { enforcePagePermission } from "@/app/lib/page-access";
import { isPostgresEnabled } from "@/db";
import { getFamilyLedgersDashboardPg } from "@/app/lib/db/family-ledgers-repo";
import FamilyLedgersClient from "./FamilyLedgersClient";

export const dynamic = "force-dynamic";

export default async function FamilyLedgersPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;

  const access = await enforcePagePermission(tenant, "view_financials", undefined, {
    title: "Family Ledgers Restricted",
    message:
      "You need financial access to manage family ledgers, sibling discounts, and season passes.",
  });
  if (!access.ok) return access.denied;

  if (!isPostgresEnabled()) {
    return (
      <main className="min-h-screen bg-zinc-950 p-10 text-center text-zinc-400">
        Unified Family Ledgers &amp; Season Passes require PostgreSQL.
      </main>
    );
  }

  const dashboard = await getFamilyLedgersDashboardPg(tenant);
  if (!dashboard) {
    return (
      <main className="min-h-screen bg-zinc-950 p-10 text-center text-zinc-400">
        Organization ledger data could not be loaded.
      </main>
    );
  }

  return <FamilyLedgersClient initialDashboard={dashboard} />;
}
