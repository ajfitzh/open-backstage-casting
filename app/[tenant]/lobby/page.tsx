import type { Metadata } from "next";
import { isPostgresEnabled } from "@/db";
import { getActivePublicLobbyDisplayBundlePg } from "@/app/lib/db/foh-lobby-public-repo";
import LobbyTvDisplayClient from "@/app/components/foh/LobbyTvDisplayClient";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}): Promise<Metadata> {
  const { tenant } = await params;
  if (!isPostgresEnabled()) {
    return { title: "Lobby Display | Staged" };
  }
  const bundle = await getActivePublicLobbyDisplayBundlePg(tenant).catch(() => null);
  if (!bundle) {
    return { title: "Lobby Display | Staged" };
  }
  return {
    title: `${bundle.title} — Lobby Display | ${bundle.organizationName}`,
    description: `Front-of-House Lobby TV Display for ${bundle.title}.`,
  };
}

export default async function ActivePublicLobbyDisplayPage({
  params,
}: {
  params: Promise<{ tenant: string }> | { tenant: string };
}) {
  const { tenant } = await params;

  if (!isPostgresEnabled()) {
    return (
      <main className="min-h-screen bg-zinc-950 text-zinc-400 flex items-center justify-center p-8 text-center">
        Lobby Display is temporarily unavailable.
      </main>
    );
  }

  const bundle = await getActivePublicLobbyDisplayBundlePg(tenant);
  if (!bundle) {
    return (
      <main className="min-h-screen bg-zinc-950 text-zinc-400 flex items-center justify-center p-8 text-center">
        No active production was found for this organization&apos;s Lobby Display.
      </main>
    );
  }

  return <LobbyTvDisplayClient initialBundle={bundle} />;
}
