import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import { getShowByIdPg } from "@/app/lib/db/productions-repo";
import { persistIngestedScriptPg } from "@/app/lib/db/script-ingestion-repo";
import {
  DEFAULT_GEMINI_SCRIPT_MODEL,
  ingestScriptPdf,
  type ScriptIngestionProgressEvent,
} from "@/app/lib/script-pdf-ingestion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50 MB
const ALLOWED_GEMINI_MODELS = new Set([
  "gemini-2.5-flash",
  "gemini-2.5-pro",
]);

export async function POST(
  req: NextRequest,
  context: {
    params: Promise<{ productionId: string }> | { productionId: string };
  }
) {
  const { productionId: rawProductionId } = await context.params;
  const productionId = Number(rawProductionId);

  if (!Number.isInteger(productionId) || productionId <= 0) {
    return NextResponse.json(
      { error: "A valid numeric productionId is required." },
      { status: 400 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data upload payload." },
      { status: 400 }
    );
  }

  const rawTenant =
    (typeof formData.get("tenant") === "string"
      ? (formData.get("tenant") as string)
      : "") ||
    req.nextUrl.searchParams.get("tenant") ||
    process.env.DEFAULT_TENANT_SLUG ||
    "";
  const tenant = rawTenant.trim().toLowerCase();

  if (!tenant) {
    return NextResponse.json(
      { error: "Tenant slug is required." },
      { status: 400 }
    );
  }

  // Enforce authenticated Admin / Director / Stage Manager RBAC
  const authz = await requirePermission(tenant, "manage_casting", productionId);
  if (!authz.ok) {
    const status = authz.error.toLowerCase().startsWith("unauthorized")
      ? 401
      : 403;
    return NextResponse.json({ error: authz.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      {
        error:
          "PostgreSQL (DATABASE_URL) must be configured to persist ingested scripts.",
      },
      { status: 503 }
    );
  }

  const geminiApiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!geminiApiKey) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not set on the server. Add GEMINI_API_KEY to your environment variables and try again.",
      },
      { status: 503 }
    );
  }

  const uploaded = formData.get("file");
  if (!uploaded || typeof uploaded === "string" || typeof uploaded.arrayBuffer !== "function") {
    return NextResponse.json(
      { error: "Please attach a PDF file under the `file` field." },
      { status: 400 }
    );
  }

  const fileName = ("name" in uploaded && typeof uploaded.name === "string"
    ? uploaded.name
    : "script.pdf"
  ).trim();
  const mimeType = (uploaded.type || "").toLowerCase();
  const isPdf =
    mimeType === "application/pdf" ||
    fileName.toLowerCase().endsWith(".pdf");

  if (!isPdf) {
    return NextResponse.json(
      { error: "Only PDF files (.pdf) are supported for script ingestion." },
      { status: 400 }
    );
  }

  if (uploaded.size <= 0) {
    return NextResponse.json(
      { error: "Uploaded PDF file is empty." },
      { status: 400 }
    );
  }

  if (uploaded.size > MAX_PDF_BYTES) {
    return NextResponse.json(
      { error: "PDF exceeds the 50 MB upload limit." },
      { status: 413 }
    );
  }

  const showRow = await getShowByIdPg(tenant, productionId).catch(() => null);
  if (!showRow) {
    return NextResponse.json(
      { error: `Production #${productionId} was not found in tenant "${tenant}".` },
      { status: 404 }
    );
  }

  const syncScenes = formData.get("syncScenes") !== "false";
  const populateRoles = formData.get("populateRoles") !== "false";
  const requestedModel =
    typeof formData.get("model") === "string"
      ? (formData.get("model") as string).trim()
      : "";
  const model = ALLOWED_GEMINI_MODELS.has(requestedModel)
    ? requestedModel
    : process.env.GEMINI_SCRIPT_MODEL?.trim() || DEFAULT_GEMINI_SCRIPT_MODEL;

  const explicitTitleHint =
    typeof formData.get("showTitle") === "string"
      ? (formData.get("showTitle") as string).trim()
      : "";
  const showTitleHint = explicitTitleHint || showRow.title;

  const pdfBytes = new Uint8Array(await uploaded.arrayBuffer());
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const sendSse = (
        event: "progress" | "complete" | "error",
        data: unknown
      ) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      try {
        const ingested = await ingestScriptPdf(pdfBytes, {
          productionId: showRow.id,
          showTitleHint,
          licenseStatus: "licensed",
          apiKey: geminiApiKey,
          model,
          onProgress: (progressEvent: ScriptIngestionProgressEvent) => {
            sendSse("progress", progressEvent);
          },
        });

        sendSse("progress", {
          stage: "persisting",
          message:
            "Validating with Zod & saving script, scenes, lines, and roles to PostgreSQL...",
          currentPage: ingested.extraction.totalPages,
          totalPages: ingested.extraction.totalPages,
          scenesDetected: ingested.summary.scenesCount,
          charactersDetected: ingested.summary.characters.map(
            (c) => c.scriptName
          ),
          scannedFallbackPages: ingested.extraction.scannedPageNumbers,
        } satisfies ScriptIngestionProgressEvent);

        const persisted = await persistIngestedScriptPg({
          tenantSlug: tenant,
          productionId: showRow.id,
          document: ingested.document,
          syncScenes,
          populateRoles,
          saveFallbackJson: true,
        });

        try {
          revalidatePath(`/${tenant}/production/${showRow.id}/script`);
          revalidatePath(`/${tenant}/production/${showRow.id}/blocking`);
          revalidatePath(`/production/${showRow.id}/script`);
          revalidatePath(`/production/${showRow.id}/blocking`);
        } catch {
          // Best-effort cache invalidation
        }

        sendSse("complete", {
          summary: {
            ...ingested.summary,
            scenesSyncedCount: persisted.scenesSyncedCount,
            linesSyncedCount: persisted.linesSyncedCount,
            rolesCreatedCount: persisted.rolesCreatedCount,
            rolesMatchedCount: persisted.rolesMatchedCount,
          },
          scriptUrl: `/production/${showRow.id}/script`,
          blockingUrl: `/production/${showRow.id}/blocking?view=3d`,
        });
      } catch (err) {
        console.error(
          `POST /api/productions/${productionId}/script/upload error:`,
          err
        );
        const message =
          err instanceof Error
            ? err.message
            : "Unexpected error while parsing script PDF.";
        sendSse("error", { error: message });
      } finally {
        if (!closed) {
          closed = true;
          controller.close();
        }
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
