// app/api/foh/check-in/route.ts
// Protected Front-of-House patron check-in / undo API route (Milestone F3).

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  checkInPatronTicketPg,
  undoPatronTicketCheckInPg,
} from "@/app/lib/db/foh-lobby-repo";

export const dynamic = "force-dynamic";

const checkInPostSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("check_in"),
    tenant: z.string().trim().min(1).max(80),
    productionId: z.number().int().positive(),
    performanceId: z.number().int().positive().nullable().optional(),
    ticketId: z.number().int().positive().optional(),
    codeOrQr: z.string().trim().max(240).optional(),
  }),
  z.object({
    action: z.literal("undo"),
    tenant: z.string().trim().min(1).max(80),
    productionId: z.number().int().positive(),
    ticketId: z.number().int().positive(),
  }),
]);

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = checkInPostSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request body." },
      { status: 400 }
    );
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_checkin",
    parsed.data.productionId
  );
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Patron check-in requires PostgreSQL." },
      { status: 503 }
    );
  }

  if (parsed.data.action === "undo") {
    const res = await undoPatronTicketCheckInPg(parsed.data.tenant, {
      productionId: parsed.data.productionId,
      ticketId: parsed.data.ticketId,
    });
    return NextResponse.json(res, { status: res.success ? 200 : 404 });
  }

  const res = await checkInPatronTicketPg(parsed.data.tenant, {
    productionId: parsed.data.productionId,
    performanceId: parsed.data.performanceId ?? null,
    ticketId: parsed.data.ticketId,
    codeOrQr: parsed.data.codeOrQr,
    staffEmail: guard.user.email || guard.user.name || "foh-staff",
  });

  const statusCode =
    res.outcome === "admitted"
      ? 200
      : res.outcome === "duplicate_scan" || res.outcome === "wrong_performance"
        ? 409
        : res.outcome === "invalid_status"
          ? 422
          : 404;

  return NextResponse.json(res, { status: statusCode });
}
