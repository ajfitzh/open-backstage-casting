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

export interface RecordStationHeartbeatInput {
  status?: "online" | "degraded" | "offline";
  meta?: Record<string, unknown>;
  now?: Date;
  db?: any;
}

export interface RecordStationHeartbeatResult {
  ok: boolean;
  stationDeviceId: number;
  lastHeartbeatAt: Date;
  heartbeatStatus: string;
}

export interface RevokeStationDeviceResult {
  ok: boolean;
  stationDeviceId: number;
  organizationId: number;
  revokedAt: Date;
  revokedByEmail: string;
  alreadyRevoked: boolean;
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

export async function recordStationHeartbeat(
  stationDeviceId: number,
  organizationId: number,
  input: RecordStationHeartbeatInput = {}
): Promise<RecordStationHeartbeatResult | null> {
  const db = input.db ?? getDb();
  const now = input.now ?? new Date();
  const status = input.status ?? "online";

  const rows = await db
    .update(schema.stationDevices)
    .set({
      lastHeartbeatAt: now,
      heartbeatStatus: status,
      heartbeatMeta: input.meta ?? null,
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.stationDevices.id, stationDeviceId),
        eq(schema.stationDevices.organizationId, organizationId)
      )
    )
    .returning({
      id: schema.stationDevices.id,
      lastHeartbeatAt: schema.stationDevices.lastHeartbeatAt,
      heartbeatStatus: schema.stationDevices.heartbeatStatus,
    });

  if (!rows[0] || !rows[0].lastHeartbeatAt) {
    return null;
  }

  return {
    ok: true,
    stationDeviceId: rows[0].id,
    lastHeartbeatAt: new Date(rows[0].lastHeartbeatAt),
    heartbeatStatus: rows[0].heartbeatStatus,
  };
}

export async function revokeStationDevice(
  stationDeviceId: number,
  organizationId: number,
  revokedByEmail: string,
  now = new Date(),
  options?: { db?: any }
): Promise<RevokeStationDeviceResult | null> {
  const db = options?.db ?? getDb();

  // Find existing row first to check tenant ownership and whether already revoked
  const [existing] = await db
    .select({
      id: schema.stationDevices.id,
      organizationId: schema.stationDevices.organizationId,
      revokedAt: schema.stationDevices.revokedAt,
      revokedByEmail: schema.stationDevices.revokedByEmail,
    })
    .from(schema.stationDevices)
    .where(
      and(
        eq(schema.stationDevices.id, stationDeviceId),
        eq(schema.stationDevices.organizationId, organizationId)
      )
    )
    .limit(1);

  if (!existing) {
    return null;
  }

  if (existing.revokedAt) {
    return {
      ok: true,
      stationDeviceId: existing.id,
      organizationId: existing.organizationId,
      revokedAt: new Date(existing.revokedAt),
      revokedByEmail: existing.revokedByEmail ?? revokedByEmail,
      alreadyRevoked: true,
    };
  }

  const [updated] = await db
    .update(schema.stationDevices)
    .set({
      revokedAt: now,
      revokedByEmail: revokedByEmail.trim().toLowerCase(),
      updatedAt: now,
    })
    .where(
      and(
        eq(schema.stationDevices.id, stationDeviceId),
        eq(schema.stationDevices.organizationId, organizationId)
      )
    )
    .returning({
      id: schema.stationDevices.id,
      organizationId: schema.stationDevices.organizationId,
      revokedAt: schema.stationDevices.revokedAt,
      revokedByEmail: schema.stationDevices.revokedByEmail,
    });

  if (!updated || !updated.revokedAt) {
    return null;
  }

  return {
    ok: true,
    stationDeviceId: updated.id,
    organizationId: updated.organizationId,
    revokedAt: new Date(updated.revokedAt),
    revokedByEmail: updated.revokedByEmail ?? revokedByEmail,
    alreadyRevoked: false,
  };
}
