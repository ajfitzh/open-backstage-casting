import { and, count, desc, eq, inArray, isNotNull } from "drizzle-orm";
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
  computeOrderTotalCents,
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
import {
  calculateOrderPricing,
  checkItemAvailability,
  extractActiveBookingSpans,
  generateNextOrderNumber,
  isOrderHoldingInventory,
  type RentalItemRateDto,
  type RentalOrderDto,
  type RentalOrderItemDto,
  type RentalOrderStatus,
  type RentalRateBasis,
} from "@/app/lib/rental-order-helpers";
import {
  calculateReturnSettlement,
  type RentalOrderBillingMeta,
  type RentalPaymentMethod,
  type ReturnInspectionCondition,
  type ReturnSettlementResult,
} from "@/app/lib/rental-billing-helpers";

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

function mapRateRowToDto(
  row: typeof schema.rentalItemRates.$inferSelect
): RentalItemRateDto {
  return {
    id: row.id,
    itemType: row.itemType as "garment" | "tech" | "prop",
    category: row.category ?? null,
    dailyCents: row.dailyCents ?? null,
    weeklyCents: row.weeklyCents ?? null,
    flatCents: row.flatCents ?? null,
    depositCents: row.depositCents,
    bufferDays: row.bufferDays,
    active: row.active,
  };
}

export async function listRentalItemRatesPg(
  tenantSlug: string
): Promise<RentalItemRateDto[]> {
  if (!isPostgresEnabled()) return [];
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const db = getDb();
  const rows = await db
    .select()
    .from(schema.rentalItemRates)
    .where(eq(schema.rentalItemRates.organizationId, org.id))
    .orderBy(desc(schema.rentalItemRates.updatedAt), desc(schema.rentalItemRates.id));

  return rows.map(mapRateRowToDto);
}

