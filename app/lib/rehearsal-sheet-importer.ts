import { z } from "zod";

export interface MasterCallboardConfig {
  label: string;
  url: string;
  googleSheetId?: string | null;
  notes?: string | null;
  updatedAt: string;
  updatedByEmail?: string | null;
}

export interface ParsedRehearsalRow {
  rowNumber: number;
  dayLabel: string;
  rawDate: string;
  isoDate: string | null;
  show: string;
  called: string;
  materialCovered: string;
  cycleTag: string;
  schoolConflicts: string;
  isHoliday: boolean;
  isWeekDivider: boolean;
  eventType: "Rehearsal" | "Performance";
  summaryNotes: string;
}

export interface ParsedRehearsalSheet {
  headers: string[];
  rows: ParsedRehearsalRow[];
  importableRows: ParsedRehearsalRow[];
  skippedWeekDividers: number;
  skippedEmptyRows: number;
  holidayCount: number;
  detectedShows: string[];
}

export function extractGoogleSheetId(rawUrl: string): { sheetId: string; gid: string | null } | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.hostname !== "docs.google.com") return null;
    const match = parsed.pathname.match(/^\/spreadsheets\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]+)/);
    if (!match) return null;
    const gid = parsed.searchParams.get("gid") || (parsed.hash.match(/gid=(\d+)/)?.[1] ?? null);
    return { sheetId: match[1], gid };
  } catch {
    return null;
  }
}

export function buildGoogleSheetCsvExportUrl(rawUrl: string): string | null {
  const info = extractGoogleSheetId(rawUrl);
  if (!info) return null;
  const params = new URLSearchParams({ format: "csv" });
  if (info.gid && /^\d+$/.test(info.gid)) {
    params.set("gid", info.gid);
  }
  return `https://docs.google.com/spreadsheets/d/${info.sheetId}/export?${params.toString()}`;
}

export function isSafeHttpUrl(raw: string): boolean {
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

/**
 * RFC-4180 CSV parser supporting quoted multiline cells, escaped quotes (""), and CRLF.
 */
export function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  const text = input.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

export function parseSheetDateToIso(raw: string): string | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;

  // YYYY-MM-DD
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(cleaned)) {
    const [y, m, d] = cleaned.split("-").map(Number);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
    return null;
  }

  // M/D/YY or M/D/YYYY
  const slash = cleaned.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (slash) {
    const month = Number(slash[1]);
    const day = Number(slash[2]);
    let year = Number(slash[3]);
    if (year < 100) year += 2000;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 2000 && year <= 2100) {
      return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    }
  }

  return null;
}

function findColumnIndex(headers: string[], candidates: RegExp[]): number {
  for (const pattern of candidates) {
    const idx = headers.findIndex((h) => pattern.test(h));
    if (idx >= 0) return idx;
  }
  return -1;
}

function buildSummaryNotes(parts: {
  called: string;
  materialCovered: string;
  cycleTag: string;
  schoolConflicts: string;
  show: string;
}): string {
  const lines: string[] = [];
  if (parts.show) lines.push(`Show: ${parts.show}`);
  if (parts.called) lines.push(`Called: ${parts.called}`);
  if (parts.materialCovered) lines.push(`Material: ${parts.materialCovered}`);
  if (parts.cycleTag) lines.push(`Day Cycle: ${parts.cycleTag}`);
  if (parts.schoolConflicts) lines.push(`School Conflicts / Notes: ${parts.schoolConflicts}`);
  return lines.join("\n");
}

/**
 * Parses a master rehearsal schedule CSV (modeled after multi-show school theater sheets
 * with Day, Date, Show, Called, Material Covered, # (X/Y & W1/W2), and School Conflicts & Notes).
 */
