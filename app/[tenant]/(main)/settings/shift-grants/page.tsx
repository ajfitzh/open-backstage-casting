import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { canManageShiftGrants, isPlatformAdminRole } from "@/app/lib/permissions";
import ShiftGrantsPanel from "@/app/components/settings/ShiftGrantsPanel";
import { PermissionDenied } from "@/app/lib/page-access";

export default async function ShiftGrantsSettingsPage(props: {
  params: Promise<{ tenant: string }>;
}) {
  const params = await props.params;
  const session = await auth();
  if (!session?.user?.email) {
    redirect("/login");
  }

  const tenant = params.tenant;
  const profile = await getTenantAccessProfilePg(tenant, session.user.email);
  const sessionRole = (session.user as { role?: string }).role;
  if (
    !profile ||
    (!isPlatformAdminRole(sessionRole) &&
      !isPlatformAdminRole(profile.roles) &&
      !canManageShiftGrants(profile.roles))
  ) {
    return (
      <PermissionDenied
        title="Shift grants"
        message="Only admins and directors can assign volunteer duty grants."
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 p-4 text-slate-900 dark:bg-zinc-950 dark:text-white sm:p-6 lg:p-12">
      <div className="mx-auto max-w-5xl rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/5 dark:bg-zinc-900/50 sm:p-8">
        <ShiftGrantsPanel tenant={tenant} />
      </div>
    </div>
  );
}
