import { NextRequest, NextResponse } from "next/server";
import { requireShowHistoryMember } from "@/app/lib/show-history-auth";
import { getMemberShowHistoryDetailPg } from "@/app/lib/db/show-history-repo";
import {
  parsePositiveId,
  toShowHistoryClientMediaUrl,
} from "@/app/lib/show-history";
import {
  NO_STORE_HEADERS,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ productionId: string }> }
) {
  try {
    const member = await requireShowHistoryMember(req);
    const { productionId: rawId } = await context.params;
    const productionId = parsePositiveId(rawId);
    if (!productionId) {
      return NextResponse.json(
        { error: "Valid productionId is required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const detail = await getMemberShowHistoryDetailPg(
      member.bearer.tenant,
      productionId
    );
    if (!detail) {
      return NextResponse.json(
        { error: "Production not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        tenant: member.bearer.tenant,
        production: {
          ...detail,
          posterUrl: toShowHistoryClientMediaUrl(detail.posterUrl),
          media: detail.media.map((item) => ({
            ...item,
            url: toShowHistoryClientMediaUrl(item.url) || item.url,
          })),
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load show history.");
  }
}
