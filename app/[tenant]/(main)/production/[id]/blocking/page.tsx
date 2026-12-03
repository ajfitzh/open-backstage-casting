import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import {
  getActiveProduction,
  getShowById,
  getUserProductionRole,
  getUserProfile,
} from "@/app/lib/baserow";
import { getFamilyMembers } from "@/app/actions/family";
import { getBlockingBoardDataPg } from "@/app/lib/db/blocking-repo";
import { getShowCallerBootstrapPg } from "@/app/lib/db/show-week-repo";
import { canControlShowWeek, hasPermission, isStaffRole } from "@/app/lib/permissions";
import { canSimulateInTenant, resolveTenantScopedRole } from "@/app/lib/p0-auth";
import { requireAuthenticatedUser } from "@/app/lib/auth-guard";
import { SIM_GLOBAL_ROLE_COOKIE, SIM_PROD_ROLE_COOKIE } from "@/app/lib/simulation-cookies";
import BlockingBoardClient from "./BlockingBoardClient";

export const dynamic = "force-dynamic";

export default async function BlockingBoardPage({
  params,
}: {
  params: Promise<{ tenant: string; id?: string }> | { tenant: string; id?: string };
}) {
  const resolvedParams = await params;
  const tenant = resolvedParams.tenant;
  const signedIn = await requireAuthenticatedUser();
  if (!signedIn.ok) redirect("/login");

  const cookieStore = await cookies();

  const routeId =
    resolvedParams.id && resolvedParams.id !== "active"
      ? Number(resolvedParams.id)
      : null;
  const cookieId = cookieStore.get("active_production_id")?.value;

  let show = null;
  if (routeId && Number.isFinite(routeId)) {
    show = await getShowById(tenant, routeId);
  }
  if (!show && cookieId && Number.isFinite(Number(cookieId))) {
    show = await getShowById(tenant, Number(cookieId));
  }
  if (!show) {
    show = await getActiveProduction(tenant);
  }

  if (!show) {
    return (
      <main className="h-full min-h-[60vh] bg-zinc-950 flex flex-col items-center justify-center p-10 text-center">
        <div className="w-16 h-16 bg-zinc-900 border border-zinc-800 rounded-2xl flex items-center justify-center mb-4 text-2xl">
          🎭
        </div>
        <h2 className="text-xl font-bold text-white mb-2">No Active Show Found</h2>
        <p className="text-zinc-400 max-w-md text-sm">
          Please select a production from the header to open the Blocking Board.
        </p>
      </main>
    );
  }

  const session = await auth();
  const sessionUser = session?.user as
    | { id?: string | number; role?: string; email?: string | null; name?: string | null }
    | undefined;
  const userEmail = sessionUser?.email || "";
  const realSessionRole = sessionUser?.role || "Guest";
  const sessionUserId = Number(sessionUser?.id);

  const [userProfile, realProductionRole, familyMembers] = await Promise.all([
    userEmail ? getUserProfile(tenant, userEmail).catch(() => null) : Promise.resolve(null),
    !isStaffRole(realSessionRole) && Number.isFinite(sessionUserId) && sessionUserId > 0
      ? getUserProductionRole(tenant, sessionUserId, show.id).catch(() => null)
      : Promise.resolve(null),
    userEmail ? getFamilyMembers(tenant, userEmail).catch(() => []) : Promise.resolve([]),
  ]);

  const realGlobalRole = resolveTenantScopedRole({
    sessionRole: realSessionRole,
    profileRole: userProfile?.role,
    preserveNonAdminSessionRole: true,
    fallback: "Guest",
  });
  const canSimulate = canSimulateInTenant({
    sessionRole: realSessionRole,
    profileRole: userProfile?.role,
  });
  const simGlobalCookie = canSimulate
    ? cookieStore.get(SIM_GLOBAL_ROLE_COOKIE)?.value || null
    : null;
  const simProdCookie = canSimulate
    ? cookieStore.get(SIM_PROD_ROLE_COOKIE)?.value || null
    : null;

  const effectiveGlobalRole = simGlobalCookie || realGlobalRole;
  const effectiveProductionRole =
    simProdCookie !== null
      ? simProdCookie === "None"
        ? null
        : simProdCookie
      : simGlobalCookie
      ? null
      : realProductionRole;

  const canEdit = hasPermission(effectiveGlobalRole, effectiveProductionRole, "manage_casting");
  const boardData = await getBlockingBoardDataPg(tenant, show.id, {
    sharedOnly: !canEdit,
  });
  const canControlCues = canControlShowWeek(effectiveGlobalRole, effectiveProductionRole);
  const showCallerData = canControlCues
    ? await getShowCallerBootstrapPg(tenant, show.id).catch(() => null)
    : null;

  if (!boardData) {
    return (
      <main className="h-full min-h-[60vh] bg-zinc-950 flex flex-col items-center justify-center p-10 text-center">
        <div className="w-16 h-16 bg-zinc-900 border border-zinc-800 rounded-2xl flex items-center justify-center mb-4 text-2xl">
          🗺️
        </div>
        <h2 className="text-xl font-bold text-white mb-2">Blocking Board Unavailable</h2>
        <p className="text-zinc-400 max-w-md text-sm">
          Could not load blocking data for <strong>{show.title || `Production #${show.id}`}</strong>.
        </p>
      </main>
    );
  }

  // Filter scenes server-side for non-staff viewers so unshared drafts never leak
  const visibleScenes = canEdit
    ? boardData.scenes
    : boardData.scenes.filter((scene) => scene.shareWithCast);

  // Collect logged-in user + household person IDs for Cast View highlighting
  const highlightedIds = new Set<number>();
  const highlightedNames = new Set<string>();

  if (userProfile?.id && Number.isFinite(Number(userProfile.id))) {
    highlightedIds.add(Number(userProfile.id));
  }
  if (Number.isFinite(sessionUserId) && sessionUserId > 0) {
    highlightedIds.add(sessionUserId);
  }
  if (sessionUser?.name) {
    highlightedNames.add(sessionUser.name.trim().toLowerCase());
  }
  if (Array.isArray(familyMembers)) {
    for (const member of familyMembers as Array<{ id?: number | string; name?: string; firstName?: string; lastName?: string }>) {
      const mid = Number(member.id);
      if (Number.isFinite(mid) && mid > 0) highlightedIds.add(mid);
      const mName = (
        member.name ||
        `${member.firstName || ""} ${member.lastName || ""}`
      )
        .trim()
        .toLowerCase();
      if (mName) highlightedNames.add(mName);
    }
  }

  // Also match by name against cast list in case IDs differ between baserowId / internal id
  for (const actor of boardData.cast) {
    if (highlightedNames.has(actor.name.trim().toLowerCase())) {
      highlightedIds.add(actor.personId);
    }
  }

  const canSaveVenueDefaults = isStaffRole(effectiveGlobalRole, null);

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <BlockingBoardClient
        tenant={tenant}
        productionId={boardData.productionId}
        productionTitle={boardData.productionTitle}
        venue={boardData.venue}
        initialScenes={visibleScenes}
        cast={boardData.cast}
        canEdit={canEdit}
        canSaveVenueDefaults={canSaveVenueDefaults}
        highlightedPersonIds={Array.from(highlightedIds)}
        showCallerData={showCallerData}
      />
    </main>
  );
}
