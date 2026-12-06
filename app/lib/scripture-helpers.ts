// app/lib/scripture-helpers.ts
// Pure, zero-dependency Bible reference parser, auto-paginator, starter
// public-domain dataset (KJV/WEB), and VideoPsalm JSON Bible importer
// for Milestone H3.

import {
  sanitizeVideoPsalmJson,
  type PresentationSlideFrame,
} from "./worship-presenter-helpers.ts";

export interface ParsedScriptureReference {
  book: string;
  chapter: number;
  startVerse: number;
  endVerse: number | null; // null means whole chapter
  translation?: string;
  normalizedRef: string;
}

export interface ScriptureVerseEntry {
  verse: number;
  text: string;
}

export interface BibleDataset {
  translation: string;
  name: string;
  /** Map: Canonical Book Name -> Chapter string ("23") -> Verse string ("1") -> verse text */
  books: Record<string, Record<string, Record<string, string>>>;
}

export interface PaginateScriptureOptions {
  maxCharsPerSlide?: number;
  maxLinesPerSlide?: number;
  charsPerLine?: number;
  showVerseNumbers?: boolean;
  queueItemId?: string;
}

// ---------------------------------------------------------------------------
// Canonical Bible Books & Common Abbreviations
// ---------------------------------------------------------------------------

const BOOK_ALIAS_ENTRIES: Array<[string, string[]]> = [
  ["Genesis", ["gen", "ge", "gn"]],
  ["Exodus", ["exod", "ex", "exo"]],
  ["Leviticus", ["lev", "le", "lv"]],
  ["Numbers", ["num", "nu", "nm", "nb"]],
  ["Deuteronomy", ["deut", "dt", "de"]],
  ["Joshua", ["josh", "jos", "jsh"]],
  ["Judges", ["judg", "jdg", "jg", "jdgs"]],
  ["Ruth", ["rth", "ru"]],
  ["1 Samuel", ["1sam", "1sa", "1s", "isam", "1stsam", "1stsamuel"]],
  ["2 Samuel", ["2sam", "2sa", "2s", "iisam", "2ndsam", "2ndsamuel"]],
  ["1 Kings", ["1kgs", "1ki", "1k", "ikgs", "1stkings"]],
  ["2 Kings", ["2kgs", "2ki", "2k", "iikgs", "2ndkings"]],
  ["1 Chronicles", ["1chron", "1chr", "1ch", "ichr"]],
  ["2 Chronicles", ["2chron", "2chr", "2ch", "iichr"]],
  ["Ezra", ["ezr"]],
  ["Nehemiah", ["neh", "ne"]],
  ["Esther", ["est", "es"]],
  ["Job", ["jb"]],
  ["Psalms", ["ps", "psa", "psalm", "psm", "pss"]],
  ["Proverbs", ["prov", "pro", "pr", "prv"]],
  ["Ecclesiastes", ["eccl", "ecc", "ec", "qoh"]],
  ["Song of Solomon", ["song", "sos", "sng", "cant", "songofsongs"]],
  ["Isaiah", ["isa", "is"]],
  ["Jeremiah", ["jer", "je", "jr"]],
  ["Lamentations", ["lam", "la"]],
  ["Ezekiel", ["ezek", "eze", "ezk"]],
  ["Daniel", ["dan", "da", "dn"]],
  ["Hosea", ["hos", "ho"]],
  ["Joel", ["jl", "joe"]],
  ["Amos", ["am"]],
  ["Obadiah", ["obad", "ob"]],
  ["Jonah", ["jon", "jnh"]],
  ["Micah", ["mic", "mc"]],
  ["Nahum", ["nah", "na"]],
  ["Habakkuk", ["hab", "hb"]],
  ["Zephaniah", ["zeph", "zep", "zp"]],
  ["Haggai", ["hag", "hg"]],
  ["Zechariah", ["zech", "zec", "zc"]],
  ["Malachi", ["mal", "ml"]],
  ["Matthew", ["matt", "mt", "mat"]],
  ["Mark", ["mk", "mr", "mrk"]],
  ["Luke", ["lk", "lu", "luk"]],
  ["John", ["jn", "jhn", "joh"]],
  ["Acts", ["act", "ac"]],
  ["Romans", ["rom", "ro", "rm"]],
  ["1 Corinthians", ["1cor", "1co", "icor", "1stcor", "1stcorinthians"]],
  ["2 Corinthians", ["2cor", "2co", "iicor", "2ndcor", "2ndcorinthians"]],
  ["Galatians", ["gal", "ga"]],
  ["Ephesians", ["eph", "ep"]],
  ["Philippians", ["phil", "php", "pp"]],
  ["Colossians", ["col", "co"]],
  ["1 Thessalonians", ["1thess", "1thes", "1th", "ithess"]],
  ["2 Thessalonians", ["2thess", "2thes", "2th", "iithess"]],
  ["1 Timothy", ["1tim", "1ti", "itim"]],
  ["2 Timothy", ["2tim", "2ti", "iitim"]],
  ["Titus", ["tit", "ti"]],
  ["Philemon", ["phlm", "phm", "philem"]],
  ["Hebrews", ["heb", "he"]],
  ["James", ["jas", "jm", "jam"]],
  ["1 Peter", ["1pet", "1pe", "1pt", "ipet"]],
  ["2 Peter", ["2pet", "2pe", "2pt", "iipet"]],
  ["1 John", ["1jn", "1jo", "1jhn", "ijohn"]],
  ["2 John", ["2jn", "2jo", "2jhn", "iijohn"]],
  ["3 John", ["3jn", "3jo", "3jhn", "iiijohn"]],
  ["Jude", ["jud", "jd"]],
  ["Revelation", ["rev", "re", "rv", "revelations"]],
];

