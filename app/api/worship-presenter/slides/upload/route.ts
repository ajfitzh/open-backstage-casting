// app/api/worship-presenter/slides/upload/route.ts
// Protected DigitalOcean Spaces upload route for Milestone H3 Sermon Slide Decks
// (PNG, JPG, WebP, PDF, MP4, WebM). Guarded with requirePermission(tenant, "manage_casting")
// and stored privately for authorized `/api/media/...` delivery.

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requirePermission } from "@/app/lib/auth-guard";
import { encodeMediaKeyToUrl } from "@/app/lib/spaces-media";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";

export const dynamic = "force-dynamic";

const ALLOWED_SLIDE_MIME_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "video/mp4": "mp4",
  "video/webm": "webm",
};

const MAX_SLIDE_FILE_BYTES = 15 * 1024 * 1024; // 15 MB for images/PDF
const MAX_VIDEO_FILE_BYTES = 100 * 1024 * 1024; // 100 MB for MP4/WebM clips

function createSpacesClient(): { client: S3Client; bucket: string } | null {
  const bucket = (process.env.DO_SPACES_BUCKET || "").trim();
  const accessKeyId = (process.env.DO_SPACES_KEY || "").trim();
  const secretAccessKey = (process.env.DO_SPACES_SECRET || "").trim();
  if (!bucket || !accessKeyId || !secretAccessKey) return null;

  const rawEndpoint = process.env.DO_SPACES_ENDPOINT || "nyc3.digitaloceanspaces.com";
  const cleanEndpoint = rawEndpoint.replace(/^https?:\/\//, "").replace(/\/+$/, "");

  const client = new S3Client({
    region: process.env.DO_SPACES_REGION || "us-east-1",
    endpoint: `https://${cleanEndpoint}`,
    credentials: { accessKeyId, secretAccessKey },
  });

  return { client, bucket };
}

function jsonNoStore(body: Record<string, unknown>, status: number): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

function validateTenantHostAndAccess(req: NextRequest, rawTenant: string): {
  ok: true;
  safeTenant: string;
} | {
  ok: false;
  response: NextResponse;
} {
  const tenant = rawTenant.trim().toLowerCase();
  if (!tenant) {
    return {
      ok: false,
      response: jsonNoStore({ error: "Valid tenant is required." }, 400),
    };
  }

  const hostTenant = extractTenantFromHost(req.headers.get("host") || "");
  if (hostTenant && hostTenant.toLowerCase() !== tenant) {
    return {
      ok: false,
      response: jsonNoStore({ error: "Upload tenant does not match the request host." }, 403),
    };
  }

  const safeTenant = tenant.replace(/[^a-z0-9_-]/g, "");
  if (!safeTenant) {
    return {
      ok: false,
      response: jsonNoStore({ error: "Valid tenant is required." }, 400),
    };
  }

  return { ok: true, safeTenant };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const contentTypeHeader = (req.headers.get("content-type") || "").toLowerCase();

  // Presigned PUT JSON flow (aligned with `/api/upload`)
  if (contentTypeHeader.includes("application/json")) {
    let body: {
      tenant?: unknown;
      filename?: unknown;
      fileType?: unknown;
      contentType?: unknown;
      sizeBytes?: unknown;
    };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return jsonNoStore({ error: "Invalid JSON request body." }, 400);
    }

    const rawTenant = typeof body.tenant === "string" ? body.tenant : "";
    const tenantCheck = validateTenantHostAndAccess(req, rawTenant);
    if (!tenantCheck.ok) return tenantCheck.response;
    const tenant = tenantCheck.safeTenant;

    const guard = await requirePermission(tenant, "manage_casting");
    if (!guard.ok) {
      const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
      return jsonNoStore({ error: guard.error }, status);
    }

    const filename = typeof body.filename === "string" ? body.filename.trim() : "";
    if (!filename) {
      return jsonNoStore({ error: "Slide filename is required." }, 400);
    }

    const suppliedType =
      typeof body.fileType === "string"
        ? body.fileType
        : typeof body.contentType === "string"
          ? body.contentType
          : "";
    const normalizedType = suppliedType.split(";")[0].trim().toLowerCase();
    const ext = ALLOWED_SLIDE_MIME_TYPES[normalizedType];
    if (!ext) {
      return jsonNoStore(
        { error: "Only PNG, JPG, WebP images, PDF, MP4, or WebM files are supported." },
        400
      );
    }

    const isVideo = normalizedType.startsWith("video/");
    const maxBytes = isVideo ? MAX_VIDEO_FILE_BYTES : MAX_SLIDE_FILE_BYTES;
    const sizeBytes = Number(body.sizeBytes);
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes <= 0 || sizeBytes > maxBytes) {
      return jsonNoStore(
        {
          error: isVideo
            ? "Video file must be between 1 byte and 100 MB."
            : "Slide file must be between 1 byte and 15 MB.",
        },
        400
      );
    }

    const spaces = createSpacesClient();
    if (!spaces) {
      return jsonNoStore({ error: "DigitalOcean Spaces credentials are not configured." }, 503);
    }

    const key = `tenants/${tenant}/present-slides/${Date.now()}-${crypto.randomUUID()}.${ext}`;
    const command = new PutObjectCommand({
      Bucket: spaces.bucket,
      Key: key,
      ContentType: normalizedType,
      ContentLength: sizeBytes,
      ACL: "private",
    });
    const uploadUrl = await getSignedUrl(spaces.client, command, { expiresIn: 600 });
    const mediaUrl = encodeMediaKeyToUrl(key);

    return jsonNoStore(
      {
        ok: true,
        method: "PUT",
        uploadUrl,
        url: mediaUrl,
        publicUrl: mediaUrl,
        key,
        objectKey: key,
        acl: "private",
        headers: {
          "Content-Type": normalizedType,
          "x-amz-acl": "private",
        },
        filename,
        contentType: normalizedType,
        sizeBytes,
        expiresIn: 600,
      },
      200
    );
  }

  // Legacy multipart/form-data upload path (now writes privately + returns `/api/media/...`)
  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return jsonNoStore({ error: "Expected JSON or multipart/form-data payload." }, 400);
  }

  const tenantCheck = validateTenantHostAndAccess(req, String(formData.get("tenant") || ""));
  if (!tenantCheck.ok) return tenantCheck.response;
  const tenant = tenantCheck.safeTenant;

  const guard = await requirePermission(tenant, "manage_casting");
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return jsonNoStore({ error: guard.error }, status);
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return jsonNoStore({ error: "Slide or video file is required." }, 400);
  }

  const normalizedType = file.type.split(";")[0].trim().toLowerCase();
  const ext = ALLOWED_SLIDE_MIME_TYPES[normalizedType];
  if (!ext) {
    return jsonNoStore(
      { error: "Only PNG, JPG, WebP images, PDF, MP4, or WebM files are supported." },
      400
    );
  }

  const isVideo = normalizedType.startsWith("video/");
  const maxBytes = isVideo ? MAX_VIDEO_FILE_BYTES : MAX_SLIDE_FILE_BYTES;
  if (file.size <= 0 || file.size > maxBytes) {
    return jsonNoStore(
      {
        error: isVideo
          ? "Video file must be between 1 byte and 100 MB."
          : "Slide file must be between 1 byte and 15 MB.",
      },
      400
    );
  }

  const spaces = createSpacesClient();
  if (!spaces) {
    return jsonNoStore(
      { error: "DigitalOcean Spaces credentials are not configured." },
      503
    );
  }

  const key = `tenants/${tenant}/present-slides/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  await spaces.client.send(
    new PutObjectCommand({
      Bucket: spaces.bucket,
      Key: key,
      Body: buffer,
      ContentType: normalizedType,
      ACL: "private",
      CacheControl: "private, no-store",
    })
  );

  const mediaUrl = encodeMediaKeyToUrl(key);

  return jsonNoStore(
    {
      ok: true,
      url: mediaUrl,
      publicUrl: mediaUrl,
      key,
      objectKey: key,
      acl: "private",
      filename: file.name,
      contentType: normalizedType,
      sizeBytes: file.size,
    },
    200
  );
}
