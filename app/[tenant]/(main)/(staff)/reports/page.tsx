// app/[tenant]/(main)/(staff)/reports/page.tsx
import { cookies } from "next/headers";
import { BaserowClient } from "@/app/lib/BaserowClient";
import { getActiveProduction } from "@/app/lib/baserow";
import { isPostgresEnabled } from "@/db";
import { getProductionFinancialReportPg } from "@/app/lib/db/reporting-repo";
import { enforcePagePermission } from "@/app/lib/page-access";
import ReportsClient from "@/app/components/reports/ReportsClient";

export const dynamic = "force-dynamic";

export default async function ReportsPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;

  const cookieStore = await cookies();
  const savedShowId = cookieStore.get("active_production_id")?.value;
  let showId = savedShowId ? parseInt(savedShowId, 10) : NaN;

  if (Number.isNaN(showId)) {
    const activeShow = await getActiveProduction(tenant);
    showId = activeShow?.id ?? NaN;
  }

  if (Number.isNaN(showId)) {
    return (
      <div className="h-screen flex items-center justify-center text-zinc-500 font-bold uppercase tracking-widest">
        Error: No active production selected.
      </div>
    );
  }

  const access = await enforcePagePermission(tenant, "view_financials", showId, {
    title: "Financial Reports Restricted",
    message: "You need financial access to view fees, collections, and box office totals.",
  });
  if (!access.ok) return access.denied;

  const financialReport = isPostgresEnabled()
    ? await getProductionFinancialReportPg(tenant, showId).catch(() => null)
    : null;

  if (financialReport) {
    return (
      <div className="min-h-full bg-zinc-950 p-4 sm:p-6 lg:p-8 text-white pb-20">
        <h1 className="text-2xl sm:text-3xl font-bold mb-6 tracking-tight">
          Reports &amp; Fees{" "}
          <span className="text-zinc-400 font-medium">/ {financialReport.productionTitle}</span>
        </h1>
        <ReportsClient report={financialReport} />
      </div>
    );
  }

  // Fallback for non-Postgres environments
  const [production, roster] = await Promise.all([
    BaserowClient.getProduction(tenant, showId),
    BaserowClient.getRosterForShow(tenant, showId),
  ]);
  const safeTitle = (production?.title as string) || "Active Show";

  return (
    <div className="min-h-full bg-zinc-950 p-4 sm:p-6 lg:p-8 text-white pb-20">
      <h1 className="text-2xl sm:text-3xl font-bold mb-6 tracking-tight">
        Reports &amp; Fees <span className="text-zinc-400 font-medium">/ {safeTitle}</span>
      </h1>
      <ReportsClient
        report={{
          productionTitle: safeTitle,
          productionFee: 0,
          ticketPrice: 15,
          summary: {
            totalCast: roster.length,
            newStudents: 0,
            returningStudents: roster.length,
            paidCount: 0,
            unpaidCount: roster.length,
            feesCollected: 0,
            feesOutstanding: 0,
            onlineBoxOfficeRevenue: 0,
            onlineTicketsSold: 0,
            totalPerfTicketsSold: 0,
            totalPerfCapacity: 0,
            estimatedBoxOfficeTotal: 0,
            combinedProjectedRevenue: 0,
          },
          ledger: roster.map((r: any) => ({
            personId: Number(r.id) || 0,
            name: r.name || "Unknown",
            email: "",
            auditionStatus: r.status || "Cast",
            isReturning: true,
            feePaid: false,
            feeStatus: "Unpaid",
            ticketsCredited: 0,
            ticketRevenueCredited: 0,
          })),
          performances: [],
        }}
      />
    </div>
  );
}
