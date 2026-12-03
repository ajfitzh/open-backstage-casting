import { NextResponse } from "next/server";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { requireAuthenticatedUser } from "@/app/lib/auth-guard";
import { getAuthorizedAttachmentPg } from "@/app/lib/db/messaging-repo";
import { resolveAttachmentContentDisposition } from "@/app/lib/parent-qa-helpers";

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

export async function GET(
  request: Request,
  context: { params: Promise<{ attachmentId: string }> | { attachmentId: string } }
) {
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

    const resolvedParams = await context.params;
    const attachmentId = Number(resolvedParams.attachmentId);
    if (!Number.isInteger(attachmentId) || attachmentId <= 0) {
      return NextResponse.json({ error: "Invalid attachment ID." }, { status: 400 });
    }

    const url = new URL(request.url);
    const tenant = (url.searchParams.get("tenant") || "").trim().toLowerCase();
    const forceDownload =
      url.searchParams.get("download") === "1" ||
      url.searchParams.get("download") === "true";
    if (!tenant) {
      return NextResponse.json({ error: "Missing organization tenant." }, { status: 400 });
    }

    const attachment = await getAuthorizedAttachmentPg(
      tenant,
      authResult.user.email,
      attachmentId
    );
    if (!attachment) {
      return NextResponse.json(
        { error: "Attachment not found or access denied." },
        { status: 404 }
      );
    }

    const contentDisposition = resolveAttachmentContentDisposition({
      contentType: attachment.contentType,
      fileName: attachment.fileName,
      forceDownload,
    });
    const s3Client = createSpacesClient();
    const command = new GetObjectCommand({
      Bucket: process.env.DO_SPACES_BUCKET,
      Key: attachment.objectKey,
      ResponseContentDisposition: contentDisposition,
      ResponseContentType: attachment.contentType,
    });

    // Short-lived 60-second signed URL so private attachments cannot be publicly shared
    const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 60 });

    const response = NextResponse.redirect(signedUrl, { status: 302 });
    response.headers.set("Cache-Control", "no-store, private");
    return response;
  } catch (error) {
    console.error("[MailboxAttachmentDownload] Error:", error);
    return NextResponse.json(
      { error: "Failed to authorize secure attachment download." },
      { status: 500 }
    );
  }
}
