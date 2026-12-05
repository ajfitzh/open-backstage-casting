"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/app/lib/auth-guard";
import {
  createPropInventoryItemSchema,
  createRentalCustomerSchema,
  deletePropInventoryItemSchema,
  deleteRentalCustomerSchema,
  formatZodError,
  updatePropInventoryItemSchema,
  updateRentalCustomerSchema,
} from "@/app/lib/action-schemas";
import {
  createPropInventoryItemPg,
  createRentalCustomerPg,
  deletePropInventoryItemPg,
  deleteRentalCustomerPg,
  updatePropInventoryItemPg,
  updateRentalCustomerPg,
} from "@/app/lib/db/rentals-repo";
import type {
  PropInventoryCategory,
  PropInventoryCondition,
  PropInventoryItemDto,
} from "@/app/lib/prop-inventory-helpers";
import type {
  RentalCustomerDto,
  RentalCustomerType,
  RentalDepositTier,
} from "@/app/lib/rental-crm-helpers";

export async function createPropInventoryItemAction(input: {
  tenant: string;
  name: string;
  sku?: string;
  category: PropInventoryCategory;
  condition: PropInventoryCondition;
  binLocation?: string;
  quantityTotal: number;
  replacementValueCents?: number | null;
  rentalEligible: boolean;
  notes?: string;
}): Promise<{ success: boolean; item?: PropInventoryItemDto; error?: string }> {
  const parsed = createPropInventoryItemSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const item = await createPropInventoryItemPg(parsed.data.tenant, {
      name: parsed.data.name,
      sku: parsed.data.sku,
      category: parsed.data.category,
      condition: parsed.data.condition,
      binLocation: parsed.data.binLocation,
      quantityTotal: parsed.data.quantityTotal,
      replacementValueCents: parsed.data.replacementValueCents ?? null,
      rentalEligible: parsed.data.rentalEligible,
      notes: parsed.data.notes,
    });
    revalidatePath(`/${parsed.data.tenant}/inventory/props`);
    return { success: true, item };
  } catch (err) {
    console.error("createPropInventoryItemAction error:", err);
    const msg =
      err instanceof Error && err.message.includes("unique")
        ? "That SKU already exists in your catalog."
        : "Failed to create inventory item.";
    return { success: false, error: msg };
  }
}

export async function updatePropInventoryItemAction(input: {
  tenant: string;
  itemId: number;
  name: string;
  sku: string;
  category: PropInventoryCategory;
  condition: PropInventoryCondition;
  binLocation?: string;
  quantityTotal: number;
  replacementValueCents?: number | null;
  rentalEligible: boolean;
  notes?: string;
}): Promise<{ success: boolean; item?: PropInventoryItemDto; error?: string }> {
  const parsed = updatePropInventoryItemSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const item = await updatePropInventoryItemPg(
      parsed.data.tenant,
      parsed.data.itemId,
      {
        name: parsed.data.name,
        sku: parsed.data.sku,
        category: parsed.data.category,
        condition: parsed.data.condition,
        binLocation: parsed.data.binLocation,
        quantityTotal: parsed.data.quantityTotal,
        replacementValueCents: parsed.data.replacementValueCents ?? null,
        rentalEligible: parsed.data.rentalEligible,
        notes: parsed.data.notes,
      }
    );
    if (!item) return { success: false, error: "Inventory item not found." };
    revalidatePath(`/${parsed.data.tenant}/inventory/props`);
    return { success: true, item };
  } catch (err) {
    console.error("updatePropInventoryItemAction error:", err);
    return { success: false, error: "Failed to update inventory item." };
  }
}

