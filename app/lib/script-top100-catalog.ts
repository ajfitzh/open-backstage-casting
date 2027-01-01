export type Top100ScriptCategory = "musical" | "play";
export type Top100ScriptLicensing = "public_domain" | "licensed";

export interface Top100ScriptEntry {
  rank: number;
  title: string;
  author: string;
  category: Top100ScriptCategory;
  licensing: Top100ScriptLicensing;
  era: string;
  castHint: string;
  aliases?: string[];
}

export interface Top100MatchedEntry extends Top100ScriptEntry {
  inLibrary: boolean;
  matchedSource: string | null;
}

export interface Top100ChecklistResult {
  items: Top100MatchedEntry[];
  matched: Top100MatchedEntry[];
  missing: Top100MatchedEntry[];
  foundCount: number;
  totalCount: number;
  publicDomainCount: number;
  publicDomainFoundCount: number;
}

/**
 * Curated Top 100 high-school & community-theater script checklist.
 * Clearly marks Public Domain works (safe to fetch freely from Project Gutenberg,
 * Wikisource, or Internet Archive) vs. Licensed works (use your theater's own
 * legally purchased/rented PDF).
 */
export const TOP_100_SCRIPTS: ReadonlyArray<Top100ScriptEntry> = [
  // --- 1–20: High-School & Community Musical Staples (Licensed) ---
  { rank: 1, title: "The Wizard of Oz", author: "L. Frank Baum / Harold Arlen & E.Y. Harburg", category: "musical", licensing: "licensed", era: "1939/RSC", castHint: "Large ensemble", aliases: ["wizard-of-oz", "wizardofoz-script"] },
  { rank: 2, title: "You're a Good Man, Charlie Brown", author: "Clark Gesner", category: "musical", licensing: "licensed", era: "1967", castHint: "6 principal (expandable)", aliases: ["charlie brown", "charlie-brown", "good man charlie brown"] },
  { rank: 3, title: "The Sound of Music", author: "Rodgers & Hammerstein", category: "musical", licensing: "licensed", era: "1959", castHint: "Large cast + youth", aliases: ["sound-of-music"] },
  { rank: 4, title: "Oklahoma!", author: "Rodgers & Hammerstein", category: "musical", licensing: "licensed", era: "1943", castHint: "Large ensemble" },
  { rank: 5, title: "Fiddler on the Roof", author: "Jerry Bock, Sheldon Harnick & Joseph Stein", category: "musical", licensing: "licensed", era: "1964", castHint: "Large ensemble", aliases: ["fiddler"] },
  { rank: 6, title: "Into the Woods", author: "Stephen Sondheim & James Lapine", category: "musical", licensing: "licensed", era: "1987", castHint: "18–25 flexible", aliases: ["into-the-woods"] },
  { rank: 7, title: "Little Shop of Horrors", author: "Alan Menken & Howard Ashman", category: "musical", licensing: "licensed", era: "1982", castHint: "8–15 cast", aliases: ["little-shop"] },
  { rank: 8, title: "Guys and Dolls", author: "Frank Loesser, Jo Swerling & Abe Burrows", category: "musical", licensing: "licensed", era: "1950", castHint: "Large ensemble" },
  { rank: 9, title: "Annie", author: "Charles Strouse, Martin Charnin & Thomas Meehan", category: "musical", licensing: "licensed", era: "1977", castHint: "Large + youth ensemble" },
  { rank: 10, title: "White Christmas", author: "Irving Berlin", category: "musical", licensing: "licensed", era: "1954/2004", castHint: "Large ensemble", aliases: ["white-christmas", "irving berlin white christmas"] },
  { rank: 11, title: "Grease", author: "Jim Jacobs & Warren Casey", category: "musical", licensing: "licensed", era: "1971", castHint: "17+ cast" },
  { rank: 12, title: "Mamma Mia!", author: "Benny Andersson, Björn Ulvaeus & Catherine Johnson", category: "musical", licensing: "licensed", era: "1999", castHint: "Large ensemble", aliases: ["mamma-mia"] },
  { rank: 13, title: "The Music Man", author: "Meredith Willson", category: "musical", licensing: "licensed", era: "1957", castHint: "Large community cast", aliases: ["music-man"] },
  { rank: 14, title: "West Side Story", author: "Leonard Bernstein, Stephen Sondheim & Arthur Laurents", category: "musical", licensing: "licensed", era: "1957", castHint: "Large dance ensemble" },
  { rank: 15, title: "Beauty and the Beast", author: "Alan Menken, Howard Ashman, Tim Rice & Linda Woolverton", category: "musical", licensing: "licensed", era: "1994", castHint: "Large ensemble", aliases: ["beauty-and-the-beast"] },
  { rank: 16, title: "The Lion King Jr.", author: "Elton John, Tim Rice & Roger Allers", category: "musical", licensing: "licensed", era: "1997", castHint: "Large youth ensemble", aliases: ["lion-king", "lion king"] },
  { rank: 17, title: "High School Musical", author: "David Simpatico / Matthew Gerrard", category: "musical", licensing: "licensed", era: "2006", castHint: "Large youth ensemble", aliases: ["hs musical", "hsm", "high-school-musical"] },
  { rank: 18, title: "Shrek The Musical", author: "Jeanine Tesori & David Lindsay-Abaire", category: "musical", licensing: "licensed", era: "2008", castHint: "Large ensemble", aliases: ["shrek"] },
  { rank: 19, title: "Seussical", author: "Stephen Flaherty & Lynn Ahrens", category: "musical", licensing: "licensed", era: "2000", castHint: "Flexible large cast" },
  { rank: 20, title: "Matilda The Musical", author: "Tim Minchin & Dennis Kelly", category: "musical", licensing: "licensed", era: "2010", castHint: "Large + youth ensemble", aliases: ["matilda"] },

  // --- 21–40: More Modern & Golden-Age Musical Favorites (Licensed) ---
  { rank: 21, title: "Newsies", author: "Alan Menken, Jack Feldman & Harvey Fierstein", category: "musical", licensing: "licensed", era: "2012", castHint: "Large dance ensemble" },
  { rank: 22, title: "The Addams Family", author: "Andrew Lippa, Marshall Brickman & Rick Elice", category: "musical", licensing: "licensed", era: "2010", castHint: "10 principal + ensemble", aliases: ["addams-family"] },
  { rank: 23, title: "Sweeney Todd", author: "Stephen Sondheim & Hugh Wheeler", category: "musical", licensing: "licensed", era: "1979", castHint: "Large ensemble" },
  { rank: 24, title: "Les Misérables", author: "Claude-Michel Schönberg, Alain Boublil & Herbert Kretzmer", category: "musical", licensing: "licensed", era: "1980", castHint: "Large ensemble", aliases: ["les miserables", "les-mis", "les mis"] },
  { rank: 25, title: "Chicago", author: "John Kander, Fred Ebb & Bob Fosse", category: "musical", licensing: "licensed", era: "1975", castHint: "Large dance ensemble" },
  { rank: 26, title: "Cabaret", author: "John Kander, Fred Ebb & Joe Masteroff", category: "musical", licensing: "licensed", era: "1966", castHint: "Large ensemble" },
  { rank: 27, title: "Legally Blonde", author: "Laurence O'Keefe, Nell Benjamin & Heather Hach", category: "musical", licensing: "licensed", era: "2007", castHint: "Large ensemble" },
  { rank: 28, title: "Mean Girls (High School Version)", author: "Jeff Richmond, Nell Benjamin & Tina Fey", category: "musical", licensing: "licensed", era: "2018", castHint: "Large ensemble", aliases: ["mean girls", "mean-girls"] },
  { rank: 29, title: "Hadestown (Teen Edition)", author: "Anaïs Mitchell", category: "musical", licensing: "licensed", era: "2019", castHint: "15–25 flexible", aliases: ["hadestown"] },
  { rank: 30, title: "Something Rotten!", author: "Wayne Kirkpatrick, Karey Kirkpatrick & John O'Farrell", category: "musical", licensing: "licensed", era: "2015", castHint: "Large ensemble" },
  { rank: 31, title: "The Drowsy Chaperone", author: "Lisa Lambert, Greg Morrison, Bob Martin & Don McKellar", category: "musical", licensing: "licensed", era: "2006", castHint: "12–20 cast" },
  { rank: 32, title: "Anything Goes", author: "Cole Porter", category: "musical", licensing: "licensed", era: "1934", castHint: "Large ensemble" },
  { rank: 33, title: "Singin' in the Rain", author: "Nacio Herb Brown, Arthur Freed, Betty Comden & Adolph Green", category: "musical", licensing: "licensed", era: "1952/1983", castHint: "Large dance ensemble" },
  { rank: 34, title: "My Fair Lady", author: "Lerner & Loewe", category: "musical", licensing: "licensed", era: "1956", castHint: "Large ensemble" },
  { rank: 35, title: "Hello, Dolly!", author: "Jerry Herman & Michael Stewart", category: "musical", licensing: "licensed", era: "1964", castHint: "Large ensemble" },
  { rank: 36, title: "South Pacific", author: "Rodgers & Hammerstein", category: "musical", licensing: "licensed", era: "1949", castHint: "Large ensemble" },
  { rank: 37, title: "The King and I", author: "Rodgers & Hammerstein", category: "musical", licensing: "licensed", era: "1951", castHint: "Large ensemble" },
  { rank: 38, title: "Godspell", author: "Stephen Schwartz & John-Michael Tebelak", category: "musical", licensing: "licensed", era: "1971", castHint: "10+ ensemble" },
  { rank: 39, title: "Joseph and the Amazing Technicolor Dreamcoat", author: "Andrew Lloyd Webber & Tim Rice", category: "musical", licensing: "licensed", era: "1968", castHint: "Large ensemble + choir", aliases: ["joseph", "dreamcoat"] },
  { rank: 40, title: "Pippin", author: "Stephen Schwartz & Roger O. Hirson", category: "musical", licensing: "licensed", era: "1972", castHint: "Flexible ensemble" },

  // --- 41–55: Public-Domain Comic Operas & Early Musicals ---
  { rank: 41, title: "The Pirates of Penzance", author: "W.S. Gilbert & Arthur Sullivan", category: "musical", licensing: "public_domain", era: "1879", castHint: "Large ensemble", aliases: ["pirates-of-penzance"] },
  { rank: 42, title: "H.M.S. Pinafore", author: "W.S. Gilbert & Arthur Sullivan", category: "musical", licensing: "public_domain", era: "1878", castHint: "Large ensemble", aliases: ["hms-pinafore", "pinafore"] },
  { rank: 43, title: "The Mikado", author: "W.S. Gilbert & Arthur Sullivan", category: "musical", licensing: "public_domain", era: "1885", castHint: "Large ensemble", aliases: ["mikado"] },
  { rank: 44, title: "Trial by Jury", author: "W.S. Gilbert & Arthur Sullivan", category: "musical", licensing: "public_domain", era: "1875", castHint: "Medium ensemble (one-act)" },
  { rank: 45, title: "Iolanthe", author: "W.S. Gilbert & Arthur Sullivan", category: "musical", licensing: "public_domain", era: "1882", castHint: "Large ensemble" },
  { rank: 46, title: "The Gondoliers", author: "W.S. Gilbert & Arthur Sullivan", category: "musical", licensing: "public_domain", era: "1889", castHint: "Large ensemble" },
  { rank: 47, title: "Patience", author: "W.S. Gilbert & Arthur Sullivan", category: "musical", licensing: "public_domain", era: "1881", castHint: "Large ensemble" },
  { rank: 48, title: "The Beggar's Opera", author: "John Gay", category: "musical", licensing: "public_domain", era: "1728", castHint: "15+ cast" },
  { rank: 49, title: "Babes in Toyland", author: "Victor Herbert & Glen MacDonough", category: "musical", licensing: "public_domain", era: "1903", castHint: "Large family ensemble" },
  { rank: 50, title: "The Merry Widow", author: "Franz Lehár", category: "musical", licensing: "public_domain", era: "1905", castHint: "Large ensemble" },

  // --- 51–80: Public-Domain Classic Plays (Immediate Legal PDF Scan Pool) ---
  { rank: 51, title: "She Stoops to Conquer", author: "Oliver Goldsmith", category: "play", licensing: "public_domain", era: "1773", castHint: "10–15 cast", aliases: ["she-stoops-to-conquer", "she-stoops"] },
  { rank: 52, title: "A Midsummer Night's Dream", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1595", castHint: "15–25 flexible", aliases: ["midsummer", "midsummer-nights-dream"] },
  { rank: 53, title: "Romeo and Juliet", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1597", castHint: "18+ cast", aliases: ["romeo-and-juliet"] },
  { rank: 54, title: "Hamlet", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1601", castHint: "15+ cast" },
  { rank: 55, title: "Macbeth", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1606", castHint: "15+ cast" },
  { rank: 56, title: "Twelfth Night", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1601", castHint: "12–16 cast", aliases: ["twelfth-night"] },
  { rank: 57, title: "Much Ado About Nothing", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1598", castHint: "14–18 cast", aliases: ["much-ado"] },
  { rank: 58, title: "The Tempest", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1611", castHint: "12–18 cast" },
  { rank: 59, title: "As You Like It", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1599", castHint: "16–20 cast" },
  { rank: 60, title: "Julius Caesar", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1599", castHint: "20+ cast" },
  { rank: 61, title: "The Taming of the Shrew", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1592", castHint: "14–18 cast" },
  { rank: 62, title: "Othello", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1603", castHint: "10–14 cast" },
  { rank: 63, title: "King Lear", author: "William Shakespeare", category: "play", licensing: "public_domain", era: "1606", castHint: "15+ cast" },
  { rank: 64, title: "The Importance of Being Earnest", author: "Oscar Wilde", category: "play", licensing: "public_domain", era: "1895", castHint: "9 cast", aliases: ["importance-of-being-earnest", "earnest"] },
  { rank: 65, title: "An Ideal Husband", author: "Oscar Wilde", category: "play", licensing: "public_domain", era: "1895", castHint: "12–15 cast" },
  { rank: 66, title: "Pygmalion", author: "George Bernard Shaw", category: "play", licensing: "public_domain", era: "1913", castHint: "12–15 cast" },
  { rank: 67, title: "Arms and the Man", author: "George Bernard Shaw", category: "play", licensing: "public_domain", era: "1894", castHint: "8 cast" },
  { rank: 68, title: "A Doll's House", author: "Henrik Ibsen", category: "play", licensing: "public_domain", era: "1879", castHint: "8–11 cast", aliases: ["dolls-house"] },
  { rank: 69, title: "Hedda Gabler", author: "Henrik Ibsen", category: "play", licensing: "public_domain", era: "1890", castHint: "7 cast" },
  { rank: 70, title: "An Enemy of the People", author: "Henrik Ibsen", category: "play", licensing: "public_domain", era: "1882", castHint: "10+ cast" },
  { rank: 71, title: "The Cherry Orchard", author: "Anton Chekhov", category: "play", licensing: "public_domain", era: "1904", castHint: "12–16 cast" },
  { rank: 72, title: "The Seagull", author: "Anton Chekhov", category: "play", licensing: "public_domain", era: "1896", castHint: "10–13 cast" },
  { rank: 73, title: "Three Sisters", author: "Anton Chekhov", category: "play", licensing: "public_domain", era: "1901", castHint: "14 cast" },
  { rank: 74, title: "Uncle Vanya", author: "Anton Chekhov", category: "play", licensing: "public_domain", era: "1899", castHint: "9 cast" },
  { rank: 75, title: "Antigone", author: "Sophocles", category: "play", licensing: "public_domain", era: "441 BCE", castHint: "8+ chorus" },
  { rank: 76, title: "Oedipus Rex", author: "Sophocles", category: "play", licensing: "public_domain", era: "429 BCE", castHint: "8+ chorus" },
  { rank: 77, title: "Medea", author: "Euripides", category: "play", licensing: "public_domain", era: "431 BCE", castHint: "7+ chorus" },
  { rank: 78, title: "Lysistrata", author: "Aristophanes", category: "play", licensing: "public_domain", era: "411 BCE", castHint: "12+ chorus" },
  { rank: 79, title: "Tartuffe", author: "Molière", category: "play", licensing: "public_domain", era: "1664", castHint: "12 cast" },
  { rank: 80, title: "The Imaginary Invalid", author: "Molière", category: "play", licensing: "public_domain", era: "1673", castHint: "12 cast" },

  // --- 81–90: More Public-Domain Stage Classics ---
  { rank: 81, title: "Cyrano de Bergerac", author: "Edmond Rostand", category: "play", licensing: "public_domain", era: "1897", castHint: "Large ensemble" },
  { rank: 82, title: "The School for Scandal", author: "Richard Brinsley Sheridan", category: "play", licensing: "public_domain", era: "1777", castHint: "15+ cast" },
  { rank: 83, title: "The Rivals", author: "Richard Brinsley Sheridan", category: "play", licensing: "public_domain", era: "1775", castHint: "12 cast" },
  { rank: 84, title: "Dr. Faustus", author: "Christopher Marlowe", category: "play", licensing: "public_domain", era: "1592", castHint: "12+ flexible" },
  { rank: 85, title: "A Christmas Carol (Stage Adaptation)", author: "Charles Dickens", category: "play", licensing: "public_domain", era: "1843", castHint: "Large flexible cast", aliases: ["christmas carol", "christmas-carol"] },
  { rank: 86, title: "Peter Pan (The Boy Who Wouldn't Grow Up)", author: "J.M. Barrie", category: "play", licensing: "public_domain", era: "1904", castHint: "Large cast", aliases: ["peter pan", "peter-pan"] },
  { rank: 87, title: "Trifles", author: "Susan Glaspell", category: "play", licensing: "public_domain", era: "1916", castHint: "5 cast (one-act)" },
  { rank: 88, title: "The Proposal", author: "Anton Chekhov", category: "play", licensing: "public_domain", era: "1888", castHint: "3 cast (one-act)" },
  { rank: 89, title: "The Bear (The Boor)", author: "Anton Chekhov", category: "play", licensing: "public_domain", era: "1888", castHint: "3 cast (one-act)", aliases: ["the bear", "the boor"] },
  { rank: 90, title: "Riders to the Sea", author: "J.M. Synge", category: "play", licensing: "public_domain", era: "1904", castHint: "5+ cast (one-act)" },

  // --- 91–100: Iconic Licensed Plays for High Schools & Community Theaters ---
  { rank: 91, title: "Our Town", author: "Thornton Wilder", category: "play", licensing: "licensed", era: "1938", castHint: "17–25 flexible", aliases: ["our-town"] },
  { rank: 92, title: "The Crucible", author: "Arthur Miller", category: "play", licensing: "licensed", era: "1953", castHint: "20+ cast" },
  { rank: 93, title: "12 Angry Jurors", author: "Reginald Rose / Sherman Sergel", category: "play", licensing: "licensed", era: "1954", castHint: "12–14 cast", aliases: ["12 angry men", "twelve angry men", "twelve angry jurors"] },
  { rank: 94, title: "Arsenic and Old Lace", author: "Joseph Kesselring", category: "play", licensing: "licensed", era: "1941", castHint: "14 cast" },
  { rank: 95, title: "You Can't Take It With You", author: "Moss Hart & George S. Kaufman", category: "play", licensing: "licensed", era: "1936", castHint: "19 cast" },
  { rank: 96, title: "Noises Off", author: "Michael Frayn", category: "play", licensing: "licensed", era: "1982", castHint: "9 cast" },
  { rank: 97, title: "Almost, Maine", author: "John Cariani", category: "play", licensing: "licensed", era: "2004", castHint: "4–19 flexible", aliases: ["almost-maine"] },
  { rank: 98, title: "The Diary of Anne Frank", author: "Frances Goodrich, Albert Hackett & Wendy Kesselman", category: "play", licensing: "licensed", era: "1955", castHint: "10 cast" },
  { rank: 99, title: "A Raisin in the Sun", author: "Lorraine Hansberry", category: "play", licensing: "licensed", era: "1959", castHint: "11 cast" },
  { rank: 100, title: "The Diviners", author: "Jim Leonard Jr.", category: "play", licensing: "licensed", era: "1980", castHint: "11 cast", aliases: ["the-diviners", "diviners"] },
];

export function normalizeScriptKey(value: string): string {
  return String(value || "")
    .toLowerCase()
    .replace(/\.(pdf|json|txt|md)$/i, "")
    .replace(/\b(script|full|draft|copy|backup|high\s+school\s+version|teen\s+edition|stage\s+adaptation|the\s+musical)\b/gi, " ")
    .replace(/^(the|a|an)\s+/i, "")
    .replace(/[^a-z0-9]+/g, "");
}

function buildEntryKeys(entry: Top100ScriptEntry): string[] {
  const keys = [normalizeScriptKey(entry.title)];
  for (const alias of entry.aliases ?? []) {
    keys.push(normalizeScriptKey(alias));
  }
  return Array.from(new Set(keys.filter((k) => k.length >= 4)));
}

/**
 * Matches the curated Top 100 list against existing script titles/slugs from
 * `org_script_library` and Spaces `scripts/*.json`.
 */
export function matchTop100Checklist(
  existingSources: ReadonlyArray<string>,
  entries: ReadonlyArray<Top100ScriptEntry> = TOP_100_SCRIPTS
): Top100ChecklistResult {
  const normalizedSources = existingSources
    .map((raw) => ({ raw: String(raw || "").trim(), key: normalizeScriptKey(raw) }))
    .filter((s) => s.raw.length > 0 && s.key.length >= 4);

  const items: Top100MatchedEntry[] = entries.map((entry) => {
    const candidateKeys = buildEntryKeys(entry);
    let matchedSource: string | null = null;

    for (const source of normalizedSources) {
      if (candidateKeys.some((k) => source.key === k || source.key.includes(k) || (source.key.length >= 7 && k.includes(source.key)))) {
        matchedSource = source.raw;
        break;
      }
    }

    return {
      ...entry,
      inLibrary: matchedSource !== null,
      matchedSource,
    };
  });

  const matched = items.filter((i) => i.inLibrary);
  const missing = items.filter((i) => !i.inLibrary);
  const publicDomainItems = items.filter((i) => i.licensing === "public_domain");

  return {
    items,
    matched,
    missing,
    foundCount: matched.length,
    totalCount: items.length,
    publicDomainCount: publicDomainItems.length,
    publicDomainFoundCount: publicDomainItems.filter((i) => i.inLibrary).length,
  };
}

/**
 * Generates a copy-paste prompt for a local AI assistant to locate a single script PDF
 * (respecting copyright: public-domain sources for PD titles, owned files for licensed titles)
 * and upload it to OpenBackstage so it auto-checks off.
 */
export function buildSingleScriptAiPrompt(entry: Top100ScriptEntry, tenant: string): string {
  const sourceRule =
    entry.licensing === "public_domain"
      ? "This title is Public Domain. Find a clean, complete PDF from Project Gutenberg, Wikisource, or Internet Archive (archive.org)."
      : "This title is Licensed/Copyrighted. Do NOT pirate or download unauthorized copies. Search only my local folders/Google Drive for a legally purchased or rented PDF copy we already own.";

  return [
    `Help me ingest "${entry.title}" by ${entry.author} (${entry.category}, ${entry.licensing === "public_domain" ? "Public Domain" : "Licensed"}) into OpenBackstage workspace "${tenant}".`,
    "",
    `1. Source rule: ${sourceRule}`,
    `2. Save/verify the PDF is readable (run OCR if it is a scanned image PDF).`,
    `3. Upload it via /${tenant}/scripts → Scan / Upload (or POST /api/scripts/scan-queue with an admin API token) titled "${entry.title}".`,
    `4. Once it lands in org_script_library or Spaces scripts/*.json, refresh /${tenant}/scripts → Top 100 and confirm "${entry.title}" checks off automatically.`,
  ].join("\n");
}

/**
 * Generates a copy-paste batch prompt for a local AI assistant covering the currently missing titles.
 */
export function buildBatchMissingAiPrompt(
  missing: ReadonlyArray<Top100MatchedEntry>,
  tenant: string,
  options?: { publicDomainOnly?: boolean }
): string {
  const list = options?.publicDomainOnly
    ? missing.filter((m) => m.licensing === "public_domain")
    : missing;

  const lines = list.map(
    (entry) =>
      `- #${entry.rank} ${entry.title} — ${entry.author} [${entry.category}, ${
        entry.licensing === "public_domain" ? "Public Domain" : "Licensed - local owned copy only"
      }]`
  );

  return [
    `You are helping organize the script library for OpenBackstage workspace "${tenant}".`,
    "",
    `Below are ${list.length} missing script(s) from our Top 100 checklist:`,
    "",
    ...(lines.length > 0 ? lines : ["- (None missing in this filter!)"]),
    "",
    "Rules:",
    "- For [Public Domain] titles: you may locate clean, complete PDFs on Project Gutenberg, Wikisource, or Internet Archive (archive.org).",
    "- For [Licensed - local owned copy only] titles: do NOT search the web for unauthorized copies. Only scan my local disk or connected Google Drive for PDFs our theater already owns/licenses.",
    `- Upload each PDF via /${tenant}/scripts → Scan / Upload (or POST /api/scripts/scan-queue with an admin API token) using the exact title above so it checks off automatically on the Top 100 tab.`,
  ].join("\n");
}