const NORMALIZED_BOOK_LOOKUP = new Map<string, string>();
for (const [canonical, aliases] of BOOK_ALIAS_ENTRIES) {
  const canonKey = canonical.toLowerCase().replace(/[^a-z0-9]/g, "");
  NORMALIZED_BOOK_LOOKUP.set(canonKey, canonical);
  for (const alias of aliases) {
    NORMALIZED_BOOK_LOOKUP.set(alias.toLowerCase().replace(/[^a-z0-9]/g, ""), canonical);
  }
}

export function resolveCanonicalBookName(rawBook: string): string | null {
  const key = rawBook
    .trim()
    .replace(/\./g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  if (!key) return null;
  return NORMALIZED_BOOK_LOOKUP.get(key) || null;
}

/**
 * Parses standard Bible references such as:
 * - "John 3:16"
 * - "Romans 8:28-30"
 * - "Ps 23:1-6"
 * - "1 Cor 13:4-7 (KJV)"
 * - "Psalm 23"
 */
export function parseScriptureReference(input: string): ParsedScriptureReference | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Optional trailing translation like "(KJV)" or "KJV" / "WEB" / "ESV" / "NIV"
  let working = trimmed;
  let translation: string | undefined;
  const parenTrans = working.match(/\(([A-Za-z0-9]{2,8})\)\s*$/);
  if (parenTrans) {
    translation = parenTrans[1].toUpperCase();
    working = working.slice(0, parenTrans.index).trim();
  } else {
    const trailingTrans = working.match(/\s+(KJV|WEB|ESV|NIV|NASB|NKJV|NLT|CSB)$/i);
    if (trailingTrans) {
      translation = trailingTrans[1].toUpperCase();
      working = working.slice(0, trailingTrans.index).trim();
    }
  }

  // Match "<Book> <Chapter>[:<StartVerse>[-<EndVerse>]]"
  const match = working.match(/^([1-3]?\s*[A-Za-z][A-Za-z.\s]+?)\s+(\d+)(?::(\d+)(?:\s*[-–—]\s*(\d+))?)?$/);
  if (!match) return null;

  const [, rawBook, chapterStr, startStr, endStr] = match;
  const book = resolveCanonicalBookName(rawBook);
  if (!book) return null;

  const chapter = Number.parseInt(chapterStr, 10);
  if (!Number.isFinite(chapter) || chapter <= 0) return null;

  if (!startStr) {
    return {
      book,
      chapter,
      startVerse: 1,
      endVerse: null,
      ...(translation ? { translation } : {}),
      normalizedRef: `${book} ${chapter}${translation ? ` (${translation})` : ""}`,
    };
  }

  const startVerse = Number.parseInt(startStr, 10);
  const endVerse = endStr ? Number.parseInt(endStr, 10) : startVerse;
  if (!Number.isFinite(startVerse) || startVerse <= 0 || !Number.isFinite(endVerse) || endVerse < startVerse) {
    return null;
  }

  const versePart = endVerse === startVerse ? `${startVerse}` : `${startVerse}-${endVerse}`;
  return {
    book,
    chapter,
    startVerse,
    endVerse,
    ...(translation ? { translation } : {}),
    normalizedRef: `${book} ${chapter}:${versePart}${translation ? ` (${translation})` : ""}`,
  };
}

