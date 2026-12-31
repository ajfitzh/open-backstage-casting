import { NextRequest, NextResponse } from "next/server";
import {
  MobileAuthError,
  requireMobileBearer,
  type MobileScope,
} from "@/app/lib/mobile-bearer";
import { listAuthorizedWorkspaces } from "@/app/lib/mobile-workspace";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const MEMBER_SCOPES: MobileScope[] = ["parent", "actor", "staff"];

export async function GET(req: NextRequest) {
  try {
    const principal = await requireMobileBearer(req, MEMBER_SCOPES);
    const workspaces = await listAuthorizedWorkspaces(principal.email);
    return NextResponse.json(
      { workspaces },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.status, headers: NO_STORE_HEADERS }
      );
    }
    console.error("Failed to list mobile workspaces:", error);
    return NextResponse.json(
      { error: "Internal server error listing workspaces." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
