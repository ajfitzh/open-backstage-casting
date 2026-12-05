import Link from "next/link";
import { redirect } from "next/navigation";
import { Lock } from "lucide-react";
import { loadShowScriptPageData } from "@/app/lib/script-page-loader";
import ScriptViewerClient from "@/app/components/script/ScriptViewerClient";

export const dynamic = "force-dynamic";

export default async function ProductionScriptPage({
  params,
}: {
  params: Promise<{ tenant: string; id: string }> | { tenant: string; id: string };
}) {
  const { tenant, id } = await params;
  const result = await loadShowScriptPageData(tenant, id);

  if (result.status === "unauthenticated") {
    redirect("/login");
  }

  if (result.status === "not_found") {
    return (
      <main className="min-h-[70vh] bg-zinc-950 text-white flex flex-col items-center justify-center p-8 text-center space-y-3">
        <h1 className="text-xl font-black tracking-tight">Production Script Not Found</h1>
        <p className="text-sm text-zinc-400 max-w-md">
          We couldn&apos;t find a production matching this link.
        </p>
        <Link
          href="/"
          className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-white"
        >
          Return to Show Hub
        </Link>
      </main>
    );
  }

  if (result.status === "forbidden") {
    return (
      <main className="min-h-[70vh] bg-zinc-950 text-white flex flex-col items-center justify-center p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center">
          <Lock size={24} className="text-red-400" />
        </div>
        <div className="space-y-1">
          <h1 className="text-xl font-black tracking-tight">Access Restricted</h1>
          <p className="text-sm text-zinc-400 max-w-md">
            The script for <strong>{result.productionTitle}</strong> is restricted to active cast
            members, creative staff, and administrators for this production.
          </p>
        </div>
        <Link
          href="/"
          className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-bold text-white"
        >
          Return to Dashboard
        </Link>
      </main>
    );
  }

  return (
    <ScriptViewerClient
      tenant={tenant}
      showSlug={id}
      productionId={result.productionId}
      productionTitle={result.productionTitle}
      script={result.script}
      fallbackDriveUrl={result.fallbackDriveUrl}
      attributionMap={result.attributionMap}
      assignedCharacterIds={result.assignedCharacterIds}
      isStaff={result.isStaff}
      initialCueFlags={result.cueFlags}
      initialRevisions={result.revisions}
    />
  );
}
