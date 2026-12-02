import React from "react";
import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, schema } from "@/db";
import { getUserProfile, getUserProductionRole } from "@/app/lib/baserow";
import { getSelectedProduction } from "@/app/lib/production-context";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  canPublishLiveFeed,
  isValidFeedKey,
  type FeedKey,
} from "@/app/lib/permissions";
import { resolveTenantScopedRole } from "@/app/lib/p0-auth";
import BroadcasterClient from "./BroadcasterClient";

export const dynamic = "force-dynamic";

export default async function StageFeedBroadcastPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
  searchParams: Promise<{ feed?: string }> | { feed?: string };
}) {
  const { tenant } = await params;
  const resolvedSearch = await searchParams;
  const rawFeed = typeof resolvedSearch?.feed === "string"
    ? resolvedSearch.feed.trim().toLowerCase()
    : "";
  const initialFeed: FeedKey = isValidFeedKey(rawFeed) ? rawFeed : "stage";

  const session = await auth();
  const email = session?.user?.email;
  const sessionRole = (session?.user as { role?: string } | undefined)?.role || "";

  if (!email) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6 bg-zinc-950 text-zinc-200">
        <div className="max-w-md w-full rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 text-center space-y-2">
          <h1 className="text-lg font-bold text-white">Sign In Required</h1>
          <p className="text-sm text-zinc-400">
            Sign in with an Admin, Director, or Staff account to broadcast a live camera feed.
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

  let isOnShowTeam = false;
  if (!canPublishLiveFeed(effectiveRole, productionRole) && userProfile?.id) {
    const numericId = Number(userProfile.id);
    if (!Number.isNaN(numericId) && numericId > 0) {
      const org = await getOrganizationBySlugPg(tenant).catch(() => null);
      if (org) {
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
  }

  if (!canPublishLiveFeed(effectiveRole, productionRole, isOnShowTeam)) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center p-6 bg-zinc-950 text-zinc-200">
        <div className="max-w-md w-full rounded-2xl border border-red-900/50 bg-zinc-900/70 p-6 text-center space-y-2">
          <h1 className="text-lg font-bold text-red-400">Access Restricted</h1>
          <p className="text-sm text-zinc-400">
            Broadcasting live camera feeds is restricted to Admin, Director, and Staff accounts.
          </p>
        </div>
      </div>
    );
  }

  return (
    <BroadcasterClient
      tenantSlug={tenant}
      initialFeed={initialFeed}
      productionTitle={selectedProduction?.title || null}
    />
  );
}
