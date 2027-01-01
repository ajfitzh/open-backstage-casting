import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import { auth } from "@/auth";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { createPresignedMediaGetUrl } from "@/app/lib/spaces-media";
import {
  isPrivateSpacesConfigured,
  writePrivateSpacesBinary,
} from "@/app/lib/spaces-private";
import {
  SCRIPT_SCAN_JOB_STATUSES,
  canCreateScanJob,
  canManageScanQueue,
  createScanJobSchema,
  deriveDuplicateOfSlug,
  patchScanJobSchema,
  sanitizeUploadFilename,
  slugifyScanName,
  type ScriptScanJobStatus,
  type ScriptScanSourceType,
} from "@/app/lib/script-scan-queue-validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };
const MAX_SINGLE_FILE_BYTES = 50 * 1024 * 1024;
const MAX_UPLOAD_FILES = 150;
const SIGNED_URL_TTL_SEC = 3600;

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(req: NextRequest) {
  let userEmail: string | null = null;
  let sessionRole: string | null = null;
  let bearerTenant: string | null = null;

  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    try {
      const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
      userEmail = bearer.email.trim().toLowerCase();
      sessionRole = bearer.role || null;
      bearerTenant = bearer.tenant.trim().toLowerCase();
    } catch (err) {
      if (err instanceof MobileAuthError) {
        return json({ ok: false, error: err.message }, err.status);
      }
      return json({ ok: false, error: "Invalid authorization token." }, 401);
    }
  } else {
    const session = await auth();
    userEmail = session?.user?.email?.trim().toLowerCase() || null;
    sessionRole = (session?.user as { role?: string } | undefined)?.role ?? null;
  }

  if (!userEmail) {
    return json({ ok: false, error: "Sign in to submit a script scan." }, 401);
  }

  const contentType = (req.headers.get("content-type") || "").toLowerCase();

  let tenantSlug = "";
  let showTitle = "";
  let editionLabel: string | null = null;
  let permissionsConfirmed = false;
  let sourceType: ScriptScanSourceType = "pdf";
  let sourceObjectKeys: string[] = [];

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return json({ ok: false, error: "Invalid multipart/form-data upload." }, 400);
    }

    tenantSlug = (
      (typeof formData.get("tenant") === "string" ? (formData.get("tenant") as string) : "") ||
      req.nextUrl.searchParams.get("tenant") ||
      bearerTenant ||
      ""
    )
      .trim()
      .toLowerCase();
    showTitle =
      typeof formData.get("showTitle") === "string"
        ? (formData.get("showTitle") as string).trim()
        : "";
    const rawEdition = formData.get("editionLabel");
    if (typeof rawEdition === "string" && rawEdition.trim()) {
      editionLabel = rawEdition.trim().slice(0, 120);
    }
    const rawPerm = formData.get("permissionsConfirmed");
    permissionsConfirmed = rawPerm === "true" || rawPerm === "on" || rawPerm === "1";

    if (!tenantSlug) return json({ ok: false, error: "tenant is required." }, 400);
    if (!showTitle) return json({ ok: false, error: "Show title is required." }, 400);
    if (!permissionsConfirmed) {
      return json(
        {
          ok: false,
          error: "You must confirm you have permission/licensing to scan and process this script.",
        },
        400
      );
    }

    const profile = await getTenantAccessProfilePg(tenantSlug, userEmail);
    if (
      !canCreateScanJob({
        authenticated: true,
        isOrgMember: Boolean(profile),
        sessionRole,
      })
    ) {
      return json({ ok: false, error: "You do not have access to this organization." }, 403);
    }

    if (!isPrivateSpacesConfigured()) {
      return json({ ok: false, error: "Spaces storage is not configured on this server." }, 503);
    }

    const files = [...formData.getAll("file"), ...formData.getAll("files")]
      .filter((entry): entry is File => typeof entry !== "string" && typeof entry?.arrayBuffer === "function");

    if (files.length === 0) {
      return json({ ok: false, error: "Attach a PDF or one or more page photos." }, 400);
    }
    if (files.length > MAX_UPLOAD_FILES) {
      return json({ ok: false, error: `Maximum ${MAX_UPLOAD_FILES} files per upload.` }, 400);
    }

    const hasPdf = files.some(
      (f) => f.type.toLowerCase() === "application/pdf" || f.name.toLowerCase().endsWith(".pdf")
    );
    const hasImage = files.some((f) => f.type.toLowerCase().startsWith("image/") || /\.(?:jpe?g|png|webp|heic|heif)$/i.test(f.name));
    if (!hasPdf && !hasImage) {
      return json({ ok: false, error: "Only PDF or image files are supported." }, 400);
    }
    sourceType = hasPdf && files.length === 1 ? "pdf" : "images";

    const jobFolder = `tenants/${tenantSlug}/uploads/script-scans/${slugifyScanName(showTitle)}-${Date.now()}`;
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size <= 0) {
        return json({ ok: false, error: `File "${file.name}" is empty.` }, 400);
      }
      if (file.size > MAX_SINGLE_FILE_BYTES) {
        return json({ ok: false, error: `File "${file.name}" exceeds 50 MB.` }, 413);
      }
      const fallbackExt =
        file.type.toLowerCase() === "application/pdf" ? ".pdf" : ".jpg";
      const safeName = sanitizeUploadFilename(file.name, i, fallbackExt);
      const key = `${jobFolder}/${safeName}`;
      const bytes = new Uint8Array(await file.arrayBuffer());
      await writePrivateSpacesBinary(key, bytes, file.type || "application/octet-stream");
      sourceObjectKeys.push(key);
    }
  } else {
    const rawBody = await req.json().catch(() => null);
    const parsed = createScanJobSchema.safeParse(rawBody);
    if (!parsed.success) {
      return json(
        { ok: false, error: parsed.error.issues[0]?.message || "Invalid scan job payload." },
        400
      );
    }
    tenantSlug = parsed.data.tenant.toLowerCase();
    showTitle = parsed.data.showTitle;
    editionLabel = parsed.data.editionLabel?.trim() || null;
    permissionsConfirmed = parsed.data.permissionsConfirmed;
    sourceType = parsed.data.sourceType;
    sourceObjectKeys = parsed.data.sourceObjectKeys;

    const profile = await getTenantAccessProfilePg(tenantSlug, userEmail);
    if (
      !canCreateScanJob({
        authenticated: true,
        isOrgMember: Boolean(profile),
        sessionRole,
      })
    ) {
      return json({ ok: false, error: "You do not have access to this organization." }, 403);
    }
  }

  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "Database is not enabled." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    return json({ ok: false, error: "Organization not found." }, 404);
  }

  try {
    const db = getDb();
    const [personRow] = await db
      .select({ id: schema.people.id })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, org.id),
          eq(schema.people.email, userEmail)
        )
      )
      .limit(1);

    const [inserted] = await db
      .insert(schema.scriptScanJobs)
      .values({
        organizationId: org.id,
        submittedByPersonId: personRow?.id ?? null,
        submittedByEmail: userEmail,
        showTitle,
        editionLabel,
        permissionsConfirmed,
        sourceType,
        sourceObjectKeys,
        status: "queued",
      })
      .returning();

    return json({ ok: true, id: inserted.id, job: inserted }, 201);
  } catch (error) {
    console.error(
      "POST /api/scripts/scan-queue failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return json({ ok: false, error: "Unable to queue script scan right now." }, 500);
  }
}

