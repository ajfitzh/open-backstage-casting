import { z } from "zod";
import { showScriptDocumentZodSchema } from "./script-pdf-ingestion.ts";

export const SCRIPT_LIBRARY_STATUSES = ["idea", "active", "archived"] as const;
export type ScriptLibraryStatus = (typeof SCRIPT_LIBRARY_STATUSES)[number];

export function normalizeScriptLibraryTags(input: unknown): string[] {
  const rawList: string[] = Array.isArray(input)
    ? input.filter((item): item is string => typeof item === "string")
    : typeof input === "string"
      ? input.split(",")
      : [];

  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of rawList) {
    const tag = raw.trim().replace(/\s+/g, " ");
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(tag.slice(0, 40));
    if (normalized.length >= 16) break;
  }
  return normalized;
}

export const scriptLibraryStatusSchema = z.enum(SCRIPT_LIBRARY_STATUSES);

export const createScriptLibraryItemSchema = z.object({
  tenant: z.string().trim().min(1),
  title: z.string().trim().min(1, "Title is required.").max(200),
  author: z.string().trim().max(160).optional().nullable(),
  status: scriptLibraryStatusSchema.optional().default("idea"),
  tags: z.union([z.array(z.string()), z.string()]).optional(),
  notes: z.string().trim().max(4000).optional().nullable(),
  sourceProductionId: z.number().int().positive().optional().nullable(),
  document: showScriptDocumentZodSchema.optional().nullable(),
  upsert: z.boolean().optional(),
});

export const updateScriptLibraryItemSchema = z.object({
  tenant: z.string().trim().min(1),
  title: z.string().trim().min(1).max(200).optional(),
  author: z.string().trim().max(160).optional().nullable(),
  status: scriptLibraryStatusSchema.optional(),
  tags: z.union([z.array(z.string()), z.string()]).optional(),
  notes: z.string().trim().max(4000).optional().nullable(),
  document: showScriptDocumentZodSchema.optional().nullable(),
});

export const attachScriptLibraryItemSchema = z.object({
  tenant: z.string().trim().min(1),
  productionId: z
    .number({
      required_error: "productionId is required.",
      invalid_type_error: "productionId must be a positive integer.",
    })
    .int()
    .positive(),
});

export function parsePositiveLibraryId(raw: string): number | null {
  if (!/^\d+$/.test(raw.trim())) return null;
  const value = Number(raw.trim());
  if (!Number.isInteger(value) || value <= 0) return null;
  return value;
}

export function summarizeScriptDocument(
  document: { characters?: unknown[]; scenes?: unknown[] } | null | undefined
): { hasScript: boolean; sceneCount: number; characterCount: number } {
  if (!document || typeof document !== "object") {
    return { hasScript: false, sceneCount: 0, characterCount: 0 };
  }
  const sceneCount = Array.isArray(document.scenes) ? document.scenes.length : 0;
  const characterCount = Array.isArray(document.characters) ? document.characters.length : 0;
  return { hasScript: true, sceneCount, characterCount };
}
