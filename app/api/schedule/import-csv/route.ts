import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import { requirePermission } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  buildGoogleSheetCsvExportUrl,
  importScheduleCsvSchema,
  parseRehearsalScheduleSheet,
} from "@/app/lib/rehearsal-sheet-importer";
import { getDb, isPostgresEnabled, schema } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
const MAX_IMPORT_ROWS = 400;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  const rawBody = await req.json().catch(() => null);
  const parsed = importScheduleCsvSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message || "Invalid payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  if (!hasValidAdminApiToken(req.headers.get("authorization"))) {
    const authz = await requirePermission(tenant, "manage_casting");
    if (!authz.ok) {
      const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
      return json({ error: authz.error }, status);
    }
  }

  let csvText = parsed.data.csvText?.trim() || "";
  if (!csvText && parsed.data.googleSheetUrl) {
    const exportUrl = buildGoogleSheetCsvExportUrl(parsed.data.googleSheetUrl);
    if (!exportUrl) {
      return json(
        { error: "Enter a valid Google Sheets URL (https://docs.google.com/spreadsheets/d/...)." },
        400
      );
    }
    try {
      const response = await fetch(exportUrl, {
        headers: { Accept: "text/csv,text/plain;q=0.9,*/*;q=0.8" },
        cache: "no-store",
      });
      if (!response.ok) {
        return json(
          {
            error:
              "Could not fetch that Google Sheet as CSV. Make sure link sharing is set to 'Anyone with the link can view', or download as CSV and upload directly.",
          },
          400
        );
      }
      csvText = await response.text();
    } catch {
      return json(
        { error: "Network error while fetching that Google Sheet. Try uploading a CSV export instead." },
        502
      );
    }
  }

  if (!csvText) {
    return json({ error: "Upload a CSV file or provide a public Google Sheets URL." }, 400);
  }

  const sheet = parseRehearsalScheduleSheet(csvText);

  if (parsed.data.dryRun) {
    return json({
      dryRun: true,
      summary: {
        totalParsedRows: sheet.rows.length,
        importableCount: sheet.importableRows.length,
        skippedWeekDividers: sheet.skippedWeekDividers,
        skippedEmptyRows: sheet.skippedEmptyRows,
        holidayCount: sheet.holidayCount,
        detectedShows: sheet.detectedShows,
      },
      previewRows: sheet.importableRows.slice(0, 60),
    });
  }

  if (!isPostgresEnabled()) {
    return json({ error: "PostgreSQL (DATABASE_URL) is required to import rehearsals." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const db = getDb();
  const orgProductions = await db
    .select({ id: schema.productions.id, baserowId: schema.productions.baserowId })
    .from(schema.productions)
    .where(eq(schema.productions.organizationId, org.id));

  const validProdIds = new Set(orgProductions.map((p) => p.id));
  const resolveProdId = (showName: string): number | null => {
    const mapped = parsed.data.showToProductionId?.[showName];
    if (mapped === null) return null;
    if (typeof mapped === "number" && validProdIds.has(mapped)) return mapped;
    if (parsed.data.defaultProductionId && validProdIds.has(parsed.data.defaultProductionId)) {
      return parsed.data.defaultProductionId;
    }
    return null;
  };

  const existingEvents = await db
    .select({
      productionId: schema.events.productionId,
      eventDate: schema.events.eventDate,
      startTime: schema.events.startTime,
    })
    .from(schema.events)
    .where(and(eq(schema.events.organizationId, org.id)));

  const existingKeys = new Set(
    existingEvents.map((e) => `${e.productionId ?? "org"}|${e.eventDate ?? ""}|${e.startTime ?? ""}`)
  );

  let insertedCount = 0;
  let skippedDuplicateCount = 0;
  let skippedUnmappedCount = 0;

  for (const row of sheet.importableRows.slice(0, MAX_IMPORT_ROWS)) {
    if (!row.isoDate) continue;
    const prodId = resolveProdId(row.show);
    if (!prodId) {
      skippedUnmappedCount += 1;
      continue;
    }
    const dedupeKey = `${prodId}|${row.isoDate}|${parsed.data.defaultStartTime}`;
    if (existingKeys.has(dedupeKey)) {
      skippedDuplicateCount += 1;
      continue;
    }

    await db.insert(schema.events).values({
      organizationId: org.id,
      productionId: prodId,
      eventDate: row.isoDate,
      startTime: parsed.data.defaultStartTime,
      endTime: parsed.data.defaultEndTime,
      eventType: row.eventType,
      isRequired: true,
      conflictAllowed: true,
      notes: row.summaryNotes || null,
    });
    existingKeys.add(dedupeKey);
    insertedCount += 1;
  }

  return json({
    dryRun: false,
    insertedCount,
    skippedDuplicateCount,
    skippedUnmappedCount,
    detectedShows: sheet.detectedShows,
  });
}