// ---------------------------------------------------------------------------
// Bundled Offline Public-Domain Starter Dataset (KJV)
// ---------------------------------------------------------------------------

export const STARTER_BIBLE_DATASET: BibleDataset = {
  translation: "KJV",
  name: "King James Version (Offline Starter)",
  books: {
    Psalms: {
      "23": {
        "1": "The LORD is my shepherd; I shall not want.",
        "2": "He maketh me to lie down in green pastures: he leadeth me beside the still waters.",
        "3": "He restoreth my soul: he leadeth me in the paths of righteousness for his name's sake.",
        "4": "Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.",
        "5": "Thou preparest a table before me in the presence of mine enemies: thou anointest my head with oil; my cup runneth over.",
        "6": "Surely goodness and mercy shall follow me all the days of my life: and I will dwell in the house of the LORD for ever.",
      },
      "100": {
        "1": "Make a joyful noise unto the LORD, all ye lands.",
        "2": "Serve the LORD with gladness: come before his presence with singing.",
        "3": "Know ye that the LORD he is God: it is he that hath made us, and not we ourselves; we are his people, and the sheep of his pasture.",
        "4": "Enter into his gates with thanksgiving, and into his courts with praise: be thankful unto him, and bless his name.",
        "5": "For the LORD is good; his mercy is everlasting; and his truth endureth to all generations.",
      },
      "121": {
        "1": "I will lift up mine eyes unto the hills, from whence cometh my help.",
        "2": "My help cometh from the LORD, which made heaven and earth.",
      },
    },
    Proverbs: {
      "3": {
        "5": "Trust in the LORD with all thine heart; and lean not unto thine own understanding.",
        "6": "In all thy ways acknowledge him, and he shall direct thy paths.",
      },
    },
    Isaiah: {
      "40": {
        "31": "But they that wait upon the LORD shall renew their strength; they shall mount up with wings as eagles; they shall run, and not be weary; and they shall walk, and not faint.",
      },
    },
    Jeremiah: {
      "29": {
        "11": "For I know the thoughts that I think toward you, saith the LORD, thoughts of peace, and not of evil, to give you an expected end.",
      },
    },
    Matthew: {
      "28": {
        "18": "And Jesus came and spake unto them, saying, All power is given unto me in heaven and in earth.",
        "19": "Go ye therefore, and teach all nations, baptizing them in the name of the Father, and of the Son, and of the Holy Ghost:",
        "20": "Teaching them to observe all things whatsoever I have commanded you: and, lo, I am with you alway, even unto the end of the world. Amen.",
      },
    },
    John: {
      "3": {
        "16": "For God so loved the world, that he gave his only begotten Son, that whosoever believeth in him should not perish, but have everlasting life.",
        "17": "For God sent not his Son into the world to condemn the world; but that the world through him might be saved.",
      },
    },
    Romans: {
      "8": {
        "28": "And we know that all things work together for good to them that love God, to them who are the called according to his purpose.",
        "29": "For whom he did foreknow, he also did predestinate to be conformed to the image of his Son, that he might be the firstborn among many brethren.",
        "30": "Moreover whom he did predestinate, them he also called: and whom he called, them he also justified: and whom he justified, them he also glorified.",
      },
    },
    "1 Corinthians": {
      "13": {
        "4": "Charity suffereth long, and is kind; charity envieth not; charity vaunteth not itself, is not puffed up,",
        "5": "Doth not behave itself unseemly, seeketh not her own, is not easily provoked, thinketh no evil;",
        "6": "Rejoiceth not in iniquity, but rejoiceth in the truth;",
        "7": "Beareth all things, believeth all things, hopeth all things, endureth all things.",
      },
    },
    Ephesians: {
      "2": {
        "8": "For by grace are ye saved through faith; and that not of yourselves: it is the gift of God:",
        "9": "Not of works, lest any man should boast.",
      },
    },
    Philippians: {
      "4": {
        "6": "Be careful for nothing; but in every thing by prayer and supplication with thanksgiving let your requests be made known unto God.",
        "7": "And the peace of God, which passeth all understanding, shall keep your hearts and minds through Christ Jesus.",
      },
    },
  },
};

