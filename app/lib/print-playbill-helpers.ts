// Pure, framework-free Print-Ready Playbill layout, pagination, and saddle-stitch
// booklet imposition helpers (Milestone F2). Builds directly on Milestone F1's
// AssembledDigitalPlaybill with strict TypeScript types (no `any`).

import {
  buildPlaybillPublicPath,
  sanitizePlaybillText,
  sanitizePlaybillUrl,
  type AssembledDigitalPlaybill,
} from "./digital-playbill-helpers.ts";

export type PrintPlaybillFormat = "standard" | "saddle-stitch-booklet";
export type PrintPaperSize = "half-letter" | "letter";
export type PrintMarginPreset = "tight" | "standard" | "wide";

export type PrintSectionKind =
  | "cover"
  | "directors-note"
  | "cast"
  | "program"
  | "bios"
  | "crew"
  | "acknowledgments"
  | "blank"
  | "back-cover";

export interface PrintDimensions {
  widthPt: number;
  heightPt: number;
  widthIn: number;
  heightIn: number;
}

export const PRINT_PAGE_DIMENSIONS: Readonly<
  Record<PrintPaperSize | "letter-landscape", PrintDimensions>
> = {
  "half-letter": { widthPt: 396, heightPt: 612, widthIn: 5.5, heightIn: 8.5 },
  letter: { widthPt: 612, heightPt: 792, widthIn: 8.5, heightIn: 11 },
  "letter-landscape": { widthPt: 792, heightPt: 612, widthIn: 11, heightIn: 8.5 },
};

export interface PrintMarginMetrics {
  preset: PrintMarginPreset;
  label: string;
  topPt: number;
  bottomPt: number;
  outerPt: number;
  innerGutterPt: number;
  cssInches: string;
}

export const PRINT_MARGIN_PRESETS: Readonly<
  Record<PrintMarginPreset, PrintMarginMetrics>
> = {
  tight: {
    preset: "tight",
    label: 'Tight (0.35")',
    topPt: 26,
    bottomPt: 28,
    outerPt: 25,
    innerGutterPt: 30,
    cssInches: "0.35in",
  },
  standard: {
    preset: "standard",
    label: 'Standard (0.50")',
    topPt: 36,
    bottomPt: 38,
    outerPt: 36,
    innerGutterPt: 42,
    cssInches: "0.5in",
  },
  wide: {
    preset: "wide",
    label: 'Wide (0.70")',
    topPt: 50,
    bottomPt: 50,
    outerPt: 50,
    innerGutterPt: 54,
    cssInches: "0.7in",
  },
};

export interface PrintPlaybillOptions {
  format: PrintPlaybillFormat;
  paperSize: PrintPaperSize;
  includeHeadshots: boolean;
  inkSavingBw: boolean;
  includeQrCode: boolean;
  publicPlaybillUrl: string | null;
  marginPreset: PrintMarginPreset;
  showCropMarks: boolean;
}

export const DEFAULT_PRINT_PLAYBILL_OPTIONS: Readonly<PrintPlaybillOptions> = {
  format: "saddle-stitch-booklet",
  paperSize: "half-letter",
  includeHeadshots: true,
  inkSavingBw: false,
  includeQrCode: true,
  publicPlaybillUrl: null,
  marginPreset: "standard",
  showCropMarks: false,
};

export interface CoverBlock {
  kind: "cover";
  organizationName: string;
  title: string;
  subtitle: string | null;
  dateRangeLabel: string | null;
  venueName: string | null;
  venueAddress: string | null;
  runtimeNote: string | null;
  intermissionNote: string | null;
  showImageUrl: string | null;
  accentColor: string;
  performances: Array<{
    label: string;
    performanceDate: string | null;
  }>;
}

export interface SectionHeadingBlock {
  kind: "section-heading";
  title: string;
  continued: boolean;
}

export interface SubheadingBlock {
  kind: "subheading";
  title: string;
}

export interface ParagraphBlock {
  kind: "paragraph";
  text: string;
  italic: boolean;
}

export interface SignatureBlock {
  kind: "signature";
  text: string;
}

export interface CastRoleRowBlock {
  kind: "cast-role";
  roleName: string;
  isDoubleCast: boolean;
  performers: Array<{
    actorName: string;
    castTrack: string | null;
  }>;
}

