import { z } from "zod";
import { isPlatformAdminRole } from "./permissions.ts";
import { isSafeHttpUrl } from "./rehearsal-sheet-importer.ts";

export const ORG_PLANS = ["starter", "growth", "enterprise"] as const;
export type OrgPlan = (typeof ORG_PLANS)[number];

const safeHttpUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((val) => val === "" || isSafeHttpUrl(val), "Must be a valid http(s) URL.");

export const orgModulesPatchSchema = z
  .object({
    theater: z.boolean().optional(),
    education: z.boolean().optional(),
    rentals: z.boolean().optional(),
    worship: z.boolean().optional(),
  })
  .strict();

export const masterCallboardPatchSchema = z
  .object({
    label: z.string().trim().min(1).max(120).optional().default("Master Rehearsal Schedule"),
    url: z
      .string()
      .trim()
      .max(1000)
      .refine((val) => val === "" || isSafeHttpUrl(val), "Please enter a valid http(s) URL."),
    notes: z.string().trim().max(1000).optional().nullable(),
  })
  .nullable();

export const orgSettingsPatchSchema = z
  .object({
    primaryColor: z
      .string()
      .trim()
      .regex(/^#[0-9a-fA-F]{6}$/, "primaryColor must be a 6-digit hex color (e.g. #2563eb).")
      .optional(),
    contactEmail: z.string().trim().email("Invalid contactEmail.").max(200).optional(),
    websiteUrl: safeHttpUrlSchema.optional(),
    logoUrl: safeHttpUrlSchema.optional(),
    timezone: z.string().trim().min(1).max(80).optional(),
    waiverText: z.string().trim().max(10_000).optional(),
    masterCallboard: masterCallboardPatchSchema.optional(),
  })
  .strict();

export const createOrganizationApiSchema = z.object({
  name: z.string().trim().min(2, "Organization name must be at least 2 characters.").max(120),
  slug: z.string().trim().max(64).optional(),
  organizationType: z.string().trim().min(1).max(80).optional().default("Theater"),
  creatorEmail: z.string().trim().email("A valid creatorEmail is required.").max(200),
  creatorName: z.string().trim().max(120).optional(),
  plan: z.enum(ORG_PLANS).optional().default("starter"),
  isHidden: z.boolean().optional().default(false),
  enabledModules: orgModulesPatchSchema.optional(),
  settings: orgSettingsPatchSchema.optional(),
  notes: z.string().trim().max(2000).optional(),
  upsert: z.boolean().optional().default(false),
});

export const patchOrganizationApiSchema = z
  .object({
    id: z.number().int().positive().optional(),
    slug: z.string().trim().min(1).max(64).optional(),
    name: z.string().trim().min(2).max(120).optional(),
    organizationType: z.string().trim().min(1).max(80).optional(),
    plan: z.enum(ORG_PLANS).optional(),
    isHidden: z.boolean().optional(),
    enabledModules: orgModulesPatchSchema.optional(),
    settings: orgSettingsPatchSchema.optional(),
    addAdminEmail: z.string().trim().email("Invalid addAdminEmail.").max(200).optional(),
    addAdminName: z.string().trim().max(120).optional(),
  })
  .refine((data) => Boolean(data.id || data.slug), {
    message: "Provide either id or slug to identify the organization.",
  });

export type CreateOrganizationApiInput = z.infer<typeof createOrganizationApiSchema>;
export type PatchOrganizationApiInput = z.infer<typeof patchOrganizationApiSchema>;

export function canManageOrganizationsViaApi(input: {
  tokenAuthorized: boolean;
  authenticated?: boolean;
  sessionRole?: string | string[] | null;
}): boolean {
  if (input.tokenAuthorized) return true;
  if (!input.authenticated) return false;
  return isPlatformAdminRole(input.sessionRole);
}
