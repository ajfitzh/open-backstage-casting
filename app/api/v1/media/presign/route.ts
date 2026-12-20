// app/api/v1/media/presign/route.ts
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  buildMediaObjectKey,
  parseMediaPresignRequest,
} from "@/app/lib/media-presign";
import {
  NO_STORE_HEADERS,
  SHIFT_SCOPES,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

function extFromContentType(contentType: string): string {
  const part = contentType.split("/")[1] ?? "bin";
  return part === "quicktime" ? "mov" : part === "jpeg" ? "jpg" : part;
}

export async function POST(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, SHIFT_SCOPES);
    const rawBody = await req.json().catch(() => null);
    const parsed = parseMediaPresignRequest(rawBody);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const { purpose, contentType, sizeBytes, personId } = parsed.data;

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json({ error: "Organization not found" }, { status: 404, headers: NO_STORE_HEADERS });
    }
    const caller = await findBestPersonByEmail(org.id, bearer.email);
    if (!caller) {
      return NextResponse.json({ error: "Person record not found for caller" }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const db = getDb();
    const [target] = await db
      .select({
        id: schema.people.id,
        familyId: schema.people.familyId,
        parent1Id: schema.people.parent1Id,
        parent2Id: schema.people.parent2Id,
        parent3Id: schema.people.parent3Id,
      })
      .from(schema.people)
      .where(and(eq(schema.people.id, personId), eq(schema.people.organizationId, org.id)))
      .limit(1);

    if (!target) {
      return NextResponse.json({ error: "Person not found." }, { status: 404, headers: NO_STORE_HEADERS });
    }

    const inSameHousehold =
      target.id === caller.id ||
      (caller.familyId !== null && target.familyId === caller.familyId) ||
      target.parent1Id === caller.id ||
      target.parent2Id === caller.id ||
      target.parent3Id === caller.id;

    if (!inSameHousehold) {
      return NextResponse.json({ error: "Forbidden: person is outside caller household." }, { status: 403, headers: NO_STORE_HEADERS });
    }

    const objectKey = buildMediaObjectKey(
      bearer.tenant,
      purpose,
      personId,
      randomUUID(),
      extFromContentType(contentType)
    );

    const uploadBaseUrl = process.env.MEDIA_UPLOAD_BASE_URL?.trim();
    if (!uploadBaseUrl) {
      return NextResponse.json(
        { error: "Media upload signing is not configured on this server." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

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
    return shiftErrorResponse(error, "Unable to authorize media upload.");
  }
}
