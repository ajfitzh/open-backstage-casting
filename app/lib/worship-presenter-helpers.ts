// app/lib/worship-presenter-helpers.ts
// Pure, zero-dependency helper module for Milestone H1:
// Worship Song Library & Order of Service Builder.
// Safe to import in client components, server actions, API routes, and node:test unit tests.

export const SONG_BLOCK_TYPES = [
  "Intro",
  "Verse 1",
  "Verse 2",
  "Verse 3",
  "Verse 4",
  "Pre-Chorus",
  "Chorus",
  "Bridge",
  "Tag",
  "Interlude",
  "Outro",
  "Ending",
] as const;

export type SongBlockType = (typeof SONG_BLOCK_TYPES)[number];

export interface SongBlock {
  id: string;
  type: SongBlockType;
  label: string;
  /** Clean congregation lyrics with inline ChordPro chords stripped. */
  lines: string[];
  /** Optional stage-view lyrics preserving inline [G]/[Cadd9] chord markers. */
  chordLines?: string[];
}

export type SongSourceFormat = "chordpro" | "openlyrics" | "plain" | "manual";

export interface WorshipSong {
  id: string;
  title: string;
  author: string;
  copyright: string;
  ccliNumber: string;
  songKey: string;
  tempoBpm: number | null;
  timeSignature: string;
  tags: string[];
  blocks: SongBlock[];
  /** Ordered list of block IDs representing the default sing-through arrangement. */
  defaultArrangement: string[];
  sourceFormat?: SongSourceFormat;
  createdAt: string;
  updatedAt: string;
}

export const SERVICE_ITEM_KINDS = [
  "song",
  "announcement",
  "scripture",
  "slide_deck",
  "blank_logo",
  "video",
] as const;

export type ServiceItemKind = (typeof SERVICE_ITEM_KINDS)[number];

export interface SlideDeckFrameInput {
  id: string;
  title?: string;
  bodyLines: string[];
  footer?: string;
  /** Uploaded image URL (PNG/JPG/WebP) in DigitalOcean Spaces for sermon slides. */
  imageUrl?: string;
  themeOverride?: Partial<PresenterTheme>;
  backgroundId?: string;
}

export interface ServiceQueueItem {
  id: string;
  kind: ServiceItemKind;
  title: string;
  notes?: string;
  /** Linked WorshipSong.id when kind === "song". */
  songId?: string;
  /** Optional per-service block ID arrangement override for a song item. */
  arrangementOverride?: string[];
  /** Lines used by announcement or scripture items. */
  bodyLines?: string[];
  /** Scripture reference label when kind === "scripture". */
  scriptureRef?: string;
  /** Custom slides when kind === "slide_deck". */
  slides?: SlideDeckFrameInput[];
  /** Hold screen label when kind === "blank_logo". */
  logoLabel?: string;
  /** Video URL (MP4/WebM) when kind === "video". */
  videoUrl?: string;
  /** Loop standalone video clip when kind === "video". */
  videoLoop?: boolean;
  /** Mute standalone video clip when kind === "video". */
  videoMuted?: boolean;
  /** Optional VideoPsalm-style cascading theme override at item level. */
  themeOverride?: Partial<PresenterTheme>;
  /** Optional background preset override at item level. */
  backgroundId?: string;
}

export interface ServicePlan {
  id: string;
  title: string;
  serviceDate: string;
  campusOrRoom?: string;
  items: ServiceQueueItem[];
  /** Optional VideoPsalm-style cascading theme override at service level. */
  themeOverride?: Partial<PresenterTheme>;
  /** Optional background preset override at service level. */
  backgroundId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PresenterTheme {
  backgroundColor: string;
  textColor: string;
  accentColor: string;
  fontFamily: string;
  fontSizePx: number;
  showCopyrightFooter: boolean;
  logoUrl?: string;
}

export interface OrganizationWorshipPresenterState {
  version: 1;
  songs: WorshipSong[];
  services: ServicePlan[];
  defaultTheme: PresenterTheme;
  updatedAt: string;
}

export interface PresentationSlideFrame {
  frameId: string;
  queueItemId: string;
  kind: ServiceItemKind;
  itemTitle: string;
  blockId?: string;
  blockLabel?: string;
  /** Clean text lines for congregation projection. */
  lines: string[];
  /** Optional chord-annotated lines for stage confidence monitor. */
  chordLines?: string[];
  footer?: string;
  /** Optional full-bleed slide image URL for sermon slide decks. */
  imageUrl?: string;
  /** Optional standalone video clip URL (MP4/WebM). */
  videoUrl?: string;
  videoLoop?: boolean;
  videoMuted?: boolean;
  /** Optional resolved cascading theme (defaultTheme -> service -> item -> slide). */
  resolvedTheme?: PresenterTheme;
  /** Optional resolved cascading background preset ID. */
  resolvedBackgroundId?: string;
  slideIndex: number;
  totalSlidesInItem: number;
}

export interface PortableServicePack {
  schemaVersion: 1;
  exportedAt: string;
  tenantSlug: string;
  organizationName: string;
  service: ServicePlan;
  theme: PresenterTheme;
  songsById: Record<string, WorshipSong>;
  frames: PresentationSlideFrame[];
}

export interface ParsedSongImport {
  title: string;
  author: string;
  copyright: string;
  ccliNumber: string;
  songKey: string;
  tempoBpm: number | null;
  timeSignature: string;
  blocks: SongBlock[];
  defaultArrangement: string[];
  sourceFormat: SongSourceFormat;
}

export const DEFAULT_PRESENTER_THEME: PresenterTheme = {
  backgroundColor: "#09090b",
  textColor: "#fafafa",
  accentColor: "#818cf8",
  fontFamily: "Inter, system-ui, sans-serif",
  fontSizePx: 48,
  showCopyrightFooter: true,
};

export const DEFAULT_WORSHIP_PRESENTER_STATE: OrganizationWorshipPresenterState = {
  version: 1,
  songs: [],
  services: [],
  defaultTheme: { ...DEFAULT_PRESENTER_THEME },
  updatedAt: new Date(0).toISOString(),
};

// ---------------------------------------------------------------------------
// ID & Label Helpers
// ---------------------------------------------------------------------------

export function generateWorshipId(prefix: string): string {
  const random = Math.random().toString(36).slice(2, 10);
  const stamp = Date.now().toString(36);
  return `${prefix}_${stamp}_${random}`;
}

function slugifyBlockId(label: string, index: number): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base ? `${base}-${index + 1}` : `block-${index + 1}`;
}

