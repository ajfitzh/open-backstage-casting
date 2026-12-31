import { NextRequest, NextResponse } from "next/server";
import { requireShowHistoryMember } from "@/app/lib/show-history-auth";
import { getMemberActorHistoryPg } from "@/app/lib/db/show-history-repo";
import {
  parsePositiveId,
  parseShowHistoryCursor,
  parseShowHistoryLimit,
} from "@/app/lib/show-history";
import {
  NO_STORE_HEADERS,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ personId: string }> },
  deps: {
    requireMember?: typeof requireShowHistoryMember;
    loadHistory?: typeof getMemberActorHistoryPg;
  } = {}
) {
  try {
    const member = await (deps.requireMember ?? requireShowHistoryMember)(req);
    const { personId: rawId } = await context.params;
    const personId = parsePositiveId(rawId);
    if (!personId) {
      return NextResponse.json(
        { error: "Valid personId is required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const history = await (deps.loadHistory ?? getMemberActorHistoryPg)(member.bearer.tenant, personId, {
      limit: parseShowHistoryLimit(req.nextUrl.searchParams.get("limit")),
      cursor: parseShowHistoryCursor(req.nextUrl.searchParams.get("cursor")),
    });
    if (!history) {
      return NextResponse.json(
        { error: "Actor not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        tenant: member.bearer.tenant,
        personId: history.personId,
        name: history.name,
        items: history.items,
        nextCursor: history.nextCursor,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load actor history.");
  }
}
