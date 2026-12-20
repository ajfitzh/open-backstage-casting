// app/lib/shift-roster.ts
// Strict field-minimized projection for GET /api/v1/shifts/roster (TASK-059).
// Only coarse boolean safety/allergy/pickup flags are exposed; raw medical notes,
// pickup notes, and household contact details are never included.

export interface RawRosterInput {
  personId: number;
  displayName: string;
  roleName?: string | null;
  checkedIn: boolean;
  allergies?: string | null;
  medicalNotes?: string | null;
  safetyFlag?: boolean | null;
  pickupAuthorized?: boolean | null;
  // Sensitive fields that may appear on upstream DB rows but MUST be dropped:
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  pickupNotes?: string | null;
  emergencyContact?: string | null;
}

export interface ShiftRosterEntry {
  personId: number;
  displayName: string;
  roleName?: string;
  checkedIn: boolean;
  hasAllergyFlag: boolean;
  hasSafetyFlag: boolean;
  pickupAuthorizedFlag: boolean;
}

function hasNonEmptyText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Projects a raw roster row into the strict allowlisted ShiftRosterEntry shape.
 * Omitted optional fields (`roleName`) are left absent rather than set to `null`.
 */
export function projectRosterRow(row: RawRosterInput): ShiftRosterEntry {
  const entry: ShiftRosterEntry = {
    personId: row.personId,
    displayName: row.displayName,
    checkedIn: Boolean(row.checkedIn),
    hasAllergyFlag: hasNonEmptyText(row.allergies),
    hasSafetyFlag: Boolean(row.safetyFlag) || hasNonEmptyText(row.medicalNotes),
    pickupAuthorizedFlag: Boolean(row.pickupAuthorized),
  };

  if (hasNonEmptyText(row.roleName)) {
    entry.roleName = row.roleName!.trim();
  }

  return entry;
}
