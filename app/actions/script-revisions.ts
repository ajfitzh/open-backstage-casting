"use server";
import {
  scriptRevisionsQuerySchema,
} from "@/app/lib/action-input-schemas";

import { randomUUID } from "crypto";
import { Resend } from "resend";
import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { getOrganizationBySlugPg, getTenantAccessProfilePg } from "@/app/lib/db/core-repo";
import { resolveOrgRowByPkThenBaserowId } from "@/app/lib/db/id-resolution";
import { requireAuthenticatedUser, requirePermission } from "@/app/lib/auth-guard";
import { authorizeLiveStateReader } from "@/app/lib/p0-auth";
import { revalidateCacheTag, tenantConfigCacheTag } from "@/app/lib/cache-tags";
import {
  formatZodError,
  notifyAffectedCastRevisionSchema,
  publishScriptRevisionSchema,
} from "@/app/lib/action-schemas";
import {
  formatCutPagesEmailHtml,
  normalizeScriptRevisions,
  type ScriptRevisionColor,
  type ScriptRevisionLineDiff,
  type ScriptRevisionSnapshot,
} from "@/app/lib/script-revision-helpers";

export async function getScriptRevisionsPg(
  tenantSlug: string,
  productionId: number
): Promise<ScriptRevisionSnapshot[]> {
  const parsed = scriptRevisionsQuerySchema.safeParse({ tenant: tenantSlug, productionId });
  if (!parsed.success) return [];

  if (!isPostgresEnabled() || !Number.isFinite(productionId) || productionId <= 0) {
    return [];
  }

  const authResult = await requireAuthenticatedUser();
  if (!authResult.ok) return [];

  const profile = await getTenantAccessProfilePg(
    parsed.data.tenant,
    authResult.user.email
  ).catch(() => null);
  const reader = authorizeLiveStateReader({
    sessionRole: authResult.user.role,
    tenantRoles: profile?.roles ?? null,
  });
  if (!reader.ok) return [];

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const settings = (org.settings || {}) as Record<string, unknown>;
  const byShow = (settings.scriptRevisionsByShow || {}) as Record<string, unknown>;
  return normalizeScriptRevisions(byShow[String(productionId)]);
}

export async function publishScriptRevisionAction(input: {
  tenant: string;
  productionId: number;
  versionLabel: string;
  colorCode: ScriptRevisionColor;
  notes?: string;
  lineDiffs: ScriptRevisionLineDiff[];
  affectedCharacterIds: string[];
}): Promise<{
  success: boolean;
  revision?: ScriptRevisionSnapshot;
  revisions?: ScriptRevisionSnapshot[];
  error?: string;
}> {
  const parsed = publishScriptRevisionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_cast_list",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const org = await getOrganizationBySlugPg(parsed.data.tenant);
    if (!org) return { success: false, error: "Organization not found." };

    const currentSettings = (org.settings || {}) as Record<string, unknown>;
    const existingByShow = (currentSettings.scriptRevisionsByShow || {}) as Record<
      string,
      ScriptRevisionSnapshot[]
    >;
    const currentList = normalizeScriptRevisions(
      existingByShow[String(parsed.data.productionId)]
    );
    const maxVersion = currentList.reduce(
      (max, r) => Math.max(max, r.versionNumber),
      0
    );

    const nextRevision: ScriptRevisionSnapshot = {
      id: `rev_${randomUUID().slice(0, 12)}`,
      versionNumber: maxVersion + 1,
      versionLabel: parsed.data.versionLabel,
      colorCode: parsed.data.colorCode,
      notes: parsed.data.notes || "",
      createdAt: new Date().toISOString(),
      createdBy: guard.user.email || guard.user.name || "Stage Management",
      lineDiffs: parsed.data.lineDiffs,
      affectedCharacterIds: Array.from(new Set(parsed.data.affectedCharacterIds)),
    };

    const nextList = [nextRevision, ...currentList].slice(0, 40);

    const db = getDb();
    await db
      .update(schema.organizations)
      .set({
        settings: {
          ...currentSettings,
          scriptRevisionsByShow: {
            ...existingByShow,
            [String(parsed.data.productionId)]: nextList,
          },
        },
        updatedAt: new Date(),
      })
      .where(eq(schema.organizations.id, org.id));

    await revalidateCacheTag(tenantConfigCacheTag(org.slug));
    revalidatePath(
      `/${parsed.data.tenant}/production/${parsed.data.productionId}/script`
    );

    return { success: true, revision: nextRevision, revisions: nextList };
  } catch (err) {
    console.error("publishScriptRevisionAction error:", err);
    return { success: false, error: "Failed to publish script revision." };
  }
}