export interface ProgramEntryBlock {
  kind: "program-entry";
  title: string;
  isMusicalNumber: boolean;
  location: string | null;
}

export interface BioCardBlock {
  kind: "bio-card";
  personKey: string;
  actorName: string;
  initials: string;
  roles: string[];
  castTracks: string[];
  headshotUrl: string | null;
  bioText: string;
  isFallbackBio: boolean;
  congratsAd: string | null;
  estimatedHeightPt: number;
}

export interface CrewMemberRowBlock {
  kind: "crew-member";
  name: string;
  roleName: string;
}

export interface SponsorListBlock {
  kind: "sponsor-list";
  sponsors: string[];
}

export interface BackCoverBlock {
  kind: "back-cover";
  organizationName: string;
  showTitle: string;
  includeQrCode: boolean;
  qrUrl: string | null;
  qrCaption: string;
  footerNote: string;
}

export type PrintPlaybillBlock =
  | CoverBlock
  | SectionHeadingBlock
  | SubheadingBlock
  | ParagraphBlock
  | SignatureBlock
  | CastRoleRowBlock
  | ProgramEntryBlock
  | BioCardBlock
  | CrewMemberRowBlock
  | SponsorListBlock
  | BackCoverBlock;

export interface PrintPlaybillPage {
  pageNumber: number;
  section: PrintSectionKind;
  title: string;
  isBlank: boolean;
  showPageNumber: boolean;
  blocks: PrintPlaybillBlock[];
}

export interface SaddleStitchSheet {
  sheetIndex: number;
  front: [number | null, number | null];
  back: [number | null, number | null];
}

export interface SaddleStitchImposition {
  actualPageCount: number;
  paddedPageCount: number;
  blankPagesAdded: number;
  sheetCount: number;
  sheets: SaddleStitchSheet[];
}

