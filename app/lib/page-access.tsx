import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getActiveProduction } from "@/app/lib/baserow";
import {
  requirePermission,
  type AuthenticatedUser,
} from "@/app/lib/auth-guard";
import type { Permission } from "@/app/lib/permissions";

export function PermissionDenied({
  title,
  message,
  actions,
}: {
  title: string;
  message: string;
  actions?: React.ReactNode;
}) {
  return (
    <main className="min-h-[60vh] bg-zinc-950 flex flex-col items-center justify-center p-10 text-center">
      <div className="w-16 h-16 bg-zinc-900 border border-zinc-800 rounded-2xl flex items-center justify-center mb-4 text-2xl">
        🔒
      </div>
      <h1 className="text-xl font-bold text-white mb-2">{title}</h1>
      <p className="text-zinc-400 max-w-md">{message}</p>
      {actions}
    </main>
  );
}

type DeniedCopy = { title: string; message: string };

/**
 * Tenant-scoped page guard. Unauthenticated visitors redirect to login.
 * Everyone else is turned away before the caller loads production data.
 * A production id lets a show-specific role satisfy the permission.
 */
export async function enforcePagePermission(
  tenant: string,
  permission: Permission,
  productionId: number | undefined,
  denied: DeniedCopy
): Promise<
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; denied: ReturnType<typeof PermissionDenied> }
> {
  const guard = await requirePermission(tenant, permission, productionId);
  if (!guard.ok) {
    if (guard.error.startsWith("Unauthorized")) {
      redirect("/login");
    }
    return {
      ok: false,
      denied: <PermissionDenied title={denied.title} message={denied.message} />,
    };
  }
  return { ok: true, user: guard.user };
}

/** Route id, then the active-production cookie, then the tenant's active show. */
export async function resolveProductionIdForGuard(
  tenant: string,
  routeId?: string | null
): Promise<number | undefined> {
  const parsed =
    routeId && routeId !== "active" ? Number(routeId) : Number.NaN;
  if (Number.isFinite(parsed) && parsed > 0) return parsed;

  const cookieStore = await cookies();
  const cookieId = Number(cookieStore.get("active_production_id")?.value);
  if (Number.isFinite(cookieId) && cookieId > 0) return cookieId;

  const active = await getActiveProduction(tenant).catch(() => null);
  const activeId = Number(active?.id);
  return Number.isFinite(activeId) && activeId > 0 ? activeId : undefined;
}
