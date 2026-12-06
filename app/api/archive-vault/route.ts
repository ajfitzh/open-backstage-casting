// app/api/archive-vault/route.ts
// Protected API route for Comprehensive Show Archive & Revival Vault (Milestone G3).

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  archiveProductionToVaultPg,
  cloneRevivalBlueprintToProductionPg,
  getShowArchiveVaultDashboardPg,
  updateArchiveRevivalNotesPg,
} from "@/app/lib/db/show-archive-vault-repo";
import {
  filterShowArchives,
  serializeRevivalBundleJson,
} from "@/app/lib/show-archive-helpers";

export const dynamic = "force-dynamic";

const revivalNotesSchema = z
  .object({
    whatWorked: z.string().max(1500).optional(),
    budgetTips: z.string().max(1500).optional(),
    setTips: z.string().max(1500).optional(),
    costumeTips: z.string().max(1500).optional(),
    warningsForNextTime: z.string().max(1500).optional(),
    generalSummary: z.string().max(1500).optional(),
    recommendedCastRange: z.string().max(80).optional(),
  })
  .optional();

const postArchiveSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("archive_production"),
    tenant: z.string().trim().min(1).max(80),
    productionId: z.number().int().positive(),
    revivalNotes: revivalNotesSchema,
    revivalTags: z.array(z.string().max(48)).max(20).optional(),
    allowDuplicate: z.boolean().optional(),
  }),
  z.object({
    action: z.literal("update_notes"),
    tenant: z.string().trim().min(1).max(80),
    snapshotId: z.string().trim().min(1).max(64),
    revivalNotes: revivalNotesSchema,
    revivalTags: z.array(z.string().max(48)).max(20).optional(),
  }),
  z.object({
    action: z.literal("clone_revival"),
    tenant: z.string().trim().min(1).max(80),
    snapshotId: z.string().trim().min(1).max(64),
    newTitle: z.string().trim().min(1).max(160).optional(),
    seasonId: z.number().int().positive().nullable().optional(),
    sessionLabel: z.string().trim().max(80).optional(),
    venueId: z.number().int().positive().nullable().optional(),
    productionType: z.string().trim().max(60).optional(),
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

  const guard = await requirePermission(tenant, "manage_casting");
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Show Archive Vault requires PostgreSQL." },
      { status: 503 }
    );
  }

  const bundle = await getShowArchiveVaultDashboardPg(tenant);
  if (!bundle) {
    return NextResponse.json({ error: "Organization not found." }, { status: 404 });
  }

  const snapshotId = (searchParams.get("snapshotId") || "").trim();
  const format = (searchParams.get("format") || "").trim().toLowerCase();

  if (snapshotId && format === "bundle") {
    const snapshot = bundle.vault.snapshots.find((s) => s.snapshotId === snapshotId);
    if (!snapshot) {
      return NextResponse.json({ error: "Archived snapshot not found." }, { status: 404 });
    }
    const safeSlug = snapshot.metadata.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "show";
    const jsonPayload = serializeRevivalBundleJson(snapshot);
    return new NextResponse(jsonPayload, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeSlug}-revival-bundle.json"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const query = searchParams.get("q") || undefined;
  const seasonOrYear = searchParams.get("season") || undefined;
  const minCastRaw = searchParams.get("minCast");
  const maxCastRaw = searchParams.get("maxCast");
  const tagsRaw = searchParams.get("tags");

  const filteredSnapshots = filterShowArchives(bundle.vault.snapshots, {
    query,
    seasonOrYear,
    minCastSize: minCastRaw !== null && minCastRaw !== "" ? Number(minCastRaw) : null,
    maxCastSize: maxCastRaw !== null && maxCastRaw !== "" ? Number(maxCastRaw) : null,
    tags: tagsRaw ? tagsRaw.split(",").map((t) => t.trim()).filter(Boolean) : undefined,
  });

  return NextResponse.json(
    {
      ...bundle,
      filteredSnapshots,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload." }, { status: 400 });
  }

  const parsed = postArchiveSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid request body." },
      { status: 400 }
    );
  }

  const productionId =
    parsed.data.action === "archive_production" ? parsed.data.productionId : undefined;
  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_casting",
    productionId
  );
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "Show Archive Vault requires PostgreSQL." },
      { status: 503 }
    );
  }

  if (parsed.data.action === "archive_production") {
    const res = await archiveProductionToVaultPg(parsed.data.tenant, {
      productionId: parsed.data.productionId,
      revivalNotes: parsed.data.revivalNotes,
      revivalTags: parsed.data.revivalTags,
      archivedByRole: guard.user.role || "Director",
      allowDuplicate: parsed.data.allowDuplicate,
    });
    return NextResponse.json(res, { status: res.success ? 200 : 409 });
  }

  if (parsed.data.action === "update_notes") {
    const res = await updateArchiveRevivalNotesPg(parsed.data.tenant, {
      snapshotId: parsed.data.snapshotId,
      revivalNotes: parsed.data.revivalNotes,
      revivalTags: parsed.data.revivalTags,
    });
    return NextResponse.json(res, { status: res.success ? 200 : 404 });
  }

  const res = await cloneRevivalBlueprintToProductionPg(parsed.data.tenant, {
    snapshotId: parsed.data.snapshotId,
    newTitle: parsed.data.newTitle,
    seasonId: parsed.data.seasonId ?? null,
    sessionLabel: parsed.data.sessionLabel,
    venueId: parsed.data.venueId ?? null,
    productionType: parsed.data.productionType,
    clonedByRole: guard.user.role || "Director",
  });
  return NextResponse.json(res, { status: res.success ? 200 : 404 });
}
