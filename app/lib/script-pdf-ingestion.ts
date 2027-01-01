import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { PDFDocument } from "pdf-lib";
import { z } from "zod";
import type {
  ScriptCharacter,
  ScriptElement,
  ScriptLicenseStatus,
  ScriptScene,
  ShowScriptDocument,
} from "../../src/types/script.ts";
import type {
  BlockingBeat,
  SceneBlockingData,
  ScriptLineType,
} from "../../db/schema/operations.ts";
import { validateAndNormalizeScriptDocument } from "./script-document-validation.ts";

export const SCANNED_PAGE_CHAR_THRESHOLD = 50;
export const DEFAULT_TEXT_BATCH_SIZE = 4;
export const DEFAULT_SCANNED_BATCH_SIZE = 2;
export const DEFAULT_GEMINI_SCRIPT_MODEL = "gemini-2.5-flash";

const CHARACTER_BADGE_PALETTE = [
  "#eab308", // amber/gold
  "#3b82f6", // blue
  "#ec4899", // pink
  "#10b981", // emerald
  "#a855f7", // purple
  "#f97316", // orange
  "#06b6d4", // cyan
  "#f43f5e", // rose
  "#84cc16", // lime
  "#6366f1", // indigo
  "#14b8a6", // teal
  "#94a3b8", // slate
];

const ENSEMBLE_ROLE_KEYWORDS = new Set([
  "ALL",
  "ENSEMBLE",
  "COMPANY",
  "CHORUS",
  "FULL COMPANY",
  "CAST",
  "CROWD",
  "TOWNSPEOPLE",
  "CITIZENS",
  "NEWSIES",
  "BOYS",
  "GIRLS",
  "MEN",
  "WOMEN",
  "KIDS",
  "VOICES",
]);

export type PdfPageExtractionMode = "text" | "pdf_inline";

export interface ExtractedScriptPdfPage {
  pageNumber: number;
  text: string;
  nonWhitespaceCharCount: number;
  extractionMode: PdfPageExtractionMode;
  isFrontMatterCandidate: boolean;
  /** Base64 single-page PDF slice populated when nonWhitespaceCharCount < threshold */
  scannedPdfBase64?: string;
}

export interface ExtractedScriptPdfResult {
  totalPages: number;
  pages: ExtractedScriptPdfPage[];
  scannedPageNumbers: number[];
  frontMatterPageNumbers: number[];
}

export const ingestedElementTypeSchema = z.enum([
  "scene_heading",
  "dialogue",
  "lyric",
  "stage_direction",
  "musical_cue",
]);

export type IngestedRawElementType = z.infer<typeof ingestedElementTypeSchema>;

export const ingestedRawElementZodSchema = z.object({
  pageNumber: z.number().int().min(1),
  isFrontMatter: z.boolean().nullable().optional(),
  act: z.number().int().min(1).default(1),
  sceneNumber: z.number().int().min(1).default(1),
  sceneTitle: z.string().nullable().optional(),
  sceneSetting: z.string().nullable().optional(),
  type: ingestedElementTypeSchema,
  character: z.string().nullable().optional(),
  parenthetical: z.string().nullable().optional(),
  songTitle: z.string().nullable().optional(),
  text: z.string(),
});

export type IngestedRawElement = z.infer<typeof ingestedRawElementZodSchema>;

export const ingestedBatchZodSchema = z.object({
  detectedShowTitle: z.string().nullable().optional(),
  elements: z.array(ingestedRawElementZodSchema),
});

export type IngestedBatchResponse = z.infer<typeof ingestedBatchZodSchema>;

export const showScriptDocumentZodSchema = z.object({
  schemaVersion: z.string().min(1),
  productionId: z.string().min(1),
  showTitle: z.string().min(1),
  licenseStatus: z.enum(["pending", "licensed", "public_domain"]),
  editionLabel: z.string().nullable().optional(),
  contentHash: z.string().nullable().optional(),
  fallbackDriveUrl: z.string().optional(),
  characters: z.array(
    z.object({
      id: z.string().min(1),
      scriptName: z.string().min(1),
      badgeColor: z.string().min(1),
      blueprintRoleId: z.union([z.number(), z.string()]).optional(),
    })
  ),
  scenes: z
    .array(
      z.object({
        id: z.string().min(1),
        act: z.number().int().min(1),
        sceneNumber: z.number().int().min(1),
        title: z.string().min(1),
        setting: z.string().optional(),
        castCharacterIds: z.array(z.string()).optional(),
        elements: z.array(
          z.object({
            id: z.string().min(1),
            type: z.enum([
              "dialogue",
              "lyric",
              "stage_direction",
              "musical_cue",
              "transition",
              "song",
              "cue",
              "vamp",
              "underscore",
            ]),
            text: z.string().min(1),
            characterIds: z.array(z.string()).optional(),
            parenthetical: z.string().optional(),
            pageNumber: z.number().int().min(1).optional(),
            presentation: z
              .object({
                frontMatter: z.boolean().optional(),
                tocNoise: z.boolean().optional(),
              })
              .optional(),
          })
        ),
      })
    )
    .min(1, "Parsed script must contain at least one scene."),
});

export interface SlidingBatchContext {
  activeAct: number;
  activeSceneNumber: number;
  activeSceneTitle: string;
  activeSceneSetting: string;
  knownCharacters: string[];
  tailElements: Array<{
    type: IngestedRawElementType;
    character?: string | null;
    text: string;
    pageNumber: number;
  }>;
}

export interface GeminiBatchParserInput {
  pages: ExtractedScriptPdfPage[];
  batchIndex: number;
  totalBatches: number;
  totalPages: number;
  showTitleHint?: string;
  context: SlidingBatchContext;
}

export type GeminiScriptBatchParser = (
  input: GeminiBatchParserInput
) => Promise<IngestedBatchResponse>;

export type ScriptIngestionStage =
  | "extracting"
  | "parsing"
  | "assembling"
  | "persisting"
  | "complete";

export interface ScriptIngestionProgressEvent {
  stage: ScriptIngestionStage;
  message: string;
  currentPage: number;
  totalPages: number;
  batchIndex?: number;
  totalBatches?: number;
  activeAct?: number;
  activeScene?: string;
  scenesDetected: number;
  charactersDetected: string[];
  scannedFallbackPages: number[];
}

