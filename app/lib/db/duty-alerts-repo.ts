import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import type { RunnerAlert } from "@/db/schema/operations";
import { getOrganizationBySlugPg } from "./core-repo";
import { resolveOrgRowByPkThenBaserowId } from "./id-resolution";

function asAlerts(value: unknown): RunnerAlert[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (alert): alert is RunnerAlert =>
      Boolean(alert && typeof alert.id === "string" && typeof alert.actorName === "string")
  );
}

export async function getDutyRunnerAlertsPg(
  tenantSlug: string,
  productionId: number
): Promise<RunnerAlert[]> {
  if (!Number.isFinite(productionId) || productionId <= 0) return [];
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];
  const production = await resolveOrgRowByPkThenBaserowId(
    getDb(),
    schema.productions,
    org.id,
    productionId
  );
  if (!production) return [];

  const db = getDb();
  const [row] = await db
    .select({ activeRunnerAlerts: schema.productionLiveState.activeRunnerAlerts })
    .from(schema.productionLiveState)
    .where(
      and(
        eq(schema.productionLiveState.organizationId, org.id),
        eq(schema.productionLiveState.productionId, production.id)
      )
    )
    .limit(1);

  return asAlerts(row?.activeRunnerAlerts);
}

export async function setDutyRunnerAlertsPg(
  tenantSlug: string,
  productionId: number,
  alerts: RunnerAlert[]
): Promise<RunnerAlert[]> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");
  const production = await resolveOrgRowByPkThenBaserowId(
    getDb(),
    schema.productions,
    org.id,
    productionId
  );
  if (!production) throw new Error("Production not found");

  const db = getDb();
  const [existing] = await db
    .select({ id: schema.productionLiveState.id })
    .from(schema.productionLiveState)
    .where(
      and(
        eq(schema.productionLiveState.organizationId, org.id),
        eq(schema.productionLiveState.productionId, production.id)
      )
    )
    .limit(1);

  if (existing) {
    await db
      .update(schema.productionLiveState)
      .set({ activeRunnerAlerts: alerts, updatedAt: new Date() })
      .where(eq(schema.productionLiveState.id, existing.id));
  } else {
    await db.insert(schema.productionLiveState).values({
      organizationId: org.id,
      productionId: production.id,
      activeRunnerAlerts: alerts,
    });
  }

  return alerts;
}
