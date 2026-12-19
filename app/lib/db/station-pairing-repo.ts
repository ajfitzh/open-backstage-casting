import crypto from "node:crypto";
import { and, desc, eq, gt, isNull, or } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";

const DUMMY_SECRET_HASH = "0".repeat(64);
const MAX_ROOM_ID_LENGTH = 120;
const MAX_LABEL_LENGTH = 120;
const MAX_CAPABILITIES = 32;
const MAX_CAPABILITY_LENGTH = 64;

export type StationPairingStatus = "pending" | "approved" | "consumed" | "expired";

export interface StationPairingCandidate {
  id: number;
  code: string;
  pollTokenHash: string;
  organizationId: number | null;
  tenantSlug: string | null;
  roomId: string | null;
  label: string | null;
  capabilities: string[] | null;
  overridePinHash: string | null;
  status: StationPairingStatus;
  stationDeviceId: number | null;
  approvedByEmail: string | null;
  expiresAt: Date;
  createdAt: Date;
}

export type ApproveStationPairingResult =
  | { ok: true; id: number }
  | { ok: false; reason: "not_found" | "cross_tenant" | "invalid_input" };

export type StationPairPollDecision =
  | { outcome: "pending" }
  | { outcome: "expired" }
  | {
      outcome: "approved";
      pairingId: number;
      stationDeviceId: number;
      organizationId: number;
      tenant: string;
      roomId: string;
      label: string;
      capabilities: string[];
      stationToken: string;
      approvedByEmail: string | null;
    };

export interface ClaimedStationEnrollment {
  stationDeviceId: number;
  organizationId: number;
  tenantSlug: string;
  roomId: string;
  label: string;
  capabilities: string[];
  approvedByEmail: string | null;
}

export interface StationPairingStore {
  hasUnexpiredPendingCode(code: string, now: Date): Promise<boolean>;
  insertPending(input: {
    code: string;
    pollTokenHash: string;
    organizationId: number | null;
    expiresAt: Date;
  }): Promise<{ id: number; code: string; organizationId: number | null; expiresAt: Date }>;
  findLatestPendingByCode(
    code: string,
    now: Date
  ): Promise<{ id: number; organizationId: number | null } | null>;
  markApproved(input: {
    id: number;
    organizationId: number;
    roomId: string;
    label: string;
    capabilities: string[];
    overridePinHash: string | null;
    approvedByEmail: string;
    now: Date;
  }): Promise<boolean>;
  listCandidatesByCode(code: string, limit: number): Promise<StationPairingCandidate[]>;
  claimAndEnrollApproved(input: {
    pairingId: number;
    tokenHash: string;
    now: Date;
  }): Promise<ClaimedStationEnrollment | null>;
}

function asDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

export function hashStationSecret(secret: string): string {
  return crypto.createHash("sha256").update(secret).digest("hex");
}