export interface PrintPlaybillLayout {
  options: PrintPlaybillOptions;
  pageSize: PrintDimensions;
  sheetSize: PrintDimensions;
  margins: PrintMarginMetrics;
  contentPageCount: number;
  totalPageCount: number;
  blankPagesAdded: number;
  sheetCount: number;
  pages: PrintPlaybillPage[];
  imposition: SaddleStitchImposition | null;
  qrUrl: string | null;
  printingInstructions: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Normalizes untrusted/partial print options into a strict PrintPlaybillOptions object.
 */
export function normalizePrintPlaybillOptions(
  raw?: Partial<PrintPlaybillOptions> | Record<string, unknown> | null
): PrintPlaybillOptions {
  if (!isRecord(raw)) {
    return { ...DEFAULT_PRINT_PLAYBILL_OPTIONS };
  }

  const format: PrintPlaybillFormat =
    raw.format === "standard" || raw.format === "saddle-stitch-booklet"
      ? raw.format
      : DEFAULT_PRINT_PLAYBILL_OPTIONS.format;

  const paperSize: PrintPaperSize =
    format === "saddle-stitch-booklet"
      ? "half-letter"
      : raw.paperSize === "letter" || raw.paperSize === "half-letter"
        ? raw.paperSize
        : DEFAULT_PRINT_PLAYBILL_OPTIONS.paperSize;

  const marginPreset: PrintMarginPreset =
    raw.marginPreset === "tight" ||
    raw.marginPreset === "standard" ||
    raw.marginPreset === "wide"
      ? raw.marginPreset
      : DEFAULT_PRINT_PLAYBILL_OPTIONS.marginPreset;

  const includeHeadshots =
    typeof raw.includeHeadshots === "boolean"
      ? raw.includeHeadshots
      : DEFAULT_PRINT_PLAYBILL_OPTIONS.includeHeadshots;

  const inkSavingBw =
    typeof raw.inkSavingBw === "boolean"
      ? raw.inkSavingBw
      : DEFAULT_PRINT_PLAYBILL_OPTIONS.inkSavingBw;

  const includeQrCode =
    typeof raw.includeQrCode === "boolean"
      ? raw.includeQrCode
      : DEFAULT_PRINT_PLAYBILL_OPTIONS.includeQrCode;

  const showCropMarks =
    typeof raw.showCropMarks === "boolean"
      ? raw.showCropMarks
      : DEFAULT_PRINT_PLAYBILL_OPTIONS.showCropMarks;

  const publicPlaybillUrl =
    typeof raw.publicPlaybillUrl === "string"
      ? sanitizePlaybillUrl(raw.publicPlaybillUrl)
      : null;

  return {
    format,
    paperSize,
    includeHeadshots,
    inkSavingBw,
    includeQrCode,
    publicPlaybillUrl,
    marginPreset,
    showCropMarks,
  };
}

/**
 * Parses URL search parameters into strict PrintPlaybillOptions.
 */
export function parsePrintPlaybillOptionsFromSearchParams(
  searchParams: URLSearchParams,
  fallbackPublicUrl?: string | null
): PrintPlaybillOptions {
  const parseBool = (key: string, fallback: boolean): boolean => {
    const val = searchParams.get(key);
    if (val === null) return fallback;
    const normalized = val.trim().toLowerCase();
    if (normalized === "true" || normalized === "1" || normalized === "yes") return true;
    if (normalized === "false" || normalized === "0" || normalized === "no") return false;
    return fallback;
  };

  return normalizePrintPlaybillOptions({
    format: searchParams.get("format") ?? undefined,
    paperSize: searchParams.get("paperSize") ?? undefined,
    marginPreset: searchParams.get("marginPreset") ?? undefined,
    includeHeadshots: parseBool(
      "includeHeadshots",
      DEFAULT_PRINT_PLAYBILL_OPTIONS.includeHeadshots
    ),
    inkSavingBw: parseBool("inkSavingBw", DEFAULT_PRINT_PLAYBILL_OPTIONS.inkSavingBw),
    includeQrCode: parseBool(
      "includeQrCode",
      DEFAULT_PRINT_PLAYBILL_OPTIONS.includeQrCode
    ),
    showCropMarks: parseBool(
      "showCropMarks",
      DEFAULT_PRINT_PLAYBILL_OPTIONS.showCropMarks
    ),
    publicPlaybillUrl: searchParams.get("publicPlaybillUrl") ?? fallbackPublicUrl ?? null,
  });
}

/**
 * Builds the director export API URL for a given tenant, production, and print options.
 */
export function buildPrintPlaybillExportUrl(
  tenant: string,
  productionId: number,
  options: PrintPlaybillOptions,
  disposition: "attachment" | "inline" = "attachment"
): string {
  const params = new URLSearchParams({
    tenant: tenant.trim().toLowerCase(),
    productionId: String(productionId),
    format: options.format,
    paperSize: options.paperSize,
    marginPreset: options.marginPreset,
    includeHeadshots: String(options.includeHeadshots),
    inkSavingBw: String(options.inkSavingBw),
    includeQrCode: String(options.includeQrCode),
    showCropMarks: String(options.showCropMarks),
    disposition,
  });
  return `/api/playbill/export?${params.toString()}`;
}

/**
 * Pads any positive page count up to the nearest multiple of 4 (minimum 4)
 * required for physical saddle-stitch booklet folding.
 */
export function padPageCountToMultipleOf4(pageCount: number): number {
  const safeCount =
    Number.isFinite(pageCount) && pageCount > 0 ? Math.ceil(pageCount) : 1;
  return Math.ceil(safeCount / 4) * 4;
}

/**
 * Computes exact 2-up front/back sheet imposition pairs for saddle-stitch
 * booklet printing (double-sided, flip on short edge).
 *
 * For N padded pages (multiple of 4), sheet s (0-indexed) has:
 *   front: [N - 2s, 2s + 1]
 *   back:  [2s + 2, N - 2s - 1]
 *
 * Any page index exceeding actualPageCount is emitted as `null` (blank panel).
 */
export function computeSaddleStitchImposition(
  actualPageCount: number
): SaddleStitchImposition {
  const safeActual =
    Number.isFinite(actualPageCount) && actualPageCount > 0
      ? Math.floor(actualPageCount)
      : 1;
  const paddedPageCount = padPageCountToMultipleOf4(safeActual);
  const blankPagesAdded = paddedPageCount - safeActual;
  const sheetCount = paddedPageCount / 4;

  const toSlot = (pageNum: number): number | null =>
    pageNum <= safeActual ? pageNum : null;

  const sheets: SaddleStitchSheet[] = [];
  for (let s = 0; s < sheetCount; s += 1) {
    const frontLeft = paddedPageCount - 2 * s;
    const frontRight = 2 * s + 1;
    const backLeft = 2 * s + 2;
    const backRight = paddedPageCount - 2 * s - 1;

    sheets.push({
      sheetIndex: s + 1,
      front: [toSlot(frontLeft), toSlot(frontRight)],
      back: [toSlot(backLeft), toSlot(backRight)],
    });
  }

  return {
    actualPageCount: safeActual,
    paddedPageCount,
    blankPagesAdded,
    sheetCount,
    sheets,
  };
}

/**
 * Estimates wrapped line count for proportional print typography without
 * depending on a PDF font engine, keeping layout calculations pure & deterministic.
 */
export function estimateWrappedLineCount(
  text: string,
  contentWidthPt: number,
  fontSizePt: number
): number {
  const clean = text.trim();
  if (!clean) return 0;

  // Conservative average glyph width (~0.52 * fontSize for Times/Helvetica)
  const avgCharWidthPt = Math.max(3.5, fontSizePt * 0.52);
  const maxCharsPerLine = Math.max(12, Math.floor(contentWidthPt / avgCharWidthPt));

  const paragraphs = clean.split(/\r?\n/);
  let totalLines = 0;

  for (const para of paragraphs) {
    const words = para.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      totalLines += 1;
      continue;
    }

    let linesInPara = 1;
    let currentLen = 0;
    for (const word of words) {
      if (currentLen === 0) {
        currentLen = word.length;
      } else if (currentLen + 1 + word.length <= maxCharsPerLine) {
        currentLen += 1 + word.length;
      } else {
        linesInPara += 1;
        currentLen = word.length;
      }
    }
    totalLines += linesInPara;
  }

