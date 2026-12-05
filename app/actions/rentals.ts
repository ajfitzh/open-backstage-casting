"use server";

import { revalidatePath } from "next/cache";
import { Resend } from "resend";
import { requirePermission } from "@/app/lib/auth-guard";
import {
  completeRentalReturnInspectionSchema,
  createPropInventoryItemSchema,
  createRentalCustomerSchema,
  createRentalOrderSchema,
  deletePropInventoryItemSchema,
  deleteRentalCustomerSchema,
  formatZodError,
  recordRentalPaymentSchema,
  saveRentalItemRateSchema,
  sendRentalInvoiceEmailSchema,
  updatePropInventoryItemSchema,
  updateRentalCustomerSchema,
  updateRentalDepositSchema,
  updateRentalOrderStatusSchema,
} from "@/app/lib/action-schemas";
import {
  completeRentalReturnInspectionPg,
  createPropInventoryItemPg,
  createRentalCustomerPg,
  createRentalOrderPg,
  deletePropInventoryItemPg,
  deleteRentalCustomerPg,
  getRentalInvoiceContextPg,
  markRentalInvoiceSentPg,
  recordRentalPaymentPg,
  saveRentalItemRatePg,
  updatePropInventoryItemPg,
  updateRentalCustomerPg,
  updateRentalDepositPg,
  updateRentalOrderStatusPg,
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
import type {
  RentalItemRateDto,
  RentalOrderDto,
  RentalOrderStatus,
  RentalRateBasis,
} from "@/app/lib/rental-order-helpers";
import {
  buildRentalInvoiceHtml,
  type RentalPaymentMethod,
  type ReturnInspectionCondition,
  type ReturnSettlementResult,
} from "@/app/lib/rental-billing-helpers";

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

export async function createRentalOrderAction(input: {
  tenant: string;
  customerId: number;
  status: "draft" | "reserved";
  pickupOn: string;
  dueOn: string;
  discountCents?: number;
  taxRateBps?: number;
  notes?: string;
  items: Array<{
    propId: number;
    quantity: number;
    rateBasis?: RentalRateBasis;
    unitRateOverrideCents?: number | null;
  }>;
}): Promise<{ success: boolean; order?: RentalOrderDto; error?: string }> {
  const parsed = createRentalOrderSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const result = await createRentalOrderPg(parsed.data.tenant, {
      customerId: parsed.data.customerId,
      status: parsed.data.status,
      pickupOn: parsed.data.pickupOn,
      dueOn: parsed.data.dueOn,
      discountCents: parsed.data.discountCents,
      taxRateBps: parsed.data.taxRateBps,
      notes: parsed.data.notes,
      items: parsed.data.items,
    });
    if (result.error || !result.order) {
      return { success: false, error: result.error || "Could not create rental order." };
    }
    revalidatePath(`/${parsed.data.tenant}/rentals/orders`);
    revalidatePath(`/${parsed.data.tenant}/rentals/customers`);
    return { success: true, order: result.order };
  } catch (err) {
    console.error("createRentalOrderAction error:", err);
    return { success: false, error: "Failed to create rental order." };
  }
}

export async function updateRentalOrderStatusAction(input: {
  tenant: string;
  orderId: number;
  status: RentalOrderStatus;
}): Promise<{ success: boolean; order?: RentalOrderDto; error?: string }> {
  const parsed = updateRentalOrderStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const result = await updateRentalOrderStatusPg(
      parsed.data.tenant,
      parsed.data.orderId,
      parsed.data.status
    );
    if (result.error || !result.order) {
      return { success: false, error: result.error || "Could not update order status." };
    }
    revalidatePath(`/${parsed.data.tenant}/rentals/orders`);
    revalidatePath(`/${parsed.data.tenant}/rentals/customers`);
    return { success: true, order: result.order };
  } catch (err) {
    console.error("updateRentalOrderStatusAction error:", err);
    return { success: false, error: "Failed to update rental order status." };
  }
}

export async function saveRentalItemRateAction(input: {
  tenant: string;
  rateId?: number;
  itemType: "garment" | "tech" | "prop";
  category?: string | null;
  dailyCents?: number | null;
  weeklyCents?: number | null;
  flatCents?: number | null;
  depositCents: number;
  bufferDays: number;
  active: boolean;
}): Promise<{ success: boolean; rate?: RentalItemRateDto; error?: string }> {
  const parsed = saveRentalItemRateSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const rate = await saveRentalItemRatePg(parsed.data.tenant, {
      rateId: parsed.data.rateId,
      itemType: parsed.data.itemType,
      category: parsed.data.category ?? null,
      dailyCents: parsed.data.dailyCents ?? null,
      weeklyCents: parsed.data.weeklyCents ?? null,
      flatCents: parsed.data.flatCents ?? null,
      depositCents: parsed.data.depositCents,
      bufferDays: parsed.data.bufferDays,
      active: parsed.data.active,
    });
    revalidatePath(`/${parsed.data.tenant}/rentals/orders`);
    return { success: true, rate };
  } catch (err) {
    console.error("saveRentalItemRateAction error:", err);
    return { success: false, error: "Failed to save rental item rate." };
  }
}