export function lookupScriptureInDataset(
  refInput: string | ParsedScriptureReference,
  dataset: BibleDataset = STARTER_BIBLE_DATASET
): { reference: ParsedScriptureReference; verses: ScriptureVerseEntry[] } | null {
  const ref =
    typeof refInput === "string" ? parseScriptureReference(refInput) : refInput;
  if (!ref) return null;

  const bookData = dataset.books[ref.book];
  if (!bookData) return null;
  const chapterData = bookData[String(ref.chapter)];
  if (!chapterData) return null;

  const availableVerseNums = Object.keys(chapterData)
    .map((k) => Number.parseInt(k, 10))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b);

  const endVerse =
    ref.endVerse === null
      ? availableVerseNums[availableVerseNums.length - 1] || ref.startVerse
      : ref.endVerse;

  const verses: ScriptureVerseEntry[] = [];
  for (const vNum of availableVerseNums) {
    if (vNum >= ref.startVerse && vNum <= endVerse) {
      const text = chapterData[String(vNum)];
      if (text) verses.push({ verse: vNum, text });
    }
  }

  if (verses.length === 0) return null;

  const translation = ref.translation || dataset.translation;
  const firstV = verses[0].verse;
  const lastV = verses[verses.length - 1].verse;
  const versePart = firstV === lastV ? `${firstV}` : `${firstV}-${lastV}`;

  return {
    reference: {
      ...ref,
      startVerse: firstV,
      endVerse: lastV,
      translation,
      normalizedRef: `${ref.book} ${ref.chapter}:${versePart} (${translation})`,
    },
    verses,
  };
}

// ---------------------------------------------------------------------------
// Auto-Paginator (Sentence / Clause Boundary Aware)
// ---------------------------------------------------------------------------

function splitAtBestBoundary(text: string, maxChars: number): [string, string] {
  if (text.length <= maxChars) return [text.trim(), ""];

  const slice = text.slice(0, maxChars + 1);

  // 1. Prefer sentence boundary (. ! ?)
  const sentenceMatch = Math.max(
    slice.lastIndexOf(". "),
    slice.lastIndexOf("! "),
    slice.lastIndexOf("? ")
  );
  if (sentenceMatch >= Math.floor(maxChars * 0.45)) {
    return [text.slice(0, sentenceMatch + 1).trim(), text.slice(sentenceMatch + 1).trim()];
  }

  // 2. Prefer clause boundary (; : ,)
  const clauseMatch = Math.max(
    slice.lastIndexOf("; "),
    slice.lastIndexOf(": "),
    slice.lastIndexOf(", ")
  );
  if (clauseMatch >= Math.floor(maxChars * 0.45)) {
    return [text.slice(0, clauseMatch + 1).trim(), text.slice(clauseMatch + 1).trim()];
  }

  // 3. Fall back to word boundary
  const spaceMatch = slice.lastIndexOf(" ");
  if (spaceMatch > 0) {
    return [text.slice(0, spaceMatch).trim(), text.slice(spaceMatch + 1).trim()];
  }

  return [text.slice(0, maxChars).trim(), text.slice(maxChars).trim()];
}