  return totalLines;
}

const SECTION_HEADER_HEIGHT_PT = 30;
const SUBHEADING_HEIGHT_PT = 22;
const PARAGRAPH_LINE_HEIGHT_PT = 13.5;
const PARAGRAPH_GAP_PT = 8;
const CAST_ROLE_BASE_HEIGHT_PT = 16;
const CAST_EXTRA_PERFORMER_HEIGHT_PT = 13;
const PROGRAM_ENTRY_HEIGHT_PT = 16;
const CREW_ROW_HEIGHT_PT = 15.5;
const BIO_HEADER_HEIGHT_PT = 18;
const BIO_LINE_HEIGHT_PT = 12;
const BIO_GAP_PT = 10;
const BIO_HEADSHOT_MIN_HEIGHT_PT = 54;
const BIO_HEADSHOT_WIDTH_PT = 48;

interface PageBuilderState {
  section: PrintSectionKind;
  title: string;
  blocks: PrintPlaybillBlock[];
  remainingPt: number;
  hasBodyContent: boolean;
}

function createSectionPage(
  section: PrintSectionKind,
  title: string,
  continued: boolean,
  usableHeightPt: number
): PageBuilderState {
  const displayTitle = continued ? `${title} (Cont.)` : title;
  return {
    section,
    title: displayTitle,
    blocks: [
      {
        kind: "section-heading",
        title: displayTitle,
        continued,
      },
    ],
    remainingPt: Math.max(40, usableHeightPt - SECTION_HEADER_HEIGHT_PT),
    hasBodyContent: false,
  };
}

/**
 * Paginates an F1 AssembledDigitalPlaybill into print-ready pages and (when
 * format === "saddle-stitch-booklet") computes exact 2-up booklet imposition sheets.
 */
