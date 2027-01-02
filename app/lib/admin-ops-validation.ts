import { z } from "zod";
import { isPlatformAdminRole } from "./permissions.ts";

const isoDateOptional = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format.")
  .optional()
  .nullable();

const timeOptional = z
  .string()
  .trim()
  .regex(/^\d{2}:\d{2}$/, "Use HH:MM time format.")
  .optional()
  .nullable();

export const createProductionApiSchema = z.object({
  tenant: z.string().trim().min(1, "tenant is required.").max(80),
  title: z.string().trim().min(1, "title is required.").max(200),
  sessionLabel: z.string().trim().max(120).optional().nullable(),
  type: z.string().trim().max(80).optional().nullable(),
  status: z.string().trim().max(60).optional().default("Planning"),
  location: z.string().trim().max(200).optional().nullable(),
  seasonId: z.number().int().positive().optional().nullable(),
  venueId: z.number().int().positive().optional().nullable(),
  firstRehearsalDate: isoDateOptional,
  techWeekStart: isoDateOptional,
  openingNight: isoDateOptional,
  closingNight: isoDateOptional,
  upsert: z.boolean().optional().default(false),
});

export const patchProductionApiSchema = z.object({
  tenant: z.string().trim().min(1, "tenant is required.").max(80),
  id: z.number().int().positive(),
  title: z.string().trim().min(1).max(200).optional(),
  sessionLabel: z.string().trim().max(120).optional().nullable(),
  type: z.string().trim().max(80).optional().nullable(),
  status: z.string().trim().max(60).optional(),
  location: z.string().trim().max(200).optional().nullable(),
  seasonId: z.number().int().positive().optional().nullable(),
  venueId: z.number().int().positive().optional().nullable(),
  firstRehearsalDate: isoDateOptional,
  techWeekStart: isoDateOptional,
  openingNight: isoDateOptional,
  closingNight: isoDateOptional,
});

export const createPersonApiSchema = z.object({
  tenant: z.string().trim().min(1, "tenant is required.").max(80),
  email: z.string().trim().email("A valid email is required.").max(200),
  firstName: z.string().trim().max(100).optional(),
  lastName: z.string().trim().max(100).optional(),
  fullName: z.string().trim().max(200).optional(),
  phone: z.string().trim().max(40).optional().nullable(),
  roles: z.array(z.string().trim().min(1).max(60)).min(1).max(20).optional().default(["Member"]),
  upsert: z.boolean().optional().default(true),
});

export const patchPersonApiSchema = z
  .object({
    tenant: z.string().trim().min(1, "tenant is required.").max(80),
    id: z.number().int().positive().optional(),
    email: z.string().trim().email().max(200).optional(),
    firstName: z.string().trim().max(100).optional(),
    lastName: z.string().trim().max(100).optional(),
    fullName: z.string().trim().max(200).optional(),
    phone: z.string().trim().max(40).optional().nullable(),
    roles: z.array(z.string().trim().min(1).max(60)).min(1).max(20).optional(),
    addRoles: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
    removeRoles: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  })
  .refine((data) => Boolean(data.id || data.email), {
    message: "Provide either id or email to identify the person.",
  });

export const createEventApiSchema = z.object({
  tenant: z.string().trim().min(1, "tenant is required.").max(80),
  productionId: z.number().int().positive(),
  eventDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD date format."),
  startTime: timeOptional,
  endTime: timeOptional,
  eventType: z.string().trim().min(1).max(80).optional().default("Rehearsal"),
  isRequired: z.boolean().optional().default(true),
  conflictAllowed: z.boolean().optional().default(true),
  notes: z.string().trim().max(4000).optional().nullable(),
});

export const patchEventApiSchema = z.object({
  tenant: z.string().trim().min(1, "tenant is required.").max(80),
  id: z.number().int().positive(),
  productionId: z.number().int().positive().optional(),
  eventDate: isoDateOptional,
  startTime: timeOptional,
  endTime: timeOptional,
  eventType: z.string().trim().min(1).max(80).optional(),
  isRequired: z.boolean().optional(),
  conflictAllowed: z.boolean().optional(),
  notes: z.string().trim().max(4000).optional().nullable(),
});

export function canUseAdminOpsApi(input: {
  tokenAuthorized: boolean;
  authenticated?: boolean;
  sessionRole?: string | string[] | null;
}): boolean {
  if (input.tokenAuthorized) return true;
  if (!input.authenticated) return false;
  return isPlatformAdminRole(input.sessionRole);
}

export function mergeRoleArrays(
  existing: string[],
  options: { roles?: string[]; addRoles?: string[]; removeRoles?: string[] }
): string[] {
  let next = options.roles ? [...options.roles] : [...existing];
  if (options.addRoles?.length) {
    for (const r of options.addRoles) {
      if (!next.includes(r)) next.push(r);
    }
  }
  if (options.removeRoles?.length) {
    const drop = new Set(options.removeRoles.map((r) => r.toLowerCase()));
    next = next.filter((r) => !drop.has(r.toLowerCase()));
  }
  return [...new Set(next.map((r) => r.trim()).filter(Boolean))];
}

/**
 * Verifies that optional foreign-key IDs (`productionId`, `seasonId`, `venueId`)
 * belong to `organizationId` before inserting or updating rows.
 * `null` and `undefined` are treated as "clearing / omitting" and allowed through.
 */
export async function validateOrgScopedRefs(
  organizationId: number,
  refs: {
    productionId?: number | null;
    seasonId?: number | null;
    venueId?: number | null;
  },
  lookup: {
    findProduction?: (orgId: number, id: number) => Promise<boolean>;
    findSeason?: (orgId: number, id: number) => Promise<boolean>;
    findVenue?: (orgId: number, id: number) => Promise<boolean>;
  }
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (refs.productionId !== undefined && refs.productionId !== null) {
    const exists = lookup.findProduction
      ? await lookup.findProduction(organizationId, refs.productionId)
      : false;
    if (!exists) {
      return { ok: false, error: "Production not found in this organization." };
    }
  }
  if (refs.seasonId !== undefined && refs.seasonId !== null) {
    const exists = lookup.findSeason
      ? await lookup.findSeason(organizationId, refs.seasonId)
      : false;
    if (!exists) {
      return { ok: false, error: "Season not found in this organization." };
    }
  }
  if (refs.venueId !== undefined && refs.venueId !== null) {
    const exists = lookup.findVenue
      ? await lookup.findVenue(organizationId, refs.venueId)
      : false;
    if (!exists) {
      return { ok: false, error: "Venue not found in this organization." };
    }
  }
  return { ok: true };
}