function wrapTextIntoLines(text: string, charsPerLine: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= charsPerLine) {
      current += ` ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Splits a long passage cleanly at sentence/clause boundaries respecting the
 * configured max character and line budgets per slide.
 */
export function paginateScriptureText(
  referenceLabel: string,
  passageText: string,
  options?: PaginateScriptureOptions
): PresentationSlideFrame[] {
  const maxLines = Math.max(1, options?.maxLinesPerSlide ?? 4);
  const charsPerLine = Math.max(20, options?.charsPerLine ?? 56);
  const maxChars = Math.max(40, options?.maxCharsPerSlide ?? maxLines * charsPerLine);
  const queueItemId = options?.queueItemId || `scripture_${Date.now().toString(36)}`;

  const cleaned = passageText.replace(/\s+/g, " ").trim();
  if (!cleaned) return [];

  const chunks: string[] = [];
  let remaining = cleaned;
  while (remaining.length > 0) {
    const [head, tail] = splitAtBestBoundary(remaining, maxChars);
    if (!head) break;
    chunks.push(head);
    remaining = tail;
  }

  // Ensure each chunk also respects maxLinesPerSlide after line wrapping
  const slideLinesList: string[][] = [];
  for (const chunk of chunks) {
    const wrapped = wrapTextIntoLines(chunk, charsPerLine);
    for (let i = 0; i < wrapped.length; i += maxLines) {
      slideLinesList.push(wrapped.slice(i, i + maxLines));
    }
  }

  const total = slideLinesList.length;
  return slideLinesList.map((lines, idx) => ({
    frameId: `${queueItemId}:scr:${idx}`,
    queueItemId,
    kind: "scripture",
    itemTitle: referenceLabel,
    blockLabel: total > 1 ? `${referenceLabel} (${idx + 1}/${total})` : referenceLabel,
    lines,
    footer: referenceLabel,
    slideIndex: idx,
    totalSlidesInItem: total,
  }));
}

export function paginateScriptureVerses(
  referenceLabel: string,
  verses: ScriptureVerseEntry[],
  options?: PaginateScriptureOptions
): PresentationSlideFrame[] {
  const showNumbers = options?.showVerseNumbers !== false;
  const combined = verses
    .map((v) => (showNumbers ? `${v.verse} ${v.text.trim()}` : v.text.trim()))
    .join(" ");
  return paginateScriptureText(referenceLabel, combined, options);
}

// ---------------------------------------------------------------------------
// VideoPsalm / Local JSON Bible Parser
// ---------------------------------------------------------------------------

/**
 * Parses either a VideoPsalm `.json` Bible file (`{ Text, Abbreviation, Books: [{ Text, Chapters: [{ Verses: [{ Text }] }] }] }`)
 * or a normalized `BibleDataset` JSON file into a `BibleDataset` ready for IndexedDB storage.
 */
export function parseVideoPsalmBibleJson(raw: string): BibleDataset {
  const sanitized = sanitizeVideoPsalmJson(raw);
  const parsed = JSON.parse(sanitized) as Record<string, unknown>;

  // Already in normalized BibleDataset format
  if (parsed.books && typeof parsed.books === "object" && !Array.isArray(parsed.books)) {
    return {
      translation:
        typeof parsed.translation === "string" && parsed.translation.trim()
          ? parsed.translation.trim().toUpperCase()
          : "CUSTOM",
      name:
        typeof parsed.name === "string" && parsed.name.trim()
          ? parsed.name.trim()
          : "Imported Bible",
      books: parsed.books as Record<string, Record<string, Record<string, string>>>,
    };
  }

  // VideoPsalm Bible format: { Text, Abbreviation, Books: [...] }
  const booksList = Array.isArray(parsed.Books) ? parsed.Books : [];
  const books: Record<string, Record<string, Record<string, string>>> = {};

  for (const rawBook of booksList) {
    if (!rawBook || typeof rawBook !== "object") continue;
    const bookObj = rawBook as Record<string, unknown>;
    const rawName = String(bookObj.Text || bookObj.Name || "").trim();
    const canonicalName = resolveCanonicalBookName(rawName) || rawName;
    if (!canonicalName) continue;

    const chapters = Array.isArray(bookObj.Chapters) ? bookObj.Chapters : [];
    const chapterMap: Record<string, Record<string, string>> = {};

    chapters.forEach((rawChap, chapIdx) => {
      if (!rawChap || typeof rawChap !== "object") return;
      const chapObj = rawChap as Record<string, unknown>;
      const chapNum =
        typeof chapObj.ID === "number" && chapObj.ID > 0 ? chapObj.ID : chapIdx + 1;
      const verses = Array.isArray(chapObj.Verses) ? chapObj.Verses : [];
      const verseMap: Record<string, string> = {};

      verses.forEach((rawVerse, verseIdx) => {
        if (!rawVerse || typeof rawVerse !== "object") return;
        const verseObj = rawVerse as Record<string, unknown>;
        const verseNum =
          typeof verseObj.ID === "number" && verseObj.ID > 0 ? verseObj.ID : verseIdx + 1;
        const text = String(verseObj.Text || "").trim();
        if (text) {
          verseMap[String(verseNum)] = text;
        }
      });

      if (Object.keys(verseMap).length > 0) {
        chapterMap[String(chapNum)] = verseMap;
      }
    });

    if (Object.keys(chapterMap).length > 0) {
      books[canonicalName] = chapterMap;
    }
  }

  return {
    translation: String(parsed.Abbreviation || parsed.Text || "VP").trim().toUpperCase(),
    name: String(parsed.Text || parsed.Name || "VideoPsalm Bible").trim(),
    books,
  };
}
