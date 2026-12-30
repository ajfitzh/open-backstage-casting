import { NextRequest, NextResponse } from "next/server";
import { requireShowHistoryMember } from "@/app/lib/show-history-auth";
import { listMemberShowHistoryPg } from "@/app/lib/db/show-history-repo";
import {
  parseShowHistoryCursor,
  parseShowHistoryLimit,
  toShowHistoryClientMediaUrl,
} from "@/app/lib/show-history";
import {
  NO_STORE_HEADERS,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const member = await requireShowHistoryMember(req);
    const limit = parseShowHistoryLimit(req.nextUrl.searchParams.get("limit"));
    const cursor = parseShowHistoryCursor(req.nextUrl.searchParams.get("cursor"));

    const history = await listMemberShowHistoryPg(member.bearer.tenant, {
      limit,
      cursor,
    });
    if (!history) {
      return NextResponse.json(
        { error: "Organization not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        tenant: member.bearer.tenant,
        orgName: history.orgName,
        items: history.items.map((item) => ({
          ...item,
          posterUrl: toShowHistoryClientMediaUrl(item.posterUrl),
        })),
        nextCursor: history.nextCursor,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load show history.");
  }
}