export function buildPrintPlaybillLayout(
  playbill: AssembledDigitalPlaybill,
  optionsInput?: Partial<PrintPlaybillOptions> | null
): PrintPlaybillLayout {
  const options = normalizePrintPlaybillOptions(optionsInput);
  const pageSize = PRINT_PAGE_DIMENSIONS[options.paperSize];
  const sheetSize =
    options.format === "saddle-stitch-booklet"
      ? PRINT_PAGE_DIMENSIONS["letter-landscape"]
      : pageSize;
  const margins = PRINT_MARGIN_PRESETS[options.marginPreset];

  const horizontalMarginTotal = margins.outerPt + margins.innerGutterPt;
  const contentWidthPt = Math.max(180, pageSize.widthPt - horizontalMarginTotal);
  const usableHeightPt = Math.max(
    240,
    pageSize.heightPt - margins.topPt - margins.bottomPt - 16 // reserve footer line
  );

  const resolvedQrUrl = options.includeQrCode
    ? options.publicPlaybillUrl ?? buildPlaybillPublicPath(playbill.cover.productionId)
    : null;

  const contentPages: PrintPlaybillPage[] = [];

  const pushCompletedPage = (state: PageBuilderState) => {
    if (!state.hasBodyContent) return;
    contentPages.push({
      pageNumber: contentPages.length + 1,
      section: state.section,
      title: state.title,
      isBlank: false,
      showPageNumber: true,
      blocks: state.blocks,
    });
  };

  // =========================================================================
  // 1. FRONT COVER (Always Page 1)
  // =========================================================================
  const coverBlock: CoverBlock = {
    kind: "cover",
    organizationName: playbill.cover.organizationName,
    title: playbill.cover.title,
    subtitle: playbill.cover.subtitle,
    dateRangeLabel: playbill.cover.dateRangeLabel,
    venueName: playbill.cover.venueName,
    venueAddress: playbill.cover.venueAddress,
    runtimeNote: playbill.cover.runtimeNote,
    intermissionNote: playbill.cover.intermissionNote,
    showImageUrl: options.inkSavingBw ? null : playbill.cover.showImageUrl,
    accentColor: options.inkSavingBw ? "#111111" : playbill.cover.accentColor,
    performances: playbill.cover.performances.slice(0, 6).map((p) => ({
      label: p.label,
      performanceDate: p.performanceDate,
    })),
  };

  contentPages.push({
    pageNumber: 1,
    section: "cover",
    title: playbill.cover.title,
    isBlank: false,
    showPageNumber: false,
    blocks: [coverBlock],
  });

  // =========================================================================
  // 2. DIRECTOR'S NOTE
  // =========================================================================
  if (playbill.directorsNote.visible && playbill.directorsNote.body) {
    const sectionTitle = "Director's Note";
    let page = createSectionPage("directors-note", sectionTitle, false, usableHeightPt);

    const paragraphs = playbill.directorsNote.body
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    for (const para of paragraphs) {
      const lines = estimateWrappedLineCount(para, contentWidthPt, 10);
      const blockHeight = lines * PARAGRAPH_LINE_HEIGHT_PT + PARAGRAPH_GAP_PT;

      if (page.hasBodyContent && blockHeight > page.remainingPt) {
        pushCompletedPage(page);
        page = createSectionPage("directors-note", sectionTitle, true, usableHeightPt);
      }

      page.blocks.push({ kind: "paragraph", text: para, italic: false });
      page.remainingPt = Math.max(0, page.remainingPt - blockHeight);
      page.hasBodyContent = true;
    }

    if (playbill.directorsNote.author) {
      const sigHeight = 24;
      if (page.hasBodyContent && sigHeight > page.remainingPt) {
        pushCompletedPage(page);
        page = createSectionPage("directors-note", sectionTitle, true, usableHeightPt);
      }
      page.blocks.push({
        kind: "signature",
        text: `— ${playbill.directorsNote.author}`,
      });
      page.remainingPt = Math.max(0, page.remainingPt - sigHeight);
      page.hasBodyContent = true;
    }

    pushCompletedPage(page);
  }

  // =========================================================================
  // 3. CAST LIST (respects grouping modes & double-casting, never orphans headings)
  // =========================================================================
  if (playbill.castSection.visible && playbill.castSection.groups.length > 0) {
    const sectionTitle = "Cast of Characters";
    let page = createSectionPage("cast", sectionTitle, false, usableHeightPt);

    const estimateRoleHeight = (performerCount: number): number =>
      CAST_ROLE_BASE_HEIGHT_PT +
      Math.max(0, performerCount - 1) * CAST_EXTRA_PERFORMER_HEIGHT_PT;

    for (const group of playbill.castSection.groups) {
      if (group.roles.length === 0) continue;

      const showGroupSubheading = playbill.castSection.groups.length > 1 || group.tier !== "all";
      const firstRoleHeight = estimateRoleHeight(group.roles[0].performers.length);
      const headingAndFirstHeight =
        (showGroupSubheading ? SUBHEADING_HEIGHT_PT : 0) + firstRoleHeight;

      // Never orphan a group heading at the bottom of a page
      if (page.hasBodyContent && headingAndFirstHeight > page.remainingPt) {
        pushCompletedPage(page);
        page = createSectionPage("cast", sectionTitle, true, usableHeightPt);
      }

      if (showGroupSubheading) {
        page.blocks.push({ kind: "subheading", title: group.label });
        page.remainingPt = Math.max(0, page.remainingPt - SUBHEADING_HEIGHT_PT);
        page.hasBodyContent = true;
      }

      for (const role of group.roles) {
        const rowHeight = estimateRoleHeight(role.performers.length);
        if (page.hasBodyContent && rowHeight > page.remainingPt) {
          pushCompletedPage(page);
          page = createSectionPage("cast", sectionTitle, true, usableHeightPt);
        }
        page.blocks.push({
          kind: "cast-role",
          roleName: role.roleName,
          isDoubleCast: role.isDoubleCast,
          performers: role.performers.map((p) => ({
            actorName: p.actorName,
            castTrack: p.castTrack,
          })),
        });
        page.remainingPt = Math.max(0, page.remainingPt - rowHeight);
        page.hasBodyContent = true;
      }
    }

    pushCompletedPage(page);
  }

  // =========================================================================
  // 4. MUSICAL NUMBERS & SCENES (never orphans Act headings)
  // =========================================================================
  if (playbill.programSection.visible && playbill.programSection.acts.length > 0) {
    const sectionTitle =
      playbill.programSection.musicalNumberCount > 0
        ? "Musical Numbers & Scenes"
        : "Scenes";
    let page = createSectionPage("program", sectionTitle, false, usableHeightPt);

    for (const act of playbill.programSection.acts) {
      if (act.entries.length === 0) continue;

      const headingAndFirstHeight = SUBHEADING_HEIGHT_PT + PROGRAM_ENTRY_HEIGHT_PT;
      if (page.hasBodyContent && headingAndFirstHeight > page.remainingPt) {
        pushCompletedPage(page);
        page = createSectionPage("program", sectionTitle, true, usableHeightPt);
      }

      page.blocks.push({ kind: "subheading", title: act.actLabel });
      page.remainingPt = Math.max(0, page.remainingPt - SUBHEADING_HEIGHT_PT);
      page.hasBodyContent = true;

      for (const entry of act.entries) {
        const titleLines = estimateWrappedLineCount(entry.title, contentWidthPt - 64, 9.5);
        const entryHeight = Math.max(PROGRAM_ENTRY_HEIGHT_PT, titleLines * 13 + 4);
        if (page.hasBodyContent && entryHeight > page.remainingPt) {
          pushCompletedPage(page);
          page = createSectionPage("program", sectionTitle, true, usableHeightPt);
        }
        page.blocks.push({
          kind: "program-entry",
          title: entry.title,
          isMusicalNumber: entry.isMusicalNumber,
          location: entry.location,
        });
        page.remainingPt = Math.max(0, page.remainingPt - entryHeight);
        page.hasBodyContent = true;
      }
    }

    pushCompletedPage(page);
  }

  // =========================================================================
  // 5. CAST BIOS (atomic bio cards — never splits an individual bio across pages)
  // =========================================================================
  if (playbill.biosSection.visible && playbill.biosSection.entries.length > 0) {
    const sectionTitle = "Who's Who in the Cast";
    let page = createSectionPage("bios", sectionTitle, false, usableHeightPt);
    const allowHeadshots =
      options.includeHeadshots && playbill.biosSection.showHeadshots;

    for (const entry of playbill.biosSection.entries) {
      const headshotUrl = allowHeadshots ? entry.headshotUrl : null;
      const textWidthPt = headshotUrl
        ? Math.max(120, contentWidthPt - BIO_HEADSHOT_WIDTH_PT - 10)
        : contentWidthPt;

      const bioText = sanitizePlaybillText(entry.bio ?? entry.bioFallback, {
        maxLength: 1200,
        preserveParagraphs: true,
      });
      const bioLines = estimateWrappedLineCount(bioText, textWidthPt, 9);
      const congratsLines = entry.congratsAd
        ? estimateWrappedLineCount(`"${entry.congratsAd}"`, textWidthPt, 8.5)
        : 0;

      const textBlockHeight =
        BIO_HEADER_HEIGHT_PT +
        bioLines * BIO_LINE_HEIGHT_PT +
        (congratsLines > 0 ? congratsLines * 11 + 8 : 0);

      const estimatedHeightPt =
        Math.max(textBlockHeight, headshotUrl ? BIO_HEADSHOT_MIN_HEIGHT_PT : 0) +
        BIO_GAP_PT;

      // Never split an individual bio card across page breaks
      if (page.hasBodyContent && estimatedHeightPt > page.remainingPt) {
        pushCompletedPage(page);
        page = createSectionPage("bios", sectionTitle, true, usableHeightPt);
      }

      page.blocks.push({
        kind: "bio-card",
        personKey: entry.personKey,
        actorName: entry.actorName,
        initials: entry.initials,
        roles: [...entry.roles],
        castTracks: [...entry.castTracks],
        headshotUrl,
        bioText,
        isFallbackBio: !entry.hasBio,
        congratsAd: entry.congratsAd,
        estimatedHeightPt,
      });

      page.remainingPt = Math.max(0, page.remainingPt - estimatedHeightPt);
      page.hasBodyContent = true;
    }

    pushCompletedPage(page);
  }

  // =========================================================================
  // 6. CREATIVE & PRODUCTION TEAM (never orphans department headings)
  // =========================================================================
  if (playbill.crewSection.visible && playbill.crewSection.departments.length > 0) {
    const sectionTitle = "Creative & Production Team";
    let page = createSectionPage("crew", sectionTitle, false, usableHeightPt);

    for (const dept of playbill.crewSection.departments) {
      if (dept.members.length === 0) continue;

      const headingAndFirstHeight = SUBHEADING_HEIGHT_PT + CREW_ROW_HEIGHT_PT;
      if (page.hasBodyContent && headingAndFirstHeight > page.remainingPt) {
        pushCompletedPage(page);
        page = createSectionPage("crew", sectionTitle, true, usableHeightPt);
      }

      page.blocks.push({ kind: "subheading", title: dept.department });
      page.remainingPt = Math.max(0, page.remainingPt - SUBHEADING_HEIGHT_PT);
      page.hasBodyContent = true;

      for (const member of dept.members) {
        if (page.hasBodyContent && CREW_ROW_HEIGHT_PT > page.remainingPt) {
          pushCompletedPage(page);
          page = createSectionPage("crew", sectionTitle, true, usableHeightPt);
        }
        page.blocks.push({
          kind: "crew-member",
          name: member.name,
          roleName: member.roleName,
        });
        page.remainingPt = Math.max(0, page.remainingPt - CREW_ROW_HEIGHT_PT);
        page.hasBodyContent = true;
      }
    }

    pushCompletedPage(page);
  }

  // =========================================================================
  // 7. SPONSORS & ACKNOWLEDGMENTS
  // =========================================================================
  if (
    playbill.acknowledgmentsSection.visible &&
    (playbill.acknowledgmentsSection.body ||
      playbill.acknowledgmentsSection.sponsors.length > 0)
  ) {
    const sectionTitle = "Acknowledgments & Sponsors";
    let page = createSectionPage("acknowledgments", sectionTitle, false, usableHeightPt);

    if (playbill.acknowledgmentsSection.body) {
      const paragraphs = playbill.acknowledgmentsSection.body
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter((p) => p.length > 0);

      for (const para of paragraphs) {
        const lines = estimateWrappedLineCount(para, contentWidthPt, 9.5);
        const blockHeight = lines * PARAGRAPH_LINE_HEIGHT_PT + PARAGRAPH_GAP_PT;

        if (page.hasBodyContent && blockHeight > page.remainingPt) {
          pushCompletedPage(page);
          page = createSectionPage("acknowledgments", sectionTitle, true, usableHeightPt);
        }

        page.blocks.push({ kind: "paragraph", text: para, italic: false });
        page.remainingPt = Math.max(0, page.remainingPt - blockHeight);
        page.hasBodyContent = true;
      }
    }

    if (playbill.acknowledgmentsSection.sponsors.length > 0) {
      const sponsorsHeight =
        SUBHEADING_HEIGHT_PT +
        Math.ceil(playbill.acknowledgmentsSection.sponsors.length / 2) * 18 +
        12;

      if (page.hasBodyContent && sponsorsHeight > page.remainingPt) {
        pushCompletedPage(page);
        page = createSectionPage("acknowledgments", sectionTitle, true, usableHeightPt);
      }

      page.blocks.push({ kind: "subheading", title: "Our Sponsors" });
      page.blocks.push({
        kind: "sponsor-list",
        sponsors: [...playbill.acknowledgmentsSection.sponsors],
      });
      page.remainingPt = Math.max(0, page.remainingPt - sponsorsHeight);
      page.hasBodyContent = true;
    }

    pushCompletedPage(page);
  }

  // =========================================================================
  // 8. BACK COVER & BOOKLET PADDING / IMPOSITION
  // =========================================================================
  const shouldIncludeBackCover =
    options.includeQrCode ||
    (options.format === "saddle-stitch-booklet" && contentPages.length > 1);

  const backCoverPage: PrintPlaybillPage | null = shouldIncludeBackCover
    ? {
        pageNumber: contentPages.length + 1,
        section: "back-cover",
        title: "Back Cover",
        isBlank: false,
        showPageNumber: false,
        blocks: [
          {
            kind: "back-cover",
            organizationName: playbill.cover.organizationName,
            showTitle: playbill.cover.title,
            includeQrCode: options.includeQrCode,
            qrUrl: resolvedQrUrl,
            qrCaption: "Scan for the live mobile playbill, cast updates & bios",
            footerNote: "Thank you for supporting live theater!",
          },
        ],
      }
    : null;

  const contentPageCount = contentPages.length + (backCoverPage ? 1 : 0);

  if (options.format === "standard") {
    const finalPages = backCoverPage
      ? [...contentPages, backCoverPage]
      : [...contentPages];
    const numberedPages = finalPages.map((p, idx) => ({
      ...p,
      pageNumber: idx + 1,
    }));

    return {
      options,
      pageSize,
      sheetSize,
      margins,
      contentPageCount: numberedPages.length,
      totalPageCount: numberedPages.length,
      blankPagesAdded: 0,
      sheetCount: numberedPages.length,
      pages: numberedPages,
      imposition: null,
      qrUrl: resolvedQrUrl,
      printingInstructions:
        options.paperSize === "half-letter"
          ? 'Print sequential 5.5" × 8.5" half-letter pages at 100% scale (Actual Size).'
          : 'Print sequential 8.5" × 11" US Letter pages at 100% scale.',
    };
  }

  // Saddle-stitch booklet: pad total page count to a multiple of 4.
  // Insert blank filler pages *before* the back cover so the back cover always
  // lands on the final physical page (Sheet 1 Front Left).
  const paddedPageCount = padPageCountToMultipleOf4(contentPageCount);
  const blankPagesAdded = paddedPageCount - contentPageCount;

  const blankFillerPages: PrintPlaybillPage[] = Array.from(
    { length: blankPagesAdded },
    () => ({
      pageNumber: 0,
      section: "blank" as const,
      title: "Notes",
      isBlank: true,
      showPageNumber: false,
      blocks: [],
    })
  );

  const orderedPages = backCoverPage
    ? [...contentPages, ...blankFillerPages, backCoverPage]
    : [...contentPages, ...blankFillerPages];

  const numberedPages = orderedPages.map((p, idx) => ({
    ...p,
    pageNumber: idx + 1,
  }));

  const imposition = computeSaddleStitchImposition(numberedPages.length);

  return {
    options,
    pageSize,
    sheetSize,
    margins,
    contentPageCount,
    totalPageCount: numberedPages.length,
    blankPagesAdded,
    sheetCount: imposition.sheetCount,
    pages: numberedPages,
    imposition,
    qrUrl: resolvedQrUrl,
    printingInstructions: `Print ${imposition.sheetCount} double-sided US Letter (11" × 8.5" landscape) ${
      imposition.sheetCount === 1 ? "sheet" : "sheets"
    } at 100% scale, flip on short edge, fold in half, and saddle-stitch along the spine.`,
  };
}
