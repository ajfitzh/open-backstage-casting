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

function parseOptionalProductionId(
  raw: string | null
): { ok: true; productionId: number | null } | { ok: false; error: string } {
  if (raw == null || raw.trim() === "") {
    return { ok: true, productionId: null };
  }
  if (!/^[1-9]\d*$/.test(raw.trim())) {
    return { ok: false, error: "productionId must be a positive integer." };
  }
  const productionId = Number(raw.trim());
  if (!Number.isSafeInteger(productionId)) {
    return { ok: false, error: "productionId must be a positive integer." };
  }
  return { ok: true, productionId };
}

export async function GET(req: NextRequest) {
  try {
    const principal = await requireMobileBearer(req, FAMILY_SCOPES);
    const parsed = parseOptionalProductionId(
      req.nextUrl.searchParams.get("productionId")
    );
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const hub = await loadMobileFamilyHub(principal.tenant, principal.email, {
      includeAllOrgProductions: principal.scope === "staff",
      includeCheckInCounts: principal.scope === "staff",
    });
    if (!hub) {
      return NextResponse.json(
        { error: "Organization not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const items =
      parsed.productionId == null
        ? hub.rehearsals
        : hub.rehearsals.filter((item) => item.productionId === parsed.productionId);

    return NextResponse.json(
      {
        tenant: principal.tenant,
        productionId: parsed.productionId,
        items,
        productions: hub.productions ?? [],
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    return mobileErrorResponse(error, "Unable to load the schedule.");
  }
}