export function normalizeSongBlockType(rawLabel: string): SongBlockType {
  const cleaned = rawLabel.trim().toLowerCase();
  if (/^intro\b/.test(cleaned)) return "Intro";
  if (/^outro\b/.test(cleaned)) return "Outro";
  if (/^ending\b|^end\b/.test(cleaned)) return "Ending";
  if (/^interlude\b|^instrumental\b/.test(cleaned)) return "Interlude";
  if (/^pre[-\s]?chorus\b|^pc\b|^p\d*$/.test(cleaned)) return "Pre-Chorus";
  if (/^chorus\b|^c\d*$|^refrain\b/.test(cleaned)) return "Chorus";
  if (/^bridge\b|^b\d*$/.test(cleaned)) return "Bridge";
  if (/^tag\b|^t\d*$|^vamp\b/.test(cleaned)) return "Tag";
  if (/^(verse|v)\s*2\b|^v2$/.test(cleaned)) return "Verse 2";
  if (/^(verse|v)\s*3\b|^v3$/.test(cleaned)) return "Verse 3";
  if (/^(verse|v)\s*4\b|^v4$/.test(cleaned)) return "Verse 4";
  if (/^(verse|v)\s*1\b|^v1$|^verse$/.test(cleaned)) return "Verse 1";
  return "Verse 1";
}

function formatBlockLabelFromOpenLyricsName(name: string): {
  type: SongBlockType;
  label: string;
} {
  const raw = name.trim().toLowerCase();
  const match = raw.match(/^([a-z]+)(\d*)$/);
  if (!match) {
    const type = normalizeSongBlockType(raw);
    return { type, label: raw ? raw.toUpperCase() : type };
  }
  const [, code, num] = match;
  if (code === "v") {
    const n = num || "1";
    const type = normalizeSongBlockType(`Verse ${n}`);
    return { type, label: `Verse ${n}` };
  }
  if (code === "c") {
    return { type: "Chorus", label: num && num !== "1" ? `Chorus ${num}` : "Chorus" };
  }
  if (code === "p") {
    return {
      type: "Pre-Chorus",
      label: num && num !== "1" ? `Pre-Chorus ${num}` : "Pre-Chorus",
    };
  }
  if (code === "b") {
    return { type: "Bridge", label: num && num !== "1" ? `Bridge ${num}` : "Bridge" };
  }
  if (code === "t") {
    return { type: "Tag", label: num && num !== "1" ? `Tag ${num}` : "Tag" };
  }
  if (code === "i") {
    return { type: "Intro", label: "Intro" };
  }
  if (code === "o" || code === "e") {
    return { type: code === "o" ? "Outro" : "Ending", label: code === "o" ? "Outro" : "Ending" };
  }
  const type = normalizeSongBlockType(raw);
  return { type, label: type };
}

// ---------------------------------------------------------------------------
// ChordPro Stripping & Parsing
// ---------------------------------------------------------------------------