export async function deletePropInventoryItemAction(input: {
  tenant: string;
  itemId: number;
}): Promise<{ success: boolean; error?: string }> {
  const parsed = deletePropInventoryItemSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const deleted = await deletePropInventoryItemPg(
      parsed.data.tenant,
      parsed.data.itemId
    );
    if (!deleted) return { success: false, error: "Inventory item not found." };
    revalidatePath(`/${parsed.data.tenant}/inventory/props`);
    return { success: true };
  } catch (err) {
    console.error("deletePropInventoryItemAction error:", err);
    return {
      success: false,
      error: "Cannot delete item (it may be referenced by an existing rental order).",
    };
  }
}

export interface RentalCustomerActionInput {
  tenant: string;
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

export async function createRentalCustomerAction(
  input: RentalCustomerActionInput
): Promise<{ success: boolean; customer?: RentalCustomerDto; error?: string }> {
  const parsed = createRentalCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const customer = await createRentalCustomerPg(parsed.data.tenant, {
      name: parsed.data.name,
      customerType: parsed.data.customerType,
      contactName: parsed.data.contactName,
      contactEmail: parsed.data.contactEmail,
      contactPhone: parsed.data.contactPhone,
      billingAddress: parsed.data.billingAddress,
      taxExempt: parsed.data.taxExempt,
      taxExemptCert: parsed.data.taxExemptCert,
      taxExemptExpires: parsed.data.taxExemptExpires,
      depositTier: parsed.data.depositTier,
      doNotRent: parsed.data.doNotRent,
      standingReason: parsed.data.standingReason,
      notes: parsed.data.notes,
    });
    revalidatePath(`/${parsed.data.tenant}/rentals/customers`);
    return { success: true, customer };
  } catch (err) {
    console.error("createRentalCustomerAction error:", err);
    return { success: false, error: "Failed to create renter profile." };
  }
}

export async function updateRentalCustomerAction(
  input: RentalCustomerActionInput & { customerId: number }
): Promise<{ success: boolean; customer?: RentalCustomerDto; error?: string }> {
  const parsed = updateRentalCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const customer = await updateRentalCustomerPg(
      parsed.data.tenant,
      parsed.data.customerId,
      {
        name: parsed.data.name,
        customerType: parsed.data.customerType,
        contactName: parsed.data.contactName,
        contactEmail: parsed.data.contactEmail,
        contactPhone: parsed.data.contactPhone,
        billingAddress: parsed.data.billingAddress,
        taxExempt: parsed.data.taxExempt,
        taxExemptCert: parsed.data.taxExemptCert,
        taxExemptExpires: parsed.data.taxExemptExpires,
        depositTier: parsed.data.depositTier,
        doNotRent: parsed.data.doNotRent,
        standingReason: parsed.data.standingReason,
        notes: parsed.data.notes,
      }
    );
    if (!customer) {
      return { success: false, error: "Renter profile not found." };
    }
    revalidatePath(`/${parsed.data.tenant}/rentals/customers`);
    return { success: true, customer };
  } catch (err) {
    console.error("updateRentalCustomerAction error:", err);
    return { success: false, error: "Failed to update renter profile." };
  }
}

export async function deleteRentalCustomerAction(input: {
  tenant: string;
  customerId: number;
}): Promise<{ success: boolean; error?: string }> {
  const parsed = deleteRentalCustomerSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const result = await deleteRentalCustomerPg(
      parsed.data.tenant,
      parsed.data.customerId
    );
    if (result.blockedByOrdersCount && result.blockedByOrdersCount > 0) {
      return {
        success: false,
        error: `Cannot delete this renter because they have ${result.blockedByOrdersCount} linked rental order${result.blockedByOrdersCount === 1 ? "" : "s"}. Mark the account as "Do Not Rent" instead to preserve billing and deposit history.`,
      };
    }
    if (!result.deleted) {
      return { success: false, error: "Renter profile not found." };
    }
    revalidatePath(`/${parsed.data.tenant}/rentals/customers`);
    return { success: true };
  } catch (err) {
    console.error("deleteRentalCustomerAction error:", err);
    return {
      success: false,
      error: "Cannot delete renter (linked rental orders or database constraint).",
    };
  }
}