export async function saveRentalItemRatePg(
  tenantSlug: string,
  input: {
    rateId?: number;
    itemType: "garment" | "tech" | "prop";
    category?: string | null;
    dailyCents?: number | null;
    weeklyCents?: number | null;
    flatCents?: number | null;
    depositCents: number;
    bufferDays: number;
    active: boolean;
  }
): Promise<RentalItemRateDto> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) throw new Error("Organization not found");

  const db = getDb();
  const normalizedCategory = input.category?.trim() || null;
  const now = new Date();

  if (input.rateId) {
    const [updated] = await db
      .update(schema.rentalItemRates)
      .set({
        itemType: input.itemType,
        category: normalizedCategory,
        dailyCents: input.dailyCents ?? null,
        weeklyCents: input.weeklyCents ?? null,
        flatCents: input.flatCents ?? null,
        depositCents: Math.max(0, Math.round(input.depositCents)),
        bufferDays: Math.max(0, Math.round(input.bufferDays)),
        active: input.active,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.rentalItemRates.organizationId, org.id),
          eq(schema.rentalItemRates.id, input.rateId)
        )
      )
      .returning();
    if (updated) return mapRateRowToDto(updated);
  }

  const [created] = await db
    .insert(schema.rentalItemRates)
    .values({
      organizationId: org.id,
      itemType: input.itemType,
      category: normalizedCategory,
      dailyCents: input.dailyCents ?? null,
      weeklyCents: input.weeklyCents ?? null,
      flatCents: input.flatCents ?? null,
      depositCents: Math.max(0, Math.round(input.depositCents)),
      bufferDays: Math.max(0, Math.round(input.bufferDays)),
      active: input.active,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return mapRateRowToDto(created);
}

export async function listRentalOrdersPg(
  tenantSlug: string
): Promise<RentalOrderDto[]> {
  if (!isPostgresEnabled()) return [];
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return [];

  const db = getDb();
  const [orderRows, itemRows, customerRows, propRows] = await Promise.all([
    db
      .select()
      .from(schema.rentalOrders)
      .where(eq(schema.rentalOrders.organizationId, org.id))
      .orderBy(desc(schema.rentalOrders.createdAt), desc(schema.rentalOrders.id)),
    db
      .select()
      .from(schema.rentalOrderItems)
      .where(eq(schema.rentalOrderItems.organizationId, org.id)),
    db
      .select()
      .from(schema.rentalCustomers)
      .where(eq(schema.rentalCustomers.organizationId, org.id)),
    db
      .select()
      .from(schema.propInventory)
      .where(eq(schema.propInventory.organizationId, org.id)),
  ]);

  const customerById = new Map(customerRows.map((c) => [c.id, c]));
  const propById = new Map(propRows.map((p) => [p.id, p]));
  const metaMap = getRentalCustomerMetaMap(org.settings);
  const billingMetaMap = getRentalOrderBillingMetaMap(org.settings);

  const itemsByOrder = new Map<number, RentalOrderItemDto[]>();
  for (const row of itemRows) {
    const prop = row.propId != null ? propById.get(row.propId) : undefined;
    const dto: RentalOrderItemDto = {
      id: row.id,
      orderId: row.orderId,
      propId: row.propId ?? null,
      propName: prop?.name || (row.propId ? `Prop #${row.propId}` : "Inventory Item"),
      propSku: prop?.sku || "",
      propCategory: normalizePropCategory(prop?.category),
      quantity: row.quantity,
      rateBasis: row.rateBasis as RentalRateBasis | "internal",
      unitRateCents: row.unitRateCents,
      lineTotalCents: row.lineTotalCents,
      startOn: row.startOn,
      endOn: row.endOn,
      bufferDays: row.bufferDays,
      active: row.active,
    };
    const list = itemsByOrder.get(row.orderId) || [];
    list.push(dto);
    itemsByOrder.set(row.orderId, list);
  }

  return orderRows.map((row) => {
    const customer = row.customerId != null ? customerById.get(row.customerId) : undefined;
    const meta = row.customerId != null ? metaMap[String(row.customerId)] : undefined;
    return {
      id: row.id,
      orderNumber: row.orderNumber,
      orderKind: row.orderKind as "external" | "internal",
      customerId: row.customerId ?? null,
      customerName: customer?.name || (row.orderKind === "internal" ? "Internal Production" : "Unknown Renter"),
      customerEmail: customer?.contactEmail?.trim() || "",
      customerBillingAddress: customer?.billingAddress?.trim() || "",
      customerTaxExempt: Boolean(customer?.taxExempt),
      customerTaxExemptCert: customer?.taxExemptCert?.trim() || "",
      customerDepositTier: normalizeDepositTier(meta?.depositTier),
      status: row.status as RentalOrderStatus,
      pickupOn: row.pickupOn ?? null,
      dueOn: row.dueOn ?? null,
      returnedOn: row.returnedOn ?? null,
      subtotalCents: row.subtotalCents,
      discountCents: row.discountCents,
      taxCents: row.taxCents,
      damageFeeCents: row.damageFeeCents,
      depositCents: row.depositCents,
      depositStatus: row.depositStatus,
      totalCents: computeOrderTotalCents(row),
      notes: row.notes?.trim() || "",
      items: itemsByOrder.get(row.id) || [],
      billingMeta: billingMetaMap[String(row.id)],
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

export async function createRentalOrderPg(
  tenantSlug: string,
  input: {
    customerId: number;
    status: "draft" | "reserved";
    pickupOn: string;
    dueOn: string;
    discountCents: number;
    taxRateBps: number;
    notes?: string;
    items: Array<{
      propId: number;
      quantity: number;
      rateBasis?: RentalRateBasis;
      unitRateOverrideCents?: number | null;
    }>;
  }
): Promise<{ order?: RentalOrderDto; error?: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { error: "Organization not found." };

  const db = getDb();
  const [customer] = await db
    .select()
    .from(schema.rentalCustomers)
    .where(
      and(
        eq(schema.rentalCustomers.organizationId, org.id),
        eq(schema.rentalCustomers.id, input.customerId)
      )
    );

  if (!customer) {
    return { error: "Selected renter account was not found." };
  }

  const metaMap = getRentalCustomerMetaMap(org.settings);
  const customerMeta = metaMap[String(customer.id)];
  if (customerMeta?.doNotRent) {
    const reason = customerMeta.standingReason
      ? ` (${customerMeta.standingReason})`
      : "";
    return {
      error: `Cannot create rental order: ${customer.name} is flagged as "Do Not Rent"${reason}.`,
    };
  }

  const [existingOrders, allProps, rates] = await Promise.all([
    listRentalOrdersPg(tenantSlug),
    listPropInventoryPg(tenantSlug),
    listRentalItemRatesPg(tenantSlug),
  ]);

  const propById = new Map(allProps.map((p) => [p.id, p]));
  const existingSpans = extractActiveBookingSpans(existingOrders);

  // Aggregate requested quantities per propId so duplicate lines can't bypass availability
  const requestedQtyByProp = new Map<number, number>();
  for (const line of input.items) {
    const prop = propById.get(line.propId);
    if (!prop) {
      return { error: `Inventory item #${line.propId} was not found.` };
    }
    if (!prop.rentalEligible) {
      return {
        error: `"${prop.name}" is marked as not eligible for external rental.`,
      };
    }
    requestedQtyByProp.set(
      line.propId,
      (requestedQtyByProp.get(line.propId) || 0) + line.quantity
    );
  }

  const depositTier = normalizeDepositTier(customerMeta?.depositTier);
  const pricing = calculateOrderPricing({
    items: input.items.map((line) => {
      const prop = propById.get(line.propId)!;
      return {
        propId: line.propId,
        propCategory: prop.category,
        replacementValueCents: prop.replacementValueCents,
        quantity: line.quantity,
        preferredBasis: line.rateBasis,
        unitRateOverrideCents: line.unitRateOverrideCents ?? null,
      };
    }),
    pickupOn: input.pickupOn,
    dueOn: input.dueOn,
    taxExempt: customer.taxExempt,
    taxRateBps: input.taxRateBps,
    discountCents: input.discountCents,
    depositTier,
    rates,
  });

  // Server-side availability re-verification
  for (const [propId, totalRequested] of requestedQtyByProp.entries()) {
    const prop = propById.get(propId)!;
    const pricedLine = pricing.lines.find((l) => l.propId === propId);
    const availability = checkItemAvailability({
      propId,
      totalQty: prop.quantityTotal,
      requestedQty: totalRequested,
      startOn: input.pickupOn,
      endOn: input.dueOn,
      existingBookings: existingSpans,
      bufferDays: pricedLine?.bufferDays || 0,
    });
    if (availability.hasConflict) {
      const conflicts = availability.overlappingBookings
        .map((b) => `${b.orderNumber} (${b.startOn} to ${b.endOn})`)
        .join(", ");
      return {
        error: `Double-booking conflict for "${prop.name}": requested ${totalRequested}, only ${availability.availableQty} available (${conflicts || "insufficient stock"}).`,
      };
    }
  }

  const orderNumber = generateNextOrderNumber(
    existingOrders.map((o) => o.orderNumber)
  );
  const now = new Date();
  const depositStatus = pricing.depositCents > 0 ? "pending" : "none";

  const createdOrderId = await db.transaction(async (tx) => {
    const [createdOrder] = await tx
      .insert(schema.rentalOrders)
      .values({
        organizationId: org.id,
        orderNumber,
        orderKind: "external",
        customerId: customer.id,
        productionId: null,
        status: input.status,
        pickupOn: input.pickupOn,
        dueOn: input.dueOn,
        subtotalCents: pricing.subtotalCents,
        discountCents: pricing.discountCents,
        taxCents: pricing.taxCents,
        damageFeeCents: 0,
        depositCents: pricing.depositCents,
        depositStatus,
        notes: input.notes?.trim() || null,
        createdAt: now,
        updatedAt: now,
      })
      .returning({ id: schema.rentalOrders.id });

    await tx.insert(schema.rentalOrderItems).values(
      pricing.lines.map((line) => ({
        organizationId: org.id,
        orderId: createdOrder.id,
        propId: line.propId,
        garmentId: null,
        techId: null,
        quantity: line.quantity,
        rateBasis: line.rateBasis,
        unitRateCents: line.unitRateCents,
        lineTotalCents: line.lineTotalCents,
        startOn: input.pickupOn,
        endOn: input.dueOn,
        bufferDays: line.bufferDays,
        active: true,
      }))
    );

    return createdOrder.id;
  });

  const refreshed = await listRentalOrdersPg(tenantSlug);
  const created = refreshed.find((o) => o.id === createdOrderId);
  return created ? { order: created } : { error: "Order created but could not be reloaded." };
}

export async function updateRentalOrderStatusPg(
  tenantSlug: string,
  orderId: number,
  nextStatus: RentalOrderStatus
): Promise<{ order?: RentalOrderDto; error?: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { error: "Organization not found." };

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.rentalOrders)
    .where(
      and(
        eq(schema.rentalOrders.organizationId, org.id),
        eq(schema.rentalOrders.id, orderId)
      )
    );

  if (!existing) return { error: "Rental order not found." };

  const shouldHoldInventory = isOrderHoldingInventory(nextStatus);
  const todayIso = new Date().toISOString().slice(0, 10);

  // If reactivating a previously cancelled/returned order, verify no double-booking
  if (shouldHoldInventory && !isOrderHoldingInventory(existing.status)) {
    const [allOrders, allProps] = await Promise.all([
      listRentalOrdersPg(tenantSlug),
      listPropInventoryPg(tenantSlug),
    ]);
    const targetOrder = allOrders.find((o) => o.id === orderId);
    const propById = new Map(allProps.map((p) => [p.id, p]));
    const existingSpans = extractActiveBookingSpans(allOrders);

    for (const item of targetOrder?.items || []) {
      if (item.propId == null) continue;
      const prop = propById.get(item.propId);
      if (!prop) continue;
      const avail = checkItemAvailability({
        propId: item.propId,
        totalQty: prop.quantityTotal,
        requestedQty: item.quantity,
        startOn: item.startOn,
        endOn: item.endOn,
        existingBookings: existingSpans,
        bufferDays: item.bufferDays,
        excludeOrderId: orderId,
      });
      if (avail.hasConflict) {
        return {
          error: `Cannot reactivate order: "${prop.name}" has only ${avail.availableQty} available during ${item.startOn}–${item.endOn}.`,
        };
      }
    }
  }

  let nextDepositStatus = existing.depositStatus;
  if (
    nextStatus === "checked_out" &&
    existing.depositCents > 0 &&
    existing.depositStatus === "pending"
  ) {
    nextDepositStatus = "held";
  } else if (
    nextStatus === "cancelled" &&
    existing.depositStatus === "pending"
  ) {
    nextDepositStatus = "none";
  }

  await db.transaction(async (tx) => {
    await tx
      .update(schema.rentalOrders)
      .set({
        status: nextStatus,
        returnedOn:
          nextStatus === "returned"
            ? existing.returnedOn || todayIso
            : existing.returnedOn,
        depositStatus: nextDepositStatus,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.rentalOrders.organizationId, org.id),
          eq(schema.rentalOrders.id, orderId)
        )
      );

    await tx
      .update(schema.rentalOrderItems)
      .set({ active: shouldHoldInventory })
      .where(
        and(
          eq(schema.rentalOrderItems.organizationId, org.id),
          eq(schema.rentalOrderItems.orderId, orderId)
        )
      );
  });

  const refreshed = await listRentalOrdersPg(tenantSlug);
  const updated = refreshed.find((o) => o.id === orderId);
  return updated ? { order: updated } : { error: "Order updated but could not be reloaded." };
}

function getRentalOrderBillingMetaMap(
  settings: unknown
): Record<string, RentalOrderBillingMeta> {
  if (!settings || typeof settings !== "object") return {};
  const raw = (settings as Record<string, unknown>).rentalOrderBillingMeta;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return { ...(raw as Record<string, RentalOrderBillingMeta>) };
}

async function saveRentalOrderBillingMeta(
  org: { id: number; slug: string; settings: unknown },
  orderId: number,
  patch: Partial<RentalOrderBillingMeta>
): Promise<RentalOrderBillingMeta> {
  const map = getRentalOrderBillingMetaMap(org.settings);
  const key = String(orderId);
  const merged: RentalOrderBillingMeta = {
    ...(map[key] || {}),
    ...patch,
  };
  map[key] = merged;

  const currentSettings = (org.settings || {}) as Record<string, unknown>;
  const db = getDb();
  await db
    .update(schema.organizations)
    .set({
      settings: {
        ...currentSettings,
        rentalOrderBillingMeta: map,
      },
      updatedAt: new Date(),
    })
    .where(eq(schema.organizations.id, org.id));

  await revalidateCacheTag(tenantConfigCacheTag(org.slug));
  return merged;
}

export async function recordRentalPaymentPg(
  tenantSlug: string,
  input: {
    orderId: number;
    amountCents: number;
    paymentMethod: RentalPaymentMethod;
    paymentReference?: string;
  }
): Promise<{ order?: RentalOrderDto; error?: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { error: "Organization not found." };

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.rentalOrders)
    .where(
      and(
        eq(schema.rentalOrders.organizationId, org.id),
        eq(schema.rentalOrders.id, input.orderId)
      )
    );
  if (!existing) return { error: "Rental order not found." };

  const currentMeta = getRentalOrderBillingMetaMap(org.settings)[String(input.orderId)] || {};
  const nextPaidCents = Math.max(0, currentMeta.paidCents || 0) + Math.max(0, Math.round(input.amountCents));

  await saveRentalOrderBillingMeta(org, input.orderId, {
    paidCents: nextPaidCents,
    paidAt: new Date().toISOString(),
    paymentMethod: input.paymentMethod,
    paymentReference: input.paymentReference?.trim() || currentMeta.paymentReference || "",
  });

  const refreshed = await listRentalOrdersPg(tenantSlug);
  const updated = refreshed.find((o) => o.id === input.orderId);
  return updated ? { order: updated } : { error: "Payment recorded but order could not be reloaded." };
}

export async function updateRentalDepositPg(
  tenantSlug: string,
  input: {
    orderId: number;
    action: "hold" | "refund" | "forfeit" | "pending";
    notes?: string;
  }
): Promise<{ order?: RentalOrderDto; error?: string }> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { error: "Organization not found." };

  const db = getDb();
  const [existing] = await db
    .select()
    .from(schema.rentalOrders)
    .where(
      and(
        eq(schema.rentalOrders.organizationId, org.id),
        eq(schema.rentalOrders.id, input.orderId)
      )
    );
  if (!existing) return { error: "Rental order not found." };

  const statusMap: Record<"hold" | "refund" | "forfeit" | "pending", string> = {
    hold: "held",
    refund: "refunded",
    forfeit: "forfeited",
    pending: "pending",
  };
  const nextDepositStatus = statusMap[input.action];

  await db
    .update(schema.rentalOrders)
    .set({
      depositStatus: nextDepositStatus,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.rentalOrders.organizationId, org.id),
        eq(schema.rentalOrders.id, input.orderId)
      )
    );

  const metaPatch: Partial<RentalOrderBillingMeta> = {};
  if (input.action === "refund") {
    metaPatch.depositRefundCents = existing.depositCents;
    metaPatch.depositForfeitedCents = 0;
  } else if (input.action === "forfeit") {
    metaPatch.depositRefundCents = 0;
    metaPatch.depositForfeitedCents = existing.depositCents;
  } else if (input.action === "hold" || input.action === "pending") {
    metaPatch.depositRefundCents = 0;
    metaPatch.depositForfeitedCents = 0;
  }
  if (input.notes?.trim()) {
    metaPatch.inspectionNotes = input.notes.trim();
  }
  await saveRentalOrderBillingMeta(org, input.orderId, metaPatch);

  const refreshed = await listRentalOrdersPg(tenantSlug);
  const updated = refreshed.find((o) => o.id === input.orderId);
  return updated ? { order: updated } : { error: "Deposit updated but order could not be reloaded." };
}

