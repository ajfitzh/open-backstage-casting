import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { hasValidAdminApiToken } from "@/app/lib/admin-api-token";
import { requirePermission } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { attachLibraryScriptToProductionPg } from "@/app/lib/db/script-library-repo";
import {
  attachScriptLibraryItemSchema,
  parsePositiveLibraryId,
} from "@/app/lib/script-library-validation";
import { isPostgresEnabled } from "@/db";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id: rawId } = await context.params;
  const itemId = parsePositiveLibraryId(rawId);
  if (!itemId) return json({ error: "Valid library script ID is required." }, 400);

  const rawBody = await req.json().catch(() => null);
  const parsed = attachScriptLibraryItemSchema.safeParse(rawBody);
  if (!parsed.success) {
    return json({ error: parsed.error.issues[0]?.message || "Invalid request payload." }, 400);
  }

  const tenant = parsed.data.tenant.toLowerCase();
  if (!hasValidAdminApiToken(req.headers.get("authorization"))) {
    const authz = await requirePermission(tenant, "manage_casting", parsed.data.productionId);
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

  try {
    const result = await attachLibraryScriptToProductionPg({
      tenantSlug: tenant,
      organizationId: org.id,
      libraryItemId: itemId,
      productionId: parsed.data.productionId,
    });
    revalidatePath(`/${tenant}/production/${result.productionPk}/script`);
    revalidatePath(`/${tenant}/scripts`);
    return json({ ok: true, ...result });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to attach script.";
    return json({ error: message }, /not found/i.test(message) ? 404 : 400);
  }
}
