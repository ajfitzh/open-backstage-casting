import React from "react";
import { and, eq, or } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, schema } from "@/db";
import { getUserProfile, getUserProductionRole } from "@/app/lib/baserow";
import { getSelectedProduction } from "@/app/lib/production-context";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  canPublishLiveFeed,
  getAllowedWatchFeeds,
  isValidFeedKey,
} from "@/app/lib/permissions";
import { resolveTenantScopedRole } from "@/app/lib/p0-auth";
import StageFeedMonitorClient from "./StageFeedMonitorClient";

export const dynamic = "force-dynamic";

export default async function StageFeedMonitorPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
  searchParams?: Promise<{ kiosk?: string; feed?: string }> | { kiosk?: string; feed?: string };
}) {
  const { tenant } = await params;
  const resolvedSearch = searchParams ? await searchParams : {};
  const kioskMode = resolvedSearch?.kiosk === "1";
  const requestedFeed = isValidFeedKey(resolvedSearch?.feed)
    ? resolvedSearch.feed
    : null;
  const session = await auth();
  const email = session?.user?.email;
  const sessionRole = (session?.user as { role?: string } | undefined)?.role || "";

  if (!email) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6 bg-zinc-950 text-zinc-200">
        <div className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 text-center space-y-2">
          <h1 className="text-lg font-bold text-white">Sign In Required</h1>
          <p className="text-sm text-zinc-400">
            Sign in with an authorized account to view live production camera monitors.
          </p>
        </div>
      </div>
    );
  }

  const userProfile = await getUserProfile(tenant, email).catch(() => null);
  const { show: selectedProduction } = await getSelectedProduction(tenant).catch(() => ({
    show: null,
  }));
  const activeProdId = selectedProduction?.id ? Number(selectedProduction.id) : null;

  let productionRole: string | null = null;
  if (userProfile?.id && activeProdId) {
    productionRole = await getUserProductionRole(
      tenant,
      Number(userProfile.id),
      activeProdId
    ).catch(() => null);
  }

  const effectiveRole = resolveTenantScopedRole({
    sessionRole,
    profileRole: userProfile?.role,
  });
  const org = await getOrganizationBySlugPg(tenant).catch(() => null);

  let isOnShowTeam = false;
  if (!canPublishLiveFeed(effectiveRole, productionRole) && userProfile?.id && org) {
    const numericId = Number(userProfile.id);
    if (!Number.isNaN(numericId) && numericId > 0) {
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
  }

  let allowParentStageFeed = false;
  if (org && activeProdId) {
    const db = getDb();
    const prodRows = await db
      .select({ allowParentStageFeed: schema.productions.allowParentStageFeed })
      .from(schema.productions)
      .where(
        and(
          eq(schema.productions.organizationId, org.id),
          or(
            eq(schema.productions.id, activeProdId),
            eq(schema.productions.baserowId, activeProdId)
          )
        )
      )
      .limit(1)
      .catch(() => []);
    allowParentStageFeed = Boolean(prodRows[0]?.allowParentStageFeed);
  }

  const allowedFeeds = getAllowedWatchFeeds(
    effectiveRole,
    { allowParentStageFeed },
    productionRole,
    isOnShowTeam
  );

  if (allowedFeeds.length === 0) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6 bg-zinc-950 text-zinc-200">
        <div className="max-w-md w-full rounded-2xl border border-red-900/50 bg-zinc-900/70 p-6 text-center space-y-2">
          <h1 className="text-lg font-bold text-red-400">Access Restricted</h1>
          <p className="text-sm text-zinc-400">
            Live camera monitors are currently restricted to authorized production staff and check-in volunteers.
          </p>
        </div>
      </div>
    );
  }

  return (
    <StageFeedMonitorClient
      tenantSlug={tenant}
      productionId={activeProdId}
      productionTitle={selectedProduction?.title || null}
      initialAllowedFeeds={allowedFeeds}
      allowParentStageFeed={allowParentStageFeed}
      isOnShowTeam={isOnShowTeam}
      initialKioskMode={kioskMode}
      initialFeed={requestedFeed}
    />
  );
}