export async function notifyAffectedCastRevisionAction(input: {
  tenant: string;
  productionId: number;
  revisionId: string;
  characterNameMap?: Record<string, string>;
}): Promise<{
  success: boolean;
  recipientCount?: number;
  error?: string;
}> {
  const parsed = notifyAffectedCastRevisionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "manage_casting",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false, error: guard.error };

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      success: false,
      error: "Email delivery is not configured (missing RESEND_API_KEY).",
    };
  }

  try {
    const org = await getOrganizationBySlugPg(parsed.data.tenant);
    if (!org) return { success: false, error: "Organization not found." };

    const db = getDb();
    const prod = await resolveOrgRowByPkThenBaserowId(
      db,
      schema.productions,
      org.id,
      parsed.data.productionId
    );
    if (!prod) return { success: false, error: "Production not found." };

    const revisions = await getScriptRevisionsPg(
      parsed.data.tenant,
      parsed.data.productionId
    );
    const revision = revisions.find((r) => r.id === parsed.data.revisionId);
    if (!revision) {
      return { success: false, error: "Script revision snapshot not found." };
    }

    const nameMap = parsed.data.characterNameMap ?? {};
    const targetTokens = new Set<string>();
    for (const cid of revision.affectedCharacterIds) {
      targetTokens.add(cid.trim().toLowerCase());
      if (nameMap[cid]?.trim()) {
        targetTokens.add(nameMap[cid].trim().toLowerCase());
      }
    }

    // Load production assignments & resolve affected personIds strictly from Postgres
    const assignRows = await db
      .select({
        personId: schema.assignments.personId,
        roleName: schema.blueprintRoles.roleName,
      })
      .from(schema.assignments)
      .leftJoin(
        schema.blueprintRoles,
        eq(schema.assignments.roleId, schema.blueprintRoles.id)
      )
      .where(
        and(
          eq(schema.assignments.organizationId, org.id),
          eq(schema.assignments.productionId, prod.id)
        )
      );

    const matchedPersonIds = new Set<number>();
    for (const row of assignRows) {
      if (!row.personId) continue;
      const roleNorm = (row.roleName || "").trim().toLowerCase();
      if (
        targetTokens.size === 0 ||
        (roleNorm &&
          Array.from(targetTokens).some(
            (tok) => roleNorm === tok || roleNorm.includes(tok) || tok.includes(roleNorm)
          ))
      ) {
        matchedPersonIds.add(row.personId);
      }
    }

    const personIdList = Array.from(matchedPersonIds);
    if (personIdList.length === 0) {
      return {
        success: false,
        error: "No cast assignments matched the affected characters for this revision.",
      };
    }

    const peopleRows = await db
      .select({
        email: schema.people.email,
        secondaryEmail: schema.people.secondaryEmail,
        familyEmail: schema.people.familyEmail,
        parent1Id: schema.people.parent1Id,
        parent2Id: schema.people.parent2Id,
        parent3Id: schema.people.parent3Id,
      })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, org.id),
          inArray(schema.people.id, personIdList)
        )
      );

    const parentIds = Array.from(
      new Set(
        peopleRows
          .flatMap((p) => [p.parent1Id, p.parent2Id, p.parent3Id])
          .filter((id): id is number => id != null)
      )
    );

    const parentRows =
      parentIds.length > 0
        ? await db
            .select({
              email: schema.people.email,
              secondaryEmail: schema.people.secondaryEmail,
            })
            .from(schema.people)
            .where(
              and(
                eq(schema.people.organizationId, org.id),
                inArray(schema.people.id, parentIds)
              )
            )
        : [];

    const emailSet = new Set<string>();
    const addEmail = (raw: string | null | undefined) => {
      const clean = (raw || "").trim().toLowerCase();
      if (clean && clean.includes("@")) emailSet.add(clean);
    };

    for (const p of peopleRows) {
      addEmail(p.email);
      addEmail(p.secondaryEmail);
      addEmail(p.familyEmail);
    }
    for (const p of parentRows) {
      addEmail(p.email);
      addEmail(p.secondaryEmail);
    }

    const recipients = Array.from(emailSet);
    if (recipients.length === 0) {
      return {
        success: false,
        error: "No verified student or guardian emails found for affected cast.",
      };
    }

    const html = formatCutPagesEmailHtml({
      orgName: org.name,
      productionTitle: prod.title || `Production #${parsed.data.productionId}`,
      revision,
      characterNameMap: nameMap,
    });

    const fromAddress =
      process.env.EMAIL_FROM_ADDRESS || "Stage Management <stage@open-backstage.org>";

    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: fromAddress,
      to: [fromAddress],
      bcc: recipients,
      subject: `Script Revision (${revision.colorCode} Pages) — ${prod.title || "Production"}`,
      html,
    });
    if (error) {
      return { success: false, error: error.message || "Resend delivery failed." };
    }

    return { success: true, recipientCount: recipients.length };
  } catch (err) {
    console.error("notifyAffectedCastRevisionAction error:", err);
    return { success: false, error: "Failed to notify affected cast." };
  }
}
