import { NextRequest, NextResponse } from "next/server";
import { requireShowHistoryMember } from "@/app/lib/show-history-auth";
import {
  getMemberActorHistoryPg,
  getMemberRoleHistoryPg,
} from "@/app/lib/db/show-history-repo";
import {
  classifySpacesMediaKey,
  createPresignedMediaGetUrl,
  validateDecodedMediaSegments,
} from "@/app/lib/spaces-media";
import {
  parsePositiveId,
  parseShowHistoryAssetKey,
  parseShowHistoryCursor,
  parseShowHistoryLimit,
} from "@/app/lib/show-history";
import {
  NO_STORE_HEADERS,
  shiftErrorResponse,
} from "@/app/lib/shifts-helpers";

export async function handleActorHistory(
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

    const history = await (deps.loadHistory ?? getMemberActorHistoryPg)(
      member.bearer.tenant,
      personId,
      {
        limit: parseShowHistoryLimit(req.nextUrl.searchParams.get("limit")),
        cursor: parseShowHistoryCursor(req.nextUrl.searchParams.get("cursor")),
      }
    );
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

export async function handleRoleHistory(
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

    const history = await (deps.loadHistory ?? getMemberRoleHistoryPg)(
      member.bearer.tenant,
      title,
      role,
      {
        limit: parseShowHistoryLimit(req.nextUrl.searchParams.get("limit")),
        cursor: parseShowHistoryCursor(req.nextUrl.searchParams.get("cursor")),
      }
    );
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

export async function handleShowHistoryAsset(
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
