// app/api/v1/auditions/draft/route.ts
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { requireMobileBearer } from "@/app/lib/mobile-bearer";
import { findBestPersonByEmail, getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { parseAuditionDraftPayload } from "@/app/lib/audition-draft";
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
    const parsed = parseAuditionDraftPayload(rawBody);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    const { productionId, song, monologue, vocalRange, voiceType } = parsed.data;

    const org = await getOrganizationBySlugPg(bearer.tenant);
    if (!org) {
      return NextResponse.json(
        { error: "Organization not found" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const caller = await findBestPersonByEmail(org.id, bearer.email);
    if (!caller) {
      return NextResponse.json(
        { error: "Person record not found for caller" },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const db = getDb();
    const [existing] = await db
      .select()
      .from(schema.auditions)
      .where(
        and(
          eq(schema.auditions.organizationId, org.id),
          eq(schema.auditions.productionId, productionId),
          eq(schema.auditions.performerId, caller.id)
        )
      )
      .limit(1);

    const patch: {
      song?: string;
      monologue?: string;
      vocalRange?: string;
      voiceType?: string;
      updatedAt: Date;
    } = { updatedAt: new Date() };
    if (song !== undefined) patch.song = song;
    if (monologue !== undefined) patch.monologue = monologue;
    if (vocalRange !== undefined) patch.vocalRange = vocalRange;
    if (voiceType !== undefined) patch.voiceType = voiceType;

    let auditionId: number | null = null;
    if (existing) {
      await db
        .update(schema.auditions)
        .set(patch)
        .where(eq(schema.auditions.id, existing.id));
      auditionId = existing.id;
    } else {
      const [inserted] = await db
        .insert(schema.auditions)
        .values({
          organizationId: org.id,
          productionId,
          performerId: caller.id,
          song: song ?? null,
          monologue: monologue ?? null,
          vocalRange: vocalRange ?? null,
          voiceType: voiceType ?? null,
        })
        .returning({ id: schema.auditions.id });
      auditionId = inserted?.id ?? null;
    }

    return NextResponse.json(
      {
        ok: true,
        draft: true,
        auditionId,
        productionId,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to save audition draft.");
  }
}
