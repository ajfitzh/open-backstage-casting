"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { requireAdminAccess } from "@/app/lib/auth-guard";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import {
  getEnabledModuleList,
  normalizeOrgModules,
  type OrgModules,
} from "@/app/lib/org-modules";

const updateOrgModulesSchema = z.object({
  tenant: z.string().trim().min(1).max(120),
  modules: z.object({
    theater: z.boolean(),
    education: z.boolean(),
    rentals: z.boolean(),
    worship: z.boolean(),
  }),
});

export async function updateOrgEnabledModulesAction(
  tenant: string,
  modules: OrgModules
): Promise<{ ok: true; modules: OrgModules } | { ok: false; error: string }> {
  const parsed = updateOrgModulesSchema.safeParse({ tenant, modules });
  if (!parsed.success) {
    return { ok: false, error: "Invalid module configuration." };
  }

  const authResult = await requireAdminAccess(parsed.data.tenant);
  if (!authResult.ok) {
    return { ok: false, error: authResult.error };
  }

  if (!isPostgresEnabled()) {
    return { ok: false, error: "Workspace module settings require PostgreSQL." };
  }

  const normalized = normalizeOrgModules(parsed.data.modules);
  if (getEnabledModuleList(normalized).length === 0) {
    return { ok: false, error: "At least one workspace module must remain enabled." };
  }

  const org = await getOrganizationBySlugPg(parsed.data.tenant);
  if (!org) {
    return { ok: false, error: "Organization not found." };
  }

  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      enabledModules: normalized,
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  revalidatePath(`/${org.slug}`, "layout");
  revalidatePath(`/${org.slug}/settings`);
  revalidatePath("/", "layout");

  return { ok: true, modules: normalized };
}
