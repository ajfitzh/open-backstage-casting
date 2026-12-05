import React from "react";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, schema } from "@/db";
import { getUserProductionRole } from "@/app/lib/baserow";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import {
  getProductionLiveStatePg,
  getShowCallerBootstrapPg,
  listProductionRunTimingsPg,
} from "@/app/lib/db/show-week-repo";
import { getSelectedProduction } from "@/app/lib/production-context";
import { authorizeLiveStateReader } from "@/app/lib/p0-auth";
import { canControlShowWeek, canViewRunnerAlerts } from "@/app/lib/permissions";
import { createEmptyLiveState } from "@/app/lib/show-week-types";
import StageClockClient from "./StageClockClient";

export const dynamic = "force-dynamic";

export default async function StageClockPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
  searchParams?: Promise<{ kiosk?: string }> | { kiosk?: string };
}) {
  const { tenant } = await params;
  const resolvedSearch = searchParams ? await searchParams : {};
  const kioskMode = resolvedSearch?.kiosk === "1";

  const session = await auth();
  const sessionUser = session?.user as
    | { id?: string | number; email?: string | null; role?: string }
    | undefined;
  const email = sessionUser?.email?.trim() || "";
  if (!email) redirect("/login");

  const sessionRole = sessionUser?.role || "";
  const profile = await getTenantAccessProfilePg(tenant, email).catch(() => null);
  const reader = authorizeLiveStateReader({
    sessionRole,
    tenantRoles: profile?.roles ?? null,
  });

  if (!reader.ok) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6 bg-zinc-950 text-zinc-200">
        <div className="max-w-md w-full rounded-3xl border border-white/10 bg-zinc-900 p-8 text-center space-y-3">
          <h1 className="text-xl font-black uppercase tracking-tight text-white">
            Stage Clock Access Restricted
          </h1>
          <p className="text-sm text-zinc-400">{reader.error}</p>
        </div>
      </div>
    );
  }

  const [{ show: selectedProduction }, org] = await Promise.all([
    getSelectedProduction(tenant).catch(() => ({ show: null })),
    getOrganizationBySlugPg(tenant).catch(() => null),
  ]);

  const activeProdId = selectedProduction?.id ? Number(selectedProduction.id) : 0;
  const numericId = Number(profile?.id);
  let productionRole: string | null = null;
  if (Number.isFinite(numericId) && numericId > 0 && activeProdId > 0) {
    productionRole = await getUserProductionRole(tenant, numericId, activeProdId).catch(
      () => null
    );
  }

  let isOnShowTeam = false;
  if (
    !canControlShowWeek(reader.role, productionRole) &&
    Number.isFinite(numericId) &&
    numericId > 0 &&
    org
  ) {
    const db = getDb();
    const rows = await db
      .select({ id: schema.showTeam.id })
      .from(schema.showTeam)
      .where(
        and(
          eq(schema.showTeam.organizationId, org.id),
          eq(schema.showTeam.personId, numericId)
        )
      )
      .limit(1)
      .catch(() => []);
    isOnShowTeam = rows.length > 0;
  }

  const canControl = canControlShowWeek(reader.role, productionRole, isOnShowTeam);
  const allowRunnerAlerts = canViewRunnerAlerts(reader.role, productionRole, isOnShowTeam);

  if (!activeProdId) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6 bg-zinc-950 text-zinc-200">
        <div className="max-w-md w-full rounded-3xl border border-white/10 bg-zinc-900 p-8 text-center space-y-3">
          <h1 className="text-xl font-black uppercase tracking-tight text-white">
            No Active Production
          </h1>
          <p className="text-sm text-zinc-400">
            Select an active production from the header to launch the Green Room &amp; Backstage
            Countdown Clock.
          </p>
        </div>
      </div>
    );
  }

  const [rawLiveState, bootstrap, initialRunTimings] = await Promise.all([
    getProductionLiveStatePg(tenant, activeProdId).catch(() =>
      createEmptyLiveState(activeProdId)
    ),
    canControl ? getShowCallerBootstrapPg(tenant, activeProdId).catch(() => null) : Promise.resolve(null),
    canControl ? listProductionRunTimingsPg(tenant, activeProdId).catch(() => []) : Promise.resolve([]),
  ]);
  const initialLiveState = {
    ...rawLiveState,
    activeRunnerAlerts: allowRunnerAlerts ? rawLiveState.activeRunnerAlerts : [],
  };

  return (
    <StageClockClient
      tenant={tenant}
      productionId={activeProdId}
      productionTitle={selectedProduction?.title || "Active Production"}
      orgName={org?.name || tenant.toUpperCase()}
      initialLiveState={initialLiveState}
      scenes={bootstrap?.scenes || []}
      initialRunTimings={initialRunTimings}
      canControl={canControl}
      initialKioskMode={kioskMode}
    />
  );
}
