"use server";

import { revalidatePath } from "next/cache";
import { requirePermission } from "@/app/lib/auth-guard";
import {
  createPropInventoryItemSchema,
  deletePropInventoryItemSchema,
  formatZodError,
  updatePropInventoryItemSchema,
} from "@/app/lib/action-schemas";
import {
  createPropInventoryItemPg,
  deletePropInventoryItemPg,
  updatePropInventoryItemPg,
} from "@/app/lib/db/rentals-repo";
import type {
  PropInventoryCategory,
  PropInventoryCondition,
  PropInventoryItemDto,
} from "@/app/lib/prop-inventory-helpers";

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