export async function GET(req: NextRequest) {
  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));
  const tenantSlug = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenantSlug) {
    return json({ ok: false, error: "tenant is required (?tenant=slug)." }, 400);
  }

  let authenticated = false;
  let userEmail: string | null = null;
  let sessionRole: string | null = null;
  let tenantRoles: string[] | null = null;

  if (!tokenAuthorized) {
    const session = await auth();
    userEmail = session?.user?.email?.trim().toLowerCase() || null;
    if (!userEmail) {
      return json({ ok: false, error: "Unauthorized." }, 401);
    }
    authenticated = true;
    sessionRole = (session?.user as { role?: string } | undefined)?.role ?? null;
    const profile = await getTenantAccessProfilePg(tenantSlug, userEmail);
    tenantRoles = profile?.roles ?? null;
  }

  const isManager = canManageScanQueue({
    tokenAuthorized,
    authenticated,
    sessionRole,
    tenantRoles,
  });

  if (!isManager) {
    return json({ ok: false, error: "Forbidden: staff or admin access required." }, 403);
  }

  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "Database is not enabled." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    return json({ ok: false, error: "Organization not found." }, 404);
  }

  const rawStatus = (req.nextUrl.searchParams.get("status") || "all").trim().toLowerCase();
  const statusFilter = (SCRIPT_SCAN_JOB_STATUSES as readonly string[]).includes(rawStatus)
    ? (rawStatus as ScriptScanJobStatus)
    : rawStatus === "all"
    ? null
    : null;
  if (rawStatus !== "all" && !statusFilter) {
    return json(
      { ok: false, error: "Invalid status filter. Use queued, processing, ready, failed, or all." },
      400
    );
  }

  try {
    const db = getDb();
    const whereClause = statusFilter
      ? and(
          eq(schema.scriptScanJobs.organizationId, org.id),
          eq(schema.scriptScanJobs.status, statusFilter)
        )
      : eq(schema.scriptScanJobs.organizationId, org.id);

    const rows = await db
      .select()
      .from(schema.scriptScanJobs)
      .where(whereClause)
      .orderBy(desc(schema.scriptScanJobs.createdAt), desc(schema.scriptScanJobs.id))
      .limit(100);

    const hashes = [
      ...new Set(
        rows
          .map((row) => row.contentHash?.trim().toLowerCase() || "")
          .filter(Boolean)
      ),
    ];
    const librarySlugByHash = new Map<string, string>();
    if (hashes.length > 0) {
      const libraryMatches = await db
        .select({
          title: schema.orgScriptLibrary.title,
          contentHash: schema.orgScriptLibrary.contentHash,
        })
        .from(schema.orgScriptLibrary)
        .where(
          and(
            eq(schema.orgScriptLibrary.organizationId, org.id),
            inArray(schema.orgScriptLibrary.contentHash, hashes)
          )
        );
      for (const match of libraryMatches) {
        const hashKey = match.contentHash?.trim().toLowerCase();
        if (hashKey && !librarySlugByHash.has(hashKey)) {
          librarySlugByHash.set(hashKey, slugifyScanName(match.title));
        }
      }
    }

    const jobs = await Promise.all(
      rows.map(async (row) => {
        const keys = Array.isArray(row.sourceObjectKeys) ? row.sourceObjectKeys : [];
        let downloadUrls: Array<{ key: string; url: string }> = [];
        if (isPrivateSpacesConfigured() && keys.length > 0 && (row.status === "queued" || row.status === "processing")) {
          downloadUrls = await Promise.all(
            keys.map(async (key) => ({
              key,
              url: await createPresignedMediaGetUrl(key, SIGNED_URL_TTL_SEC),
            }))
          ).catch(() => []);
        }
        const duplicateOfSlug = deriveDuplicateOfSlug(row, librarySlugByHash);
        return {
          ...row,
          editionLabel: row.editionLabel ?? null,
          contentHash: row.contentHash ?? null,
          duplicateOfSlug,
          downloadUrls,
        };
      })
    );

    return json({ ok: true, tenant: tenantSlug, count: jobs.length, jobs });
  } catch (error) {
    console.error(
      "GET /api/scripts/scan-queue failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return json({ ok: false, error: "Unable to load scan queue right now." }, 500);
  }
}

