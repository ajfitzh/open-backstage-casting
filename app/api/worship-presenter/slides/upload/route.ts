// app/api/worship-presenter/slides/upload/route.ts
// Protected DigitalOcean Spaces upload route for Milestone H3 Sermon Slide Decks
// (PNG, JPG, WebP, or PDF). Guarded with requirePermission(tenant, "manage_casting").

import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { requirePermission } from "@/app/lib/auth-guard";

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

function createSpacesClient(): { client: S3Client; bucket: string; cleanEndpoint: string } | null {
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

  return { client, bucket, cleanEndpoint };
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const formData = await req.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: "Expected multipart/form-data payload." }, { status: 400 });
  }

  const tenant = String(formData.get("tenant") || "").trim().toLowerCase();
  if (!tenant) {
    return NextResponse.json({ error: "Valid tenant is required." }, { status: 400 });
  }

  const guard = await requirePermission(tenant, "manage_casting");
  if (!guard.ok) {
    const status = /auth|sign in|unauthorized/i.test(guard.error) ? 401 : 403;
    return NextResponse.json({ error: guard.error }, { status });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Slide or video file is required." }, { status: 400 });
  }

  const ext = ALLOWED_SLIDE_MIME_TYPES[file.type];
  if (!ext) {
    return NextResponse.json(
      { error: "Only PNG, JPG, WebP images, PDF, MP4, or WebM files are supported." },
      { status: 400 }
    );
  }

  const isVideo = file.type.startsWith("video/");
  const maxBytes = isVideo ? MAX_VIDEO_FILE_BYTES : MAX_SLIDE_FILE_BYTES;
  if (file.size <= 0 || file.size > maxBytes) {
    return NextResponse.json(
      {
        error: isVideo
          ? "Video file must be between 1 byte and 100 MB."
          : "Slide file must be between 1 byte and 15 MB.",
      },
      { status: 400 }
    );
  }

  const spaces = createSpacesClient();
  if (!spaces) {
    return NextResponse.json(
      { error: "DigitalOcean Spaces credentials are not configured." },
      { status: 503 }
    );
  }

  const safeTenant = tenant.replace(/[^a-z0-9_-]/g, "");
  const key = `tenants/${safeTenant}/present-slides/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  const buffer = Buffer.from(await file.arrayBuffer());

  await spaces.client.send(
    new PutObjectCommand({
      Bucket: spaces.bucket,
      Key: key,
      Body: buffer,
      ContentType: file.type,
      ACL: "public-read",
      CacheControl: "public, max-age=31536000, immutable",
    })
  );

  const publicUrl = `https://${spaces.bucket}.${spaces.cleanEndpoint}/${key}`;

  return NextResponse.json(
    {
      ok: true,
      url: publicUrl,
      key,
      filename: file.name,
      contentType: file.type,
      sizeBytes: file.size,
    },
    { status: 200 }
  );
}
