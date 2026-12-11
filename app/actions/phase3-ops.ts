// app/actions/phase3-ops.ts
"use server";
import {
  saveVenueSeatsSchema,
  tenantOnlySchema,
} from "@/app/lib/action-input-schemas";

import { revalidatePath } from "next/cache";
import { isPostgresEnabled } from "@/db";
import { requireStaffAccess } from "@/app/lib/auth-guard";
import {
  createVenueRentalRatePg,
  createVenueSpacePg,
  deleteVenueRentalRatePg,
  deleteVenueSpacePg,
  listVenueSeatsPg,
  saveVenueLeaseMetadataPg,
  saveVenueSeatsPg,
  updateVenueRentalRatePg,
  updateVenueSpacePg,
} from "@/app/lib/db/phase3-repo";
import {
  createVenueRentalRateSchema,
  createVenueSpaceSchema,
  deleteVenueRentalRateSchema,
  deleteVenueSpaceSchema,
  formatZodError,
  saveVenueLeaseMetadataSchema,
  updateVenueRentalRateSchema,
  updateVenueSpaceSchema,
} from "@/app/lib/action-schemas";
import type { SeatDraft } from "@/app/lib/phase3-helpers";
import type { RentalRateUnitType, VenueLeaseMetadata } from "@/app/lib/venue-lease-helpers";

export async function getVenueSeatsAction(tenant: string) {
  const parsed = tenantOnlySchema.safeParse({ tenant });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error), venues: [], seatsByVenue: {} };

  const guard = await requireStaffAccess(tenant);
  if (!guard.ok) {
    return { success: false as const, error: guard.error, venues: [], seatsByVenue: {} };
  }
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required.", venues: [], seatsByVenue: {} };
  }
  const data = await listVenueSeatsPg(tenant);
  return { success: true as const, ...data };
}

export async function saveVenueSeatsAction(
  tenant: string,
  venueId: number,
  seats: SeatDraft[]
) {
  const parsed = saveVenueSeatsSchema.safeParse({ tenant, venueId, seats });
  if (!parsed.success) return { success: false as const, error: formatZodError(parsed.error) };

  const guard = await requireStaffAccess(tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }

  const res = await saveVenueSeatsPg(tenant, venueId, seats);
  if (res.success) {
    revalidatePath(`/${tenant}/box-office`);
    revalidatePath(`/${tenant}/tickets`);
  }
  return res;
}

export async function createVenueSpaceAction(input: {
  tenant: string;
  venueId: number;
  name: string;
  capacity?: number | null;
  notes?: string | null;
  squareFootage?: number | null;
}) {
  const parsed = createVenueSpaceSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }

  const res = await createVenueSpacePg(parsed.data.tenant, {
    venueId: parsed.data.venueId,
    name: parsed.data.name,
    capacity: parsed.data.capacity ?? null,
    notes: parsed.data.notes ?? null,
    squareFootage: parsed.data.squareFootage ?? null,
  });

  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/venues`);
    revalidatePath(`/${parsed.data.tenant}/education/planning`);
  }
  return res;
}

export async function updateVenueSpaceAction(input: {
  tenant: string;
  spaceId: number;
  name: string;
  capacity?: number | null;
  notes?: string | null;
  squareFootage?: number | null;
}) {
  const parsed = updateVenueSpaceSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }

  const res = await updateVenueSpacePg(parsed.data.tenant, parsed.data.spaceId, {
    name: parsed.data.name,
    capacity: parsed.data.capacity ?? null,
    notes: parsed.data.notes ?? null,
    squareFootage: parsed.data.squareFootage ?? null,
  });

  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/venues`);
    revalidatePath(`/${parsed.data.tenant}/education/planning`);
  }
  return res;
}

export async function deleteVenueSpaceAction(input: { tenant: string; spaceId: number }) {
  const parsed = deleteVenueSpaceSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }

  const res = await deleteVenueSpacePg(parsed.data.tenant, parsed.data.spaceId);
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/venues`);
    revalidatePath(`/${parsed.data.tenant}/education/planning`);
  }
  return res;
}

export async function createVenueRentalRateAction(input: {
  tenant: string;
  venueId: number;
  name: string;
  unitType: RentalRateUnitType;
  rateCents: number;
  spaceId?: number | null;
}) {
  const parsed = createVenueRentalRateSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }

  const res = await createVenueRentalRatePg(parsed.data.tenant, {
    venueId: parsed.data.venueId,
    name: parsed.data.name,
    unitType: parsed.data.unitType,
    rateCents: parsed.data.rateCents,
    spaceId: parsed.data.spaceId ?? null,
  });

  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/venues`);
  }
  return res;
}

export async function updateVenueRentalRateAction(input: {
  tenant: string;
  rateId: number;
  name: string;
  unitType: RentalRateUnitType;
  rateCents: number;
  spaceId?: number | null;
}) {
  const parsed = updateVenueRentalRateSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }

  const res = await updateVenueRentalRatePg(parsed.data.tenant, parsed.data.rateId, {
    name: parsed.data.name,
    unitType: parsed.data.unitType,
    rateCents: parsed.data.rateCents,
    spaceId: parsed.data.spaceId ?? null,
  });

  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/venues`);
  }
  return res;
}

export async function deleteVenueRentalRateAction(input: { tenant: string; rateId: number }) {
  const parsed = deleteVenueRentalRateSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }

  const res = await deleteVenueRentalRatePg(parsed.data.tenant, parsed.data.rateId);
  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/venues`);
  }
  return res;
}

export async function saveVenueLeaseMetadataAction(input: {
  tenant: string;
  venueId: number;
  lease: VenueLeaseMetadata;
}) {
  const parsed = saveVenueLeaseMetadataSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false as const, error: formatZodError(parsed.error) };
  }

  const guard = await requireStaffAccess(parsed.data.tenant);
  if (!guard.ok) return { success: false as const, error: guard.error };
  if (!isPostgresEnabled()) {
    return { success: false as const, error: "PostgreSQL required." };
  }

  const res = await saveVenueLeaseMetadataPg(
    parsed.data.tenant,
    parsed.data.venueId,
    parsed.data.lease
  );

  if (res.success) {
    revalidatePath(`/${parsed.data.tenant}/venues`);
  }
  return res;
}

