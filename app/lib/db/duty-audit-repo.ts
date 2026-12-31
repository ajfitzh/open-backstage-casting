import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg } from "./core-repo";

export async function recordDutyAuditLogPg(
  tenantSlug: string,
  input: {
    actorEmail: string;
    actorName?: string | null;
    action: string;
    entityType?: string | null;
    entityId?: string | number | null;
    details?: Record<string, unknown>;
  }
) {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const db = getDb();
  const [row] = await db
    .insert(schema.auditLogs)
    .values({
      organizationId: org.id,
      actorEmail: input.actorEmail.trim().toLowerCase(),
      actorName: input.actorName || null,
      action: input.action,
      entityType: input.entityType || null,
      entityId: input.entityId != null ? String(input.entityId) : null,
      details: input.details || {},
    })
    .returning();
  return row ?? null;
}
