// app/actions/wardrobe.ts
"use server";
import {
  qrPayloadSchema,
} from "@/app/lib/action-input-schemas";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/app/lib/auth-guard";
import { isPostgresEnabled } from "@/db";
import {
  bulkReturnShowGarmentsPg,
  checkoutGarmentPg,
  createGarmentPg,
  deleteGarmentPg,
  getGarmentBySkuPg,
  listGarmentsPg,
  savePersonMeasurementsPg,
  updateGarmentPg,
  type UpsertGarmentInput,
} from "@/app/lib/db/wardrobe-academy-repo";
import {
  bulkReturnShowGarmentsSchema,
  checkoutGarmentItemSchema,
  createGarmentItemSchema,
  deleteGarmentItemSchema,
  formatZodError,
  getGarmentInventoryWithQrSchema,
  lookupGarmentBySkuSchema,
  saveActorMeasurementsSchema,
  updateGarmentItemSchema,
} from "@/app/lib/action-schemas";

export async function generateQrDataUrl(payload: string): Promise<string> {
  const parsed = qrPayloadSchema.safeParse(payload);
  if (!parsed.success) throw new Error(formatZodError(parsed.error));

  return QRCode.toDataURL(payload, {
    width: 240,
    margin: 1,
    color: {
      dark: "#09090b",
      light: "#ffffff",
    },
  });
}

export async function getGarmentInventoryWithQr(tenant: string, productionId?: number) {
  const parsed = getGarmentInventoryWithQrSchema.safeParse({ tenant, productionId });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error), items: [] };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list", parsed.data.productionId);
  if (!guard.ok) {
    return { success: false as const, error: guard.error, items: [] };
  }

  if (!isPostgresEnabled()) {
    return { success: true as const, items: [] };
  }

  const items = await listGarmentsPg(parsed.data.tenant);
  const withQr = await Promise.all(
    items.map(async (item) => ({
      ...item,
      qrDataUrl: await generateQrDataUrl(item.qrCodeValue),
    }))
  );
  return { success: true as const, items: withQr };
}

export async function createGarmentItem(
  tenant: string,
  productionId: number,
  input: UpsertGarmentInput
) {
  const parsed = createGarmentItemSchema.safeParse({ tenant, productionId, input });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_checkin", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  if (!isPostgresEnabled()) {
    return {
      success: false as const,
      error: "Garment inventory requires PostgreSQL to be enabled.",
    };
  }

  const res = await createGarmentPg(parsed.data.tenant, parsed.data.input);
  if (!res.success) return res;

  const qrDataUrl = await generateQrDataUrl(res.item.qrCodeValue);
  revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/costumes`);
  return { success: true as const, item: { ...res.item, qrDataUrl } };
}

export async function updateGarmentItem(
  tenant: string,
  productionId: number,
  garmentId: number,
  input: UpsertGarmentInput
) {
  const parsed = updateGarmentItemSchema.safeParse({ tenant, productionId, garmentId, input });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_checkin", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  if (!isPostgresEnabled()) {
    return {
      success: false as const,
      error: "Garment inventory requires PostgreSQL to be enabled.",
    };
  }

  const res = await updateGarmentPg(parsed.data.tenant, parsed.data.garmentId, parsed.data.input);
  if (!res.success) return res;

  const qrDataUrl = await generateQrDataUrl(res.item.qrCodeValue);
  revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/costumes`);
  return { success: true as const, item: { ...res.item, qrDataUrl } };
}

export async function deleteGarmentItem(
  tenant: string,
  productionId: number,
  garmentId: number
) {
  const parsed = deleteGarmentItemSchema.safeParse({ tenant, productionId, garmentId });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_checkin", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL is required." };
  }

  const res = await deleteGarmentPg(parsed.data.tenant, parsed.data.garmentId);
  if (!res.success) return res;

  revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/costumes`);
  return { success: true as const };
}

export async function checkoutGarmentItem(
  tenant: string,
  productionId: number,
  garmentId: number,
  input: {
    status: string;
    assignedProductionId?: number | null;
    assignedPersonId?: number | null;
  }
) {
  const parsed = checkoutGarmentItemSchema.safeParse({ tenant, productionId, garmentId, input });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_checkin", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) return { success: false as const, error: "PostgreSQL is required." };

  const res = await checkoutGarmentPg(parsed.data.tenant, parsed.data.garmentId, {
    status: parsed.data.input.status,
    productionId: parsed.data.input.assignedProductionId,
    personId: parsed.data.input.assignedPersonId,
  });
  if (!res.success) return res;

  const qrDataUrl = await generateQrDataUrl(res.item.qrCodeValue);
  revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/costumes`);
  return { success: true as const, item: { ...res.item, qrDataUrl } };
}

export async function lookupGarmentBySku(tenant: string, skuOrQr: string) {
  const parsed = lookupGarmentBySkuSchema.safeParse({ tenant, skuOrQr });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_cast_list");
  if (!guard.ok) return { success: false as const, error: guard.error };

  if (!isPostgresEnabled()) return { success: false as const, error: "PostgreSQL is required." };
  const item = await getGarmentBySkuPg(parsed.data.tenant, parsed.data.skuOrQr);
  if (!item) {
    return {
      success: false as const,
      error: `No garment found matching "${parsed.data.skuOrQr}".`,
    };
  }

  const qrDataUrl = await generateQrDataUrl(item.qrCodeValue);
  return { success: true as const, item: { ...item, qrDataUrl } };
}

export async function saveActorMeasurements(
  tenant: string,
  productionId: number,
  personId: number,
  data: {
    height?: number | null;
    chest?: number | null;
    waist?: number | null;
    hips?: number | null;
    inseam?: number | null;
    girth?: number | null;
    neck?: number | null;
    hatHead?: number | null;
    shoeSize?: number | null;
    gloveSize?: string | null;
  }
) {
  const parsed = saveActorMeasurementsSchema.safeParse({ tenant, productionId, personId, data });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(parsed.data.tenant, "view_checkin", parsed.data.productionId);
  if (!guard.ok) return { success: false as const, error: guard.error };

  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL is required." };
  }

  const res = await savePersonMeasurementsPg(
    parsed.data.tenant,
    parsed.data.personId,
    parsed.data.data
  );
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/costumes`);
  }
  return res;
}

export async function bulkReturnShowGarmentsAction(tenant: string, productionId: number) {
  const parsed = bulkReturnShowGarmentsSchema.safeParse({ tenant, productionId });
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requirePermission(
    parsed.data.tenant,
    "view_checkin",
    parsed.data.productionId
  );
  if (!guard.ok) return { success: false as const, error: guard.error };

  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL is required." };
  }

  const res = await bulkReturnShowGarmentsPg(parsed.data.tenant, parsed.data.productionId);
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/production/${parsed.data.productionId}/costumes`);
    revalidatePath(`/${parsed.data.tenant}/inventory`);
  }
  return res;
}