export async function recordRentalPaymentAction(input: {
  tenant: string;
  orderId: number;
  amountCents: number;
  paymentMethod: RentalPaymentMethod;
  paymentReference?: string;
}): Promise<{ success: boolean; order?: RentalOrderDto; error?: string }> {
  const parsed = recordRentalPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const result = await recordRentalPaymentPg(parsed.data.tenant, {
      orderId: parsed.data.orderId,
      amountCents: parsed.data.amountCents,
      paymentMethod: parsed.data.paymentMethod,
      paymentReference: parsed.data.paymentReference,
    });
    if (result.error || !result.order) {
      return { success: false, error: result.error || "Could not record payment." };
    }
    revalidatePath(`/${parsed.data.tenant}/rentals/orders`);
    revalidatePath(`/${parsed.data.tenant}/rentals/customers`);
    return { success: true, order: result.order };
  } catch (err) {
    console.error("recordRentalPaymentAction error:", err);
    return { success: false, error: "Failed to record rental payment." };
  }
}

export async function updateRentalDepositAction(input: {
  tenant: string;
  orderId: number;
  action: "hold" | "refund" | "forfeit" | "pending";
  notes?: string;
}): Promise<{ success: boolean; order?: RentalOrderDto; error?: string }> {
  const parsed = updateRentalDepositSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const result = await updateRentalDepositPg(parsed.data.tenant, {
      orderId: parsed.data.orderId,
      action: parsed.data.action,
      notes: parsed.data.notes,
    });
    if (result.error || !result.order) {
      return { success: false, error: result.error || "Could not update deposit." };
    }
    revalidatePath(`/${parsed.data.tenant}/rentals/orders`);
    revalidatePath(`/${parsed.data.tenant}/rentals/customers`);
    return { success: true, order: result.order };
  } catch (err) {
    console.error("updateRentalDepositAction error:", err);
    return { success: false, error: "Failed to update security deposit status." };
  }
}

export async function completeRentalReturnInspectionAction(input: {
  tenant: string;
  orderId: number;
  returnedOn: string;
  dailyLateRateCents: number;
  lateFeeOverrideCents?: number | null;
  inspectionNotes?: string;
  closeOrder?: boolean;
  items: Array<{
    orderItemId: number;
    condition: ReturnInspectionCondition;
    quantityAffected?: number;
    damageFeeCents: number;
    notes?: string;
  }>;
}): Promise<{
  success: boolean;
  order?: RentalOrderDto;
  settlement?: ReturnSettlementResult;
  error?: string;
}> {
  const parsed = completeRentalReturnInspectionSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  try {
    const result = await completeRentalReturnInspectionPg(parsed.data.tenant, {
      orderId: parsed.data.orderId,
      returnedOn: parsed.data.returnedOn,
      dailyLateRateCents: parsed.data.dailyLateRateCents,
      lateFeeOverrideCents: parsed.data.lateFeeOverrideCents,
      inspectionNotes: parsed.data.inspectionNotes,
      closeOrder: parsed.data.closeOrder,
      items: parsed.data.items,
    });
    if (result.error || !result.order) {
      return {
        success: false,
        error: result.error || "Could not complete return inspection.",
      };
    }
    revalidatePath(`/${parsed.data.tenant}/rentals/orders`);
    revalidatePath(`/${parsed.data.tenant}/rentals/customers`);
    revalidatePath(`/${parsed.data.tenant}/inventory/props`);
    return { success: true, order: result.order, settlement: result.settlement };
  } catch (err) {
    console.error("completeRentalReturnInspectionAction error:", err);
    return { success: false, error: "Failed to complete return inspection." };
  }
}

export async function sendRentalInvoiceEmailAction(input: {
  tenant: string;
  orderId: number;
}): Promise<{ success: boolean; sentTo?: string; error?: string }> {
  const parsed = sendRentalInvoiceEmailSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false, error: guard.error };

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return {
      success: false,
      error: "Email delivery is not configured (missing RESEND_API_KEY).",
    };
  }

  const ctx = await getRentalInvoiceContextPg(
    parsed.data.tenant,
    parsed.data.orderId
  );
  if (!ctx) {
    return { success: false, error: "Rental order not found." };
  }
  if (!ctx.recipientEmail) {
    return {
      success: false,
      error: `No contact email is saved on ${ctx.order.customerName}'s CRM profile. Add an email in the Renter CRM first.`,
    };
  }

  const html = buildRentalInvoiceHtml({
    orgName: ctx.orgName,
    order: ctx.order,
    customerEmail: ctx.recipientEmail,
    customerBillingAddress: ctx.order.customerBillingAddress,
    taxExemptCert: ctx.order.customerTaxExemptCert,
    billingMeta: ctx.order.billingMeta,
  });

  const fromAddress =
    process.env.EMAIL_FROM_ADDRESS ||
    "Rentals & Stage Ops <rentals@open-backstage.org>";

  try {
    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: fromAddress,
      to: [ctx.recipientEmail],
      subject: `Rental Invoice ${ctx.order.orderNumber} — ${ctx.orgName}`,
      html,
    });
    if (error) {
      return {
        success: false,
        error: error.message || "Resend delivery failed.",
      };
    }
    await markRentalInvoiceSentPg(parsed.data.tenant, parsed.data.orderId);
    revalidatePath(`/${parsed.data.tenant}/rentals/orders`);
    return { success: true, sentTo: ctx.recipientEmail };
  } catch (err) {
    console.error("sendRentalInvoiceEmailAction error:", err);
    return { success: false, error: "Failed to send rental invoice email." };
  }
}



