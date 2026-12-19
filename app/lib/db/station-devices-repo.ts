import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";

export interface ActiveStationDeviceRecord {
  id: number;
  organizationId: number;
  roomId: string;
  label: string;
  capabilities: string[];
  revokedAt: Date | null;
  revokedByEmail: string | null;
  tenantSlug: string;
}

export async function findStationDeviceForAuth(
  stationDeviceId: number,
  tenantSlug: string
): Promise<ActiveStationDeviceRecord | null> {
  const db = getDb();
  const rows = await db
    .select({
      id: schema.stationDevices.id,
      organizationId: schema.stationDevices.organizationId,
      roomId: schema.stationDevices.roomId,
      label: schema.stationDevices.label,
      capabilities: schema.stationDevices.capabilities,
      revokedAt: schema.stationDevices.revokedAt,
      revokedByEmail: schema.stationDevices.revokedByEmail,
      tenantSlug: schema.organizations.slug,
    })
    .from(schema.stationDevices)
    .innerJoin(
      schema.organizations,
      eq(schema.stationDevices.organizationId, schema.organizations.id)
    )
    .where(
      and(
        eq(schema.stationDevices.id, stationDeviceId),
        eq(schema.organizations.slug, tenantSlug.toLowerCase())
      )
    )
    .limit(1);

  if (!rows[0]) {
    return null;
  }

  return {
    ...rows[0],
    revokedAt: rows[0].revokedAt ? new Date(rows[0].revokedAt) : null,
  };
}
