import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { hasPermission, isPlatformAdminRole } from "@/app/lib/permissions";
import { PermissionDenied } from "@/app/lib/page-access";
import { getDb, isPostgresEnabled, schema } from "@/db";
import MasterCallboardClient from "@/app/components/schedule/MasterCallboardClient";

export const dynamic = "force-dynamic";

export default async function MasterCallboardPage(props: {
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
        title="Master Callboard & Schedule Import"
        message="Only directors, admins, and production staff can manage the master rehearsal schedule."
      />
    );
  }

  const org = isPostgresEnabled() ? await getOrganizationBySlugPg(tenant) : null;
  const productions =
    org && isPostgresEnabled()
      ? await getDb()
          .select({ id: schema.productions.id, title: schema.productions.title })
          .from(schema.productions)
          .where(eq(schema.productions.organizationId, org.id))
      : [];

  return (
    <div className="min-h-screen bg-slate-50 p-4 text-slate-900 dark:bg-zinc-950 dark:text-white sm:p-6 lg:p-10">
      <div className="mx-auto max-w-5xl">
        <MasterCallboardClient
          tenant={tenant}
          initialCallboard={org?.settings?.masterCallboard ?? null}
          productions={productions.map((p) => ({
            id: p.id,
            title: p.title || `Production ${p.id}`,
          }))}
        />
      </div>
    </div>
  );
}
