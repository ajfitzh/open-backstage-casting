// app/[tenant]/classes/page.tsx
// Public Academy Class Catalog & Registration (with Stripe Tuition Checkout + Waitlist).

import { isPostgresEnabled } from "@/db";
import { listPublicClassesPg } from "@/app/lib/db/phase3-repo";
import { getOrganizationBrandingPg } from "@/app/lib/db/phase4-repo";
import Link from "next/link";
import PublicClassesClient from "@/app/components/education/PublicClassesClient";
import ParentThemeToggle from "@/app/components/ParentThemeToggle";

export const dynamic = "force-dynamic";

export default async function PublicClassesPage({
  params,
  searchParams,
}: {
  params: Promise<{ tenant: string }>;
  searchParams?: Promise<{ enrolled?: string; class?: string; canceled?: string }>;
}) {
  const { tenant } = await params;
  const sp = searchParams ? await searchParams : {};

  if (!isPostgresEnabled()) {
    return (
      <div
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center"
      >
        Academy registration requires PostgreSQL.
      </div>
    );
  }

  const [data, branding] = await Promise.all([
    listPublicClassesPg(tenant),
    getOrganizationBrandingPg(tenant),
  ]);
  if (!data) {
    return (
      <div
        data-theme-surface="parent"
        className="min-h-screen bg-slate-50 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 flex items-center justify-center p-8 text-center"
      >
        Organization not found.
      </div>
    );
  }

  return (
    <div data-theme-surface="parent" className="min-h-screen bg-slate-50 dark:bg-zinc-950">
      <div className="max-w-6xl mx-auto px-4 pt-3 pb-1 flex items-center justify-between gap-3">
        <Link
          href="/"
          className="text-xs font-bold text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
        >
          ← Back to Hub
        </Link>
        <ParentThemeToggle variant="compact" />
      </div>
      <PublicClassesClient
        tenant={tenant}
        orgName={data.org.name}
        classes={data.classes}
        enrolledClassName={sp?.enrolled === "1" ? sp.class || "your class" : null}
        wasCanceled={sp?.canceled === "1"}
        logoUrl={branding?.logoUrl || ""}
        primaryColor={branding?.primaryColor || ""}
      />
    </div>
  );
}
