import { NextRequest, NextResponse } from "next/server";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { revokeShiftGrant, ShiftError } from "@/app/lib/db/shifts-repo";
import { recordDutyAuditLogPg } from "@/app/lib/db/duty-audit-repo";
import { requireShiftGrantManager } from "@/app/lib/shift-grant-admin";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function parseGrantId(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const parsed = Number.parseInt(raw.trim(), 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ grantId: string }> }
) {
  const { grantId: rawId } = await context.params;
  const grantId = parseGrantId(rawId);
  if (!grantId) return json({ error: "Invalid grantId parameter" }, 400);

  const rawBody = await req.json().catch(() => ({}));
  const tenant =
    rawBody && typeof rawBody === "object" && typeof (rawBody as { tenant?: unknown }).tenant === "string"
      ? (rawBody as { tenant: string }).tenant.trim().toLowerCase()
      : (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ error: "tenant is required." }, 400);

  const guard = await requireShiftGrantManager(tenant);
  if (!guard.ok) {
    const status = /unauthorized| sign in/i.test(guard.error) ? 401 : 403;
    return json({ error: guard.error }, status);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  try {
    const grant = await revokeShiftGrant(org.id, grantId);
    await recordDutyAuditLogPg(tenant, {
      actorEmail: guard.user.email,
      actorName: guard.user.name,
      action: "shift_grant_revoked",
      entityType: "shift_grant",
      entityId: grant.id,
      details: {
        personId: grant.personId,
        eventId: grant.eventId,
        productionId: grant.productionId,
        role: grant.role,
      },
    });
    return json({ ok: true, grant });
  } catch (error) {
    if (error instanceof ShiftError) {
      return json({ error: error.message, code: error.code }, error.status);
    }
    console.error("Unable to revoke shift grant.", error);
    return json({ error: "Unable to revoke shift grant." }, 500);
  }
}