const CHORD_BRACKET_RE = /\[([A-G][#b]?(?:maj|min|m|dim|aug|sus|add|M)?\d*(?:[#b]\d+)?(?:\/[A-G][#b]?)?)\]/g;

/**
 * Strips inline ChordPro chords like [G], [Cadd9], [F#m7/E], [Dsus4] from a
 * lyric line while preserving readable spacing for congregation projection.
 */
export function stripChordProChords(line: string): string {
  return line
    .replace(CHORD_BRACKET_RE, "")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

export function lineHasChordProChords(line: string): boolean {
  CHORD_BRACKET_RE.lastIndex = 0;
  return CHORD_BRACKET_RE.test(line);
}

function finalizeBlock(
  label: string,
  rawLines: string[],
  index: number
): SongBlock | null {
  const nonEmptyRaw = rawLines.map((l) => l.trimEnd()).filter((l) => l.trim().length > 0);
  if (nonEmptyRaw.length === 0) return null;

  const hasAnyChords = nonEmptyRaw.some((l) => lineHasChordProChords(l));
  const cleanLines = nonEmptyRaw
    .map((l) => stripChordProChords(l))
    .filter((l) => l.length > 0);

  // If a block only contained instrumental chords (e.g. Intro: [G] [C] [D]),
  // keep chordLines for stage view and leave congregation lines concise.
  const lines = cleanLines.length > 0 ? cleanLines : nonEmptyRaw.map((l) => l.trim());
  const type = normalizeSongBlockType(label);

  return {
    id: slugifyBlockId(label || type, index),
    type,
    label: label.trim() || type,
    lines,
    ...(hasAnyChords ? { chordLines: nonEmptyRaw.map((l) => l.trim()) } : {}),
  };
}

/**
 * Parses a ChordPro formatted song into structured blocks, metadata, and
 * clean congregation lines (with chords optionally retained in chordLines).
 */
export function parseChordProSong(raw: string, fallbackTitle = "Untitled Song"): ParsedSongImport {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const rawLines = normalized.split("\n");

  let title = "";
  let author = "";
  let copyright = "";
  let ccliNumber = "";
  let songKey = "";
  let tempoBpm: number | null = null;
  let timeSignature = "4/4";

  const blocks: SongBlock[] = [];
  let currentLabel = "";
  let currentLines: string[] = [];
  let verseCounter = 0;

  const flushCurrent = () => {
    if (currentLines.length === 0) return;
    let label = currentLabel;
    if (!label) {
      verseCounter += 1;
      label = `Verse ${verseCounter}`;
    }
    const block = finalizeBlock(label, currentLines, blocks.length);
    if (block) blocks.push(block);
    currentLines = [];
  };

  for (const line of rawLines) {
    const trimmed = line.trim();

    if (trimmed.startsWith("#")) {
      continue;
    }

    // ChordPro directive: {key: value} or {directive}
    const directiveMatch = trimmed.match(/^\{([^:}]+)(?::\s*(.*))?\}$/);
    if (directiveMatch) {
      const key = directiveMatch[1].trim().toLowerCase();
      const value = (directiveMatch[2] || "").trim();

      if (key === "title" || key === "t") {
        title = value;
      } else if (key === "artist" || key === "author" || key === "composer" || key === "subtitle" || key === "st") {
        author = author ? `${author}, ${value}` : value;
      } else if (key === "copyright") {
        copyright = value;
      } else if (key === "ccli" || key === "ccli_number" || key === "cclino") {
        ccliNumber = value.replace(/[^0-9]/g, "");
      } else if (key === "key") {
        songKey = value;
      } else if (key === "tempo") {
        const parsedBpm = Number.parseInt(value, 10);
        if (Number.isFinite(parsedBpm) && parsedBpm > 0) tempoBpm = parsedBpm;
      } else if (key === "time") {
        if (value) timeSignature = value;
      } else if (key === "start_of_verse" || key === "sov") {
        flushCurrent();
        verseCounter += 1;
        currentLabel = value || `Verse ${verseCounter}`;
      } else if (key === "start_of_chorus" || key === "soc") {
        flushCurrent();
        currentLabel = value || "Chorus";
      } else if (key === "start_of_bridge" || key === "sob") {
        flushCurrent();
        currentLabel = value || "Bridge";
      } else if (key === "start_of_part" || key === "sop") {
        flushCurrent();
        currentLabel = value || "Tag";
      } else if (
        key === "end_of_verse" ||
        key === "eov" ||
        key === "end_of_chorus" ||
        key === "eoc" ||
        key === "end_of_bridge" ||
        key === "eob" ||
        key === "end_of_part" ||
        key === "eop"
      ) {
        flushCurrent();
        currentLabel = "";
      } else if (key === "comment" || key === "c" || key === "comment_italic" || key === "ci") {
        // Common ChordPro convention: {c: Chorus} or {comment: Verse 1}
        if (
          /^(intro|verse\s*\d*|pre[-\s]?chorus|chorus\s*\d*|bridge\s*\d*|tag|interlude|outro|ending)\b/i.test(
            value
          )
        ) {
          flushCurrent();
          currentLabel = value;
          if (/^verse\b/i.test(value)) verseCounter += 1;
        }
      }
      continue;
    }

    // Blank line splits unlabeled blocks
    if (trimmed === "") {
      flushCurrent();
      currentLabel = "";
      continue;
    }

    // Bracketed section header like [Verse 1] or [Chorus] (not a chord line with lyrics)
    const sectionHeader = matchSectionHeader(trimmed);
    if (sectionHeader) {
      flushCurrent();
      currentLabel = sectionHeader;
      if (/^verse\b/i.test(sectionHeader)) verseCounter += 1;
      continue;
    }

    currentLines.push(line);
  }

  flushCurrent();

  return {
    title: title || fallbackTitle,
    author,
    copyright,
    ccliNumber,
    songKey,
    tempoBpm,
    timeSignature,
    blocks,
    defaultArrangement: blocks.map((b) => b.id),
    sourceFormat: "chordpro",
  };
}

// ---------------------------------------------------------------------------
// OpenLyrics XML Parsing
// ---------------------------------------------------------------------------

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number.parseInt(dec, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

function extractFirstXmlTagText(xml: string, tagName: string): string {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const match = xml.match(re);
  if (!match) return "";
  return decodeXmlEntities(match[1].replace(/<[^>]+>/g, "")).trim();
}

function extractAllXmlTagTexts(xml: string, tagName: string): string[] {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "gi");
  const values: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(xml)) !== null) {
    const clean = decodeXmlEntities(match[1].replace(/<[^>]+>/g, "")).trim();
    if (clean) values.push(clean);
  }
  return values;
}

/**
 * Parses an OpenLyrics XML document (<song ...><properties>...</properties><lyrics>...</lyrics></song>)
 * into structured SongBlocks, metadata, and arrangement order (honoring <verseOrder>).
 */
export function parseOpenLyricsXml(xml: string, fallbackTitle = "Untitled Song"): ParsedSongImport {
  const titles = extractAllXmlTagTexts(xml, "title");
  const authors = extractAllXmlTagTexts(xml, "author");
  const copyright = extractFirstXmlTagText(xml, "copyright");
  const ccliNumber = extractFirstXmlTagText(xml, "ccliNo").replace(/[^0-9]/g, "");
  const songKey = extractFirstXmlTagText(xml, "key");
  const tempoRaw = extractFirstXmlTagText(xml, "tempo");
  const tempoParsed = Number.parseInt(tempoRaw, 10);
  const tempoBpm = Number.isFinite(tempoParsed) && tempoParsed > 0 ? tempoParsed : null;
  const verseOrderRaw = extractFirstXmlTagText(xml, "verseOrder");

  const blocks: SongBlock[] = [];
  const blockIdByOpenLyricsName = new Map<string, string>();

  const verseRe = /<verse\b([^>]*)>([\s\S]*?)<\/verse>/gi;
  let verseMatch: RegExpExecArray | null;
  while ((verseMatch = verseRe.exec(xml)) !== null) {
    const attrs = verseMatch[1] || "";
    const inner = verseMatch[2] || "";
    const nameAttrMatch = attrs.match(/\bname\s*=\s*["']([^"']+)["']/i);
    const openLyricsName = (nameAttrMatch?.[1] || `v${blocks.length + 1}`).trim();
    const { type, label } = formatBlockLabelFromOpenLyricsName(openLyricsName);

    const linesTagMatches = [...inner.matchAll(/<lines\b[^>]*>([\s\S]*?)<\/lines>/gi)];
    const rawLineChunks = linesTagMatches.length > 0 ? linesTagMatches.map((m) => m[1]) : [inner];

    const chordedLines: string[] = [];
    const cleanLines: string[] = [];
    let hasChords = false;

    for (const chunk of rawLineChunks) {
      // Replace <br/> or <br /> with newline markers
      const withBreaks = chunk.replace(/<br\s*\/?>/gi, "\n");
      const splitLines = withBreaks.split(/\r?\n/);

      for (const rawLine of splitLines) {
        if (/<chord\b/i.test(rawLine)) {
          hasChords = true;
        }
        // Convert <chord name="G"/> to [G] for stage view
        const withBracketChords = decodeXmlEntities(
          rawLine
            .replace(/<chord\b[^>]*\bname\s*=\s*["']([^"']+)["'][^>]*\/?>/gi, "[$1]")
            .replace(/<[^>]+>/g, "")
        ).trim();

        const stripped = stripChordProChords(withBracketChords);
        if (stripped) {
          cleanLines.push(stripped);
          chordedLines.push(withBracketChords);
        }
      }
    }

    if (cleanLines.length === 0) continue;

    const id = slugifyBlockId(label, blocks.length);
    blocks.push({
      id,
      type,
      label,
      lines: cleanLines,
      ...(hasChords ? { chordLines: chordedLines } : {}),
    });
    blockIdByOpenLyricsName.set(openLyricsName.toLowerCase(), id);
  }

  let defaultArrangement = blocks.map((b) => b.id);
  if (verseOrderRaw) {
    const tokens = verseOrderRaw
      .split(/\s+/)
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
    const mapped = tokens
      .map((t) => blockIdByOpenLyricsName.get(t))
      .filter((id): id is string => Boolean(id));
    if (mapped.length > 0) {
      defaultArrangement = mapped;
    }
  }

  return {
    title: titles[0] || fallbackTitle,
    author: authors.join(", "),
    copyright,
    ccliNumber,
    songKey,
    tempoBpm,
    timeSignature: "4/4",
    blocks,
    defaultArrangement,
    sourceFormat: "openlyrics",
  };
}

// ---------------------------------------------------------------------------
// Plain-Text Lyrics Parsing
// ---------------------------------------------------------------------------

const SECTION_HEADER_RE =
  /^(?:\[)?(intro|verse(?:\s+\d+)?|pre[-\s]?chorus(?:\s+\d+)?|chorus(?:\s+\d+)?|bridge(?:\s+\d+)?|tag(?:\s+\d+)?|interlude|outro|ending)(?:\])?:?$/i;

function matchSectionHeader(trimmedLine: string): string | null {
  const m = trimmedLine.match(SECTION_HEADER_RE);
  if (!m) return null;
  const raw = m[1].trim();
  // Title-case nicely
  return raw
    .split(/\s+/)
    .map((word) =>
      word
        .split("-")
        .map((part) => (part ? part[0].toUpperCase() + part.slice(1).toLowerCase() : part))
        .join("-")
    )
    .join(" ");
}

/**
 * Parses pasted plain-text lyrics by auto-splitting on blank lines into labeled
 * song blocks (respecting explicit headers like "Chorus:" or "[Bridge]" and
 * auto-labeling unlabeled stanzas as Verse 1, Verse 2, ...).
 */
export function parsePlainTextLyrics(
  raw: string,
  fallbackTitle = "Untitled Song"
): ParsedSongImport {
  const normalized = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) {
    return {
      title: fallbackTitle,
      author: "",
      copyright: "",
      ccliNumber: "",
      songKey: "",
      tempoBpm: null,
      timeSignature: "4/4",
      blocks: [],
      defaultArrangement: [],
      sourceFormat: "plain",
    };
  }

  const stanzas = normalized.split(/\n[ \t]*\n+/);
  const blocks: SongBlock[] = [];
  let verseCounter = 0;

  for (const stanza of stanzas) {
    const lines = stanza
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim().length > 0);
    if (lines.length === 0) continue;

    let label = "";
    let bodyLines = lines;

    const firstHeader = matchSectionHeader(lines[0].trim());
    if (firstHeader && lines.length > 1) {
      label = firstHeader;
      bodyLines = lines.slice(1);
      if (/^verse\b/i.test(label)) verseCounter += 1;
    } else {
      verseCounter += 1;
      label = `Verse ${verseCounter}`;
    }

    const block = finalizeBlock(label, bodyLines, blocks.length);
    if (block) blocks.push(block);
  }

  return {
    title: fallbackTitle,
    author: "",
    copyright: "",
    ccliNumber: "",
    songKey: "",
    tempoBpm: null,
    timeSignature: "4/4",
    blocks,
    defaultArrangement: blocks.map((b) => b.id),
    sourceFormat: "plain",
  };
}

