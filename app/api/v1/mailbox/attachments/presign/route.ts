// app/api/v1/mailbox/attachments/presign/route.ts
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { parseAttachmentPresignRequest } from "@/app/lib/mailbox-attachments";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const rawBody = await req.json().catch(() => null);
    const parsed = parseAttachmentPresignRequest(rawBody);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const { threadId, contentType, sizeBytes } = parsed.data;

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const uploadBaseUrl = process.env.MEDIA_UPLOAD_BASE_URL?.trim();
    if (!uploadBaseUrl) {
      return NextResponse.json(
        { error: "Attachment upload signing is not configured on this server." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const safeTenant = bearer.tenant.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-");
    const objectKey = `${safeTenant}/mailbox/${threadId}/${randomUUID()}`;

    return NextResponse.json(
      {
        objectKey,
        uploadUrl: `${uploadBaseUrl.replace(/\/$/, "")}/${objectKey}`,
        contentType,
        sizeBytes,
        expiresIn: 300,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to authorize attachment upload.");
  }
}
