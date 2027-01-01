import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { requirePermission } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import {
  createOrgScriptLibraryItemPg,
  listOrgScriptLibraryPg,
  updateOrgScriptLibraryItemPg,
} from "@/app/lib/db/script-library-repo";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import {
  createScriptLibraryItemSchema,
  scriptLibraryStatusSchema,
} from "@/app/lib/script-library-validation";
import { listPrivateSpacesObjects } from "@/app/lib/spaces-private";
import {
  buildSpacesScriptCatalog,
  canBrowseScriptLibrary,
  canManageScriptLibrary,
} from "@/app/lib/spaces-script-catalog";
import { isPostgresEnabled } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ error: "tenant is required." }, 400);

  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));
  let canManage = tokenAuthorized;

  if (!tokenAuthorized) {
    const session = await auth();
    if (!session?.user?.email) {
      return json({ error: "Unauthorized." }, 401);
    }

    const profile = await getTenantAccessProfilePg(tenant, session.user.email);
    const sessionRole = (session.user as { role?: string }).role;
    if (!profile || !canBrowseScriptLibrary({ sessionRole, tenantRoles: profile.roles })) {
      return json({ error: "Forbidden: staff or authorized volunteer access required." }, 403);
    }
    canManage = canManageScriptLibrary({ sessionRole, tenantRoles: profile.roles });
  }

  if (!isPostgresEnabled()) {
    return json({ error: "PostgreSQL (DATABASE_URL) is required for Script Library." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const rawStatus = (req.nextUrl.searchParams.get("status") || "").trim().toLowerCase();
  const statusParsed = rawStatus ? scriptLibraryStatusSchema.safeParse(rawStatus) : null;
  if (statusParsed && !statusParsed.success) {
    return json({ error: "Invalid status filter. Use idea, active, or archived." }, 400);
  }

  const query = req.nextUrl.searchParams.get("q") || undefined;
  const contentHash = (req.nextUrl.searchParams.get("contentHash") || "").trim().toLowerCase() || undefined;
  const [items, spacesObjects] = await Promise.all([
    listOrgScriptLibraryPg(org.id, {
      status: statusParsed?.success ? statusParsed.data : undefined,
      query,
      contentHash,
    }),
    contentHash ? Promise.resolve([]) : listPrivateSpacesObjects("scripts/"),
  ]);

  const queryLower = (query || "").trim().toLowerCase();
  const spacesScripts = buildSpacesScriptCatalog(
    spacesObjects,
    items.map((item) => item.title)
  ).filter((entry) => {
    if (!queryLower) return true;
    return (
      entry.title.toLowerCase().includes(queryLower) ||
      entry.slug.toLowerCase().includes(queryLower)
    );
  });

  return json({
    tenant,
    canManage,
    items,
    spacesScripts,
  });
}

export async function POST(req: NextRequest) {
  const tokenAuthorized = hasValidAdminApiToken(req.headers.get("authorization"));

  // Reject unauthenticated requests before parsing/hitting DB when no valid Bearer token is sent.
  if (!tokenAuthorized) {
    const session = await auth();
    if (!session?.user?.email) {
      return json({ error: "Unauthorized." }, 401);
    }
  }

  const rawBody = await req.json().catch(() => null);
  const parsed = createScriptLibraryItemSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message || "Invalid request payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  let uploadedByEmail: string | null = null;
  if (!tokenAuthorized) {
    const authz = await requirePermission(tenant, "manage_casting");
    if (!authz.ok) {
      const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
      return json({ error: authz.error }, status);
    }
    uploadedByEmail = authz.user?.email ?? null;
  }

  if (!isPostgresEnabled()) {
    return json({ error: "PostgreSQL (DATABASE_URL) is required for Script Library." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  try {
    if (parsed.data.upsert) {
      const existingList = await listOrgScriptLibraryPg(org.id, { query: parsed.data.title });
      const titleKey = parsed.data.title.trim().toLowerCase();
      const match = existingList.find((row) => row.title.trim().toLowerCase() === titleKey);
      if (match) {
        const updated = await updateOrgScriptLibraryItemPg(org.id, match.id, {
          title: parsed.data.title,
          ...(parsed.data.author !== undefined ? { author: parsed.data.author } : {}),
          ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
          ...(parsed.data.tags !== undefined ? { tags: parsed.data.tags } : {}),
          ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
          ...(parsed.data.document !== undefined ? { document: parsed.data.document } : {}),
        });
        return json({ item: updated, updated: true }, 200);
      }
    }

    const item = await createOrgScriptLibraryItemPg({
      organizationId: org.id,
      title: parsed.data.title,
      author: parsed.data.author,
      status: parsed.data.status,
      tags: parsed.data.tags,
      notes: parsed.data.notes,
      sourceProductionId: parsed.data.sourceProductionId,
      uploadedByEmail,
      document: parsed.data.document ?? null,
    });
    return json({ item, updated: false }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to save library script.";
    return json({ error: message }, /not found/i.test(message) ? 404 : 400);
  }
}
