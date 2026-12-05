import { and, count, desc, eq, isNotNull } from "drizzle-orm";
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
import {
  classifyRentalAccountStanding,
  mapCrmTypeToDbType,
  normalizeCrmCustomerType,
  normalizeDepositTier,
  summarizeCustomerOrders,
  type RawRentalOrderForCrm,
  type RentalCustomerDto,
  type RentalCustomerMeta,
  type RentalCustomerType,
  type RentalDepositTier,
} from "@/app/lib/rental-crm-helpers";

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

function getRentalCustomerMetaMap(
  settings: unknown
): Record<string, RentalCustomerMeta> {
  if (!settings || typeof settings !== "object") return {};
  const raw = (settings as Record<string, unknown>).rentalCustomerMeta;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return { ...(raw as Record<string, RentalCustomerMeta>) };
}

async function saveRentalCustomerMeta(
  org: { id: number; slug: string; settings: unknown },
  customerId: number,
  meta: RentalCustomerMeta | null
): Promise<Record<string, RentalCustomerMeta>> {
  const map = getRentalCustomerMetaMap(org.settings);
  const key = String(customerId);
  if (meta === null) {
    if (!(key in map)) return map;
    delete map[key];
  } else {
    map[key] = meta;
  }

  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        rentalCustomerMeta: map,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return map;
}

