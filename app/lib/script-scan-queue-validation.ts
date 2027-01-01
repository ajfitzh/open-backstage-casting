import { z } from "zod";
import { isPlatformAdminRole, isStaffRole } from "./permissions.ts";

export const SCRIPT_SCAN_SOURCE_TYPES = ["pdf", "images"] as const;
export const SCRIPT_SCAN_JOB_STATUSES = [
  "queued",
  "processing",
  "ready",
  "failed",
] as const;

export type ScriptScanSourceType = (typeof SCRIPT_SCAN_SOURCE_TYPES)[number];
export type ScriptScanJobStatus = (typeof SCRIPT_SCAN_JOB_STATUSES)[number];

export const createScanJobSchema = z.object({
  tenant: z.string().trim().min(1, "tenant is required.").max(80),
  showTitle: z.string().trim().min(1, "Show title is required.").max(200),
  editionLabel: z.string().trim().max(120).optional().nullable(),
  permissionsConfirmed: z.literal(true, {
    errorMap: () => ({
      message: "You must confirm you have permission/licensing to scan and process this script.",
    }),
  }),
  sourceType: z.enum(SCRIPT_SCAN_SOURCE_TYPES),
  sourceObjectKeys: z
    .array(z.string().trim().min(1).max(500))
    .min(1, "At least one file is required.")
    .max(250),
});

export const patchScanJobSchema = z.object({
  tenant: z.string().trim().min(1).max(80).optional(),
  id: z.number().int().positive(),
  status: z.enum(SCRIPT_SCAN_JOB_STATUSES),
  resultScriptSlug: z.string().trim().max(160).optional().nullable(),
  editionLabel: z.string().trim().max(120).optional().nullable(),
  contentHash: z
    .string()
    .trim()
    .regex(/^[0-9a-f]{12}$/i, "contentHash must be a 12-character hex SHA-256 prefix.")
    .transform((v) => v.toLowerCase())
    .optional()
    .nullable(),
  qualityScore: z.number().int().min(0).max(100).optional().nullable(),
  errorMessage: z.string().trim().max(2000).optional().nullable(),
});

export function slugifyScanName(value: string): string {
  return (
    String(value || "script")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "script"
  );
}

export function sanitizeUploadFilename(name: string, index: number, fallbackExt: string): string {
  const leaf = String(name || `page-${index + 1}${fallbackExt}`)
    .split(/[/\\]/)
    .pop() || `page-${index + 1}${fallbackExt}`;
  const base = leaf
    .replace(/\.\.+/g, ".")
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^[.-]+|[-]+$/g, "");
  const clean = base || `page-${index + 1}${fallbackExt}`;
  return `${String(index + 1).padStart(3, "0")}-${clean.slice(-80)}`;
}

export function canCreateScanJob(input: {
  authenticated: boolean;
  isOrgMember: boolean;
  sessionRole?: string | string[] | null;
}): boolean {
  if (!input.authenticated) return false;
  if (isPlatformAdminRole(input.sessionRole)) return true;
  return input.isOrgMember;
}

export function canManageScanQueue(input: {
  tokenAuthorized: boolean;
  authenticated?: boolean;
  sessionRole?: string | string[] | null;
  tenantRoles?: string | string[] | null;
}): boolean {
  if (input.tokenAuthorized) return true;
  if (!input.authenticated) return false;
  if (isPlatformAdminRole(input.sessionRole)) return true;
  if (isPlatformAdminRole(input.tenantRoles)) return true;
  return isStaffRole(input.tenantRoles);
}

/**
 * Derives `duplicateOfSlug` for a scan job without falsely flagging the job
 * that originally imported the matching script into `org_script_library`.
 */
export function deriveDuplicateOfSlug(
  row: {
    id: number;
    showTitle: string;
    status: ScriptScanJobStatus;
    resultScriptSlug?: string | null;
    contentHash?: string | null;
    errorMessage?: string | null;
  },
  librarySlugByHash: ReadonlyMap<string, string>
): string | null {
  const explicitMatch = row.errorMessage?.match(/\bduplicateOfSlug=([a-z0-9][a-z0-9-]*)/i);
  if (explicitMatch) {
    return explicitMatch[1].toLowerCase();
  }

  const normalizedHash = row.contentHash?.trim().toLowerCase();
  if (!normalizedHash) return null;

  const matchedSlug = librarySlugByHash.get(normalizedHash);
  if (!matchedSlug) return null;

  if (row.status === "ready") {
    const resultSlug = (row.resultScriptSlug || "").trim().toLowerCase();
    const jobSlug = `${slugifyScanName(row.showTitle)}-job-${row.id}`;
    if (resultSlug === jobSlug || resultSlug === matchedSlug) {
      return null;
    }
  }

  return matchedSlug;
}
