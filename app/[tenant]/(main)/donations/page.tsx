// app/[tenant]/(main)/donations/page.tsx
import { isPostgresEnabled } from "@/db";
import { listDonationsByOrgPg } from "@/app/lib/db/donors-repo";
import { enforcePagePermission, resolveProductionIdForGuard } from "@/app/lib/page-access";
import DonationsClient from "./donations-client";

export const dynamic = "force-dynamic";

export default async function DonationsPage({
  params,
}: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await params;

  if (!isPostgresEnabled()) {
    return (
      <div className="p-12 text-center text-zinc-500 font-bold">
        Donor &amp; Sponsor Tracking requires PostgreSQL.
      </div>
    );
  }

  const productionId = await resolveProductionIdForGuard(tenant);
  const access = await enforcePagePermission(tenant, "view_financials", productionId, {
    title: "Donations Restricted",
    message: "You need financial access to view donors, sponsors, and contribution totals.",
  });
  if (!access.ok) return access.denied;

  const data = await listDonationsByOrgPg(tenant);
  if (!data) {
    return (
      <div className="p-20 text-center text-zinc-500 font-bold">
        Organization not found.
      </div>
    );
  }

  const serializedDonations = data.donations.map((d) => ({
    ...d,
    createdAt: d.createdAt.toISOString(),
  }));

  return (
    <main className="min-h-screen bg-zinc-950 p-4 sm:p-6 lg:p-8">
      <DonationsClient
        tenant={tenant}
        orgName={data.org.name}
        donations={serializedDonations}
        productions={data.productions}
        summary={data.summary}
      />
    </main>
  );
}
