import { NextRequest, NextResponse } from "next/server";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import { requirePermission } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  deleteOrgScriptLibraryItemPg,
  getOrgScriptLibraryItemPg,
  updateOrgScriptLibraryItemPg,
} from "@/app/lib/db/script-library-repo";
import {
  parsePositiveLibraryId,
  updateScriptLibraryItemSchema,
} from "@/app/lib/script-library-validation";
import { isPostgresEnabled } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const itemId = parsePositiveLibraryId(rawId);
  if (!itemId) return json({ error: "Valid library script ID is required." }, 400);

  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ error: "tenant is required." }, 400);

  if (!hasValidAdminApiToken(req.headers.get("authorization"))) {
    const authz = await requirePermission(tenant, "manage_casting");
    if (!authz.ok) {
      const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
      return json({ error: authz.error }, status);
    }
  }

  if (!isPostgresEnabled()) {
    return json({ error: "PostgreSQL (DATABASE_URL) is required." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const item = await getOrgScriptLibraryItemPg(org.id, itemId);
  if (!item) return json({ error: "Library script not found." }, 404);

  return json({ item });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const itemId = parsePositiveLibraryId(rawId);
  if (!itemId) return json({ error: "Valid library script ID is required." }, 400);

  const rawBody = await req.json().catch(() => null);
  const parsed = updateScriptLibraryItemSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message || "Invalid request payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  if (!hasValidAdminApiToken(req.headers.get("authorization"))) {
    const authz = await requirePermission(tenant, "manage_casting");
    if (!authz.ok) {
      const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
      return json({ error: authz.error }, status);
    }
  }

  if (!isPostgresEnabled()) {
    return json({ error: "PostgreSQL (DATABASE_URL) is required." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const updated = await updateOrgScriptLibraryItemPg(org.id, itemId, {
    title: parsed.data.title,
    author: parsed.data.author,
    status: parsed.data.status,
    tags: parsed.data.tags,
    notes: parsed.data.notes,
    document: parsed.data.document,
  });
  if (!updated) return json({ error: "Library script not found." }, 404);

  return json({ item: updated });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const itemId = parsePositiveLibraryId(rawId);
  if (!itemId) return json({ error: "Valid library script ID is required." }, 400);

  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ error: "tenant is required." }, 400);

  if (!hasValidAdminApiToken(req.headers.get("authorization"))) {
    const authz = await requirePermission(tenant, "manage_casting");
    if (!authz.ok) {
      const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
      return json({ error: authz.error }, status);
    }
  }

  if (!isPostgresEnabled()) {
    return json({ error: "PostgreSQL (DATABASE_URL) is required." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  const removed = await deleteOrgScriptLibraryItemPg(org.id, itemId);
  if (!removed) return json({ error: "Library script not found." }, 404);

  return json({ ok: true, id: itemId });
}
