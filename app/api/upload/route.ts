import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  S3Client,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requireAuthenticatedUser } from "@/app/lib/auth-guard";
import { getUserProfile } from "@/app/lib/baserow";
import { inferUploadMimeType } from "@/app/lib/audition-workflow-helpers";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";
import { validateUploadRequest } from "@/app/lib/upload-validation";
import { validateUploadSize } from "@/app/lib/upload-policy";
import {
  encodeMediaKeyToUrl,
  isSensitiveUploadFolder,
} from "@/app/lib/spaces-media";

const rawEndpoint =
  process.env.DO_SPACES_ENDPOINT ||
  "nyc3.digitaloceanspaces.com";

const cleanEndpoint = rawEndpoint.replace(
  /^https?:\/\//,
  ""
);

function createSpacesClient(): S3Client {
  return new S3Client({
    region: process.env.DO_SPACES_REGION || "us-east-1",
    endpoint: `https://${cleanEndpoint}`,
    credentials: {
      accessKeyId: process.env.DO_SPACES_KEY || "",
      secretAccessKey:
        process.env.DO_SPACES_SECRET || "",
    },
  });
}

function sanitizePrefixSegment(
  value: unknown
): string {
  if (typeof value !== "string") return "";

  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 48);
}

/**
 * General authenticated asset-upload endpoint.
 *
 * Public/guest audition uploads use /api/auditions/upload with a signed,
 * tenant/production-scoped intent instead.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse> {
  try {
    const authResult =
      await requireAuthenticatedUser();

    if (!authResult.ok) {
      return NextResponse.json(
        { error: authResult.error },
        { status: 401 }
      );
    }

    const { resolveRequestTenant } = await import("@/app/lib/demo-tenant");
    const hostTenant = await resolveRequestTenant(request);

    if (!hostTenant) {
      return NextResponse.json(
        {
          error:
            "Uploads must be requested from an organization workspace.",
        },
        { status: 400 }
      );
    }

    const membership = await getUserProfile(
      hostTenant,
      authResult.user.email
    );

    if (!membership) {
      return NextResponse.json(
        {
          error:
            "You do not have access to this organization.",
        },
        { status: 403 }
      );
    }

    let body: {
      filename?: unknown;
      fileType?: unknown;
      contentType?: unknown;
      tenant?: unknown;
      folder?: unknown;
      sizeBytes?: unknown;
    };

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      );
    }

    const suppliedTenant =
      typeof body.tenant === "string"
        ? body.tenant.trim().toLowerCase()
        : "";

    if (
      suppliedTenant &&
      suppliedTenant !== hostTenant
    ) {
      return NextResponse.json(
        {
          error:
            "Upload tenant does not match the request host.",
        },
        { status: 403 }
      );
    }

    const filename =
      typeof body.filename === "string"
        ? body.filename
        : "";

    const suppliedType =
      typeof body.fileType === "string"
        ? body.fileType
        : typeof body.contentType === "string"
        ? body.contentType
        : "";

    const resolvedType = inferUploadMimeType(
      filename,
      suppliedType
    );

    const validation = validateUploadRequest(
      filename,
      resolvedType
    );

    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error },
        { status: 400 }
      );
    }

    const sizeValidation = validateUploadSize(
      validation.contentType,
      body.sizeBytes
    );

    if (!sizeValidation.ok) {
      return NextResponse.json(
        { error: sizeValidation.error },
        { status: 400 }
      );
    }

    const allowedFolders = new Set([
      "uploads",
      "gallery",
      "blocking-audio",
      "auditions",
      "headshots",
      "posters",
    ]);
    const requestedFolder =
      sanitizePrefixSegment(body.folder) ||
      "uploads";

    if (!allowedFolders.has(requestedFolder)) {
      return NextResponse.json(
        { error: "Unsupported upload folder." },
        { status: 400 }
      );
    }

    if (
      !process.env.DO_SPACES_BUCKET ||
      !process.env.DO_SPACES_KEY ||
      !process.env.DO_SPACES_SECRET
    ) {
      return NextResponse.json(
        {
          error:
            "Cloud storage is not configured on this server.",
        },
        { status: 503 }
      );
    }

    const nonce = crypto
      .randomBytes(8)
      .toString("hex");

    const objectKey = [
      "tenants",
      hostTenant,
      requestedFolder,
      `${Date.now()}-${nonce}-${validation.safeFilename}`,
    ].join("/");

    const client = createSpacesClient();

    const isPrivateFolder = isSensitiveUploadFolder(
      requestedFolder
    );
    const acl = isPrivateFolder
      ? "private"
      : "public-read";

    const command = new PutObjectCommand({
      Bucket: process.env.DO_SPACES_BUCKET,
      Key: objectKey,
      ContentType: validation.contentType,
      ContentLength: sizeValidation.sizeBytes,
      ACL: acl,
    });

    const uploadUrl = await getSignedUrl(
      client,
      command,
      { expiresIn: 600 }
    );

    const publicUrl = isPrivateFolder
      ? encodeMediaKeyToUrl(objectKey)
      : `https://${process.env.DO_SPACES_BUCKET}.` +
        `${cleanEndpoint}/${objectKey}`;

    const headers: Record<string, string> = {
      "Content-Type": validation.contentType,
      "x-amz-acl": acl,
    };

    const response = NextResponse.json({
      method: "PUT",
      uploadUrl,
      publicUrl,
      objectKey,
      acl,
      headers,
      contentType: validation.contentType,
      expiresIn: 600,
    });

    response.headers.set(
      "Cache-Control",
      "no-store, private"
    );

    return response;
  } catch (error) {
    console.error(
      "[AuthenticatedUpload] Presign failed:",
      error
    );

    return NextResponse.json(
      { error: "Failed to prepare upload." },
      { status: 500 }
    );
  }
}
