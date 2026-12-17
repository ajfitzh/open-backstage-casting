import { NextRequest, NextResponse } from "next/server";
import { requireStaffAccess } from "@/app/lib/auth-guard";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";
import {
  approvePendingTvPairing,
  findTenantProductionForTvPair,
} from "@/app/lib/db/tv-pairing-repo";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: NO_STORE_HEADERS });
}

function requestHost(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-host");
  const raw = (forwarded || req.headers.get("host") || "").split(",")[0]?.trim() || "";
  return raw;
}

export async function POST(req: NextRequest) {
  try {
    const tenant = extractTenantFromHost(requestHost(req));
    if (!tenant) {
      return jsonError("Pairing approval must happen inside a workspace.", 400);
    }

    const guard = await requireStaffAccess(tenant);
    if (!guard.ok) {
      const status = guard.error.startsWith("Unauthorized") ? 401 : 403;
      return jsonError(guard.error, status);
    }

    let body: { code?: unknown; productionId?: unknown } | null = null;
    try {
      body = (await req.json()) as { code?: unknown; productionId?: unknown } | null;
    } catch {
      return jsonError("Invalid JSON body.", 400);
    }

    const code = typeof body?.code === "string" ? body.code.trim() : "";
    if (!/^\d{6}$/.test(code)) {
      return jsonError("Code must be six digits.", 400);
    }

    const productionId = body?.productionId;
    if (typeof productionId !== "number" || !Number.isInteger(productionId) || productionId <= 0) {
      return jsonError("productionId must be a positive integer.", 400);
    }

    const production = await findTenantProductionForTvPair(tenant, productionId);
    if (!production.ok) {
      if (production.reason === "workspace") {
        return jsonError("Workspace not found.", 404);
      }
      return jsonError("Production not found in this workspace.", 404);
    }

    const approved = await approvePendingTvPairing({
      code,
      organizationId: production.organizationId,
      productionId,
      approvedByEmail: guard.user.email.trim().toLowerCase(),
    });
    if (!approved) {
      return jsonError("That code is not waiting for approval.", 404);
    }

    return NextResponse.json({ ok: true, code }, { headers: NO_STORE_HEADERS });
  } catch {
    return jsonError("Could not approve pairing.", 500);
  }
}
