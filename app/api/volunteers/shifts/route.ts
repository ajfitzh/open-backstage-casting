// app/api/volunteers/shifts/route.ts
// Protected API route for Background-Check-Gated Volunteer Shifts (Milestone G1).

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  getVolunteerShiftsDashboardPg,
  removeVolunteerFromShiftPg,
  signUpVolunteerForShiftPg,
} from "@/app/lib/db/volunteer-shifts-repo";

export const dynamic = "force-dynamic";

const postBodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("signup"),
    tenant: z.string().trim().min(1).max(80),
    productionId: z.number().int().positive(),
    shiftId: z.string().trim().min(1).max(64),
    personId: z.number().int().positive(),
  }),
  z.object({
    action: z.literal("remove"),
    tenant: z.string().trim().min(1).max(80),
    productionId: z.number().int().positive(),
    shiftId: z.string().trim().min(1).max(64),
    personId: z.number().int().positive(),
  }),
]);

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tenant = (searchParams.get("tenant") || "").trim().toLowerCase();
  const productionId = Number(searchParams.get("productionId"));

  if (!tenant || !Number.isInteger(productionId) || productionId <= 0) {
    return NextResponse.json(
      { error: "Valid tenant and productionId query parameters are required." },
      { status: 400 }
    );
  }

  const guard = await requirePermission(tenant, "manage_committees", productionId);
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Volunteer shift management requires PostgreSQL." },
      { status: 503 }
    );
  }

  const bundle = await getVolunteerShiftsDashboardPg(tenant, productionId);
  if (!bundle) {
    return NextResponse.json({ error: "Production not found." }, { status: 404 });
  }

  return NextResponse.json(bundle, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = postBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request body." },
      { status: 400 }
    );
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_committees",
    parsed.data.productionId
  );
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Volunteer shift management requires PostgreSQL." },
      { status: 503 }
    );
  }

  if (parsed.data.action === "remove") {
    const res = await removeVolunteerFromShiftPg(
      parsed.data.tenant,
      parsed.data.productionId,
      { shiftId: parsed.data.shiftId, personId: parsed.data.personId }
    );
    return NextResponse.json(res, { status: res.success ? 200 : 400 });
  }

  const res = await signUpVolunteerForShiftPg(
    parsed.data.tenant,
    parsed.data.productionId,
    {
      shiftId: parsed.data.shiftId,
      personId: parsed.data.personId,
      assignedBy: guard.user.email || guard.user.name || "coordinator",
    }
  );
  return NextResponse.json(res, { status: res.success ? 200 : 409 });
}
