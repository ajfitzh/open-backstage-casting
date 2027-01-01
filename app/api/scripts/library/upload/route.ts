import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { createOrgScriptLibraryItemPg } from "@/app/lib/db/script-library-repo";
import { scriptLibraryStatusSchema } from "@/app/lib/script-library-validation";
import {
  DEFAULT_GEMINI_SCRIPT_MODEL,
  ingestScriptPdf,
} from "@/app/lib/script-pdf-ingestion";
import { isPostgresEnabled } from "@/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const ALLOWED_GEMINI_MODELS = new Set(["gemini-2.5-flash", "gemini-2.5-pro"]);

export async function POST(req: NextRequest) {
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
    (typeof formData.get("tenant") === "string" ? (formData.get("tenant") as string) : "") ||
    req.nextUrl.searchParams.get("tenant") ||
    "";
  const tenant = rawTenant.trim().toLowerCase();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant slug is required." }, { status: 400 });
  }

  const authz = await requirePermission(tenant, "manage_casting");
  if (!authz.ok) {
    const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
    return NextResponse.json({ error: authz.error }, { status });
  }

  if (!isPostgresEnabled()) {
    return NextResponse.json(
      { error: "PostgreSQL (DATABASE_URL) must be configured to upload scripts." },
      { status: 503 }
    );
  }

  const geminiApiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!geminiApiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not set on the server." },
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

  const fileName = (
    "name" in uploaded && typeof uploaded.name === "string" ? uploaded.name : "script.pdf"
  ).trim();
  const isPdf =
    (uploaded.type || "").toLowerCase() === "application/pdf" ||
    fileName.toLowerCase().endsWith(".pdf");
  if (!isPdf) {
    return NextResponse.json(
      { error: "Only PDF files (.pdf) are supported for script ingestion." },
      { status: 400 }
    );
  }
  if (uploaded.size <= 0) {
    return NextResponse.json({ error: "Uploaded PDF file is empty." }, { status: 400 });
  }
  if (uploaded.size > MAX_PDF_BYTES) {
    return NextResponse.json({ error: "PDF exceeds the 50 MB upload limit." }, { status: 413 });
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) {
    return NextResponse.json({ error: "Organization not found." }, { status: 404 });
  }

  const titleInput =
    typeof formData.get("title") === "string" ? (formData.get("title") as string).trim() : "";
  const authorInput =
    typeof formData.get("author") === "string" ? (formData.get("author") as string).trim() : "";
  const notesInput =
    typeof formData.get("notes") === "string" ? (formData.get("notes") as string).trim() : "";
  const tagsInput =
    typeof formData.get("tags") === "string" ? (formData.get("tags") as string) : "";
  const rawStatus =
    typeof formData.get("status") === "string" ? (formData.get("status") as string).trim() : "idea";
  const parsedStatus = scriptLibraryStatusSchema.safeParse(rawStatus);
  const status = parsedStatus.success ? parsedStatus.data : "idea";

  const requestedModel =
    typeof formData.get("model") === "string" ? (formData.get("model") as string).trim() : "";
  const model = ALLOWED_GEMINI_MODELS.has(requestedModel)
    ? requestedModel
    : DEFAULT_GEMINI_SCRIPT_MODEL;

  const fallbackTitle =
    titleInput || fileName.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim() || "Untitled Script";

  try {
    const buffer = new Uint8Array(await uploaded.arrayBuffer());
    const result = await ingestScriptPdf(buffer, {
      productionId: "library",
      showTitleHint: fallbackTitle,
      licenseStatus: "licensed",
      apiKey: geminiApiKey,
      model,
    });

    const item = await createOrgScriptLibraryItemPg({
      organizationId: org.id,
      title: titleInput || result.document.showTitle || fallbackTitle,
      author: authorInput || null,
      status,
      tags: tagsInput,
      notes: notesInput || null,
      uploadedByEmail: authz.user?.email ?? null,
      document: result.document,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    console.error("POST /api/scripts/library/upload failed:", error);
    const message = error instanceof Error ? error.message : "Unable to ingest script PDF.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
