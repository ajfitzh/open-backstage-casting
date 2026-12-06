import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isPostgresEnabled } from "@/db";
import { getPublicLobbyDisplayBundlePg } from "@/app/lib/db/foh-lobby-public-repo";
import LobbyTvDisplayClient from "@/app/components/foh/LobbyTvDisplayClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
}): Promise<Metadata> {
  const { tenant, id } = await params;
  const productionId = Number(id);
  if (!Number.isInteger(productionId) || productionId <= 0 || !isPostgresEnabled()) {
    return { title: "Lobby Display | Staged" };
  }
  const bundle = await getPublicLobbyDisplayBundlePg(tenant, productionId).catch(() => null);
  if (!bundle) {
    return { title: "Lobby Display | Staged" };
  }
  return {
    title: `${bundle.title} — Lobby Display | ${bundle.organizationName}`,
    description: `Front-of-House Lobby TV Display for ${bundle.title}.`,
  };
}

export default async function PublicLobbyDisplayPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
  searchParams?:
    | Promise<{ performanceId?: string }>
    | { performanceId?: string };
}) {
  const { tenant, id } = await params;
  const sp = searchParams ? await searchParams : {};
  const productionId = Number(id);
  if (!Number.isInteger(productionId) || productionId <= 0) {
    notFound();
  }

  const rawPerfId = sp.performanceId ? Number(sp.performanceId) : null;
  const requestedPerformanceId =
    rawPerfId !== null && Number.isInteger(rawPerfId) && rawPerfId > 0 ? rawPerfId : null;

  if (!isPostgresEnabled()) {
    return (
      <main className="min-h-screen bg-zinc-950 text-zinc-400 flex items-center justify-center p-8 text-center">
        Lobby Display is temporarily unavailable.
      </main>
    );
  }

  const bundle = await getPublicLobbyDisplayBundlePg(
    tenant,
    productionId,
    requestedPerformanceId
  );
  if (!bundle) {
    notFound();
  }

  return (
    <LobbyTvDisplayClient
      initialBundle={bundle}
      requestedPerformanceId={requestedPerformanceId}
    />
  );
}
