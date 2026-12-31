import { NextRequest, NextResponse } from "next/server";
import { loadMobileFamilyHub } from "@/app/lib/mobile-family";
import {
  MobileAuthError,
  requireMobileBearer,
  type MobileScope,
} from "@/app/lib/mobile-bearer";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const FAMILY_SCOPES: MobileScope[] = ["parent", "actor", "staff"];

function mobileErrorResponse(error: unknown, fallback: string) {
  if (error instanceof MobileAuthError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status, headers: NO_STORE_HEADERS }
    );
  }
  console.error(fallback, error);
  return NextResponse.json(
    { error: fallback },
    { status: 500, headers: NO_STORE_HEADERS }
  );
}

export async function GET(req: NextRequest) {
  try {
    const principal = await requireMobileBearer(req, FAMILY_SCOPES);
    const includeCheckInCounts = principal.scope === "staff";
    const hub = await loadMobileFamilyHub(principal.tenant, principal.email, {
      includeCheckInCounts,
    });
    if (!hub) {
      return NextResponse.json(
        { error: "Organization not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      {
        tenant: principal.tenant,
        orgName: hub.orgName,
        viewer: {
          email: principal.email,
          name: principal.name,
          role: principal.role,
          scope: principal.scope,
        },
        members: hub.members,
        rehearsals: hub.rehearsals,
        conflicts: hub.conflicts,
        ...(includeCheckInCounts
          ? {
              checkedInCount: hub.checkedInCount,
              totalCastCount: hub.totalCastCount,
            }
          : {}),
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return mobileErrorResponse(error, "Unable to load the family hub.");
  }
}