/**
 * Auto-detects ChordPro, OpenLyrics XML, or plain-text lyrics and parses accordingly.
 */
export function detectAndParseSongImport(
  raw: string,
  format: "auto" | "chordpro" | "openlyrics" | "plain" = "auto",
  fallbackTitle = "Untitled Song"
): ParsedSongImport {
  if (format === "openlyrics") return parseOpenLyricsXml(raw, fallbackTitle);
  if (format === "chordpro") return parseChordProSong(raw, fallbackTitle);
  if (format === "plain") return parsePlainTextLyrics(raw, fallbackTitle);

  const trimmed = raw.trim();
  if (/<song\b/i.test(trimmed) && /<lyrics\b/i.test(trimmed)) {
    return parseOpenLyricsXml(raw, fallbackTitle);
  }
  if (/\{(title|t|start_of_verse|sov|start_of_chorus|soc|key|ccli)\b/i.test(trimmed) || lineHasChordProChords(trimmed)) {
    return parseChordProSong(raw, fallbackTitle);
  }
  return parsePlainTextLyrics(raw, fallbackTitle);
}

// ---------------------------------------------------------------------------
// Arrangement Expansion, Queue Reordering & Offline Service Pack
// ---------------------------------------------------------------------------

function buildSongFooter(song: WorshipSong): string {
  const parts: string[] = [song.title];
  if (song.author) parts.push(song.author);
  if (song.copyright) parts.push(song.copyright);
  if (song.ccliNumber) parts.push(`CCLI #${song.ccliNumber}`);
  return parts.join(" • ");
}

function chunkLines(lines: string[], maxLinesPerSlide?: number): string[][] {
  if (!maxLinesPerSlide || maxLinesPerSlide <= 0 || lines.length <= maxLinesPerSlide) {
    return [lines];
  }
  const chunks: string[][] = [];
  for (let i = 0; i < lines.length; i += maxLinesPerSlide) {
    chunks.push(lines.slice(i, i + maxLinesPerSlide));
  }
  return chunks;
}

/**
 * Expands a WorshipSong's arrangement (or a service-specific override) into an
 * ordered sequence of congregation-ready PresentationSlideFrames.
 */
export function expandSongArrangementToSlides(
  song: WorshipSong,
  options?: {
    arrangementOverride?: string[];
    includeChords?: boolean;
    maxLinesPerSlide?: number;
    queueItemId?: string;
    showCopyrightFooter?: boolean;
  }
): PresentationSlideFrame[] {
  const blockById = new Map(song.blocks.map((b) => [b.id, b]));
  const arrangement =
    options?.arrangementOverride && options.arrangementOverride.length > 0
      ? options.arrangementOverride
      : song.defaultArrangement.length > 0
        ? song.defaultArrangement
        : song.blocks.map((b) => b.id);

  const queueItemId = options?.queueItemId || song.id;
  const footer = options?.showCopyrightFooter === false ? undefined : buildSongFooter(song);
  const rawFrames: Omit<PresentationSlideFrame, "slideIndex" | "totalSlidesInItem">[] = [];

  arrangement.forEach((blockId, arrIdx) => {
    const block = blockById.get(blockId);
    if (!block) return;

    const lineChunks = chunkLines(block.lines, options?.maxLinesPerSlide);
    const chordChunks =
      options?.includeChords && block.chordLines
        ? chunkLines(block.chordLines, options?.maxLinesPerSlide)
        : undefined;

    lineChunks.forEach((lines, chunkIdx) => {
      rawFrames.push({
        frameId: `${queueItemId}:${arrIdx}:${block.id}:${chunkIdx}`,
        queueItemId,
        kind: "song",
        itemTitle: song.title,
        blockId: block.id,
        blockLabel:
          lineChunks.length > 1 ? `${block.label} (${chunkIdx + 1}/${lineChunks.length})` : block.label,
        lines,
        ...(chordChunks?.[chunkIdx] ? { chordLines: chordChunks[chunkIdx] } : {}),
        ...(footer ? { footer } : {}),
      });
    });
  });

  const total = rawFrames.length;
  return rawFrames.map((frame, index) => ({
    ...frame,
    slideIndex: index,
    totalSlidesInItem: total,
  }));
}

export interface ResolvedSlideStyle {
  theme: PresenterTheme;
  backgroundId?: string;
}

/**
 * Resolves VideoPsalm-style hierarchical theme & background overrides in strict
 * precedence order: defaultTheme -> service -> item -> slide.
 */
export function resolveEffectiveSlideStyle(params: {
  defaultTheme: PresenterTheme;
  serviceTheme?: Partial<PresenterTheme>;
  itemTheme?: Partial<PresenterTheme>;
  slideTheme?: Partial<PresenterTheme>;
  defaultBackgroundId?: string;
  serviceBackgroundId?: string;
  itemBackgroundId?: string;
  slideBackgroundId?: string;
}): ResolvedSlideStyle {
  const merged = normalizePresenterTheme({
    ...params.defaultTheme,
    ...(params.serviceTheme || {}),
    ...(params.itemTheme || {}),
    ...(params.slideTheme || {}),
  });

  const backgroundId =
    params.slideBackgroundId ||
    params.itemBackgroundId ||
    params.serviceBackgroundId ||
    params.defaultBackgroundId;

  return {
    theme: merged,
    ...(backgroundId ? { backgroundId } : {}),
  };
}

/**
 * Expands an entire ServicePlan's mixed queue (songs, announcements, scripture,
 * slide decks, and blank/logo holds) into an ordered flat list of slide frames
 * with hierarchical theme/background overrides resolved.
 */
export function expandServicePlanToFrames(
  service: ServicePlan,
  songsById: Record<string, WorshipSong>,
  options?: {
    includeChords?: boolean;
    maxLinesPerSlide?: number;
    showCopyrightFooter?: boolean;
    defaultTheme?: PresenterTheme;
    defaultBackgroundId?: string;
  }
): PresentationSlideFrame[] {
  const frames: PresentationSlideFrame[] = [];
  const baseTheme = options?.defaultTheme || DEFAULT_PRESENTER_THEME;

  for (const item of service.items) {
    const itemStyle = resolveEffectiveSlideStyle({
      defaultTheme: baseTheme,
      serviceTheme: service.themeOverride,
      itemTheme: item.themeOverride,
      defaultBackgroundId: options?.defaultBackgroundId,
      serviceBackgroundId: service.backgroundId,
      itemBackgroundId: item.backgroundId,
    });

    if (item.kind === "song") {
      const song = item.songId ? songsById[item.songId] : undefined;
      if (!song) continue;
      const songFrames = expandSongArrangementToSlides(song, {
        arrangementOverride: item.arrangementOverride,
        includeChords: options?.includeChords,
        maxLinesPerSlide: options?.maxLinesPerSlide,
        queueItemId: item.id,
        showCopyrightFooter:
          options?.showCopyrightFooter ?? itemStyle.theme.showCopyrightFooter,
      }).map((frame) => ({
        ...frame,
        resolvedTheme: itemStyle.theme,
        ...(itemStyle.backgroundId ? { resolvedBackgroundId: itemStyle.backgroundId } : {}),
      }));
      frames.push(...songFrames);
      continue;
    }

    if (item.kind === "slide_deck") {
      const deckSlides = item.slides && item.slides.length > 0 ? item.slides : [];
      deckSlides.forEach((slide, idx) => {
        const slideStyle = resolveEffectiveSlideStyle({
          defaultTheme: baseTheme,
          serviceTheme: service.themeOverride,
          itemTheme: item.themeOverride,
          slideTheme: slide.themeOverride,
          defaultBackgroundId: options?.defaultBackgroundId,
          serviceBackgroundId: service.backgroundId,
          itemBackgroundId: item.backgroundId,
          slideBackgroundId: slide.backgroundId,
        });

        frames.push({
          frameId: `${item.id}:slide:${slide.id || idx}`,
          queueItemId: item.id,
          kind: "slide_deck",
          itemTitle: slide.title || item.title,
          blockLabel: slide.title || `Slide ${idx + 1}`,
          lines: slide.bodyLines,
          ...(slide.footer ? { footer: slide.footer } : {}),
          ...(slide.imageUrl ? { imageUrl: slide.imageUrl } : {}),
          resolvedTheme: slideStyle.theme,
          ...(slideStyle.backgroundId ? { resolvedBackgroundId: slideStyle.backgroundId } : {}),
          slideIndex: idx,
          totalSlidesInItem: deckSlides.length,
        });
      });
      continue;
    }

    if (item.kind === "blank_logo") {
      frames.push({
        frameId: `${item.id}:logo`,
        queueItemId: item.id,
        kind: "blank_logo",
        itemTitle: item.title,
        blockLabel: item.logoLabel || "Logo Hold",
        lines: [],
        resolvedTheme: itemStyle.theme,
        ...(itemStyle.backgroundId ? { resolvedBackgroundId: itemStyle.backgroundId } : {}),
        slideIndex: 0,
        totalSlidesInItem: 1,
      });
      continue;
    }

    if (item.kind === "video") {
      frames.push({
        frameId: `${item.id}:video`,
        queueItemId: item.id,
        kind: "video",
        itemTitle: item.title,
        blockLabel: "Video Clip",
        lines: [],
        ...(item.videoUrl ? { videoUrl: item.videoUrl } : {}),
        ...(typeof item.videoLoop === "boolean" ? { videoLoop: item.videoLoop } : {}),
        ...(typeof item.videoMuted === "boolean" ? { videoMuted: item.videoMuted } : {}),
        resolvedTheme: itemStyle.theme,
        ...(itemStyle.backgroundId ? { resolvedBackgroundId: itemStyle.backgroundId } : {}),
        slideIndex: 0,
        totalSlidesInItem: 1,
      });
      continue;
    }

    // announcement or scripture
    const lines = item.bodyLines && item.bodyLines.length > 0 ? item.bodyLines : [item.title];
    frames.push({
      frameId: `${item.id}:0`,
      queueItemId: item.id,
      kind: item.kind,
      itemTitle: item.title,
      blockLabel: item.kind === "scripture" ? item.scriptureRef || "Scripture" : "Announcement",
      lines,
      ...(item.kind === "scripture" && item.scriptureRef ? { footer: item.scriptureRef } : {}),
      resolvedTheme: itemStyle.theme,
      ...(itemStyle.backgroundId ? { resolvedBackgroundId: itemStyle.backgroundId } : {}),
      slideIndex: 0,
      totalSlidesInItem: 1,
    });
  }

  return frames;
}

/**
 * Immutably reorders a service queue from `fromIndex` to `toIndex`.
 */
export function reorderServiceItems(
  items: ServiceQueueItem[],
  fromIndex: number,
  toIndex: number
): ServiceQueueItem[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length ||
    fromIndex === toIndex
  ) {
    return [...items];
  }
  const next = [...items];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

export function moveServiceItemById(
  items: ServiceQueueItem[],
  itemId: string,
  direction: "up" | "down"
): ServiceQueueItem[] {
  const index = items.findIndex((item) => item.id === itemId);
  if (index < 0) return [...items];
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  return reorderServiceItems(items, index, targetIndex);
}

/**
 * Generates a self-contained portable JSON Service Pack suitable for offline
 * caching in IndexedDB / Service Worker / Booth local playback.
 */
export function buildPortableServicePack(params: {
  tenantSlug: string;
  organizationName: string;
  service: ServicePlan;
  songs: WorshipSong[];
  theme: PresenterTheme;
  includeChords?: boolean;
  exportedAt?: string;
}): PortableServicePack {
  const referencedSongIds = new Set(
    params.service.items
      .filter((item) => item.kind === "song" && item.songId)
      .map((item) => item.songId as string)
  );

  const songsById: Record<string, WorshipSong> = {};
  for (const song of params.songs) {
    if (referencedSongIds.has(song.id)) {
      songsById[song.id] = song;
    }
  }

  const frames = expandServicePlanToFrames(params.service, songsById, {
    includeChords: params.includeChords ?? true,
    showCopyrightFooter: params.theme.showCopyrightFooter,
    defaultTheme: params.theme,
  });

  return {
    schemaVersion: 1,
    exportedAt: params.exportedAt || new Date().toISOString(),
    tenantSlug: params.tenantSlug,
    organizationName: params.organizationName,
    service: params.service,
    theme: params.theme,
    songsById,
    frames,
  };
}

export function serializePortableServicePackJson(pack: PortableServicePack): string {
  return JSON.stringify(pack, null, 2);
}

// ---------------------------------------------------------------------------
// State Normalization & Pure CRUD Helpers
// ---------------------------------------------------------------------------

export function normalizePresenterTheme(raw: unknown): PresenterTheme {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const fontSize =
    typeof obj.fontSizePx === "number" && Number.isFinite(obj.fontSizePx)
      ? Math.max(20, Math.min(96, Math.round(obj.fontSizePx)))
      : DEFAULT_PRESENTER_THEME.fontSizePx;

  return {
    backgroundColor:
      typeof obj.backgroundColor === "string" && obj.backgroundColor.trim()
        ? obj.backgroundColor.trim()
        : DEFAULT_PRESENTER_THEME.backgroundColor,
    textColor:
      typeof obj.textColor === "string" && obj.textColor.trim()
        ? obj.textColor.trim()
        : DEFAULT_PRESENTER_THEME.textColor,
    accentColor:
      typeof obj.accentColor === "string" && obj.accentColor.trim()
        ? obj.accentColor.trim()
        : DEFAULT_PRESENTER_THEME.accentColor,
    fontFamily:
      typeof obj.fontFamily === "string" && obj.fontFamily.trim()
        ? obj.fontFamily.trim()
        : DEFAULT_PRESENTER_THEME.fontFamily,
    fontSizePx: fontSize,
    showCopyrightFooter:
      typeof obj.showCopyrightFooter === "boolean"
        ? obj.showCopyrightFooter
        : DEFAULT_PRESENTER_THEME.showCopyrightFooter,
    ...(typeof obj.logoUrl === "string" && obj.logoUrl.trim()
      ? { logoUrl: obj.logoUrl.trim() }
      : {}),
  };
}

export function normalizeWorshipPresenterState(
  raw: unknown
): OrganizationWorshipPresenterState {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const songs = Array.isArray(obj.songs) ? (obj.songs as WorshipSong[]) : [];
  const services = Array.isArray(obj.services) ? (obj.services as ServicePlan[]) : [];

  return {
    version: 1,
    songs: songs.filter((s) => s && typeof s.id === "string" && typeof s.title === "string"),
    services: services.filter((sv) => sv && typeof sv.id === "string" && typeof sv.title === "string"),
    defaultTheme: normalizePresenterTheme(obj.defaultTheme),
    updatedAt:
      typeof obj.updatedAt === "string" && obj.updatedAt.trim()
        ? obj.updatedAt
        : new Date(0).toISOString(),
  };
}

export function filterWorshipSongs(songs: WorshipSong[], query?: string): WorshipSong[] {
  const q = (query || "").trim().toLowerCase();
  if (!q) return [...songs];
  return songs.filter((song) => {
    if (song.title.toLowerCase().includes(q)) return true;
    if (song.author.toLowerCase().includes(q)) return true;
    if (song.ccliNumber.toLowerCase().includes(q)) return true;
    if (song.songKey.toLowerCase() === q) return true;
    if (song.tags.some((t) => t.toLowerCase().includes(q))) return true;
    if (song.blocks.some((b) => b.lines.some((l) => l.toLowerCase().includes(q)))) return true;
    return false;
  });
}

export function upsertSongInState(
  state: OrganizationWorshipPresenterState,
  song: WorshipSong
): OrganizationWorshipPresenterState {
  const exists = state.songs.some((s) => s.id === song.id);
  const songs = exists
    ? state.songs.map((s) => (s.id === song.id ? song : s))
    : [song, ...state.songs];
  return {
    ...state,
    songs,
    updatedAt: new Date().toISOString(),
  };
}

export function deleteSongFromState(
  state: OrganizationWorshipPresenterState,
  songId: string
): OrganizationWorshipPresenterState {
  return {
    ...state,
    songs: state.songs.filter((s) => s.id !== songId),
    updatedAt: new Date().toISOString(),
  };
}

export function upsertServiceInState(
  state: OrganizationWorshipPresenterState,
  service: ServicePlan
): OrganizationWorshipPresenterState {
  const exists = state.services.some((sv) => sv.id === service.id);
  const services = exists
    ? state.services.map((sv) => (sv.id === service.id ? service : sv))
    : [service, ...state.services];
  return {
    ...state,
    services,
    updatedAt: new Date().toISOString(),
  };
}

export function deleteServiceFromState(
  state: OrganizationWorshipPresenterState,
  serviceId: string
): OrganizationWorshipPresenterState {
  return {
    ...state,
    services: state.services.filter((sv) => sv.id !== serviceId),
    updatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// VideoPsalm Drop-In Parity: Relaxed JSON Sanitizer & Batch Songbook Parser
// ---------------------------------------------------------------------------

/**
 * Sanitizes VideoPsalm's relaxed JSON syntax into strict RFC 8259 JSON:
 * - Strips UTF-8 BOM
 * - Escapes raw newlines/CR/tabs inside double-quoted strings
 * - Quotes unquoted object keys (e.g. `{ Text: "Hello", ID: 1 }`)
 * - Inserts missing commas between adjacent objects/arrays/properties
 * - Removes trailing commas before `}` or `]`
 */
export function sanitizeVideoPsalmJson(raw: string): string {
  const withoutBom = raw.replace(/^\uFEFF/, "");

  // Pass 1: Walk character-by-character to escape unescaped control characters
  // inside string literals and quote unquoted identifier keys outside strings.
  let pass1 = "";
  let inString = false;
  let escaped = false;

  for (let i = 0; i < withoutBom.length; i++) {
    const ch = withoutBom[i];

    if (inString) {
      if (escaped) {
        pass1 += ch;
        escaped = false;
        continue;
      }
      if (ch === "\\") {
        pass1 += ch;
        escaped = true;
        continue;
      }
      if (ch === '"') {
        pass1 += ch;
        inString = false;
        continue;
      }
      if (ch === "\n") {
        pass1 += "\\n";
        continue;
      }
      if (ch === "\r") {
        continue;
      }
      if (ch === "\t") {
        pass1 += "\\t";
        continue;
      }
      pass1 += ch;
      continue;
    }

    if (ch === '"') {
      inString = true;
      pass1 += ch;
      continue;
    }

    // Outside strings: check for unquoted object key like `Text:` or `ID:`
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < withoutBom.length && /[A-Za-z0-9_$-]/.test(withoutBom[j])) {
        j++;
      }
      const ident = withoutBom.slice(i, j);
      let k = j;
      while (k < withoutBom.length && /[ \t\r\n]/.test(withoutBom[k])) {
        k++;
      }
      if (withoutBom[k] === ":") {
        pass1 += `"${ident}"`;
        i = j - 1;
        continue;
      }
      pass1 += ident;
      i = j - 1;
      continue;
    }

    pass1 += ch;
  }

  // Pass 2: Token-aware insertion of missing commas & removal of trailing commas
  // outside of string literals.
  const tokens: Array<{ kind: "str" | "other"; text: string }> = [];
  let idx = 0;
  while (idx < pass1.length) {
    if (pass1[idx] === '"') {
      let end = idx + 1;
      let esc = false;
      while (end < pass1.length) {
        if (esc) {
          esc = false;
        } else if (pass1[end] === "\\") {
          esc = true;
        } else if (pass1[end] === '"') {
          end++;
          break;
        }
        end++;
      }
      tokens.push({ kind: "str", text: pass1.slice(idx, end) });
      idx = end;
    } else {
      let end = idx;
      while (end < pass1.length && pass1[end] !== '"') end++;
      tokens.push({ kind: "other", text: pass1.slice(idx, end) });
      idx = end;
    }
  }

  // Normalize missing commas inside "other" chunks (e.g. `}{`, `]{`, `}[`, `][`)
  // and between a value token and the next key/object token.
  const fixedChunks = tokens.map((tok) => {
    if (tok.kind === "str") return tok;
    let t = tok.text;
    // Missing comma between closing and opening braces/brackets
    t = t.replace(/([}\]])(\s*)([{\[])/g, "$1,$2$3");
    // Missing comma between primitive value (number/true/false/null) and opening brace/bracket
    t = t.replace(/(\b(?:true|false|null)|-?\d+(?:\.\d+)?)(\s+)([{\[])/g, "$1,$2$3");
    return { kind: "other" as const, text: t };
  });

  // Insert missing commas across token boundaries (e.g. `"val" "nextKey":` or `123 "nextKey":` or `} "nextKey":`)
  let out = "";
  for (let i = 0; i < fixedChunks.length; i++) {
    const cur = fixedChunks[i];
    const next = fixedChunks[i + 1];

    if (cur.kind === "str") {
      out += cur.text;
      // If followed by whitespace-only "other" and then another string token,
      // check whether the next string is a key (followed by `:`) or array element
      if (next && next.kind === "other" && /^\s+$/.test(next.text) && fixedChunks[i + 2]?.kind === "str") {
        // Only insert comma if current string was NOT a key itself (i.e. next is not `:`)
        out += ",";
      }
    } else {
      let text = cur.text;
      // Value ending right before a string key/element without comma (e.g. `}\n` or `123\n` or `true\n`)
      if (next && next.kind === "str") {
        if (/(?:[}\]]|\b(?:true|false|null)|-?\d+(?:\.\d+)?)\s+$/.test(text)) {
          text = text.replace(/(\s+)$/, ",$1");
        }
      }
      out += text;
    }
  }

  // Finally strip any trailing commas before `}` or `]` outside strings
  let finalOut = "";
  inString = false;
  escaped = false;
  for (let i = 0; i < out.length; i++) {
    const ch = out[i];
    if (inString) {
      finalOut += ch;
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      finalOut += ch;
      continue;
    }
    if (ch === ",") {
      let k = i + 1;
      while (k < out.length && /[ \t\r\n]/.test(out[k])) k++;
      if (out[k] === "}" || out[k] === "]") {
        continue;
      }
    }
    finalOut += ch;
  }

  return finalOut.trim();
}

export interface VideoPsalmSongbookImportResult {
  songbookName: string;
  songs: WorshipSong[];
  warnings: string[];
}

function mapVideoPsalmVerseTag(
  rawTag: unknown,
  verseIndex: number
): { type: SongBlockType; label: string; shortCode: string } {
  if (typeof rawTag === "number") {
    switch (rawTag) {
      case 2:
        return { type: "Chorus", label: "Chorus", shortCode: "C1" };
      case 3:
        return { type: "Bridge", label: "Bridge", shortCode: "B1" };
      case 4:
        return { type: "Pre-Chorus", label: "Pre-Chorus", shortCode: "P1" };
      case 5:
        return { type: "Intro", label: "Intro", shortCode: "I1" };
      case 6:
        return { type: "Tag", label: "Tag", shortCode: "T1" };
      case 7:
        return { type: "Outro", label: "Outro", shortCode: "O1" };
      default: {
        const n = verseIndex + 1;
        return {
          type: normalizeSongBlockType(`Verse ${n}`),
          label: `Verse ${n}`,
          shortCode: `V${n}`,
        };
      }
    }
  }

  const tagStr = String(rawTag || "").trim();
  if (!tagStr) {
    const n = verseIndex + 1;
    return {
      type: normalizeSongBlockType(`Verse ${n}`),
      label: `Verse ${n}`,
      shortCode: `V${n}`,
    };
  }

  const formatted = formatBlockLabelFromOpenLyricsName(tagStr);
  return {
    type: formatted.type,
    label: formatted.label,
    shortCode: tagStr.toUpperCase(),
  };
}

/**
 * Batch-parses a VideoPsalm `.json` songbook into an array of Staged `WorshipSong`s,
 * preserving verses/blocks, authors, copyright, CCLI, key, tempo, and arrangement Sequence.
 */
export function parseVideoPsalmSongbookJson(raw: string): VideoPsalmSongbookImportResult {
  const warnings: string[] = [];
  const sanitized = sanitizeVideoPsalmJson(raw);
  const parsed = JSON.parse(sanitized) as Record<string, unknown>;

  const songbookName = String(parsed.Text || parsed.Name || "VideoPsalm Songbook").trim();
  const rawSongs = Array.isArray(parsed.Songs) ? parsed.Songs : [];
  const now = new Date().toISOString();
  const songs: WorshipSong[] = [];

  for (const rawSong of rawSongs) {
    if (!rawSong || typeof rawSong !== "object") continue;
    const s = rawSong as Record<string, unknown>;
    const title = String(s.Text || s.Title || "").trim();
    if (!title) {
      warnings.push("Skipped an untitled VideoPsalm song entry.");
      continue;
    }

    const author = String(s.Author || s.Composer || "").trim();
    const copyright = String(s.Copyright || "").trim();
    const ccliNumber = String(s.CCLI || s.CCLINo || "").replace(/[^0-9]/g, "");
    const songKey = String(s.Key || "").trim();
    const tempoParsed = Number.parseInt(String(s.Tempo || ""), 10);
    const tempoBpm = Number.isFinite(tempoParsed) && tempoParsed > 0 ? tempoParsed : null;

    const rawVerses = Array.isArray(s.Verses) ? s.Verses : [];
    const blocks: SongBlock[] = [];
    const blockIdByCode = new Map<string, string>();
    let verseNumCounter = 0;

    for (const rawVerse of rawVerses) {
      if (!rawVerse || typeof rawVerse !== "object") continue;
      const v = rawVerse as Record<string, unknown>;
      const rawText = String(v.Text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      const rawLines = rawText
        .split("\n")
        .map((l) => l.trimEnd())
        .filter((l) => l.trim().length > 0);
      if (rawLines.length === 0) continue;

      const isNumericVerse = v.Tag === undefined || v.Tag === 1 || v.Tag === "1";
      const mapped = mapVideoPsalmVerseTag(v.Tag, isNumericVerse ? verseNumCounter : blocks.length);
      if (isNumericVerse || /^V\d*/i.test(mapped.shortCode)) {
        verseNumCounter += 1;
      }

      const block = finalizeBlock(mapped.label, rawLines, blocks.length);
      if (!block) continue;
      blocks.push(block);
      blockIdByCode.set(mapped.shortCode.toLowerCase(), block.id);
      blockIdByCode.set(mapped.label.toLowerCase(), block.id);
    }

    let defaultArrangement = blocks.map((b) => b.id);
    const sequenceRaw = String(s.Sequence || "").trim();
    if (sequenceRaw) {
      const seqTokens = sequenceRaw
        .split(/[\s,]+/)
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean);
      const mappedSeq = seqTokens
        .map((token) => {
          const direct = blockIdByCode.get(token);
          if (direct) return direct;
          // Allow "c" to match "c1", "b" to match "b1", etc.
          return blockIdByCode.get(`${token}1`);
        })
        .filter((id): id is string => Boolean(id));
      if (mappedSeq.length > 0) {
        defaultArrangement = mappedSeq;
      }
    }

    songs.push({
      id: generateWorshipId("song"),
      title,
      author,
      copyright,
      ccliNumber,
      songKey,
      tempoBpm,
      timeSignature: "4/4",
      tags: songbookName ? [songbookName] : [],
      blocks,
      defaultArrangement,
      sourceFormat: "manual",
      createdAt: now,
      updatedAt: now,
    });
  }

  return {
    songbookName,
    songs,
    warnings,
  };
}

// ---------------------------------------------------------------------------
// Milestone H4: Pure ChordPro Transposition (Stage Monitor)
// ---------------------------------------------------------------------------

const SHARP_NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
const FLAT_NOTES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"] as const;

const NOTE_TO_SEMITONE: Record<string, number> = {
  C: 0,
  "B#": 0,
  "C#": 1,
  Db: 1,
  D: 2,
  "D#": 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  "E#": 5,
  "F#": 6,
  Gb: 6,
  G: 7,
  "G#": 8,
  Ab: 8,
  A: 9,
  "A#": 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

function transposeNoteName(note: string, semitones: number, preferFlats: boolean): string {
  const baseIndex = NOTE_TO_SEMITONE[note];
  if (baseIndex === undefined) return note;
  const shifted = ((baseIndex + semitones) % 12 + 12) % 12;
  return preferFlats ? FLAT_NOTES[shifted] : SHARP_NOTES[shifted];
}

/**
 * Transposes a single chord symbol including quality suffixes and slash bass
 * notes (e.g. `G/B`, `Cadd9`, `F#m7`, `Bb`) by `semitones`.
 */
export function transposeSingleChord(
  chord: string,
  semitones: number,
  preferFlats?: boolean
): string {
  const trimmed = chord.trim();
  if (!trimmed || semitones % 12 === 0) return trimmed;

  const match = trimmed.match(/^([A-G][#b]?)([^/]*?)(?:\/([A-G][#b]?))?$/);
  if (!match) return trimmed;

  const [, root, suffix, bass] = match;
  const useFlats =
    preferFlats !== undefined
      ? preferFlats
      : root.includes("b") || Boolean(bass && bass.includes("b"));

  const nextRoot = transposeNoteName(root, semitones, useFlats);
  const nextBass = bass ? transposeNoteName(bass, semitones, useFlats) : "";
  return nextBass ? `${nextRoot}${suffix}/${nextBass}` : `${nextRoot}${suffix}`;
}

/**
 * Transposes all `[Chord]` tokens inside a ChordPro string by `semitones` while
 * leaving lyric text completely untouched.
 */
export function transposeChordProText(
  text: string,
  semitones: number,
  preferFlats?: boolean
): string {
  if (!text || semitones % 12 === 0) return text;
  return text.replace(CHORD_BRACKET_RE, (_, innerChord: string) => {
    return `[${transposeSingleChord(innerChord, semitones, preferFlats)}]`;
  });
}

export function transposeChordLines(
  lines: string[],
  semitones: number,
  preferFlats?: boolean
): string[] {
  if (semitones % 12 === 0) return lines;
  return lines.map((line) => transposeChordProText(line, semitones, preferFlats));
}