export interface ScriptIngestionSummary {
  showTitle: string;
  totalPages: number;
  actsCount: number;
  scenesCount: number;
  linesCount: number;
  dialogueCount: number;
  lyricsCount: number;
  stageDirectionsCount: number;
  musicalCuesCount: number;
  characters: ScriptCharacter[];
  scannedPagesCount: number;
  frontMatterPagesSkipped: number;
}

export interface IngestScriptPdfOptions {
  productionId: string | number;
  showTitleHint?: string;
  licenseStatus?: ScriptLicenseStatus;
  fallbackDriveUrl?: string;
  apiKey?: string;
  model?: string;
  textBatchSize?: number;
  scannedBatchSize?: number;
  scannedCharThreshold?: number;
  skipFrontMatterPages?: boolean;
  extractPages?: (
    pdfBytes: Uint8Array,
    options?: { scannedCharThreshold?: number }
  ) => Promise<ExtractedScriptPdfResult>;
  batchParser?: GeminiScriptBatchParser;
  onProgress?: (event: ScriptIngestionProgressEvent) => void | Promise<void>;
}

export interface IngestScriptPdfOutput {
  document: ShowScriptDocument;
  summary: ScriptIngestionSummary;
  extraction: ExtractedScriptPdfResult;
}

interface PdfJsTextItemLike {
  str?: string;
  transform?: number[];
  hasEOL?: boolean;
}

/**
 * Reconstructs clean line-broken page text from pdfjs-dist TextContent items
 * by grouping items sharing approximately the same Y coordinate and sorting X left-to-right.
 */
export function reconstructPageTextFromItems(items: PdfJsTextItemLike[]): string {
  const positioned: Array<{ str: string; x: number; y: number; hasEOL: boolean }> = [];

  for (const raw of items) {
    if (!raw || typeof raw.str !== "string") continue;
    const tx = Array.isArray(raw.transform) ? raw.transform : [1, 0, 0, 1, 0, 0];
    const x = Number.isFinite(tx[4]) ? Number(tx[4]) : 0;
    const y = Number.isFinite(tx[5]) ? Number(tx[5]) : 0;
    positioned.push({
      str: raw.str,
      x,
      y,
      hasEOL: Boolean(raw.hasEOL),
    });
  }

  if (positioned.length === 0) return "";

  // Group into horizontal lines with a 2.8pt vertical tolerance (PDF Y grows upward)
  const lineBuckets: Array<{ y: number; parts: Array<{ x: number; str: string }> }> = [];
  const Y_TOLERANCE = 2.8;

  for (const item of positioned) {
    if (!item.str.trim() && !item.hasEOL) continue;
    let bucket = lineBuckets.find((b) => Math.abs(b.y - item.y) <= Y_TOLERANCE);
    if (!bucket) {
      bucket = { y: item.y, parts: [] };
      lineBuckets.push(bucket);
    }
    bucket.parts.push({ x: item.x, str: item.str });
  }

  lineBuckets.sort((a, b) => b.y - a.y);

  const lines = lineBuckets
    .map((bucket) => {
      bucket.parts.sort((a, b) => a.x - b.x);
      return bucket.parts
        .map((p) => p.str.trim())
        .filter(Boolean)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
    })
    .filter(Boolean);

  return lines.join("\n");
}

const FRONT_MATTER_PATTERNS = [
  /\ball rights reserved\b/i,
  /\bcaution:\s*professionals and amateurs\b/i,
  /\bperformance rights\b/i,
  /\bcopyright\s*(?:©|\(c\))?\s*\d{4}\b/i,
  /\btable of contents\b/i,
  /\bsynopsis of scenes\b/i,
  /\bmusical numbers\b/i,
  /\bcast of characters\b/i,
  /\bdramatis personae\b/i,
  /\bisbn[\s:-]*[\d-]{10,}\b/i,
  /\bmusic theatre international\b/i,
  /\bconcord theatricals\b/i,
  /\bsamuel french\b/i,
  /\bdramatists play service\b/i,
];

const DIALOGUE_OR_SCENE_START_PATTERNS = [
  /^(?:ACT\s+(?:[IVX]+|\d+|ONE|TWO|THREE)|PROLOGUE|EPILOGUE)\b/im,
  /^SCENE\s+(?:[IVX]+|\d+|ONE|TWO|THREE)\b/im,
  /^(?:AT RISE|LIGHTS UP|CURTAIN UP)\b/im,
];

/**
 * Heuristic front-matter detector for early pages (copyright, licensing notice,
 * cast list, synopsis, or musical numbers list). Never flags a page that already
 * contains an Act/Scene curtain-up heading plus dialogue.
 */
export function isLikelyFrontMatterPage(
  text: string,
  pageNumber: number,
  totalPages: number
): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;

  const maxEarlyPage = Math.max(4, Math.min(10, Math.ceil(totalPages * 0.2)));
  if (pageNumber > maxEarlyPage) return false;

  const hasCurtainStart =
    /\b(?:AT RISE|LIGHTS UP|CURTAIN UP)\b/i.test(trimmed) ||
    (DIALOGUE_OR_SCENE_START_PATTERNS.some((re) => re.test(trimmed)) &&
      trimmed.split("\n").length >= 10 &&
      !FRONT_MATTER_PATTERNS.some((re) => re.test(trimmed)));

  if (hasCurtainStart) return false;

  if (FRONT_MATTER_PATTERNS.some((re) => re.test(trimmed))) {
    return true;
  }

  // Very short cover/title page on page 1 or 2 with no scene/act start
  if (
    pageNumber <= 2 &&
    trimmed.length < 260 &&
    !DIALOGUE_OR_SCENE_START_PATTERNS.some((re) => re.test(trimmed))
  ) {
    return true;
  }

  return false;
}

/**
 * Extracts text page-by-page using `pdfjs-dist` and automatically slices single-page
 * PDFs via `pdf-lib` whenever a page yields fewer than `scannedCharThreshold` (50) characters
 * so Gemini can parse scanned/image pages natively via `application/pdf` inlineData.
 */