export async function PATCH(req: NextRequest) {
  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));

  let authenticated = false;
  let sessionRole: string | null = null;
  let userEmail: string | null = null;
  if (!tokenAuthorized) {
    const session = await auth();
    userEmail = session?.user?.email?.trim().toLowerCase() || null;
    if (!userEmail) {
      return json({ ok: false, error: "Unauthorized." }, 401);
    }
    authenticated = true;
    sessionRole = (session?.user as { role?: string } | undefined)?.role ?? null;
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = patchScanJobSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json(
      { ok: false, error: parsed.error.issues[0]?.message || "Invalid update payload." },
      400
    );
  }

  const tenantSlug = (
    parsed.data.tenant ||
    req.nextUrl.searchParams.get("tenant") ||
    ""
  )
    .trim()
    .toLowerCase();
  if (!tenantSlug) {
    return json({ ok: false, error: "tenant is required (body.tenant or ?tenant=slug)." }, 400);
  }

  let tenantRoles: string[] | null = null;
  if (!tokenAuthorized && userEmail) {
    const profile = await getTenantAccessProfilePg(tenantSlug, userEmail);
    tenantRoles = profile?.roles ?? null;
  }

  if (
    !canManageScanQueue({
      tokenAuthorized,
      authenticated,
      sessionRole,
      tenantRoles,
    })
  ) {
    return json({ ok: false, error: "Forbidden: staff or admin access required." }, 403);
  }

  if (!isPostgresEnabled()) {
    return json({ ok: false, error: "Database is not enabled." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    return json({ ok: false, error: "Organization not found." }, 404);
  }

  try {
    const db = getDb();
    const values: Partial<typeof schema.scriptScanJobs.$inferInsert> = {
      status: parsed.data.status,
      updatedAt: new Date(),
    };
    if (parsed.data.resultScriptSlug !== undefined) {
      values.resultScriptSlug = parsed.data.resultScriptSlug;
    }
    if (parsed.data.editionLabel !== undefined) {
      values.editionLabel = parsed.data.editionLabel?.trim() || null;
    }
    if (parsed.data.contentHash !== undefined) {
      values.contentHash = parsed.data.contentHash ?? null;
    }
    if (parsed.data.qualityScore !== undefined) {
      values.qualityScore = parsed.data.qualityScore;
    }
    if (parsed.data.errorMessage !== undefined) {
      values.errorMessage = parsed.data.errorMessage;
    }

    const [updated] = await db
      .update(schema.scriptScanJobs)
      .set(values)
      .where(
        and(
          eq(schema.scriptScanJobs.organizationId, org.id),
          eq(schema.scriptScanJobs.id, parsed.data.id)
        )
      )
      .returning();

    if (!updated) {
      return json({ ok: false, error: "Scan job not found." }, 404);
    }

    return json({ ok: true, job: updated });
  } catch (error) {
    console.error(
      "PATCH /api/scripts/scan-queue failed:",
      error instanceof Error ? error.message : "unknown"
    );
    return json({ ok: false, error: "Unable to update scan job right now." }, 500);
  }
}
