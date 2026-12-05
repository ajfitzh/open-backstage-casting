import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, schema } from "@/db";
import { getUserProductionRole } from "@/app/lib/baserow";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { getProductionLiveStatePg } from "@/app/lib/db/show-week-repo";
import { canViewRunnerAlerts } from "@/app/lib/permissions";
import { authorizeLiveStateReader } from "@/app/lib/p0-auth";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ productionId: string }> | { productionId: string } }
) {
  const { productionId: rawId } = await context.params;
  const productionId = Number(rawId);
  const tenant = req.nextUrl.searchParams.get("tenant")?.trim().toLowerCase() || "";
  const scope = req.nextUrl.searchParams.get("scope")?.trim().toLowerCase() || "";

  if (!tenant || !Number.isFinite(productionId) || productionId <= 0) {
    return NextResponse.json(
      { error: "Valid tenant and productionId are required." },
      { status: 400 }
    );
  }

  // Audience / projector surtitle polling scope: returns ONLY liveCaption (zero backstage PII)
  if (scope === "captions") {
    try {
      const liveState = await getProductionLiveStatePg(tenant, productionId);
      return NextResponse.json(
        {
          productionId: liveState.productionId,
          liveCaption: liveState.liveCaption,
          updatedAt: liveState.updatedAt,
        },
        {
          status: 200,
          headers: {
            "Cache-Control": "no-store, max-age=0",
          },
        }
      );
    } catch (err) {
      console.error("GET /api/productions/[productionId]/live-state (captions) error:", err);
      return NextResponse.json(
        { error: "Unable to load live captions." },
        { status: 500 }
      );
    }
  }

  const session = await auth();
  const sessionUser = session?.user as
    | { id?: string | number; email?: string | null; role?: string }
    | undefined;
  const email = sessionUser?.email?.trim() || "";
  if (!email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sessionRole = sessionUser?.role || "";
  const profile = await getTenantAccessProfilePg(tenant, email).catch(() => null);
  const reader = authorizeLiveStateReader({
    sessionRole,
    tenantRoles: profile?.roles ?? null,
  });
  if (!reader.ok) {
    return NextResponse.json({ error: reader.error }, { status: 403 });
  }
  const globalRole = reader.role;

  const numericId = Number(profile?.id);
  let productionRole: string | null = null;
  if (Number.isFinite(numericId) && numericId > 0) {
    productionRole = await getUserProductionRole(tenant, numericId, productionId).catch(() => null);
  }

  let isOnShowTeam = false;
  if (!canViewRunnerAlerts(globalRole, productionRole) && Number.isFinite(numericId) && numericId > 0) {
    const org = await getOrganizationBySlugPg(tenant).catch(() => null);
    if (org) {
      const db = getDb();
      const rows = await db
        .select({ id: schema.showTeam.id })
        .from(schema.showTeam)
        .where(
          and(
            eq(schema.showTeam.organizationId, org.id),
            eq(schema.showTeam.personId, numericId)
          )
        )
        .limit(1)
        .catch(() => []);
      isOnShowTeam = rows.length > 0;
    }
  }

  const allowRunnerAlerts = canViewRunnerAlerts(globalRole, productionRole, isOnShowTeam);

  try {
    const liveState = await getProductionLiveStatePg(tenant, productionId);
    return NextResponse.json(
      {
        ...liveState,
        // Strictly redact runner alerts from Parents & Students at the API boundary
        activeRunnerAlerts: allowRunnerAlerts ? liveState.activeRunnerAlerts : [],
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err) {
    console.error("GET /api/productions/[productionId]/live-state error:", err);
    return NextResponse.json(
      { error: "Unable to load live state." },
      { status: 500 }
    );
  }
}
