import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { getAllShowsPg } from "@/app/lib/db/productions-repo";
import { listOrgScriptLibraryPg } from "@/app/lib/db/script-library-repo";
import { hasPermission, isPlatformAdminRole } from "@/app/lib/permissions";
import { PermissionDenied } from "@/app/lib/page-access";
import { isPostgresEnabled } from "@/db";
import ScriptLibraryClient from "@/app/components/script/ScriptLibraryClient";

export const dynamic = "force-dynamic";

export default async function ScriptLibraryPage(props: {
  params: Promise<{ tenant: string }>;
}) {
  const { tenant } = await props.params;
  const session = await auth();
  if (!session?.user?.email) {
    redirect("/login");
  }

  const profile = await getTenantAccessProfilePg(tenant, session.user.email);
  const sessionRole = (session.user as { role?: string }).role;
  const allowed =
    Boolean(profile) &&
    (isPlatformAdminRole(sessionRole) ||
      isPlatformAdminRole(profile?.roles) ||
      hasPermission(profile?.roles ?? [], null, "manage_casting"));

  if (!allowed) {
    return (
      <PermissionDenied
        title="Script Library"
        message="Only directors, admins, and production staff can access this theater's private script library."
      />
    );
  }

  if (!isPostgresEnabled()) {
    return (
      <div className="min-h-screen bg-slate-50 p-6 text-slate-900 dark:bg-zinc-950 dark:text-white">
        <div className="mx-auto max-w-4xl rounded-3xl border border-slate-200 bg-white p-8 dark:border-white/5 dark:bg-zinc-900/50">
          <h1 className="text-2xl font-bold">Script Library</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-zinc-400">
            PostgreSQL (DATABASE_URL) must be configured to use the theater script library.
          </p>
        </div>
      </div>
    );
  }

  const org = await getOrganizationBySlugPg(tenant);
  const [items, shows] = org
    ? await Promise.all([listOrgScriptLibraryPg(org.id), getAllShowsPg(tenant)])
    : [[], []];

  const productions = (shows ?? []).map((s) => ({
    id: Number(s.id),
    title: String(s.title || `Production ${s.id}`),
  }));

  return (
    <div className="min-h-screen bg-slate-50 p-4 text-slate-900 dark:bg-zinc-950 dark:text-white sm:p-6 lg:p-10">
      <div className="mx-auto max-w-6xl">
        <ScriptLibraryClient
          tenant={tenant}
          initialItems={items}
          productions={productions}
        />
      </div>
    </div>
  );
}
