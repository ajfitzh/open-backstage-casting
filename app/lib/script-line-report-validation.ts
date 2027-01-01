import { z } from "zod";
import { isPlatformAdminRole, isStaffRole } from "./permissions.ts";

export const SCRIPT_LINE_ISSUE_TYPES = [
  "typo",
  "wrong_speaker",
  "missing_line",
  "formatting",
  "other",
] as const;

export const SCRIPT_LINE_REPORT_STATUSES = [
  "open",
  "resolved",
  "dismissed",
] as const;

export type ScriptLineIssueType = (typeof SCRIPT_LINE_ISSUE_TYPES)[number];
export type ScriptLineReportStatus = (typeof SCRIPT_LINE_REPORT_STATUSES)[number];

export const SCRIPT_LINE_ISSUE_LABELS: Readonly<Record<ScriptLineIssueType, string>> = {
  typo: "Typo",
  wrong_speaker: "Wrong speaker",
  missing_line: "Missing line",
  formatting: "Formatting",
  other: "Other",
};

export const createScriptLineReportSchema = z.object({
  tenant: z.string().trim().min(1, "tenant is required.").max(80),
  productionId: z.number().int().positive().optional().nullable(),
  scriptSlug: z.string().trim().min(1, "scriptSlug is required.").max(160),
  showTitle: z.string().trim().min(1, "showTitle is required.").max(200),
  sceneId: z.string().trim().max(120).optional().nullable(),
  sceneName: z.string().trim().max(200).optional().nullable(),
  lineId: z.string().trim().min(1, "lineId is required.").max(120),
  lineSnippet: z.string().trim().min(1, "lineSnippet is required.").max(1000),
  issueType: z.enum(SCRIPT_LINE_ISSUE_TYPES).default("typo"),
  note: z.string().trim().max(1000).optional().nullable(),
});

export type CreateScriptLineReportInput = z.infer<typeof createScriptLineReportSchema>;

export const patchScriptLineReportSchema = z
  .object({
    tenant: z.string().trim().min(1).max(80).optional(),
    id: z.number().int().positive().optional(),
    ids: z.array(z.number().int().positive()).min(1).max(100).optional(),
    status: z.enum(SCRIPT_LINE_REPORT_STATUSES),
  })
  .refine((p) => p.id !== undefined || (Array.isArray(p.ids) && p.ids.length > 0), {
    message: "Provide either id or a non-empty ids array.",
  });

export type PatchScriptLineReportInput = z.infer<typeof patchScriptLineReportSchema>;

export interface ScriptLineReportRowForExport {
  id: number;
  showTitle: string;
  sceneName?: string | null;
  lineId: string;
  lineSnippet: string;
  issueType: string;
  note?: string | null;
  status: string;
}

/**
 * Formats all `open` reports into the ready-to-paste Antigravity Markdown checklist.
 */
export function formatOpenReportsAsMarkdown(
  tenant: string,
  reports: ReadonlyArray<ScriptLineReportRowForExport>
): { markdown: string; count: number } {
  const open = reports.filter((r) => r.status === "open");
  const lines = [`### Open Script OCR Reports (tenant: ${tenant})`];
  for (const r of open) {
    const sceneLabel = (r.sceneName || "Unknown Scene").trim();
    const noteText = r.note && r.note.trim() ? r.note.trim() : "none";
    const snippet = String(r.lineSnippet || "").replace(/\s+/g, " ").trim();
    lines.push(
      `- [ ] **[${r.showTitle}]** \`${sceneLabel}\` (\`${r.lineId}\`) — *${r.issueType}*`,
      `  - Current: "${snippet}"`,
      `  - Note: ${noteText}`,
      `  - Report ID: #${r.id}`
    );
  }
  return { markdown: lines.join("\n"), count: open.length };
}

export function canSubmitScriptLineReport(input: {
  authenticated: boolean;
  isOrgMember: boolean;
  sessionRole?: string | string[] | null;
}): boolean {
  if (!input.authenticated) return false;
  if (isPlatformAdminRole(input.sessionRole)) return true;
  return input.isOrgMember;
}

export function canListScriptLineReports(input: {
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
