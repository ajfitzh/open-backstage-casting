import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requireAuthenticatedUser } from "@/app/lib/auth-guard";
import { getMessagingContextPg } from "@/app/lib/db/messaging-repo";
import {
  buildSecureAttachmentKey,
  validateSecureAttachment,
} from "@/app/lib/messaging-helpers";

const rawEndpoint = process.env.DO_SPACES_ENDPOINT || "nyc3.digitaloceanspaces.com";
const cleanEndpoint = rawEndpoint.replace(/^https?:\/\//, "");

function createSpacesClient() {
  return new S3Client({
    region: process.env.DO_SPACES_REGION || "us-east-1",
    endpoint: `https://${cleanEndpoint}`,
    credentials: {
      accessKeyId: process.env.DO_SPACES_KEY || "",
      secretAccessKey: process.env.DO_SPACES_SECRET || "",
    },
  });
}

export async function POST(request: Request) {
  try {
    const authResult = await requireAuthenticatedUser();
    if (!authResult.ok) {
      return NextResponse.json({ error: authResult.error }, { status: 401 });
    }

    if (
      !process.env.DO_SPACES_BUCKET ||
      !process.env.DO_SPACES_KEY ||
      !process.env.DO_SPACES_SECRET
    ) {
      return NextResponse.json(
        { error: "Secure attachment storage is not configured on this server." },
        { status: 503 }
      );
    }

    const body = await request.json();
    const tenant = typeof body?.tenant === "string" ? body.tenant.trim().toLowerCase() : "";
    if (!tenant) {
      return NextResponse.json({ error: "Missing organization tenant." }, { status: 400 });
    }

    const context = await getMessagingContextPg(tenant, authResult.user.email);
    if (!context) {
      return NextResponse.json(
        { error: "Organization profile not found." },
        { status: 403 }
      );
    }

    if (context.viewer.persona === "student") {
      return NextResponse.json(
        { error: "Student accounts cannot upload mailbox attachments." },
        { status: 403 }
      );
    }

    const validation = validateSecureAttachment({
      filename: body?.filename,
      contentType: body?.contentType,
      sizeBytes: body?.sizeBytes,
    });
    if (!validation.ok) {
      return NextResponse.json({ error: validation.error }, { status: 400 });
    }

    const nonce = crypto.randomBytes(8).toString("hex");
    const objectKey = buildSecureAttachmentKey(
      context.orgSlug,
      validation.safeFilename,
      nonce
    );

    const s3Client = createSpacesClient();
    const command = new PutObjectCommand({
      Bucket: process.env.DO_SPACES_BUCKET,
      Key: objectKey,
      ContentType: validation.contentType,
      ContentLength: validation.sizeBytes,
      ACL: "private",
    });

    const uploadUrl = await getSignedUrl(s3Client, command, { expiresIn: 300 });

    return NextResponse.json({
      uploadUrl,
      objectKey,
      fileName: validation.safeFilename,
      contentType: validation.contentType,
      sizeBytes: validation.sizeBytes,
    });
  } catch (error) {
    console.error("[MailboxAttachmentPresign] Error:", error);
    return NextResponse.json(
      { error: "Failed to prepare secure attachment upload." },
      { status: 500 }
    );
  }
}
