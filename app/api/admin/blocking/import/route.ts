import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { requirePermission } from "@/app/lib/auth-guard";
import { normalizeBlockingData } from "@/app/lib/db/blocking-repo";
import {
  blockingImportPayloadSchema,
  hasValidImportBearerToken,
} from "@/app/lib/blocking-import-guard";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "Database is not enabled." }, 503);
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return json({ ok: false, error: "Invalid JSON body." }, 400);
  }

  const parsed = blockingImportPayloadSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json(
      {
        ok: false,
        error: "Invalid blocking import payload.",
        details: parsed.error.issues.slice(0, 5).map((i) => i.message),
      },
      400
    );
  }

  const tenantSlug = (
    parsed.data.tenant ||
    req.nextUrl.searchParams.get("tenant") ||
    ""
  ).trim();
  if (!tenantSlug) {
    return json({ ok: false, error: "tenant is required (body.tenant or ?tenant=slug)." }, 400);
  }

  // Fail-closed auth: allow either timing-safe BLOCKING_IMPORT_TOKEN Bearer header
  // or a logged-in staff/admin session with manage_casting permission.
  const tokenAuthorized = hasValidImportBearerToken(
    req.headers.get("authorization"),
    process.env.BLOCKING_IMPORT_TOKEN
  );

  // Reject unauthenticated requests before hitting the database (prevents tenant/show enumeration).
  if (!tokenAuthorized) {
    const session = await auth();
    if (!session?.user?.email) {
      return json(
        { ok: false, error: "Unauthorized. Provide a valid Bearer token or sign in as staff." },
        401
      );
    }
  }

  try {
    const db = getDb();
    const [org] = await db
      .select()
      .from(schema.organizations)
      .where(eq(schema.organizations.slug, tenantSlug))
      .limit(1);
    if (!org) {
      return json({ ok: false, error: `Organization "${tenantSlug}" not found.` }, 404);
    }

    let prod: typeof schema.productions.$inferSelect | null = null;
    if (parsed.data.productionId !== undefined) {
      const [byId] = await db
        .select()
        .from(schema.productions)
        .where(
          and(
            eq(schema.productions.organizationId, org.id),
            eq(schema.productions.id, parsed.data.productionId)
          )
        )
        .limit(1);
      if (byId) {
        prod = byId;
      } else {
        const [byBaserow] = await db
          .select()
          .from(schema.productions)
          .where(
            and(
              eq(schema.productions.organizationId, org.id),
              eq(schema.productions.baserowId, parsed.data.productionId)
            )
          )
          .limit(1);
        prod = byBaserow ?? null;
      }
    } else if (parsed.data.productionTitle) {
      const [byTitle] = await db
        .select()
        .from(schema.productions)
        .where(
          and(
            eq(schema.productions.organizationId, org.id),
            eq(schema.productions.title, parsed.data.productionTitle)
          )
        )
        .limit(1);
      prod = byTitle ?? null;
    }

    if (!prod) {
      return json({ ok: false, error: "Production not found in tenant." }, 404);
    }

    const externalProdId = prod.baserowId ?? prod.id;
    if (!tokenAuthorized) {
      const authResult = await requirePermission(tenantSlug, "manage_casting", externalProdId);
      if (!authResult.ok) {
        return json(
          { ok: false, error: authResult.error || "Unauthorized." },
          authResult.error?.toLowerCase().includes("sign in") ? 401 : 403
        );
      }
    }

    const dbScenes = await db
      .select({
        id: schema.scenes.id,
        baserowId: schema.scenes.baserowId,
        sceneName: schema.scenes.sceneName,
      })
      .from(schema.scenes)
      .where(
        and(
          eq(schema.scenes.organizationId, org.id),
          eq(schema.scenes.productionId, prod.id)
        )
      );

    const updated: Array<{ id: number; sceneName: string; beatCount: number }> = [];
    const skipped: string[] = [];

    for (const item of parsed.data.scenes) {
      const target = dbScenes.find((s) => {
        if (item.sceneId !== undefined) {
          return s.id === item.sceneId || s.baserowId === item.sceneId;
        }
        return s.sceneName === item.sceneName;
      });

      if (!target) {
        skipped.push(item.sceneName || `sceneId:${item.sceneId}`);
        continue;
      }

      const normalized = normalizeBlockingData(item.blockingData);
      await db
        .update(schema.scenes)
        .set({ blockingData: normalized })
        .where(eq(schema.scenes.id, target.id));

      updated.push({
        id: target.id,
        sceneName: target.sceneName,
        beatCount: normalized.beats.length,
      });
    }

    revalidatePath(`/${tenantSlug}/production/${externalProdId}/blocking`);
    revalidatePath(`/${tenantSlug}/production/active/blocking`);

    return json({
      ok: true,
      tenant: tenantSlug,
      productionId: externalProdId,
      productionTitle: prod.title,
      updatedCount: updated.length,
      skippedCount: skipped.length,
      updated,
      skipped,
    });
  } catch (error) {
    console.error(
      "POST /api/admin/blocking/import failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return json({ ok: false, error: "Unable to import blocking data right now." }, 500);
  }
}
