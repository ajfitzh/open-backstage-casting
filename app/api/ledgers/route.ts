// app/api/ledgers/route.ts
// Protected API route for Unified Family Season Passes & Production Ledgers (Milestone G2).

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  addFamilyLedgerEntryPg,
  getFamilyLedgersDashboardPg,
  redeemFamilySeasonPassPg,
} from "@/app/lib/db/family-ledgers-repo";

export const dynamic = "force-dynamic";

const postLedgerSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("add_entry"),
    tenant: z.string().trim().min(1).max(80),
    familyId: z.number().int().positive(),
    category: z.enum([
      "tuition",
      "production-fee",
      "season-pass",
      "ticket-credit",
      "costume-fee",
      "scholarship-credit",
      "payment",
      "refund",
    ]),
    description: z.string().trim().min(2).max(200),
    amountCents: z.number().int().positive().max(100_000_000),
    entryDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
    dueDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    productionId: z.number().int().positive().nullable().optional(),
    productionTitle: z.string().trim().max(140).nullable().optional(),
    referenceNote: z.string().trim().max(120).nullable().optional(),
  }),
  z.object({
    action: z.literal("redeem_pass"),
    tenant: z.string().trim().min(1).max(80),
    passId: z.string().trim().min(1).max(64),
    credits: z.number().int().min(1).max(100),
    productionId: z.number().int().positive().nullable().optional(),
    productionTitle: z.string().trim().min(1).max(140),
    performanceLabel: z.string().trim().max(120).optional(),
  }),
]);

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const tenant = (searchParams.get("tenant") || "").trim().toLowerCase();

  if (!tenant) {
    return NextResponse.json(
      { error: "Valid tenant query parameter is required." },
      { status: 400 }
    );
  }

  const guard = await requirePermission(tenant, "view_financials");
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Family ledgers require PostgreSQL." },
      { status: 503 }
    );
  }

  const bundle = await getFamilyLedgersDashboardPg(tenant);
  if (!bundle) {
    return NextResponse.json({ error: "Organization not found." }, { status: 404 });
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

  const parsed = postLedgerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request body." },
      { status: 400 }
    );
  }

  const guard = await requirePermission(parsed.data.tenant, "view_financials");
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Family ledgers require PostgreSQL." },
      { status: 503 }
    );
  }

  if (parsed.data.action === "redeem_pass") {
    const res = await redeemFamilySeasonPassPg(parsed.data.tenant, {
      passId: parsed.data.passId,
      credits: parsed.data.credits,
      productionId: parsed.data.productionId ?? null,
      productionTitle: parsed.data.productionTitle,
      performanceLabel: parsed.data.performanceLabel,
      redeemedBy: guard.user.email || guard.user.name || "finance",
    });
    return NextResponse.json(res, { status: res.success ? 200 : 409 });
  }

  const res = await addFamilyLedgerEntryPg(parsed.data.tenant, {
    familyId: parsed.data.familyId,
    category: parsed.data.category,
    description: parsed.data.description,
    amountCents: parsed.data.amountCents,
    entryDate: parsed.data.entryDate,
    dueDate: parsed.data.dueDate ?? null,
    productionId: parsed.data.productionId ?? null,
    productionTitle: parsed.data.productionTitle ?? null,
    referenceNote: parsed.data.referenceNote ?? null,
    createdBy: guard.user.email || guard.user.name || "finance",
  });
  return NextResponse.json(res, { status: res.success ? 200 : 400 });
}
