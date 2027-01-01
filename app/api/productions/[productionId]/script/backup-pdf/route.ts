import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { requireAuthenticatedUser, requirePermission } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import { encodeMediaKeyToUrl } from "@/app/lib/spaces-media";
import { getDb, isPostgresEnabled, schema } from "@/db";
import type { BackupScriptPdfMeta } from "@/db/schema/core";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PDF_BYTES = 50 * 1024 * 1024;
const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function isSpacesConfigured(): boolean {
  return Boolean(
    process.env.DO_SPACES_BUCKET?.trim() &&
      process.env.DO_SPACES_KEY?.trim() &&
      process.env.DO_SPACES_SECRET?.trim()
  );
}

function createSpacesClient(): S3Client {
  const rawEndpoint = process.env.DO_SPACES_ENDPOINT || "nyc3.digitaloceanspaces.com";
  const cleanEndpoint = rawEndpoint.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return new S3Client({
    region: process.env.DO_SPACES_REGION || "us-east-1",
    endpoint: `https://${cleanEndpoint}`,
    credentials: {
      accessKeyId: process.env.DO_SPACES_KEY || "",
      secretAccessKey: process.env.DO_SPACES_SECRET || "",
    },
  });
}

function sanitizeFileName(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 120) || "script.pdf"
  );
}

function isSafeHttpUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ productionId: string }> }
) {
  const { productionId: rawProductionId } = await context.params;
  const productionId = Number(rawProductionId);
  if (!Number.isInteger(productionId) || productionId <= 0) {
    return json({ error: "A valid numeric productionId is required." }, 400);
  }
  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ error: "tenant is required." }, 400);

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return json({ error: authResult.error }, 401);

  if (!isPostgresEnabled()) return json({ backupPdf: null });

  const profile = await getTenantAccessProfilePg(tenant, authResult.user.email);
  if (!profile) return json({ error: "Not authorized for this organization." }, 403);

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const db = getDb();
  const prod = await resolveOrgRowByPkThenBaserowId(db, schema.productions, org.id, productionId);
  if (!prod) return json({ error: "Production not found." }, 404);

  const map = org.settings?.backupScriptPdfByShow ?? {};
  const backupPdf = map[String(prod.id)] ?? map[String(productionId)] ?? null;
  return json({ backupPdf });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ productionId: string }> }
) {
  const { productionId: rawProductionId } = await context.params;
  const productionId = Number(rawProductionId);
  if (!Number.isInteger(productionId) || productionId <= 0) {
    return json({ error: "A valid numeric productionId is required." }, 400);
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return json({ error: "Expected multipart/form-data payload." }, 400);
  }

  const rawTenant =
    (typeof formData.get("tenant") === "string" ? (formData.get("tenant") as string) : "") ||
    req.nextUrl.searchParams.get("tenant") ||
    "";
  const tenant = rawTenant.trim().toLowerCase();
  if (!tenant) return json({ error: "Tenant slug is required." }, 400);

  const authz = await requirePermission(tenant, "manage_casting", productionId);
  if (!authz.ok) {
    const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
    return json({ error: authz.error }, status);
  }

  if (!isPostgresEnabled()) {
    return json({ error: "PostgreSQL (DATABASE_URL) must be configured." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const db = getDb();
  const prod = await resolveOrgRowByPkThenBaserowId(db, schema.productions, org.id, productionId);
  if (!prod) return json({ error: "Production not found." }, 404);

  const externalUrl =
    typeof formData.get("externalUrl") === "string"
      ? (formData.get("externalUrl") as string).trim()
      : "";
  const labelInput =
    typeof formData.get("fileName") === "string"
      ? (formData.get("fileName") as string).trim()
      : "";
  const uploaded = formData.get("file");

  let meta: BackupScriptPdfMeta;

  if (uploaded && typeof uploaded !== "string" && typeof uploaded.arrayBuffer === "function") {
    const rawName =
      "name" in uploaded && typeof uploaded.name === "string" ? uploaded.name : "script.pdf";
    const isPdf =
      (uploaded.type || "").toLowerCase() === "application/pdf" ||
      rawName.toLowerCase().endsWith(".pdf");
    if (!isPdf) {
      return json({ error: "Only PDF files (.pdf) are supported as backup scripts." }, 400);
    }
    if (uploaded.size <= 0) return json({ error: "Uploaded PDF file is empty." }, 400);
    if (uploaded.size > MAX_PDF_BYTES) return json({ error: "PDF exceeds the 50 MB limit." }, 413);

    if (!isSpacesConfigured()) {
      return json(
        {
          error:
            "File storage (DO_SPACES_BUCKET) is not configured on this server. Paste a Google Drive / PDF link instead.",
        },
        503
      );
    }

    const safeName = sanitizeFileName(rawName);
    const key = `${tenant}/uploads/script-backups/${prod.id}-${crypto.randomUUID()}-${safeName}`;
    const body = Buffer.from(await uploaded.arrayBuffer());
    const client = createSpacesClient();
    await client.send(
      new PutObjectCommand({
        Bucket: process.env.DO_SPACES_BUCKET!.trim(),
        Key: key,
        Body: body,
        ContentType: "application/pdf",
        ACL: "private",
      })
    );

    meta = {
      url: encodeMediaKeyToUrl(key),
      fileName: labelInput || rawName.trim() || safeName,
      storageKey: key,
      uploadedAt: new Date().toISOString(),
      uploadedByEmail: authz.user?.email ?? null,
    };
  } else if (externalUrl) {
    if (!isSafeHttpUrl(externalUrl)) {
      return json({ error: "Please enter a valid http(s) URL to the PDF or Drive file." }, 400);
    }
    meta = {
      url: externalUrl,
      fileName: labelInput || "Script PDF Link",
      storageKey: null,
      uploadedAt: new Date().toISOString(),
      uploadedByEmail: authz.user?.email ?? null,
    };
  } else {
    return json({ error: "Attach a PDF file or provide a PDF/Google Drive URL." }, 400);
  }

  const nextSettings = {
    ...(org.settings ?? {}),
    backupScriptPdfByShow: {
      ...(org.settings?.backupScriptPdfByShow ?? {}),
      [String(prod.id)]: meta,
    },
  };

  await db
    .update(schema.organizations)
    .set({
      settings: nextSettings,
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  revalidatePath(`/${tenant}/production/${prod.id}/script`);
  return json({ backupPdf: meta }, 201);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ productionId: string }> }
) {
  const { productionId: rawProductionId } = await context.params;
  const productionId = Number(rawProductionId);
  if (!Number.isInteger(productionId) || productionId <= 0) {
    return json({ error: "A valid numeric productionId is required." }, 400);
  }
  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ error: "tenant is required." }, 400);

  const authz = await requirePermission(tenant, "manage_casting", productionId);
  if (!authz.ok) {
    const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
    return json({ error: authz.error }, status);
  }

  if (!isPostgresEnabled()) return json({ error: "PostgreSQL required." }, 503);

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const db = getDb();
  const prod = await resolveOrgRowByPkThenBaserowId(db, schema.productions, org.id, productionId);
  if (!prod) return json({ error: "Production not found." }, 404);

  const nextMap = { ...(org.settings?.backupScriptPdfByShow ?? {}) };
  delete nextMap[String(prod.id)];
  delete nextMap[String(productionId)];

  await db
    .update(schema.organizations)
    .set({
      settings: { ...(org.settings ?? {}), backupScriptPdfByShow: nextMap },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  revalidatePath(`/${tenant}/production/${prod.id}/script`);
  return json({ ok: true });
}