function mapRentalOrderRowForCrm(
  row: typeof schema.rentalOrders.$inferSelect
): RawRentalOrderForCrm {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    customerId: row.customerId,
    status: row.status,
    pickupOn: row.pickupOn ?? null,
    dueOn: row.dueOn ?? null,
    returnedOn: row.returnedOn ?? null,
    subtotalCents: row.subtotalCents,
    discountCents: row.discountCents,
    taxCents: row.taxCents,
    damageFeeCents: row.damageFeeCents,
    depositCents: row.depositCents,
    depositStatus: row.depositStatus,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapCustomerRowToDto(
  row: typeof schema.rentalCustomers.$inferSelect,
  meta: RentalCustomerMeta | undefined,
  orders: RawRentalOrderForCrm[]
): RentalCustomerDto {
  const customerType = normalizeCrmCustomerType(row.customerType, meta?.crmType);
  const depositTier = normalizeDepositTier(meta?.depositTier);
  const doNotRent = Boolean(meta?.doNotRent);
  const standingReason = (meta?.standingReason || "").trim();
  const orderSummary = summarizeCustomerOrders(orders);
  const standing = classifyRentalAccountStanding({
    doNotRent,
    depositsHeldCents: orderSummary.depositsHeldCents,
    unpaidBalanceCents: orderSummary.unpaidBalanceCents,
    hasOverdueOrder: orderSummary.hasOverdueOrder,
  });

  return {
    id: row.id,
    name: row.name,
    customerType,
    contactName: row.contactName?.trim() || "",
    contactEmail: row.contactEmail?.trim() || "",
    contactPhone: row.contactPhone?.trim() || "",
    billingAddress: row.billingAddress?.trim() || "",
    taxExempt: row.taxExempt,
    taxExemptCert: row.taxExemptCert?.trim() || "",
    taxExemptExpires: row.taxExemptExpires ?? null,
    depositTier,
    doNotRent,
    standingReason,
    notes: row.notes?.trim() || "",
    activeOrderCount: orderSummary.activeOrderCount,
    lifetimeOrderCount: orderSummary.lifetimeOrderCount,
    totalBilledCents: orderSummary.totalBilledCents,
    depositsHeldCents: orderSummary.depositsHeldCents,
    depositsReturnedCents: orderSummary.depositsReturnedCents,
    depositsForfeitedCents: orderSummary.depositsForfeitedCents,
    unpaidBalanceCents: orderSummary.unpaidBalanceCents,
    standing,
    recentOrders: orderSummary.recentOrders,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listRentalCustomersPg(
  tenantSlug: string
): Promise<RentalCustomerDto[]> {
  if (!isPostgresEnabled()) return [];
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const db = getDb();
  const [customerRows, orderRows] = await Promise.all([
    db
      .select()
      .from(schema.rentalCustomers)
      .where(eq(schema.rentalCustomers.organizationId, org.id))
      .orderBy(desc(schema.rentalCustomers.updatedAt), desc(schema.rentalCustomers.id)),
    db
      .select()
      .from(schema.rentalOrders)
      .where(
        and(
          eq(schema.rentalOrders.organizationId, org.id),
          isNotNull(schema.rentalOrders.customerId)
        )
      )
      .orderBy(desc(schema.rentalOrders.createdAt)),
  ]);

  const ordersByCustomer = new Map<number, RawRentalOrderForCrm[]>();
  for (const row of orderRows) {
    if (row.customerId == null) continue;
    const list = ordersByCustomer.get(row.customerId) || [];
    list.push(mapRentalOrderRowForCrm(row));
    ordersByCustomer.set(row.customerId, list);
  }

  const metaMap = getRentalCustomerMetaMap(org.settings);
  return customerRows.map((row) =>
    mapCustomerRowToDto(
      row,
      metaMap[String(row.id)],
      ordersByCustomer.get(row.id) || []
    )
  );
}

export interface RentalCustomerWriteInput {
  name: string;
  customerType: RentalCustomerType;
  contactName?: string;
  contactEmail?: string;
  contactPhone?: string;
  billingAddress?: string;
  taxExempt: boolean;
  taxExemptCert?: string;
  taxExemptExpires?: string | null;
  depositTier: RentalDepositTier;
  doNotRent?: boolean;
  standingReason?: string;
  notes?: string;
}

export async function createRentalCustomerPg(
  tenantSlug: string,
  input: RentalCustomerWriteInput
): Promise<RentalCustomerDto> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const db = getDb();
  const now = new Date();
  const taxExemptCert = input.taxExempt
    ? (input.taxExemptCert || "").trim() || "ON-FILE"
    : null;

  const [created] = await db
    .insert(schema.rentalCustomers)
    .values({
      organizationId: org.id,
      name: input.name.trim(),
      customerType: mapCrmTypeToDbType(input.customerType),
      contactName: input.contactName?.trim() || null,
      contactEmail: input.contactEmail?.trim() || null,
      contactPhone: input.contactPhone?.trim() || null,
      billingAddress: input.billingAddress?.trim() || null,
      taxExempt: input.taxExempt,
      taxExemptCert,
      taxExemptExpires: input.taxExempt ? input.taxExemptExpires ?? null : null,
      notes: input.notes?.trim() || null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  const meta: RentalCustomerMeta = {
    crmType: input.customerType,
    depositTier: input.depositTier,
    doNotRent: Boolean(input.doNotRent),
    standingReason: input.standingReason?.trim() || "",
  };
  await saveRentalCustomerMeta(org, created.id, meta);

  return mapCustomerRowToDto(created, meta, []);
}

export async function updateRentalCustomerPg(
  tenantSlug: string,
  customerId: number,
  input: RentalCustomerWriteInput
): Promise<RentalCustomerDto | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const db = getDb();
  const taxExemptCert = input.taxExempt
    ? (input.taxExemptCert || "").trim() || "ON-FILE"
    : null;

  const [updated] = await db
    .update(schema.rentalCustomers)
    .set({
      name: input.name.trim(),
      customerType: mapCrmTypeToDbType(input.customerType),
      contactName: input.contactName?.trim() || null,
      contactEmail: input.contactEmail?.trim() || null,
      contactPhone: input.contactPhone?.trim() || null,
      billingAddress: input.billingAddress?.trim() || null,
      taxExempt: input.taxExempt,
      taxExemptCert,
      taxExemptExpires: input.taxExempt ? input.taxExemptExpires ?? null : null,
      notes: input.notes?.trim() || null,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.rentalCustomers.organizationId, org.id),
        eq(schema.rentalCustomers.id, customerId)
      )
    )
    .returning();

  if (!updated) return null;

  const meta: RentalCustomerMeta = {
    crmType: input.customerType,
    depositTier: input.depositTier,
    doNotRent: Boolean(input.doNotRent),
    standingReason: input.standingReason?.trim() || "",
  };
  await saveRentalCustomerMeta(org, customerId, meta);

  const orderRows = await db
    .select()
    .from(schema.rentalOrders)
    .where(
      and(
        eq(schema.rentalOrders.organizationId, org.id),
        eq(schema.rentalOrders.customerId, customerId)
      )
    )
    .orderBy(desc(schema.rentalOrders.createdAt));

  return mapCustomerRowToDto(
    updated,
    meta,
    orderRows.map(mapRentalOrderRowForCrm)
  );
}

export async function deleteRentalCustomerPg(
  tenantSlug: string,
  customerId: number
): Promise<{ deleted: boolean; blockedByOrdersCount?: number }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const db = getDb();
  const [orderCountRow] = await db
    .select({ total: count() })
    .from(schema.rentalOrders)
    .where(
      and(
        eq(schema.rentalOrders.organizationId, org.id),
        eq(schema.rentalOrders.customerId, customerId)
      )
    );

  const linkedOrders = Number(orderCountRow?.total || 0);
  if (linkedOrders > 0) {
    return { deleted: false, blockedByOrdersCount: linkedOrders };
  }

  const [deleted] = await db
    .delete(schema.rentalCustomers)
    .where(
      and(
        eq(schema.rentalCustomers.organizationId, org.id),
        eq(schema.rentalCustomers.id, customerId)
      )
    )
    .returning({ id: schema.rentalCustomers.id });

  if (!deleted) return { deleted: false };
  await saveRentalCustomerMeta(org, customerId, null);
  return { deleted: true };
}

