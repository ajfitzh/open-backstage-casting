import React from "react";
import { isPostgresEnabled } from "@/db";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  getShowCallerBootstrapPg,
  getStudentShowPlotsPg,
} from "@/app/lib/db/show-week-repo";
import { enforcePagePermission } from "@/app/lib/page-access";
import {
  normalizeMicPlotDcaConfig,
  type MicPlotCastMember,
} from "@/app/lib/mic-plot-helpers";
import MicPlotClient from "./MicPlotClient";

export const dynamic = "force-dynamic";

export default async function MicPlotPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
}) {
  const { tenant, id } = await params;
  const showId = parseInt(id, 10);

  if (!Number.isFinite(showId) || showId <= 0) {
    return (
      <main className="min-h-screen bg-zinc-950 flex items-center justify-center p-10 text-zinc-400 font-bold">
        Invalid Production ID.
      </main>
    );
  }

  const access = await enforcePagePermission(tenant, "view_cast_list", showId, {
    title: "Wireless Mic Plot Restricted",
    message: "You need production access to view wireless mic assignments and DCA scene plots.",
  });
  if (!access.ok) return access.denied;

  if (!isPostgresEnabled()) {
    return (
      <main className="min-h-screen bg-zinc-950 flex items-center justify-center p-10 text-zinc-400 font-bold">
        Wireless Mic Plotter requires PostgreSQL.
      </main>
    );
  }

  const [bootstrap, showPlots, org] = await Promise.all([
    getShowCallerBootstrapPg(tenant, showId),
    getStudentShowPlotsPg(tenant, showId),
    getOrganizationBySlugPg(tenant).catch(() => null),
  ]);

  if (!bootstrap) {
    return (
      <main className="min-h-screen bg-zinc-950 flex items-center justify-center p-10 text-zinc-400 font-bold">
        Production not found.
      </main>
    );
  }

  const micByPersonId = new Map<number, string | null>();
  for (const plot of showPlots) {
    micByPersonId.set(plot.personId, plot.micNumber);
    micByPersonId.set(plot.externalPersonId, plot.micNumber);
  }

  const castWithMics: MicPlotCastMember[] = bootstrap.cast.map((c) => ({
    personId: c.personId,
    name: c.name,
    roles: c.roles,
    micNumber: micByPersonId.get(c.personId) ?? null,
  }));

  const initialDcaConfig = normalizeMicPlotDcaConfig(
    org?.settings?.micPlotDcaByShow?.[String(showId)]
  );

  return (
    <main className="min-h-screen bg-zinc-950 p-4 sm:p-6 lg:p-8">
      <MicPlotClient
        tenant={tenant}
        productionId={showId}
        productionTitle={bootstrap.productionTitle}
        scenes={bootstrap.scenes}
        initialCast={castWithMics}
        initialDcaConfig={initialDcaConfig}
      />
    </main>
  );
}
