import { and, desc, eq } from "drizzle-orm";
import { getDb, isPostgresEnabled, schema } from "@/db";
import { getOrganizationBySlugPg } from "./core-repo";
import { revalidateCacheTag, tenantConfigCacheTag } from "@/app/lib/cache-tags";
import {
  buildPropQrUrl,
  generateAssetSku,
  normalizePropCategory,
  normalizePropCondition,
  type PropInventoryCategory,
  type PropInventoryCondition,
  type PropInventoryItemDto,
} from "@/app/lib/prop-inventory-helpers";

function getNonRentableSet(settings: unknown): Set<number> {
  if (!settings || typeof settings !== "object") return new Set();
  const raw = (settings as Record<string, unknown>).nonRentablePropIds;
  if (!Array.isArray(raw)) return new Set();
  return new Set(
    raw.filter((id): id is number => typeof id === "number" && Number.isInteger(id) && id > 0)
  );
}

function mapPropRowToDto(
  tenantSlug: string,
  row: typeof schema.propInventory.$inferSelect,
  nonRentableSet: ReadonlySet<number>
): PropInventoryItemDto {
  const condition = normalizePropCondition(row.status);
  const category = normalizePropCategory(row.category);
  return {
    id: row.id,
    sku: row.sku,
    qrCodeValue: row.qrCodeValue?.trim() || buildPropQrUrl(tenantSlug, row.id),
    name: row.name,
    category,
    condition,
    binLocation: row.binLocation?.trim() || "",
    photoUrl: row.photoUrl ?? null,
    quantityTotal: row.quantityTotal,
    replacementValueCents: row.replacementValueCents ?? null,
    rentalEligible: !nonRentableSet.has(row.id),
    notes: row.notes?.trim() || "",
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function updateNonRentablePropFlag(
  org: { id: number; slug: string; settings: unknown },
  itemId: number,
  rentalEligible: boolean
): Promise<Set<number>> {
  const currentSet = getNonRentableSet(org.settings);
  const hadFlag = currentSet.has(itemId);
  const shouldHaveFlag = !rentalEligible;
  if (hadFlag === shouldHaveFlag) return currentSet;

  if (shouldHaveFlag) currentSet.add(itemId);
  else currentSet.delete(itemId);

  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        nonRentablePropIds: Array.from(currentSet),
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return currentSet;
}

export async function listPropInventoryPg(
  tenantSlug: string
): Promise<PropInventoryItemDto[]> {
  if (!isPostgresEnabled()) return [];
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.propInventory)
    .where(eq(schema.propInventory.organizationId, org.id))
    .orderBy(desc(schema.propInventory.updatedAt), desc(schema.propInventory.id));

  const nonRentableSet = getNonRentableSet(org.settings);
  return rows.map((row) => mapPropRowToDto(tenantSlug, row, nonRentableSet));
}

export async function createPropInventoryItemPg(
  tenantSlug: string,
  input: {
    name: string;
    sku?: string;
    category: PropInventoryCategory;
    condition: PropInventoryCondition;
    binLocation?: string;
    quantityTotal: number;
    replacementValueCents?: number | null;
    rentalEligible: boolean;
    notes?: string;
  }
): Promise<PropInventoryItemDto> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const db = getDb();
  const existingRows = await db
    .select({ id: schema.propInventory.id, sku: schema.propInventory.sku })
    .from(schema.propInventory)
    .where(eq(schema.propInventory.organizationId, org.id));

  const existingSkus = new Set(existingRows.map((r) => r.sku.toUpperCase()));
  let resolvedSku = (input.sku || "").trim().toUpperCase();
  if (!resolvedSku) {
    let seq = existingRows.length + 1;
    do {
      resolvedSku = generateAssetSku(input.category, seq);
      seq += 1;
    } while (existingSkus.has(resolvedSku));
  }

  const quantityTotal = Math.max(1, Math.floor(input.quantityTotal));
  const isSerialized = quantityTotal === 1;
  const now = new Date();

  const [created] = await db
    .insert(schema.propInventory)
    .values({
      organizationId: org.id,
      sku: resolvedSku,
      qrCodeValue: null,
      name: input.name.trim(),
      category: input.category,
      binLocation: input.binLocation?.trim() || null,
      isSerialized,
      quantityTotal,
      replacementValueCents: input.replacementValueCents ?? null,
      status: input.condition,
      notes: input.notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const qrUrl = buildPropQrUrl(org.slug, created.id);
  const [updated] = await db
    .update(schema.propInventory)
    .set({ qrCodeValue: qrUrl })
    .where(eq(schema.propInventory.id, created.id))
    .returning();

  const nonRentableSet = await updateNonRentablePropFlag(
    org,
    created.id,
    input.rentalEligible
  );

  return mapPropRowToDto(org.slug, updated || created, nonRentableSet);
}

export async function updatePropInventoryItemPg(
  tenantSlug: string,
  itemId: number,
  input: {
    name: string;
    sku: string;
    category: PropInventoryCategory;
    condition: PropInventoryCondition;
    binLocation?: string;
    quantityTotal: number;
    replacementValueCents?: number | null;
    rentalEligible: boolean;
    notes?: string;
  }
): Promise<PropInventoryItemDto | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const quantityTotal = Math.max(1, Math.floor(input.quantityTotal));
  const isSerialized = quantityTotal === 1;
  const db = getDb();

  const [updated] = await db
    .update(schema.propInventory)
    .set({
      name: input.name.trim(),
      sku: input.sku.trim().toUpperCase(),
      category: input.category,
      status: input.condition,
      binLocation: input.binLocation?.trim() || null,
      isSerialized,
      quantityTotal,
      replacementValueCents: input.replacementValueCents ?? null,
      notes: input.notes?.trim() || null,
      qrCodeValue: buildPropQrUrl(org.slug, itemId),
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.propInventory.organizationId, org.id),
        eq(schema.propInventory.id, itemId)
      )
    )
    .returning();

  if (!updated) return null;

  const nonRentableSet = await updateNonRentablePropFlag(
    org,
    itemId,
    input.rentalEligible
  );
  return mapPropRowToDto(org.slug, updated, nonRentableSet);
}

export async function deletePropInventoryItemPg(
  tenantSlug: string,
  itemId: number
): Promise<boolean> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const db = getDb();
  const [deleted] = await db
    .delete(schema.propInventory)
    .where(
      and(
        eq(schema.propInventory.organizationId, org.id),
        eq(schema.propInventory.id, itemId)
      )
    )
    .returning({ id: schema.propInventory.id });

  if (!deleted) return false;
  await updateNonRentablePropFlag(org, itemId, true);
  return true;
}
