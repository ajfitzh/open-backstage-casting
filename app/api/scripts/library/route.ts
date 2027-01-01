import { NextRequest, NextResponse } from "next/server";
import { requirePermission } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  createOrgScriptLibraryItemPg,
  listOrgScriptLibraryPg,
} from "@/app/lib/db/script-library-repo";
import {
  createScriptLibraryItemSchema,
  scriptLibraryStatusSchema,
} from "@/app/lib/script-library-validation";
import { isPostgresEnabled } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function GET(req: NextRequest) {
  const tenant = (req.nextUrl.searchParams.get("tenant") || "").trim().toLowerCase();
  if (!tenant) return json({ error: "tenant is required." }, 400);

  const authz = await requirePermission(tenant, "manage_casting");
  if (!authz.ok) {
    const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
    return json({ error: authz.error }, status);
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
  const items = await listOrgScriptLibraryPg(org.id, {
    status: statusParsed?.success ? statusParsed.data : undefined,
    query,
  });

  return json({ tenant, items });
}

export async function POST(req: NextRequest) {
  const rawBody = await req.json().catch(() => null);
  const parsed = createScriptLibraryItemSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message || "Invalid request payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  const authz = await requirePermission(tenant, "manage_casting");
  if (!authz.ok) {
    const status = authz.error.toLowerCase().startsWith("unauthorized") ? 401 : 403;
    return json({ error: authz.error }, status);
  }

  if (!isPostgresEnabled()) {
    return json({ error: "PostgreSQL (DATABASE_URL) is required for Script Library." }, 503);
  }

  const org = await getOrganizationBySlugPg(tenant);
  if (!org) return json({ error: "Organization not found." }, 404);

  try {
    const item = await createOrgScriptLibraryItemPg({
      organizationId: org.id,
      title: parsed.data.title,
      author: parsed.data.author,
      status: parsed.data.status,
      tags: parsed.data.tags,
      notes: parsed.data.notes,
      sourceProductionId: parsed.data.sourceProductionId,
      uploadedByEmail: authz.user?.email ?? null,
      document: parsed.data.document ?? null,
    });
    return json({ item }, 201);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to save library script.";
    return json({ error: message }, /not found/i.test(message) ? 404 : 400);
  }
}
