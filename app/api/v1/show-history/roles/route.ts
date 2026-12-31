import { NextRequest, NextResponse } from "next/server";
import { requireShowHistoryMember } from "@/app/lib/show-history-auth";
import { getMemberRoleHistoryPg } from "@/app/lib/db/show-history-repo";
import {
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
  deps: {
    requireMember?: typeof requireShowHistoryMember;
    loadHistory?: typeof getMemberRoleHistoryPg;
  } = {}
) {
  try {
    const member = await (deps.requireMember ?? requireShowHistoryMember)(req);
    const title = (req.nextUrl.searchParams.get("title") || "").trim();
    const role = (req.nextUrl.searchParams.get("role") || "").trim();
    if (!title || !role) {
      return NextResponse.json(
        { error: "title and role query parameters are required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const history = await (deps.loadHistory ?? getMemberRoleHistoryPg)(member.bearer.tenant, title, role, {
      limit: parseShowHistoryLimit(req.nextUrl.searchParams.get("limit")),
      cursor: parseShowHistoryCursor(req.nextUrl.searchParams.get("cursor")),
    });
    if (!history) {
      return NextResponse.json(
        { error: "Role history is not available for this character." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        tenant: member.bearer.tenant,
        title: history.title,
        role: history.role,
        items: history.items,
        nextCursor: history.nextCursor,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load role history.");
  }
}
