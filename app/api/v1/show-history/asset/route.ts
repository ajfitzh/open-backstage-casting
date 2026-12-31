import { NextRequest, NextResponse } from "next/server";
import { requireShowHistoryMember } from "@/app/lib/show-history-auth";
import { parseShowHistoryAssetKey } from "@/app/lib/show-history";
import {
  classifySpacesMediaKey,
  createPresignedMediaGetUrl,
  validateDecodedMediaSegments,
} from "@/app/lib/spaces-media";
import {
  NO_STORE_HEADERS,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  deps: { requireMember?: typeof requireShowHistoryMember } = {}
) {
  try {
    const member = await (deps.requireMember ?? requireShowHistoryMember)(req);
    const key = parseShowHistoryAssetKey(req.nextUrl.searchParams.get("key"));
    if (!key) {
      return NextResponse.json(
        { error: "Valid media key is required." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const objectKey = validateDecodedMediaSegments(key.split("/"));
    if (!objectKey) {
      return NextResponse.json(
        { error: "Media not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const classification = classifySpacesMediaKey(objectKey);
    if (!classification.allowed) {
      return NextResponse.json(
        { error: "Media not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const tenant = member.bearer.tenant.toLowerCase();
    if (classification.tenant && classification.tenant !== tenant) {
      return NextResponse.json(
        { error: "Media not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (
      classification.category !== "tenant-gallery" &&
      classification.category !== "public-asset"
    ) {
      return NextResponse.json(
        { error: "Media not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    if (
      !process.env.DO_SPACES_BUCKET ||
      !process.env.DO_SPACES_KEY ||
      !process.env.DO_SPACES_SECRET
    ) {
      return NextResponse.json(
        { error: "Media storage is not configured on this server." },
        { status: 503, headers: NO_STORE_HEADERS }
      );
    }

    const signedUrl = await createPresignedMediaGetUrl(objectKey);
    const response = NextResponse.redirect(signedUrl, { status: 302 });
    response.headers.set("Cache-Control", "no-store, private");
    return response;
  } catch (error) {
    return shiftErrorResponse(error, "Unable to load show history media.");
  }
}
