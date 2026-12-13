import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { S3Client } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getAuditionProduction } from "@/app/lib/baserow";
import { inferUploadMimeType } from "@/app/lib/audition-workflow-helpers";
import {
  buildAuditionUploadObjectKey,
  normalizeUploadTenant,
  verifyAuditionUploadIntent,
} from "@/app/lib/upload-policy";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";
import { encodeMediaKeyToUrl } from "@/app/lib/spaces-media";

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

/**
 * Creates a tenant/production-scoped upload form for the public audition
 * workflow. The caller cannot choose an arbitrary object prefix.
 *
 * Objects remain public-by-URL temporarily for backward compatibility (B2).
 * Moving audition media to private object storage is a separate migration.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse> {
  try {
    const body = (await request.json()) as {
      intentToken?: unknown;
      tenant?: unknown;
      productionId?: unknown;
      filename?: unknown;
      fileType?: unknown;
      sizeBytes?: unknown;
    };

    const hostTenant = normalizeUploadTenant(
      extractTenantFromHost(
        request.headers.get("host") || ""
      )
    );

    const requestedTenant = normalizeUploadTenant(
      body.tenant
    );

    if (!hostTenant || !requestedTenant) {
      return NextResponse.json(
        { error: "Invalid audition upload tenant." },
        { status: 400 }
      );
    }

    if (hostTenant !== requestedTenant) {
      return NextResponse.json(
        {
          error:
            "Upload tenant does not match the request host.",
        },
        { status: 403 }
      );
    }

    const productionId = Number(body.productionId);

    if (
      !Number.isInteger(productionId) ||
      productionId <= 0
    ) {
      return NextResponse.json(
        { error: "Invalid audition production." },
        { status: 400 }
      );
    }

    const intentToken =
      typeof body.intentToken === "string"
        ? body.intentToken.trim()
        : "";

    const intent = verifyAuditionUploadIntent(
      intentToken,
      {
        tenant: requestedTenant,
        productionId,
      }
    );

    if (!intent) {
      return NextResponse.json(
        {
          error:
            "Audition upload permission is invalid or expired.",
        },
        { status: 403 }
      );
    }

    const activeProduction =
      await getAuditionProduction(requestedTenant);

    if (
      !activeProduction ||
      Number(activeProduction.id) !== productionId
    ) {
      return NextResponse.json(
        {
          error:
            "Auditions are not open for this production.",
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
        : "";

    const contentType = inferUploadMimeType(
      filename,
      suppliedType
    );

    const keyResult =
      buildAuditionUploadObjectKey({
        tenant: requestedTenant,
        productionId,
        filename,
        contentType,
        sizeBytes: Number(body.sizeBytes),
        objectNonce: crypto
          .randomBytes(16)
          .toString("hex"),
      });

    if (!keyResult.ok) {
      return NextResponse.json(
        { error: keyResult.error },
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
            "Audition upload storage is not configured.",
        },
        { status: 503 }
      );
    }

    const client = createSpacesClient();

    const presigned = await createPresignedPost(
      client,
      {
        Bucket: process.env.DO_SPACES_BUCKET,
        Key: keyResult.objectKey,
        Expires: 300,
        Fields: {
          acl: "private",
          "Content-Type": keyResult.contentType,
        },
        Conditions: [
          ["eq", "$key", keyResult.objectKey],
          ["eq", "$acl", "private"],
          [
            "eq",
            "$Content-Type",
            keyResult.contentType,
          ],
          [
            "content-length-range",
            1,
            keyResult.sizeBytes,
          ],
        ],
      }
    );

    const publicUrl = encodeMediaKeyToUrl(
      keyResult.objectKey
    );

    const response = NextResponse.json({
      method: "POST",
      uploadUrl: presigned.url,
      fields: presigned.fields,
      acl: "private",
      publicUrl,
      objectKey: keyResult.objectKey,
      contentType: keyResult.contentType,
      sizeBytes: keyResult.sizeBytes,
      expiresIn: 300,
    });

    response.headers.set(
      "Cache-Control",
      "no-store, private"
    );

    return response;
  } catch (error) {
    console.error(
      "[PublicAuditionUpload] Presign failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Failed to prepare audition upload.",
      },
      { status: 500 }
    );
  }
}