export async function extractPdfPagesForIngestion(
  pdfBytes: Uint8Array,
  options?: { scannedCharThreshold?: number }
): Promise<ExtractedScriptPdfResult> {
  const threshold = options?.scannedCharThreshold ?? SCANNED_PAGE_CHAR_THRESHOLD;
  const pdfjs = (await import("pdfjs-dist/legacy/build/pdf.mjs")) as unknown as {
    getDocument: (params: Record<string, unknown>) => {
      promise: Promise<{
        numPages: number;
        getPage: (pageNumber: number) => Promise<{
          getTextContent: () => Promise<{ items: PdfJsTextItemLike[] }>;
        }>;
        destroy?: () => Promise<void>;
      }>;
    };
  };

  // Copy buffer because pdfjs transfers/detaches ArrayBuffers in some configurations
  const pdfCopyForPdfJs = new Uint8Array(pdfBytes.byteLength);
  pdfCopyForPdfJs.set(pdfBytes);

  const loadingTask = pdfjs.getDocument({
    data: pdfCopyForPdfJs,
    useSystemFonts: true,
    disableFontFace: true,
    isEvalSupported: false,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;

  let pdfLibSourceDoc: PDFDocument | null = null;
  const pages: ExtractedScriptPdfPage[] = [];
  const scannedPageNumbers: number[] = [];
  const frontMatterPageNumbers: number[] = [];

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const text = reconstructPageTextFromItems(textContent.items || []);
      const nonWhitespaceCharCount = text.replace(/\s+/g, "").length;

      if (nonWhitespaceCharCount < threshold) {
        if (!pdfLibSourceDoc) {
          pdfLibSourceDoc = await PDFDocument.load(pdfBytes, {
            ignoreEncryption: true,
          });
        }
        const singlePageDoc = await PDFDocument.create();
        const [copiedPage] = await singlePageDoc.copyPages(pdfLibSourceDoc, [
          pageNum - 1,
        ]);
        singlePageDoc.addPage(copiedPage);
        const singlePageBytes = await singlePageDoc.save();
        const scannedPdfBase64 = Buffer.from(singlePageBytes).toString("base64");

        scannedPageNumbers.push(pageNum);
        pages.push({
          pageNumber: pageNum,
          text,
          nonWhitespaceCharCount,
          extractionMode: "pdf_inline",
          isFrontMatterCandidate: false,
          scannedPdfBase64,
        });
      } else {
        const isFrontMatterCandidate = isLikelyFrontMatterPage(
          text,
          pageNum,
          totalPages
        );
        if (isFrontMatterCandidate) {
          frontMatterPageNumbers.push(pageNum);
        }
        pages.push({
          pageNumber: pageNum,
          text,
          nonWhitespaceCharCount,
          extractionMode: "text",
          isFrontMatterCandidate,
        });
      }
    }
  } finally {
    if (typeof pdfDoc.destroy === "function") {
      await pdfDoc.destroy().catch(() => undefined);
    }
  }

  return {
    totalPages,
    pages,
    scannedPageNumbers,
    frontMatterPageNumbers,
  };
}

/**
 * Groups extracted PDF pages into sliding batches:
 * - Text pages batch up to `textBatchSize` (default 4 pages per Gemini call).
 * - Scanned (`pdf_inline`) pages batch up to `scannedBatchSize` (default 2 pages per call).
 */
export function buildSlidingPageBatches(
  pages: ExtractedScriptPdfPage[],
  options?: {
    textBatchSize?: number;
    scannedBatchSize?: number;
    skipFrontMatterPages?: boolean;
  }
): ExtractedScriptPdfPage[][] {
  const textBatchSize = Math.max(1, Math.min(8, options?.textBatchSize ?? DEFAULT_TEXT_BATCH_SIZE));
  const scannedBatchSize = Math.max(
    1,
    Math.min(4, options?.scannedBatchSize ?? DEFAULT_SCANNED_BATCH_SIZE)
  );
  const skipFrontMatter = options?.skipFrontMatterPages ?? true;

  const filtered = skipFrontMatter
    ? pages.filter((p) => !p.isFrontMatterCandidate)
    : pages;

  // Fallback: if every page looked like front matter (e.g. a 1-page sample), keep all pages
  const activePages = filtered.length > 0 ? filtered : pages;

  const batches: ExtractedScriptPdfPage[][] = [];
  let currentBatch: ExtractedScriptPdfPage[] = [];
  let currentHasScanned = false;

  for (const page of activePages) {
    const isScanned = page.extractionMode === "pdf_inline";
    const nextHasScanned = currentHasScanned || isScanned;
    const maxForBatch = nextHasScanned ? scannedBatchSize : textBatchSize;

    if (currentBatch.length >= maxForBatch) {
      batches.push(currentBatch);
      currentBatch = [];
      currentHasScanned = false;
    }

    currentBatch.push(page);
    currentHasScanned = currentHasScanned || isScanned;
  }

  if (currentBatch.length > 0) {
    batches.push(currentBatch);
  }

  return batches;
}

export const GEMINI_SCRIPT_BATCH_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["elements"],
  properties: {
    detectedShowTitle: {
      type: Type.STRING,
      nullable: true,
      description:
        "Show title if visible on these pages, otherwise null.",
    },
    elements: {
      type: Type.ARRAY,
      description:
        "Ordered theatrical script elements extracted from the provided pages.",
      items: {
        type: Type.OBJECT,
        required: ["pageNumber", "act", "sceneNumber", "type", "text"],
        properties: {
          pageNumber: {
            type: Type.INTEGER,
            description: "1-indexed PDF page number where this element appears.",
          },
          isFrontMatter: {
            type: Type.BOOLEAN,
            nullable: true,
            description:
              "True ONLY for copyright notices, licensing warnings, table of contents, or plot synopses that are not part of the playable script.",
          },
          act: {
            type: Type.INTEGER,
            description:
              "1-indexed Act number (e.g., Act I = 1, Act II = 2). Carry forward activeAct if no new Act header appears.",
          },
          sceneNumber: {
            type: Type.INTEGER,
            description:
              "1-indexed Scene number within the current Act. Carry forward activeSceneNumber if no new Scene header appears.",
          },
          sceneTitle: {
            type: Type.STRING,
            nullable: true,
            description:
              "Scene title or label (e.g. 'Scene 1: Rooftop at Dawn'). Carry forward activeSceneTitle when continuing a scene.",
          },
          sceneSetting: {
            type: Type.STRING,
            nullable: true,
            description:
              "Stage setting/location description (e.g. 'A lower Manhattan rooftop, 1899').",
          },
          type: {
            type: Type.STRING,
            enum: [
              "scene_heading",
              "dialogue",
              "lyric",
              "stage_direction",
              "musical_cue",
            ],
            description:
              "Element classification: 'scene_heading' for Act/Scene headers; 'dialogue' for spoken lines; 'lyric' for sung lyrics; 'stage_direction' for standalone stage action/entrances/exits; 'musical_cue' for song titles, music cues, vamps, or underscore markers.",
          },
          character: {
            type: Type.STRING,
            nullable: true,
            description:
              "Speaker or singer character name(s) in UPPERCASE (e.g. 'JACK', 'KATHERINE', 'JACK & CRUTCHIE', 'NEWSIES'). Null for stage_direction, musical_cue, or scene_heading.",
          },
          parenthetical: {
            type: Type.STRING,
            nullable: true,
            description:
              "Inline acting direction or delivery note without outer parentheses (e.g. 'quietly, to Davey'). Null if none.",
          },
          songTitle: {
            type: Type.STRING,
            nullable: true,
            description:
              "Clean song or musical cue title when type is 'musical_cue' (e.g. 'Carrying the Banner').",
          },
          text: {
            type: Type.STRING,
            description:
              "Spoken dialogue, sung lyric stanza, stage direction text, scene heading label, or musical cue marker (e.g. '[SONG: Carrying the Banner]'). Exclude speaker prefix and inline parentheticals from text.",
          },
        },
      },
    },
  },
};