export async function completeRentalReturnInspectionPg(
  tenantSlug: string,
  input: {
    orderId: number;
    returnedOn: string;
    dailyLateRateCents: number;
    lateFeeOverrideCents?: number | null;
    inspectionNotes?: string;
    closeOrder: boolean;
    items: Array<{
      orderItemId: number;
      condition: ReturnInspectionCondition;
      quantityAffected?: number;
      damageFeeCents: number;
      notes?: string;
    }>;
  }
): Promise<{
  order?: RentalOrderDto;
  settlement?: ReturnSettlementResult;
  error?: string;
}> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return { error: "Organization not found." };

  const db = getDb();
  const [existingOrder] = await db
    .select()
    .from(schema.rentalOrders)
    .where(
      and(
        eq(schema.rentalOrders.organizationId, org.id),
        eq(schema.rentalOrders.id, input.orderId)
      )
    );
  if (!existingOrder) return { error: "Rental order not found." };

  const existingItems = await db
    .select()
    .from(schema.rentalOrderItems)
    .where(
      and(
        eq(schema.rentalOrderItems.organizationId, org.id),
        eq(schema.rentalOrderItems.orderId, input.orderId)
      )
    );
  const itemById = new Map(existingItems.map((i) => [i.id, i]));

  const depositHeldCents =
    existingOrder.depositStatus === "held" ? existingOrder.depositCents : 0;

  const settlement = calculateReturnSettlement({
    depositHeldCents,
    dueOn: existingOrder.dueOn,
    returnedOn: input.returnedOn,
    dailyLateRateCents: input.dailyLateRateCents,
    lateFeeOverrideCents: input.lateFeeOverrideCents,
    items: input.items.map((line) => ({
      orderItemId: line.orderItemId,
      propId: itemById.get(line.orderItemId)?.propId ?? null,
      condition: line.condition,
      quantityAffected: line.quantityAffected,
      damageFeeCents: line.damageFeeCents,
      notes: line.notes,
    })),
  });

  const now = new Date();

  await db.transaction(async (tx) => {
    for (const line of input.items) {
      const dbItem = itemById.get(line.orderItemId);
      if (!dbItem) continue;

      const affected = Math.min(
        dbItem.quantity,
        Math.max(1, line.quantityAffected || 1)
      );

      let returnCondition: "good" | "damaged" | "lost" = "good";
      let quantityReturned = dbItem.quantity;
      let quantityDamaged = 0;

      if (line.condition === "damaged") {
        returnCondition = "damaged";
        quantityReturned = dbItem.quantity;
        quantityDamaged = affected;
      } else if (line.condition === "missing") {
        returnCondition = "lost";
        quantityReturned = Math.max(0, dbItem.quantity - affected);
        quantityDamaged = 0;
      }

      await tx
        .update(schema.rentalOrderItems)
        .set({
          active: false,
          returnedAt: now,
          returnCondition,
          quantityReturned,
          quantityDamaged,
          damageFeeCents: Math.max(0, Math.round(line.damageFeeCents || 0)),
          damageNotes: line.notes?.trim() || null,
        })
        .where(
          and(
            eq(schema.rentalOrderItems.organizationId, org.id),
            eq(schema.rentalOrderItems.id, dbItem.id)
          )
        );
    }

    // Automatically mark any damaged prop_inventory items as needs_repair
    if (settlement.damagedPropIds.length > 0) {
      await tx
        .update(schema.propInventory)
        .set({
          status: "needs_repair",
          updatedAt: now,
        })
        .where(
          and(
            eq(schema.propInventory.organizationId, org.id),
            inArray(schema.propInventory.id, settlement.damagedPropIds)
          )
        );
    }

    await tx
      .update(schema.rentalOrders)
      .set({
        status: input.closeOrder ? "closed" : "returned",
        returnedOn: input.returnedOn,
        damageFeeCents: settlement.totalDamageFeeCents,
        depositStatus: settlement.resultingDepositStatus,
        updatedAt: now,
      })
      .where(
        and(
          eq(schema.rentalOrders.organizationId, org.id),
          eq(schema.rentalOrders.id, input.orderId)
        )
      );
  });

  await saveRentalOrderBillingMeta(org, input.orderId, {
    lateFeeCents: settlement.lateFeeCents,
    depositRefundCents: settlement.depositRefundCents,
    depositForfeitedCents: settlement.depositForfeitedCents,
    additionalBalanceDueCents: settlement.additionalBalanceDueCents,
    inspectedAt: now.toISOString(),
    inspectionNotes: input.inspectionNotes?.trim() || "",
  });

  const refreshed = await listRentalOrdersPg(tenantSlug);
  const updated = refreshed.find((o) => o.id === input.orderId);
  return updated
    ? { order: updated, settlement }
    : { error: "Return inspection saved but order could not be reloaded." };
}

export async function getRentalInvoiceContextPg(
  tenantSlug: string,
  orderId: number
): Promise<{
  orgName: string;
  order: RentalOrderDto;
  recipientEmail: string;
} | null> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return null;

  const orders = await listRentalOrdersPg(tenantSlug);
  const order = orders.find((o) => o.id === orderId);
  if (!order) return null;

  return {
    orgName: org.name,
    order,
    recipientEmail: (order.customerEmail || "").trim(),
  };
}

export async function markRentalInvoiceSentPg(
  tenantSlug: string,
  orderId: number
): Promise<void> {
  const org = await getOrganizationBySlugPg(tenantSlug);
  if (!org) return;
  await saveRentalOrderBillingMeta(org, orderId, {
    invoiceSentAt: new Date().toISOString(),
  });
}



