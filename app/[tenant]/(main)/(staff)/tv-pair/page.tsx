import TvPairApproveClient from "./TvPairApproveClient";

export const dynamic = "force-dynamic";

export default function TvPairPage() {
  return (
    <main className="min-h-[80vh] flex items-center justify-center p-6 bg-zinc-950 text-zinc-200">
      <div className="max-w-md w-full rounded-3xl border border-white/10 bg-zinc-900 p-8 space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-semibold tracking-tight text-emerald-400">Staff</p>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Apple TV Pairing</h1>
          <p className="text-sm text-zinc-400">
            Type the six-digit code from the Green Room display and the production it should join.
            The Apple TV tells staff to approve it at /tv-pair.
          </p>
        </div>
        <TvPairApproveClient />
      </div>
    </main>
  );
}