export function generateStationPairingCode(): string {
  return crypto.randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function generateStationSecret(): string {
  return crypto.randomBytes(32).toString("base64url");
}

function hashesEqualConstantTime(storedHex: string, providedHex: string): boolean {
  const right = Buffer.from(providedHex, "utf8");
  const normalizedStored =
    storedHex.length === providedHex.length ? storedHex : DUMMY_SECRET_HASH;
  const left = Buffer.from(normalizedStored, "utf8");
  if (left.length !== right.length) {
    return false;
  }
  const matches = crypto.timingSafeEqual(left, right);
  return storedHex.length === providedHex.length && matches;
}

export function verifyStationSecretConstantTime(
  storedHex: string,
  providedSecret: string
): boolean {
  const providedHex = hashStationSecret(providedSecret);
  return hashesEqualConstantTime(storedHex, providedHex);
}

export function normalizeStationCapabilities(input: unknown): string[] | null {
  if (input === undefined || input === null) {
    return [];
  }
  if (!Array.isArray(input) || input.length > MAX_CAPABILITIES) {
    return null;
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of input) {
    if (typeof item !== "string") {
      return null;
    }
    const trimmed = item.trim();
    if (!trimmed || trimmed.length > MAX_CAPABILITY_LENGTH) {
      return null;
    }
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  return result;
}

export function normalizeRoomId(roomId: string): string | null {
  const clean = (roomId || "").trim();
  if (!clean || clean.length > MAX_ROOM_ID_LENGTH) {
    return null;
  }
  return clean;
}

export function normalizeStationLabel(label: string): string | null {
  const clean = (label || "").trim();
  if (!clean || clean.length > MAX_LABEL_LENGTH) {
    return null;
  }
  return clean;
}

export function createStationPairingRepo(store: StationPairingStore) {
  return {
    async hasUnexpiredPendingStationCode(code: string, now = new Date()): Promise<boolean> {
      return store.hasUnexpiredPendingCode(code, now);
    },

    async insertPendingStationPairing(input: {
      code: string;
      pollTokenHash: string;
      organizationId?: number | null;
      expiresAt: Date;
    }): Promise<{ id: number; code: string; organizationId: number | null; expiresAt: Date }> {
      if (!/^\d{6}$/.test(input.code)) {
        throw new Error("Station pairing code must be six digits.");
      }
      if (!/^[0-9a-f]{64}$/.test(input.pollTokenHash)) {
        throw new Error("pollTokenHash must be a lowercase 64-character SHA-256 hex digest.");
      }
      return store.insertPending({
        code: input.code,
        pollTokenHash: input.pollTokenHash,
        organizationId: input.organizationId ?? null,
        expiresAt: input.expiresAt,
      });
    },

    async approvePendingStationPairing(input: {
      code: string;
      organizationId: number;
      roomId: string;
      label: string;
      capabilities?: string[];
      overridePinHash?: string | null;
      approvedByEmail: string;
      now?: Date;
    }): Promise<ApproveStationPairingResult> {
      const now = input.now ?? new Date();
      if (!/^\d{6}$/.test(input.code) || !Number.isInteger(input.organizationId) || input.organizationId <= 0) {
        return { ok: false, reason: "invalid_input" };
      }
      const roomId = normalizeRoomId(input.roomId);
      const label = normalizeStationLabel(input.label);
      const capabilities = normalizeStationCapabilities(input.capabilities ?? []);
      const approvedByEmail = (input.approvedByEmail || "").trim().toLowerCase();
      if (!roomId || !label || capabilities === null || !approvedByEmail) {
        return { ok: false, reason: "invalid_input" };
      }
      if (
        input.overridePinHash !== undefined &&
        input.overridePinHash !== null &&
        !/^[0-9a-f]{64}$/.test(input.overridePinHash)
      ) {
        return { ok: false, reason: "invalid_input" };
      }

      const candidate = await store.findLatestPendingByCode(input.code, now);
      if (!candidate) {
        return { ok: false, reason: "not_found" };
      }

      if (candidate.organizationId !== null && candidate.organizationId !== input.organizationId) {
        return { ok: false, reason: "cross_tenant" };
      }

      const updated = await store.markApproved({
        id: candidate.id,
        organizationId: input.organizationId,
        roomId,
        label,
        capabilities,
        overridePinHash: input.overridePinHash ?? null,
        approvedByEmail,
        now,
      });

      if (!updated) {
        return { ok: false, reason: "not_found" };
      }
      return { ok: true, id: candidate.id };
    },

    async redeemStationPairPoll(input: {
      code: string;
      pollToken: string;
      expectedTenantSlug?: string | null;
      now?: Date;
    }): Promise<StationPairPollDecision> {
      const now = input.now ?? new Date();
      const code = (input.code || "").trim();
      const pollToken = (input.pollToken || "").trim();

      if (!/^\d{6}$/.test(code) || !pollToken) {
        hashesEqualConstantTime(DUMMY_SECRET_HASH, DUMMY_SECRET_HASH);
        return { outcome: "pending" };
      }

      const rows = await store.listCandidatesByCode(code, 8);
      const providedHex = hashStationSecret(pollToken);
      const targets: Array<StationPairingCandidate | null> = rows.length > 0 ? rows : [null];
      let matched: StationPairingCandidate | null = null;

      for (let index = 0; index < targets.length; index += 1) {
        const row = targets[index];
        const stored = row?.pollTokenHash ?? DUMMY_SECRET_HASH;
        const equal = hashesEqualConstantTime(stored, providedHex);
        if (equal && row && matched === null) {
          matched = row;
        }
      }

      if (!matched) {
        return { outcome: "pending" };
      }

      const cleanExpectedTenant = input.expectedTenantSlug
        ? input.expectedTenantSlug.trim().toLowerCase()
        : null;
      if (
        cleanExpectedTenant &&
        matched.tenantSlug !== null &&
        matched.tenantSlug.toLowerCase() !== cleanExpectedTenant
      ) {
        return { outcome: "pending" };
      }

      const expiresAt = asDate(matched.expiresAt);
      const timedOut = expiresAt.getTime() <= now.getTime();
      if (matched.status === "consumed" || matched.status === "expired" || timedOut) {
        return { outcome: "expired" };
      }

      if (
        matched.status !== "approved" ||
        typeof matched.organizationId !== "number" ||
        matched.organizationId <= 0 ||
        !matched.roomId ||
        !matched.label ||
        !matched.tenantSlug
      ) {
        return { outcome: "pending" };
      }

      const stationToken = generateStationSecret();
      const tokenHash = hashStationSecret(stationToken);

      const enrolled = await store.claimAndEnrollApproved({
        pairingId: matched.id,
        tokenHash,
        now,
      });

      if (!enrolled) {
        return { outcome: "expired" };
      }

      return {
        outcome: "approved",
        pairingId: matched.id,
        stationDeviceId: enrolled.stationDeviceId,
        organizationId: enrolled.organizationId,
        tenant: enrolled.tenantSlug,
        roomId: enrolled.roomId,
        label: enrolled.label,
        capabilities: enrolled.capabilities,
        stationToken,
        approvedByEmail: enrolled.approvedByEmail,
      };
    },
  };
}

const pgStationPairingStore: StationPairingStore = {
  async hasUnexpiredPendingCode(code: string, now: Date): Promise<boolean> {
    const db = getDb();
    const [row] = await db
      .select({ id: schema.stationDevicePairings.id })
      .from(schema.stationDevicePairings)
      .where(
        and(
          eq(schema.stationDevicePairings.code, code),
          eq(schema.stationDevicePairings.status, "pending"),
          gt(schema.stationDevicePairings.expiresAt, now)
        )
      )
      .limit(1);
    return Boolean(row);
  },

  async insertPending(input) {
    const db = getDb();
    const [row] = await db
      .insert(schema.stationDevicePairings)
      .values({
        code: input.code,
        pollTokenHash: input.pollTokenHash,
        organizationId: input.organizationId,
        status: "pending",
        expiresAt: input.expiresAt,
      })
      .returning({
        id: schema.stationDevicePairings.id,
        code: schema.stationDevicePairings.code,
        organizationId: schema.stationDevicePairings.organizationId,
        expiresAt: schema.stationDevicePairings.expiresAt,
      });

    if (!row) {
      throw new Error("Could not insert station pairing.");
    }

    return {
      id: row.id,
      code: row.code,
      organizationId: row.organizationId,
      expiresAt: asDate(row.expiresAt),
    };
  },

  async findLatestPendingByCode(code: string, now: Date) {
    const db = getDb();
    const [candidate] = await db
      .select({
        id: schema.stationDevicePairings.id,
        organizationId: schema.stationDevicePairings.organizationId,
      })
      .from(schema.stationDevicePairings)
      .where(
        and(
          eq(schema.stationDevicePairings.code, code),
          eq(schema.stationDevicePairings.status, "pending"),
          gt(schema.stationDevicePairings.expiresAt, now)
        )
      )
      .orderBy(desc(schema.stationDevicePairings.createdAt), desc(schema.stationDevicePairings.id))
      .limit(1);

    return candidate ?? null;
  },

  async markApproved(input) {
    const db = getDb();
    const [updated] = await db
      .update(schema.stationDevicePairings)
      .set({
        organizationId: input.organizationId,
        roomId: input.roomId,
        label: input.label,
        capabilities: input.capabilities,
        overridePinHash: input.overridePinHash,
        approvedByEmail: input.approvedByEmail,
        status: "approved",
      })
      .where(
        and(
          eq(schema.stationDevicePairings.id, input.id),
          eq(schema.stationDevicePairings.status, "pending"),
          gt(schema.stationDevicePairings.expiresAt, input.now),
          or(
            isNull(schema.stationDevicePairings.organizationId),
            eq(schema.stationDevicePairings.organizationId, input.organizationId)
          )
        )
      )
      .returning({ id: schema.stationDevicePairings.id });

    return Boolean(updated);
  },

  async listCandidatesByCode(code: string, limit: number): Promise<StationPairingCandidate[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: schema.stationDevicePairings.id,
        code: schema.stationDevicePairings.code,
        pollTokenHash: schema.stationDevicePairings.pollTokenHash,
        organizationId: schema.stationDevicePairings.organizationId,
        tenantSlug: schema.organizations.slug,
        roomId: schema.stationDevicePairings.roomId,
        label: schema.stationDevicePairings.label,
        capabilities: schema.stationDevicePairings.capabilities,
        overridePinHash: schema.stationDevicePairings.overridePinHash,
        status: schema.stationDevicePairings.status,
        stationDeviceId: schema.stationDevicePairings.stationDeviceId,
        approvedByEmail: schema.stationDevicePairings.approvedByEmail,
        expiresAt: schema.stationDevicePairings.expiresAt,
        createdAt: schema.stationDevicePairings.createdAt,
      })
      .from(schema.stationDevicePairings)
      .leftJoin(
        schema.organizations,
        eq(schema.stationDevicePairings.organizationId, schema.organizations.id)
      )
      .where(eq(schema.stationDevicePairings.code, code))
      .orderBy(desc(schema.stationDevicePairings.createdAt), desc(schema.stationDevicePairings.id))
      .limit(limit);

    return rows.map((row) => ({
      ...row,
      expiresAt: asDate(row.expiresAt),
      createdAt: asDate(row.createdAt),
    }));
  },

  async claimAndEnrollApproved(input): Promise<ClaimedStationEnrollment | null> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(schema.stationDevicePairings)
        .set({ status: "consumed" })
        .where(
          and(
            eq(schema.stationDevicePairings.id, input.pairingId),
            eq(schema.stationDevicePairings.status, "approved"),
            gt(schema.stationDevicePairings.expiresAt, input.now)
          )
        )
        .returning({
          id: schema.stationDevicePairings.id,
          organizationId: schema.stationDevicePairings.organizationId,
          roomId: schema.stationDevicePairings.roomId,
          label: schema.stationDevicePairings.label,
          capabilities: schema.stationDevicePairings.capabilities,
          overridePinHash: schema.stationDevicePairings.overridePinHash,
          approvedByEmail: schema.stationDevicePairings.approvedByEmail,
        });

      if (
        !claimed ||
        typeof claimed.organizationId !== "number" ||
        !claimed.roomId ||
        !claimed.label
      ) {
        return null;
      }

      const [org] = await tx
        .select({ slug: schema.organizations.slug })
        .from(schema.organizations)
        .where(eq(schema.organizations.id, claimed.organizationId))
        .limit(1);

      if (!org?.slug) {
        throw new Error("Approved station pairing references missing organization.");
      }

      const capabilities = Array.isArray(claimed.capabilities) ? claimed.capabilities : [];

      const [device] = await tx
        .insert(schema.stationDevices)
        .values({
          organizationId: claimed.organizationId,
          roomId: claimed.roomId,
          label: claimed.label,
          capabilities,
          tokenHash: input.tokenHash,
          overridePinHash: claimed.overridePinHash ?? null,
          heartbeatStatus: "offline",
        })
        .returning({ id: schema.stationDevices.id });

      if (!device) {
        throw new Error("Could not create station device during pairing redemption.");
      }

      await tx
        .update(schema.stationDevicePairings)
        .set({ stationDeviceId: device.id })
        .where(eq(schema.stationDevicePairings.id, claimed.id));

      return {
        stationDeviceId: device.id,
        organizationId: claimed.organizationId,
        tenantSlug: org.slug,
        roomId: claimed.roomId,
        label: claimed.label,
        capabilities,
        approvedByEmail: claimed.approvedByEmail,
      };
    });
  },
};

const defaultRepo = createStationPairingRepo(pgStationPairingStore);

export const hasUnexpiredPendingStationCode = defaultRepo.hasUnexpiredPendingStationCode;
export const insertPendingStationPairing = defaultRepo.insertPendingStationPairing;
export const approvePendingStationPairing = defaultRepo.approvePendingStationPairing;
export const redeemStationPairPoll = defaultRepo.redeemStationPairPoll;

export async function findTenantRoomForStationPair(
  tenantSlug: string,
  roomId: string
): Promise<
  | { ok: true; organizationId: number; tenantSlug: string; roomId: string }
  | { ok: false; reason: "workspace" | "room" }
> {
  const cleanRoomId = normalizeRoomId(roomId);
  if (!cleanRoomId) {
    return { ok: false, reason: "room" };
  }

  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) {
    return { ok: false, reason: "workspace" };
  }

  return {
    ok: true,
    organizationId: org.id,
    tenantSlug: org.slug,
    roomId: cleanRoomId,
  };
}
