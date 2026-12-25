import { NextRequest, NextResponse } from "next/server";
import {
  getAuthenticatedUser,
  requirePermission,
  requireStaffAccess,
} from "@/app/lib/auth-guard";
import { getUserProfile } from "@/app/lib/baserow";
import { extractTenantFromHost } from "@/app/lib/tenant-utils";
import {
  classifySpacesMediaKey,
  createPresignedMediaGetUrl,
  evaluateMediaAccess,
  validateDecodedMediaSegments,
} from "@/app/lib/spaces-media";
import {
  hasProductionCastListAccessPg,
  isHouseholdOwnedMediaPg,
  isPublicPlaybillOrLobbyHeadshotPg,
  isPublicShowCoverImagePg,
} from "@/app/lib/db/media-access-repo";

function jsonNoStore(body: Record<string, string>, status: number): NextResponse {
  const response = NextResponse.json(body, { status });
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ key: string[] }> }
): Promise<NextResponse> {
  try {
    if (
      !process.env.DO_SPACES_BUCKET ||
      !process.env.DO_SPACES_KEY ||
      !process.env.DO_SPACES_SECRET
    ) {
      return jsonNoStore({ error: "Media storage is not configured on this server." }, 503);
    }

    const resolvedParams = await context.params;
    const objectKey = validateDecodedMediaSegments(resolvedParams.key ?? []);
    if (!objectKey) {
      return jsonNoStore({ error: "Not found." }, 404);
    }

    const classification = classifySpacesMediaKey(objectKey);
    if (!classification.allowed) {
      return jsonNoStore({ error: "Not found." }, 404);
    }

    const { resolveRequestTenant } = await import("@/app/lib/demo-tenant");
    const hostTenant = await resolveRequestTenant(request);

    // Quick tenant mismatch check before any DB or auth work
    if (classification.tenant !== null) {
      if (!hostTenant || classification.tenant !== hostTenant.toLowerCase()) {
        return jsonNoStore({ error: "Not found." }, 404);
      }
    }

    if (classification.category === "public-asset") {
      const signedUrl = await createPresignedMediaGetUrl(objectKey);
      const response = NextResponse.redirect(signedUrl, { status: 302 });
      response.headers.set("Cache-Control", "no-store, private");
      return response;
    }

    // Private media: check public exceptions before requiring auth
    const effectiveTenant = hostTenant ? hostTenant.toLowerCase() : null;
    let isPublicPlaybillOrLobbyHeadshot = false;
    let isPublicShowCoverImage = false;
    if (effectiveTenant) {
      if (
        (classification.category === "personal" && classification.folder !== "auditions") ||
        classification.category === "tenant-uploads"
      ) {
        isPublicPlaybillOrLobbyHeadshot = await isPublicPlaybillOrLobbyHeadshotPg(
          effectiveTenant,
          objectKey
        ).catch(() => false);
      }

      if (
        !isPublicPlaybillOrLobbyHeadshot &&
        (classification.category === "tenant-gallery" ||
          classification.category === "tenant-uploads")
      ) {
        isPublicShowCoverImage = await isPublicShowCoverImagePg(
          effectiveTenant,
          objectKey
        ).catch(() => false);
      }
    }

    if (isPublicPlaybillOrLobbyHeadshot || isPublicShowCoverImage) {
      const signedUrl = await createPresignedMediaGetUrl(objectKey);
      const response = NextResponse.redirect(signedUrl, { status: 302 });
      response.headers.set("Cache-Control", "no-store, private");
      return response;
    }

    const user = await getAuthenticatedUser();
    if (!user) {
      return jsonNoStore({ error: "Unauthorized: please sign in." }, 401);
    }

    if (!effectiveTenant) {
      return jsonNoStore({ error: "Not found." }, 404);
    }

    const membership = await getUserProfile(effectiveTenant, user.email).catch(() => null);
    const viewerIsTenantMember = Boolean(membership);

    let viewerHasStaffAccess = false;
    let viewerHasViewAuditionsPermission = false;
    let viewerHasManageCastingPermission = false;
    let viewerHasViewCastListPermission = false;
    let viewerOwnsMedia = false;

    if (viewerIsTenantMember && classification.category !== "tenant-gallery") {
      const [staffResult, auditionPermResult, manageCastingResult, castListPermResult] =
        await Promise.all([
          requireStaffAccess(effectiveTenant).catch(() => ({ ok: false as const, error: "" })),
          classification.category === "personal"
            ? requirePermission(effectiveTenant, "view_auditions").catch(() => ({
                ok: false as const,
                error: "",
              }))
            : Promise.resolve({ ok: false as const, error: "" }),
          classification.category === "worship-slides"
            ? requirePermission(effectiveTenant, "manage_casting").catch(() => ({
                ok: false as const,
                error: "",
              }))
            : Promise.resolve({ ok: false as const, error: "" }),
          classification.category === "tenant-uploads"
            ? requirePermission(effectiveTenant, "view_cast_list").catch(() => ({
                ok: false as const,
                error: "",
              }))
            : Promise.resolve({ ok: false as const, error: "" }),
        ]);
      viewerHasStaffAccess = staffResult.ok;
      viewerHasViewAuditionsPermission = auditionPermResult.ok;
      viewerHasManageCastingPermission = manageCastingResult.ok;
      viewerHasViewCastListPermission = castListPermResult.ok;

      if (
        classification.category === "tenant-uploads" &&
        !viewerHasStaffAccess &&
        !viewerHasViewCastListPermission
      ) {
        viewerHasViewCastListPermission = await hasProductionCastListAccessPg(
          effectiveTenant,
          user.email
        ).catch(() => false);
      }

      if (
        classification.category === "personal" &&
        !viewerHasStaffAccess &&
        !viewerHasViewAuditionsPermission
      ) {
        viewerOwnsMedia = await isHouseholdOwnedMediaPg(
          effectiveTenant,
          user.email,
          objectKey,
          classification.folder
        ).catch(() => false);
      } else if (
        classification.category === "tenant-uploads" &&
        !viewerHasStaffAccess &&
        !viewerHasViewCastListPermission
      ) {
        viewerOwnsMedia = await isHouseholdOwnedMediaPg(
          effectiveTenant,
          user.email,
          objectKey,
          "uploads"
        ).catch(() => false);
      }
    }

    const decision = evaluateMediaAccess({
      classification,
      hostTenant: effectiveTenant,
      isPublicPlaybillOrLobbyHeadshot,
      isPublicShowCoverImage,
      viewerAuthenticated: true,
      viewerIsTenantMember,
      viewerHasStaffAccess,
      viewerHasViewAuditionsPermission,
      viewerOwnsMedia,
      viewerHasManageCastingPermission,
      viewerHasViewCastListPermission,
    });

    if (!decision.allowed) {
      return jsonNoStore(
        { error: decision.status === 401 ? "Unauthorized: please sign in." : "Not found." },
        decision.status
      );
    }

    const signedUrl = await createPresignedMediaGetUrl(objectKey);
    const response = NextResponse.redirect(signedUrl, { status: 302 });
    response.headers.set("Cache-Control", "no-store, private");
    return response;
  } catch (error) {
    console.error("[MediaDelivery] Error:", error);
    return jsonNoStore({ error: "Failed to authorize media request." }, 500);
  }
}