export function buildGeminiBatchPrompt(input: GeminiBatchParserInput): string {
  const { pages, batchIndex, totalBatches, totalPages, showTitleHint, context } = input;
  const pageNums = pages.map((p) => p.pageNumber).join(", ");
  const tailSummary =
    context.tailElements.length > 0
      ? JSON.stringify(context.tailElements)
      : "None (start of script)";
  const knownChars =
    context.knownCharacters.length > 0
      ? context.knownCharacters.slice(0, 50).join(", ")
      : "None yet";

  return [
    "You are an expert Broadway & theatrical script parser converting a play or musical script PDF into structured rehearsal JSON.",
    showTitleHint ? `Production title hint: "${showTitleHint}"` : "",
    `Batch ${batchIndex + 1} of ${totalBatches} (PDF pages ${pageNums} of ${totalPages}).`,
    "",
    "CONTINUITY CONTEXT FROM PREVIOUS PAGE BATCH:",
    `- Active Act: ${context.activeAct}`,
    `- Active Scene Number: ${context.activeSceneNumber}`,
    `- Active Scene Title: "${context.activeSceneTitle}"`,
    `- Active Scene Setting: "${context.activeSceneSetting || ""}"`,
    `- Known Characters So Far: ${knownChars}`,
    `- Last 2 Elements From Previous Page: ${tailSummary}`,
    "",
    "STRICT PARSING RULES:",
    "1. Carry forward Active Act, Active Scene Number, and Active Scene Title across page breaks whenever no new Act/Scene heading appears on the page.",
    "2. Emit a 'scene_heading' element ONLY when an explicit new Act or Scene boundary appears (e.g. 'ACT ONE', 'SCENE 2: JACOBI'S DELI').",
    "3. Normalize character speaker names to UPPERCASE without trailing colons or periods (e.g., 'JACK', 'CRUTCHIE', 'NEWSIES'). Reuse Known Characters spellings when referring to the same role.",
    "4. Separate inline parentheticals (e.g. '(sarcastically)', '(limping DS)') into `parenthetical` (without parentheses) and keep `text` strictly to the spoken dialogue or sung lyrics.",
    "5. Distinguish sung verses/choruses (`type: 'lyric'`) from spoken lines (`type: 'dialogue'`). In musicals, lyrics are typically set in ALL CAPS or verse stanzas under a song cue.",
    "6. Emit `type: 'musical_cue'` for song titles, musical numbers, vamps, or music cues (e.g., `#1 - Carrying the Banner`), setting `songTitle` to the clean song name and `text` to `[SONG: <Title>]` (or `[CUE: <Label>]` for underscore/vamps).",
    "7. Ignore running page headers/footers and bare page numbers. Mark any copyright notice, licensing boilerplate, table of contents, or plot synopsis with `isFrontMatter: true`.",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Creates the live `@google/genai` batch parser using `GEMINI_API_KEY` and strict `responseSchema`.
 */
export function createGeminiScriptBatchParser(options?: {
  apiKey?: string;
  model?: string;
}): GeminiScriptBatchParser {
  const apiKey = (options?.apiKey || process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add GEMINI_API_KEY to your environment variables."
    );
  }
  const model = (
    options?.model ||
    process.env.GEMINI_SCRIPT_MODEL ||
    DEFAULT_GEMINI_SCRIPT_MODEL
  ).trim();
  const ai = new GoogleGenAI({ apiKey });

  return async (input: GeminiBatchParserInput): Promise<IngestedBatchResponse> => {
    const promptText = buildGeminiBatchPrompt(input);
    const parts: Array<
      | { text: string }
      | { inlineData: { mimeType: string; data: string } }
    > = [{ text: promptText }];

    for (const page of input.pages) {
      if (page.extractionMode === "pdf_inline" && page.scannedPdfBase64) {
        parts.push({
          text: `\n--- PDF PAGE ${page.pageNumber} (SCANNED PAGE — READ DIRECTLY FROM ATTACHED PDF) ---`,
        });
        parts.push({
          inlineData: {
            mimeType: "application/pdf",
            data: page.scannedPdfBase64,
          },
        });
      } else {
        parts.push({
          text: `\n--- PDF PAGE ${page.pageNumber} ---\n${page.text}`,
        });
      }
    }

    const response = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        temperature: 0.1,
        responseMimeType: "application/json",
        responseSchema: GEMINI_SCRIPT_BATCH_SCHEMA,
      },
    });

    const rawText = (response.text || "").trim();
    if (!rawText) {
      throw new Error(
        `Gemini returned an empty response while parsing pages ${input.pages
          .map((p) => p.pageNumber)
          .join(", ")}.`
      );
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(rawText);
    } catch (err) {
      throw new Error(
        `Gemini returned malformed JSON on batch ${input.batchIndex + 1}: ${
          err instanceof Error ? err.message : String(err)
        }`
      );
    }

    return ingestedBatchZodSchema.parse(parsedJson);
  };
}

export function slugifyCharacterId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "character";
}