export function parseRehearsalScheduleSheet(csvText: string): ParsedRehearsalSheet {
  const rawRows = parseCsvRows(csvText);
  if (rawRows.length === 0) {
    return {
      headers: [],
      rows: [],
      importableRows: [],
      skippedWeekDividers: 0,
      skippedEmptyRows: 0,
      holidayCount: 0,
      detectedShows: [],
    };
  }

  const headerRow = rawRows[0].map((cell) => cell.replace(/\s+/g, " ").trim());
  const colDay = findColumnIndex(headerRow, [/^day$/i]);
  const colDate = findColumnIndex(headerRow, [/^date$/i]);
  const colShow = findColumnIndex(headerRow, [/^show$/i, /production/i]);
  const colCalled = findColumnIndex(headerRow, [/^called$/i, /cast/i]);
  const colMaterial = findColumnIndex(headerRow, [/material/i, /scenes?/i, /focus/i, /rehears/i]);
  const colCycle = findColumnIndex(headerRow, [/^#$/, /cycle/i, /a\/b/i]);
  const colConflicts = findColumnIndex(headerRow, [/conflict/i, /notes?/i]);

  const rows: ParsedRehearsalRow[] = [];
  const importableRows: ParsedRehearsalRow[] = [];
  const showSet = new Set<string>();
  let skippedWeekDividers = 0;
  let skippedEmptyRows = 0;
  let holidayCount = 0;

  for (let i = 1; i < rawRows.length; i++) {
    const r = rawRows[i];
    const get = (idx: number) => (idx >= 0 ? (r[idx] ?? "").trim() : "");

    const dayLabel = get(colDay);
    const rawDate = get(colDate);
    const show = get(colShow);
    const called = get(colCalled);
    const materialCovered = get(colMaterial);
    const cycleTag = get(colCycle);
    const schoolConflicts = get(colConflicts);

    if (!dayLabel && !rawDate && !show && !called && !materialCovered && !cycleTag && !schoolConflicts) {
      skippedEmptyRows += 1;
      continue;
    }

    const isWeekDivider =
      !rawDate && (/^W\d+$/i.test(cycleTag) || r.some((cell) => /^W\d+$/i.test(cell.trim())));
    if (isWeekDivider) {
      skippedWeekDividers += 1;
      continue;
    }

    const isoDate = parseSheetDateToIso(rawDate);
    const combinedRowText = `${show} ${materialCovered} ${schoolConflicts}`;
    const hasYesRehearsal = /\byes\s+rehearsal\b/i.test(combinedRowText);
    const isHoliday = !hasYesRehearsal && /no school|holiday|break/i.test(combinedRowText);
    if (isHoliday) holidayCount += 1;

    const eventType: "Rehearsal" | "Performance" =
      /^\s*performances?\s*$/i.test(show) ||
      /\b(?:performances?|perform\s+both\s+shows|competition\s+day|regionals)\b/i.test(
        materialCovered
      )
        ? "Performance"
        : "Rehearsal";

    const parsedRow: ParsedRehearsalRow = {
      rowNumber: i + 1,
      dayLabel,
      rawDate,
      isoDate,
      show,
      called,
      materialCovered,
      cycleTag,
      schoolConflicts,
      isHoliday,
      isWeekDivider: false,
      eventType,
      summaryNotes: buildSummaryNotes({
        show,
        called,
        materialCovered,
        cycleTag,
        schoolConflicts,
      }),
    };

    rows.push(parsedRow);

    if (isoDate && !isHoliday && (show || called || materialCovered)) {
      importableRows.push(parsedRow);
      if (show) showSet.add(show);
    }
  }

  return {
    headers: headerRow,
    rows,
    importableRows,
    skippedWeekDividers,
    skippedEmptyRows,
    holidayCount,
    detectedShows: Array.from(showSet),
  };
}

export const masterCallboardInputSchema = z.object({
  tenant: z.string().trim().min(1),
  label: z.string().trim().min(1, "Label is required.").max(120).optional().default("Master Rehearsal Schedule"),
  url: z
    .string()
    .trim()
    .max(1000)
    .refine((val) => val === "" || isSafeHttpUrl(val), "Please enter a valid http(s) URL."),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const importScheduleCsvSchema = z.object({
  tenant: z.string().trim().min(1),
  csvText: z.string().max(2_000_000).optional(),
  googleSheetUrl: z.string().trim().max(1000).optional(),
  dryRun: z.boolean().optional().default(true),
  defaultStartTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Use HH:MM format.")
    .optional()
    .default("15:30"),
  defaultEndTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Use HH:MM format.")
    .optional()
    .default("18:00"),
  defaultProductionId: z.number().int().positive().optional().nullable(),
  showToProductionId: z.record(z.string(), z.number().int().positive().nullable()).optional(),
});