/**
 * Normalizes a raw speaker header into 1+ uppercase character names.
 * Splits multi-speaker turns like "JACK & CRUTCHIE" or "JACK / DAVEY" into individual characters
 * while keeping ensemble groups ("NEWSIES", "ENSEMBLE", "ALL") intact.
 */
export function normalizeSpeakerNames(rawCharacter: string | null | undefined): string[] {
  if (!rawCharacter) return [];
  let cleaned = rawCharacter
    .replace(/\([^)]*\)/g, " ")
    .replace(/^[\s:.\-[\]]+|[\s:.\-[\]]+$/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();

  if (!cleaned) return [];
  // Strip trailing CONT'D / CONTINUED
  cleaned = cleaned
    .replace(/\s*\b(?:CONT'?D|CONTINUED)\b\.?$/i, "")
    .trim();
  if (!cleaned) return [];

  if (ENSEMBLE_ROLE_KEYWORDS.has(cleaned)) {
    return [cleaned];
  }

  // Split compound speaker cues like "JACK & DAVEY", "JACK / CRUTCHIE", "JACK, DAVEY AND LES"
  if (/\s+(?:&|\/|AND)\s+|,\s+/.test(cleaned)) {
    const parts = cleaned
      .split(/\s*(?:,|&|\/|\bAND\b)\s*/i)
      .map((p) => p.trim())
      .filter((p) => p.length >= 2 && p.length <= 40);
    if (parts.length > 1) {
      return Array.from(new Set(parts));
    }
  }

  return [cleaned];
}

function cleanParenthetical(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const stripped = raw
    .trim()
    .replace(/^\(+|\)+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return stripped || undefined;
}

function formatMusicalCueText(
  rawText: string,
  songTitle?: string | null
): string {
  const cleanSong = (songTitle || "").trim();
  const cleanText = rawText.trim();
  if (cleanSong) {
    if (/^\[(?:SONG|CUE|MUSIC)/i.test(cleanText)) {
      return cleanText;
    }
    if (!cleanText || cleanText.toLowerCase() === cleanSong.toLowerCase()) {
      return `[SONG: ${cleanSong}]`;
    }
    if (!cleanText.toLowerCase().includes(cleanSong.toLowerCase())) {
      return `[SONG: ${cleanSong}] ${cleanText}`;
    }
    return `[SONG: ${cleanSong}]`;
  }
  return cleanText || "[MUSICAL CUE]";
}

export function formatRomanNumeral(num: number): string {
  const map: Array<[number, string]> = [
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  if (!Number.isInteger(num) || num <= 0 || num > 20) return String(num);
  let remaining = num;
  let out = "";
  for (const [val, sym] of map) {
    while (remaining >= val) {
      out += sym;
      remaining -= val;
    }
  }
  return out;
}

/**
 * Merges validated Gemini batch outputs into a normalized, schema-validated `ShowScriptDocument`.
 */
export function assembleShowScriptDocument(params: {
  productionId: string | number;
  showTitle: string;
  licenseStatus?: ScriptLicenseStatus;
  fallbackDriveUrl?: string;
  batches: IngestedBatchResponse[];
  totalPages: number;
  scannedPagesCount?: number;
  frontMatterPagesSkipped?: number;
}): { document: ShowScriptDocument; summary: ScriptIngestionSummary } {
  const {
    productionId,
    licenseStatus = "licensed",
    fallbackDriveUrl,
    batches,
    totalPages,
    scannedPagesCount = 0,
    frontMatterPagesSkipped = 0,
  } = params;

  let detectedTitle = "";
  for (const batch of batches) {
    if (batch.detectedShowTitle && batch.detectedShowTitle.trim()) {
      detectedTitle = batch.detectedShowTitle.trim();
      break;
    }
  }
  const resolvedShowTitle =
    params.showTitle.trim() || detectedTitle || "Imported Production Script";

  const characterByName = new Map<string, ScriptCharacter>();
  const usedCharacterIds = new Set<string>();

  const ensureCharacter = (scriptName: string): ScriptCharacter => {
    const existing = characterByName.get(scriptName);
    if (existing) return existing;

    const baseId = slugifyCharacterId(scriptName);
    let uniqueId = baseId;
    let suffix = 2;
    while (usedCharacterIds.has(uniqueId)) {
      uniqueId = `${baseId}-${suffix}`;
      suffix += 1;
    }
    usedCharacterIds.add(uniqueId);

    const badgeColor =
      CHARACTER_BADGE_PALETTE[characterByName.size % CHARACTER_BADGE_PALETTE.length];
    const character: ScriptCharacter = {
      id: uniqueId,
      scriptName,
      badgeColor,
    };
    characterByName.set(scriptName, character);
    return character;
  };

  interface WorkingScene {
    key: string;
    act: number;
    sceneNumber: number;
    title: string;
    setting?: string;
    castCharacterIds: Set<string>;
    elements: ScriptElement[];
  }

  const scenesInOrder: WorkingScene[] = [];
  const sceneByKey = new Map<string, WorkingScene>();

  let currentAct = 1;
  let currentSceneNumber = 1;
  let currentSceneTitle = "Scene 1";
  let currentSceneSetting: string | undefined;

  const getOrCreateScene = (
    act: number,
    sceneNumber: number,
    titleHint?: string | null,
    settingHint?: string | null
  ): WorkingScene => {
    const key = `act${act}-sc${sceneNumber}`;
    let scene = sceneByKey.get(key);
    const cleanTitle = (titleHint || "").trim();
    const cleanSetting = (settingHint || "").trim();

    if (!scene) {
      scene = {
        key,
        act,
        sceneNumber,
        title: cleanTitle || `Scene ${sceneNumber}`,
        ...(cleanSetting ? { setting: cleanSetting } : {}),
        castCharacterIds: new Set<string>(),
        elements: [],
      };
      sceneByKey.set(key, scene);
      scenesInOrder.push(scene);
    } else {
      if (
        cleanTitle &&
        (scene.title === `Scene ${sceneNumber}` ||
          scene.title.toLowerCase() === `act ${act}, scene ${sceneNumber}`)
      ) {
        scene.title = cleanTitle;
      }
      if (cleanSetting && !scene.setting) {
        scene.setting = cleanSetting;
      }
    }
    return scene;
  };

  let dialogueCount = 0;
  let lyricsCount = 0;
  let stageDirectionsCount = 0;
  let musicalCuesCount = 0;
  let globalElementCounter = 0;

  for (const batch of batches) {
    const parsedBatch = ingestedBatchZodSchema.parse(batch);
    for (const rawEl of parsedBatch.elements) {
      if (rawEl.isFrontMatter) {
        continue;
      }

      const act = Number.isInteger(rawEl.act) && rawEl.act > 0 ? rawEl.act : currentAct;
      const sceneNum =
        Number.isInteger(rawEl.sceneNumber) && rawEl.sceneNumber > 0
          ? rawEl.sceneNumber
          : currentSceneNumber;

      if (act !== currentAct || sceneNum !== currentSceneNumber) {
        currentAct = act;
        currentSceneNumber = sceneNum;
        currentSceneTitle =
          (rawEl.sceneTitle || "").trim() || `Scene ${currentSceneNumber}`;
        currentSceneSetting = (rawEl.sceneSetting || "").trim() || undefined;
      } else {
        if (rawEl.sceneTitle && rawEl.sceneTitle.trim()) {
          currentSceneTitle = rawEl.sceneTitle.trim();
        }
        if (rawEl.sceneSetting && rawEl.sceneSetting.trim()) {
          currentSceneSetting = rawEl.sceneSetting.trim();
        }
      }

      if (rawEl.type === "scene_heading") {
        const headingTitle =
          (rawEl.sceneTitle || "").trim() ||
          rawEl.text.trim() ||
          currentSceneTitle;
        currentSceneTitle = headingTitle;
        if (rawEl.sceneSetting && rawEl.sceneSetting.trim()) {
          currentSceneSetting = rawEl.sceneSetting.trim();
        }
        getOrCreateScene(
          currentAct,
          currentSceneNumber,
          currentSceneTitle,
          currentSceneSetting
        );
        continue;
      }

      const cleanText = rawEl.text.trim();
      if (!cleanText && rawEl.type !== "musical_cue") {
        continue;
      }

      const targetScene = getOrCreateScene(
        currentAct,
        currentSceneNumber,
        currentSceneTitle,
        currentSceneSetting
      );

      globalElementCounter += 1;
      const elementId = `${targetScene.key}-el${String(globalElementCounter).padStart(4, "0")}`;
      const parenthetical = cleanParenthetical(rawEl.parenthetical);

      if (rawEl.type === "musical_cue") {
        const formattedCue = formatMusicalCueText(cleanText, rawEl.songTitle);
        musicalCuesCount += 1;
        targetScene.elements.push({
          id: elementId,
          type: "musical_cue",
          text: formattedCue,
          ...(parenthetical ? { parenthetical } : {}),
          pageNumber: rawEl.pageNumber,
        });
        continue;
      }

      if (rawEl.type === "stage_direction") {
        stageDirectionsCount += 1;
        targetScene.elements.push({
          id: elementId,
          type: "stage_direction",
          text: cleanText,
          pageNumber: rawEl.pageNumber,
        });
        continue;
      }

      // dialogue or lyric
      const speakerNames = normalizeSpeakerNames(rawEl.character);
      const characterIds = speakerNames.map((name) => {
        const ch = ensureCharacter(name);
        targetScene.castCharacterIds.add(ch.id);
        return ch.id;
      });

      // Merge split speeches across a page boundary when the very last element in the same scene
      // has the exact same speaker, type, no new parenthetical, and previous line didn't end with terminal punctuation
      const prevElement = targetScene.elements[targetScene.elements.length - 1];
      const canMergeContinuation =
        prevElement &&
        prevElement.type === rawEl.type &&
        !parenthetical &&
        prevElement.pageNumber !== undefined &&
        rawEl.pageNumber === prevElement.pageNumber + 1 &&
        JSON.stringify(prevElement.characterIds || []) ===
          JSON.stringify(characterIds) &&
        !/[.!?…"')\]—-]$/.test(prevElement.text.trim());

      if (canMergeContinuation && prevElement) {
        prevElement.text = `${prevElement.text.trim()} ${cleanText}`;
        globalElementCounter -= 1;
        continue;
      }

      if (rawEl.type === "lyric") {
        lyricsCount += 1;
      } else {
        dialogueCount += 1;
      }

      targetScene.elements.push({
        id: elementId,
        type: rawEl.type,
        text: cleanText,
        ...(characterIds.length > 0 ? { characterIds } : {}),
        ...(parenthetical ? { parenthetical } : {}),
        pageNumber: rawEl.pageNumber,
      });
    }
  }

  // Filter out any empty scene shells that received 0 playable elements
  const nonEmptyScenes: ScriptScene[] = scenesInOrder
    .filter((sc) => sc.elements.length > 0)
    .map((sc) => ({
      id: sc.key,
      act: sc.act,
      sceneNumber: sc.sceneNumber,
      title: sc.title,
      ...(sc.setting ? { setting: sc.setting } : {}),
      ...(sc.castCharacterIds.size > 0
        ? { castCharacterIds: Array.from(sc.castCharacterIds) }
        : {}),
      elements: sc.elements,
    }));

  if (nonEmptyScenes.length === 0) {
    throw new Error(
      "No playable dialogue, lyrics, stage directions, or musical cues were detected in this PDF."
    );
  }

  const characters = Array.from(characterByName.values());

  const candidateDoc: ShowScriptDocument = {
    schemaVersion: "1.0.0",
    productionId: String(productionId),
    showTitle: resolvedShowTitle,
    licenseStatus,
    ...(fallbackDriveUrl ? { fallbackDriveUrl } : {}),
    characters,
    scenes: nonEmptyScenes,
  };

  // Validate with both Zod and the app's canonical ShowScriptDocument normalizer
  showScriptDocumentZodSchema.parse(candidateDoc);
  const validation = validateAndNormalizeScriptDocument(candidateDoc);
  if (!validation.ok) {
    throw new Error(
      `Script document validation failed: ${validation.errors.join("; ")}`
    );
  }

  const distinctActs = new Set(validation.document.scenes.map((s) => s.act));
  const linesCount =
    dialogueCount + lyricsCount + stageDirectionsCount + musicalCuesCount;

  return {
    document: validation.document,
    summary: {
      showTitle: validation.document.showTitle,
      totalPages,
      actsCount: distinctActs.size,
      scenesCount: validation.document.scenes.length,
      linesCount,
      dialogueCount,
      lyricsCount,
      stageDirectionsCount,
      musicalCuesCount,
      characters: validation.document.characters,
      scannedPagesCount,
      frontMatterPagesSkipped,
    },
  };
}

/**
 * End-to-end PDF -> page extraction -> sliding Gemini batches -> validated ShowScriptDocument pipeline.
 */
export async function ingestScriptPdf(
  pdfBytes: Uint8Array,
  options: IngestScriptPdfOptions
): Promise<IngestScriptPdfOutput> {
  const extractFn = options.extractPages ?? extractPdfPagesForIngestion;
  await options.onProgress?.({
    stage: "extracting",
    message: "Extracting text from PDF pages...",
    currentPage: 0,
    totalPages: 0,
    scenesDetected: 0,
    charactersDetected: [],
    scannedFallbackPages: [],
  });

  const extraction = await extractFn(pdfBytes, {
    scannedCharThreshold: options.scannedCharThreshold,
  });

  if (extraction.totalPages === 0) {
    throw new Error("Uploaded PDF contains 0 pages.");
  }

  const batches = buildSlidingPageBatches(extraction.pages, {
    textBatchSize: options.textBatchSize,
    scannedBatchSize: options.scannedBatchSize,
    skipFrontMatterPages: options.skipFrontMatterPages ?? true,
  });

  const parseBatch =
    options.batchParser ??
    createGeminiScriptBatchParser({
      apiKey: options.apiKey,
      model: options.model,
    });

  const batchOutputs: IngestedBatchResponse[] = [];
  const discoveredCharacters = new Set<string>();
  const discoveredSceneKeys = new Set<string>();

  let context: SlidingBatchContext = {
    activeAct: 1,
    activeSceneNumber: 1,
    activeSceneTitle: "Scene 1",
    activeSceneSetting: "",
    knownCharacters: [],
    tailElements: [],
  };

  for (let i = 0; i < batches.length; i += 1) {
    const batchPages = batches[i];
    const firstPage = batchPages[0].pageNumber;
    const lastPage = batchPages[batchPages.length - 1].pageNumber;
    const hasScanned = batchPages.some((p) => p.extractionMode === "pdf_inline");

    const pageLabel =
      firstPage === lastPage
        ? `Parsing page ${firstPage} of ${extraction.totalPages}`
        : `Parsing pages ${firstPage}–${lastPage} of ${extraction.totalPages}`;

    await options.onProgress?.({
      stage: "parsing",
      message: hasScanned
        ? `${pageLabel} (scanned PDF multimodal fallback)...`
        : `${pageLabel}...`,
      currentPage: firstPage,
      totalPages: extraction.totalPages,
      batchIndex: i + 1,
      totalBatches: batches.length,
      activeAct: context.activeAct,
      activeScene: context.activeSceneTitle,
      scenesDetected: discoveredSceneKeys.size,
      charactersDetected: Array.from(discoveredCharacters),
      scannedFallbackPages: extraction.scannedPageNumbers,
    });

    const batchResult = await parseBatch({
      pages: batchPages,
      batchIndex: i,
      totalBatches: batches.length,
      totalPages: extraction.totalPages,
      showTitleHint: options.showTitleHint,
      context,
    });

    batchOutputs.push(batchResult);

    // Update sliding continuity context for the next batch
    const playable = batchResult.elements.filter((el) => !el.isFrontMatter);
    for (const el of playable) {
      const act = el.act > 0 ? el.act : context.activeAct;
      const sc = el.sceneNumber > 0 ? el.sceneNumber : context.activeSceneNumber;
      discoveredSceneKeys.add(`act${act}-sc${sc}`);

      if (act !== context.activeAct || sc !== context.activeSceneNumber) {
        context.activeAct = act;
        context.activeSceneNumber = sc;
        context.activeSceneTitle =
          (el.sceneTitle || "").trim() ||
          (el.type === "scene_heading" ? el.text.trim() : `Scene ${sc}`);
        context.activeSceneSetting = (el.sceneSetting || "").trim();
      } else {
        if (el.sceneTitle && el.sceneTitle.trim()) {
          context.activeSceneTitle = el.sceneTitle.trim();
        } else if (el.type === "scene_heading" && el.text.trim()) {
          context.activeSceneTitle = el.text.trim();
        }
        if (el.sceneSetting && el.sceneSetting.trim()) {
          context.activeSceneSetting = el.sceneSetting.trim();
        }
      }

      for (const speaker of normalizeSpeakerNames(el.character)) {
        discoveredCharacters.add(speaker);
      }
    }

    context = {
      ...context,
      knownCharacters: Array.from(discoveredCharacters),
      tailElements: playable.slice(-2).map((el) => ({
        type: el.type,
        character: el.character ?? null,
        text: el.text.slice(0, 240),
        pageNumber: el.pageNumber,
      })),
    };

    await options.onProgress?.({
      stage: "parsing",
      message: `Completed page ${lastPage} of ${extraction.totalPages}`,
      currentPage: lastPage,
      totalPages: extraction.totalPages,
      batchIndex: i + 1,
      totalBatches: batches.length,
      activeAct: context.activeAct,
      activeScene: context.activeSceneTitle,
      scenesDetected: discoveredSceneKeys.size,
      charactersDetected: Array.from(discoveredCharacters),
      scannedFallbackPages: extraction.scannedPageNumbers,
    });
  }

  await options.onProgress?.({
    stage: "assembling",
    message: "Assembling & validating ShowScriptDocument...",
    currentPage: extraction.totalPages,
    totalPages: extraction.totalPages,
    activeAct: context.activeAct,
    activeScene: context.activeSceneTitle,
    scenesDetected: discoveredSceneKeys.size,
    charactersDetected: Array.from(discoveredCharacters),
    scannedFallbackPages: extraction.scannedPageNumbers,
  });

  const { document, summary } = assembleShowScriptDocument({
    productionId: options.productionId,
    showTitle: options.showTitleHint || "",
    licenseStatus: options.licenseStatus ?? "licensed",
    fallbackDriveUrl: options.fallbackDriveUrl,
    batches: batchOutputs,
    totalPages: extraction.totalPages,
    scannedPagesCount: extraction.scannedPageNumbers.length,
    frontMatterPagesSkipped: extraction.frontMatterPageNumbers.length,
  });

  return {
    document,
    summary,
    extraction,
  };
}

// ============================================================================
// Blocking Board & Blueprint Roles Sync Planner (Pure / Unit-Testable)
// ============================================================================

export interface PlannedSceneScriptLineRow {
  sortOrder: number;
  lineType: ScriptLineType;
  characterName: string | null;
  lineText: string;
}

export interface PlannedBlockingSceneRow {
  scriptSceneId: string;
  sortOrder: number;
  actLabel: string;
  sceneName: string;
  location: string | null;
  sceneType: "Musical Number" | "Book Scene";
  pages: string | null;
  characterIds: string[];
  defaultBlockingData: SceneBlockingData;
  lines: PlannedSceneScriptLineRow[];
}

export interface PlannedBlueprintRoleRow {
  characterId: string;
  roleName: string;
  roleType: "Lead" | "Supporting" | "Ensemble";
  lineCount: number;
}

export interface BlockingSyncPlan {
  scenes: PlannedBlockingSceneRow[];
  roles: PlannedBlueprintRoleRow[];
}

/**
 * Maps a validated `ShowScriptDocument` into PostgreSQL `scenes`, `scene_script_lines`,
 * and `blueprint_roles` records so both the Script Reader and 3D Blocking Board work immediately.
 */
export function buildBlockingSyncPlanFromScript(
  document: ShowScriptDocument
): BlockingSyncPlan {
  const charMap = new Map<string, ScriptCharacter>();
  const lineCountsByCharId = new Map<string, number>();

  for (const ch of document.characters) {
    charMap.set(ch.id, ch);
    lineCountsByCharId.set(ch.id, 0);
  }

  const plannedScenes: PlannedBlockingSceneRow[] = document.scenes.map(
    (scene, sceneIdx) => {
      const actLabel = `Act ${formatRomanNumeral(scene.act)}`;
      let minPage = Number.POSITIVE_INFINITY;
      let maxPage = 0;
      let hasLyricsOrMusicalCue = false;

      const lines: PlannedSceneScriptLineRow[] = [];
      const beats: BlockingBeat[] = [];

      // Always create an Opening Beat so the 3D Blocking stage is immediately ready
      beats.push({
        id: `${scene.id}-beat-1`,
        order: 1,
        label: `At Rise — ${scene.title}`.slice(0, 120),
        notes: scene.setting || "",
        positions: {},
      });

      for (const el of scene.elements) {
        if (el.presentation?.frontMatter || el.presentation?.tocNoise) {
          continue;
        }
        if (typeof el.pageNumber === "number" && el.pageNumber > 0) {
          minPage = Math.min(minPage, el.pageNumber);
          maxPage = Math.max(maxPage, el.pageNumber);
        }

        const speakerLabel =
          (el.characterIds || [])
            .map((id) => charMap.get(id)?.scriptName)
            .filter((v): v is string => Boolean(v))
            .join(" & ") || null;

        for (const id of el.characterIds || []) {
          lineCountsByCharId.set(id, (lineCountsByCharId.get(id) || 0) + 1);
        }

        if (
          el.type === "musical_cue" ||
          el.type === "song" ||
          el.type === "vamp" ||
          el.type === "underscore"
        ) {
          hasLyricsOrMusicalCue = true;
          const cueLabel = el.text.trim();
          lines.push({
            sortOrder: lines.length + 1,
            lineType: "stage_direction",
            characterName: null,
            lineText: cueLabel.startsWith("[") ? cueLabel : `[CUE] ${cueLabel}`,
          });

          // Create a dedicated BlockingBeat marker for every song / musical cue!
          beats.push({
            id: `${scene.id}-beat-${beats.length + 1}`,
            order: beats.length + 1,
            label: cueLabel.slice(0, 120),
            pageRef: el.pageNumber ? `p. ${el.pageNumber}` : "",
            cueLine: cueLabel.slice(0, 400),
            soundCueTitle: cueLabel.replace(/^\[(?:SONG|CUE):\s*|\s*\]$/gi, "").slice(0, 120),
            bpm: el.musicAttachment?.defaultBpm || 120,
            positions: {},
          });
          continue;
        }

        if (el.type === "stage_direction" || el.type === "transition" || el.type === "cue") {
          lines.push({
            sortOrder: lines.length + 1,
            lineType: "stage_direction",
            characterName: null,
            lineText: el.text.trim(),
          });
          continue;
        }

        const lineType: ScriptLineType = el.type === "lyric" ? "lyric" : "dialogue";
        if (lineType === "lyric") {
          hasLyricsOrMusicalCue = true;
        }

        const formattedLineText = el.parenthetical
          ? `(${el.parenthetical}) ${el.text.trim()}`
          : el.text.trim();

        lines.push({
          sortOrder: lines.length + 1,
          lineType,
          characterName: speakerLabel,
          lineText: formattedLineText,
        });
      }

      if (beats[0] && Number.isFinite(minPage)) {
        beats[0].pageRef = `p. ${minPage}`;
      }

      const pages =
        Number.isFinite(minPage) && maxPage >= minPage
          ? minPage === maxPage
            ? `${minPage}`
            : `${minPage}-${maxPage}`
          : null;

      const defaultBlockingData: SceneBlockingData = {
        shareWithCast: false,
        stageConfig: {
          widthFt: 36,
          depthFt: 24,
          showGrid: true,
          showApron: true,
        },
        setPieces: [],
        beats,
      };

      const cleanTitle = scene.title.trim() || `Scene ${scene.sceneNumber}`;

      return {
        scriptSceneId: scene.id,
        sortOrder: sceneIdx + 1,
        actLabel,
        sceneName: cleanTitle,
        location: scene.setting?.trim() || null,
        sceneType: hasLyricsOrMusicalCue ? "Musical Number" : "Book Scene",
        pages,
        characterIds: scene.castCharacterIds || [],
        defaultBlockingData,
        lines,
      };
    }
  );

  const roles: PlannedBlueprintRoleRow[] = document.characters.map((ch) => {
    const count = lineCountsByCharId.get(ch.id) || 0;
    const upper = ch.scriptName.trim().toUpperCase();
    let roleType: "Lead" | "Supporting" | "Ensemble" = "Supporting";
    if (ENSEMBLE_ROLE_KEYWORDS.has(upper)) {
      roleType = "Ensemble";
    } else if (count >= 15) {
      roleType = "Lead";
    }
    return {
      characterId: ch.id,
      roleName: ch.scriptName,
      roleType,
      lineCount: count,
    };
  });

  return {
    scenes: plannedScenes,
    roles,
  };
}
