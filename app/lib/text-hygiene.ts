// Pure text hygiene for people names, production titles, and session labels.
//
// Casing is changed only when every letter in the field is the same case.
// Already-mixed values such as McDonald, DeVito, and LaRue are left alone,
// including their internal capitals. All-caps and all-lowercase values are
// title-cased, with Mc / Mac, O'/D', hyphens, initials, and Jr./Sr./II/III/IV.
//
// A 2-letter all-caps first name (AJ, JT, BO) stays as stored when the last
// name is not all-caps. An all-caps row such as JOHN KIN is still title-cased.
//
// When full name is only first and last joined by a space, it is rebuilt from
// the normalized parts so one all-caps or all-lowercase half cannot leave
// full name stale. A custom full name (a middle name, a parenthetical
// nickname, or "Last, First") is not replaced by that concatenation. An
// all-caps or all-lowercase token in a custom full name is recased only when
// it is exactly a first or last name that changed.
//
// Parenthetical nicknames stay intact. Their letters are recased only when
// the whole field is all-caps or all-lowercase.
//
// Session labels are reduced to Fall / Winter / Spring / Summer only when the
// stored value is that season plus an optional year. Other labels are kept.

export type PersonNameCategory = "upper" | "lower" | "comma" | "whitespace";

export type JunkPersonReason = "non-alphabetic" | "placeholder" | "repeated-character";

export interface PersonNameFields {
  firstName: string;
  lastName: string;
  fullName: string;
}

export interface PersonTextRow extends PersonNameFields {
  id: number;
}

export interface PersonTextChange extends PersonNameFields {
  id: number;
  nextFirstName: string;
  nextLastName: string;
  nextFullName: string;
  category: PersonNameCategory;
}

export interface JunkPersonFlag {
  id: number;
  firstName: string;
  lastName: string;
  fullName: string;
  displayName: string;
  reason: JunkPersonReason;
}

export interface ProductionTextRow {
  id: number;
  title: string;
  sessionLabel: string | null;
  masterTitle?: string | null;
}

export interface ProductionTextChange {
  id: number;
  title: string;
  nextTitle: string;
  sessionLabel: string | null;
  nextSessionLabel: string | null;
}

export interface PersonReferenceColumn {
  table: string;
  column: string;
}

const CURLY_SINGLE = /[\u2018\u2019\u2032]/g;
const CURLY_DOUBLE = /[\u201C\u201D\u2033]/g;

const SMALL_TITLE_WORDS = new Set([
  "a",
  "an",
  "the",
  "and",
  "but",
  "or",
  "nor",
  "of",
  "in",
  "on",
  "at",
  "to",
  "for",
  "by",
  "with",
  "from",
  "vs",
  "into",
  "over",
]);

// Kept uppercase inside an otherwise title-cased show title so a fully
// capitalized source does not flatten a real acronym. HONK is a word, not
// an acronym, and is title-cased to Honk.
const TITLE_ACRONYMS = new Set([
  "USA",
  "NYC",
  "UK",
  "CYT",
  "MTI",
  "TYA",
  "PTA",
  "DJ",
  "TV",
  "RSC",
  "DNA",
  "FAQ",
]);

// Mac-capitalization is allowlisted. A length rule would turn Macbeth into MacBeth.
const MAC_SURNAMES = new Set([
  "macallister",
  "macarthur",
  "macbride",
  "maccormick",
  "macdonald",
  "macdonnell",
  "macdougall",
  "macduff",
  "macewan",
  "macfarlane",
  "macgowan",
  "macgregor",
  "machugh",
  "macintyre",
  "mackay",
  "mackenzie",
  "macleod",
  "maclean",
  "macmillan",
  "macneil",
  "macpherson",
  "macrae",
]);

const PLACEHOLDER_NAMES = new Set([
  "asdc",
  "asdc asdc",
  "asdf",
  "asdf asdf",
  "bar",
  "delete",
  "deleted",
  "do not use",
  "fake",
  "foo",
  "n/a",
  "na",
  "none",
  "null",
  "placeholder",
  "qwerty",
  "qwerty qwerty",
  "sample",
  "tba",
  "tbd",
  "temp",
  "test",
  "test person",
  "test test",
  "test user",
  "tester",
  "testing",
  "tmp",
  "unknown",
  "xxx",
  "xxxx",
]);

const SEASON_WITH_OPTIONAL_YEAR = /^(fall|winter|spring|summer)(?:\s+((?:19|20)\d{2}))?$/i;

/** Incoming foreign keys to people.id. The repair script unions this with the live catalog. */
export const KNOWN_PERSON_REFERENCE_COLUMNS: readonly PersonReferenceColumn[] = [
  { table: "people", column: "parent_1_id" },
  { table: "people", column: "parent_2_id" },
  { table: "people", column: "parent_3_id" },
  { table: "password_reset_tokens", column: "person_id" },
  { table: "auditions", column: "performer_id" },
  { table: "assignments", column: "person_id" },
  { table: "signatures", column: "person_id" },
  { table: "student_bios", column: "person_id" },
  { table: "audition_judge_scores", column: "judge_person_id" },
  { table: "message_threads", column: "student_person_id" },
  { table: "message_threads", column: "created_by_person_id" },
  { table: "message_thread_participants", column: "person_id" },
  { table: "messages", column: "sender_person_id" },
  { table: "messages", column: "visible_to_person_id" },
  { table: "message_attachments", column: "uploaded_by_person_id" },
  { table: "message_signup_sheets", column: "created_by_person_id" },
  { table: "message_signup_claims", column: "person_id" },
  { table: "message_signup_claims", column: "student_person_id" },
  { table: "scene_assignments", column: "person_id" },
  { table: "attendance", column: "person_id" },
  { table: "attendance", column: "checked_in_by_id" },
  { table: "conflicts", column: "person_id" },
  { table: "committee_prefs", column: "parent_person_id" },
  { table: "committee_prefs", column: "student_person_id" },
  { table: "committee_reports", column: "submitter_id" },
  { table: "student_show_plots", column: "person_id" },
  { table: "ticket_orders", column: "referred_by_person_id" },
  { table: "show_team", column: "person_id" },
  { table: "staff_interest", column: "person_id" },
  { table: "measurements", column: "person_id" },
  { table: "garment_inventory", column: "assigned_person_id" },
  { table: "classes", column: "teacher_id" },
  { table: "class_enrollments", column: "student_id" },
  { table: "tech_equipment", column: "assigned_person_id" },
];

type LetterCase = "empty" | "upper" | "lower" | "mixed";

function letterCase(value: string): LetterCase {
  let hasUpper = false;
  let hasLower = false;
  for (const ch of value) {
    if (ch.toLowerCase() === ch.toUpperCase()) continue;
    if (ch === ch.toUpperCase()) hasUpper = true;
    else hasLower = true;
  }
  if (!hasUpper && !hasLower) return "empty";
  if (hasUpper && hasLower) return "mixed";
  return hasUpper ? "upper" : "lower";
}

export function normalizeCurlyQuotes(value: string): string {
  return value.replace(CURLY_SINGLE, "'").replace(CURLY_DOUBLE, '"');
}

function collapseWhitespace(value: string): string {
  return value.replace(/\u00A0/g, " ").replace(/\s+/g, " ").trim();
}

function preparePersonName(value: string | null | undefined): string {
  let text = collapseWhitespace(normalizeCurlyQuotes(value ?? ""));
  text = text.replace(/^[,]+/, "").replace(/[,]+$/, "").trim();
  text = text.replace(/\(\s+/g, "(").replace(/\s+\)/g, ")");
  return collapseWhitespace(text);
}

function titleCasePersonToken(token: string): string {
  if (!token) return token;
  if (/^jr\.?$/i.test(token)) return "Jr.";
  if (/^sr\.?$/i.test(token)) return "Sr.";
  if (/^(ii|iii|iv)\.?$/i.test(token)) return token.replace(/\./g, "").toUpperCase();
  if (token.includes("-")) {
    return token.split("-").map((part) => titleCasePersonToken(part)).join("-");
  }
  if (/^(?:[a-z]\.){1,}[a-z]?\.?$/i.test(token) && token.includes(".")) {
    return token.replace(/[a-z]/gi, (ch) => ch.toUpperCase());
  }

  const lower = token.toLowerCase();
  const apostrophe = lower.match(/^([a-z])'([a-z].*)$/);
  if (apostrophe) {
    return `${apostrophe[1].toUpperCase()}'${apostrophe[2][0].toUpperCase()}${apostrophe[2].slice(1)}`;
  }
  if (lower.startsWith("mc") && lower.length >= 4 && /[a-z]/.test(lower[2])) {
    return `Mc${lower[2].toUpperCase()}${lower.slice(3)}`;
  }
  if (MAC_SURNAMES.has(lower)) {
    return `Mac${lower[3].toUpperCase()}${lower.slice(4)}`;
  }
  return lower[0].toUpperCase() + lower.slice(1);
}

function titleCasePersonPhrase(value: string): string {
  const lifted = value.replace(/,\s*(jr\.?|sr\.?|ii|iii|iv)\b/gi, " $1");
  return lifted
    .split(/(\([^)]*\))/g)
    .map((piece) => {
      if (piece.startsWith("(") && piece.endsWith(")")) {
        const inner = piece.slice(1, -1).trim();
        return `(${titleCasePersonPhrase(inner)})`;
      }
      return piece
        .split(" ")
        .map((token) => titleCasePersonToken(token))
        .join(" ");
    })
    .join("");
}

/** Trim, collapse spaces, straighten quotes, and title-case only uniform-case names. */
export function normalizePersonDisplayName(value: string | null | undefined): string {
  const prepared = preparePersonName(value);
  const casing = letterCase(prepared);
  if (casing !== "upper" && casing !== "lower") return prepared;
  return collapseWhitespace(titleCasePersonPhrase(prepared));
}

function isTwoLetterUpperInitial(value: string): boolean {
  return /^[A-Z]{2}$/.test(value);
}

function composedPersonName(firstName: string, lastName: string): string {
  return collapseWhitespace(`${firstName} ${lastName}`);
}

function replaceTokenSequence(tokens: string[], before: string[], after: string[]): string[] {
  if (before.length === 0 || before.some((token) => token.length === 0)) return tokens;
  const next: string[] = [];
  for (let index = 0; index < tokens.length; ) {
    const matches = before.every((token, offset) => tokens[index + offset] === token);
    if (!matches) {
      next.push(tokens[index]);
      index += 1;
      continue;
    }
    next.push(...after);
    index += before.length;
  }
  return next;
}

/**
 * Recase a custom full name only where a whole token (or token sequence) is
 * exactly the first or last name that changed. Longer parts are applied
 * first so a multi-word last name is not broken by also replacing its first
 * word. Parenthetical nicknames are a different token, so they stay put.
 */
function syncChangedNameTokens(
  fullName: string,
  parts: Array<{ before: string; after: string }>
): string {
  const replacements = parts
    .filter((part) => {
      if (!part.before || part.before === part.after) return false;
      const casing = letterCase(part.before);
      return casing === "upper" || casing === "lower";
    })
    .sort((a, b) => b.before.length - a.before.length);

  let tokens = fullName.split(" ");
  for (const part of replacements) {
    tokens = replaceTokenSequence(tokens, part.before.split(" "), part.after.split(" "));
  }
  return tokens.join(" ");
}

export function normalizePersonNameFields(input: {
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
}): PersonNameFields {
  const preparedFirst = preparePersonName(input.firstName);
  const preparedLast = preparePersonName(input.lastName);
  const preparedFull = preparePersonName(input.fullName);
  const firstName =
    isTwoLetterUpperInitial(preparedFirst) && letterCase(preparedLast) !== "upper"
      ? preparedFirst
      : normalizePersonDisplayName(preparedFirst);
  const lastName = normalizePersonDisplayName(preparedLast);
  const nextComposed = composedPersonName(firstName, lastName);

  if (!preparedFull) {
    return { firstName, lastName, fullName: nextComposed };
  }

  const partsChanged = firstName !== preparedFirst || lastName !== preparedLast;
  if (partsChanged && preparedFull === composedPersonName(preparedFirst, preparedLast)) {
    return { firstName, lastName, fullName: nextComposed };
  }

  let fullName = normalizePersonDisplayName(preparedFull);
  if (partsChanged && fullName === preparedFull) {
    fullName = syncChangedNameTokens(fullName, [
      { before: preparedFirst, after: firstName },
      { before: preparedLast, after: lastName },
    ]);
  }
  return { firstName, lastName, fullName };
}

/** Normalize a single display name and split it into first / last / full. */
export function splitPersonName(fullName: string | null | undefined): PersonNameFields {
  const cleaned = normalizePersonDisplayName(fullName);
  if (!cleaned) return { firstName: "", lastName: "", fullName: "" };
  const parts = cleaned.split(" ");
  if (parts.length === 1) return { firstName: parts[0], lastName: "", fullName: parts[0] };
  return {
    firstName: parts[0],
    lastName: parts.slice(1).join(" "),
    fullName: cleaned,
  };
}

export function classifyJunkPersonName(value: string | null | undefined): JunkPersonReason | null {
  const prepared = preparePersonName(value);
  const letters = prepared.replace(/[^A-Za-z]/g, "");
  if (!letters) return "non-alphabetic";
  const key = prepared.toLowerCase().replace(/[^a-z0-9/]+/g, " ").trim();
  if (PLACEHOLDER_NAMES.has(key) || PLACEHOLDER_NAMES.has(key.replace(/\//g, ""))) {
    return "placeholder";
  }
  if (letters.length >= 3 && /^(.)\1+$/i.test(letters)) return "repeated-character";
  return null;
}

/**
 * A row is junk when every name it actually has is a placeholder, gibberish,
 * or non-alphabetic. A real full name keeps the row even if another field is blank.
 */
export function assessJunkPersonRow(row: {
  id: number;
  firstName?: string | null;
  lastName?: string | null;
  fullName?: string | null;
}): JunkPersonFlag | null {
  const firstName = row.firstName ?? "";
  const lastName = row.lastName ?? "";
  const fullName = row.fullName ?? "";
  const combined = [firstName, lastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(" ");
  const fullBlank = !fullName.trim();
  const combinedBlank = !combined.trim();
  const fullReason = fullBlank ? null : classifyJunkPersonName(fullName);
  const combinedReason = combinedBlank ? null : classifyJunkPersonName(combined);

  if (fullBlank && combinedBlank) {
    return {
      id: row.id,
      firstName,
      lastName,
      fullName,
      displayName: "",
      reason: "non-alphabetic",
    };
  }
  if (!fullBlank && !fullReason) return null;
  if (!combinedBlank && !combinedReason) return null;

  return {
    id: row.id,
    firstName,
    lastName,
    fullName,
    displayName: fullName.trim() || combined,
    reason: fullReason || combinedReason || "non-alphabetic",
  };
}

function fieldCategory(before: string, after: string): PersonNameCategory | null {
  if (before === after) return null;
  const casing = letterCase(before);
  if (casing === "upper") return "upper";
  if (casing === "lower") return "lower";
  const beforeCommas = before.match(/,/g)?.length ?? 0;
  const afterCommas = after.match(/,/g)?.length ?? 0;
  if (beforeCommas > afterCommas) return "comma";
  return "whitespace";
}

function rowCategory(
  row: PersonNameFields,
  next: PersonNameFields
): PersonNameCategory | null {
  const categories = [
    fieldCategory(row.firstName, next.firstName),
    fieldCategory(row.lastName, next.lastName),
    fieldCategory(row.fullName, next.fullName),
  ].filter((category): category is PersonNameCategory => category !== null);
  if (categories.length === 0) return null;
  if (categories.includes("upper")) return "upper";
  if (categories.includes("lower")) return "lower";
  if (categories.includes("comma")) return "comma";
  return "whitespace";
}

export function planPersonTextChanges(rows: PersonTextRow[]): PersonTextChange[] {
  const changes: PersonTextChange[] = [];
  for (const row of rows) {
    const next = normalizePersonNameFields(row);
    const category = rowCategory(row, next);
    if (!category) continue;
    changes.push({
      id: row.id,
      firstName: row.firstName,
      lastName: row.lastName,
      fullName: row.fullName,
      nextFirstName: next.firstName,
      nextLastName: next.lastName,
      nextFullName: next.fullName,
      category,
    });
  }
  changes.sort((a, b) => a.id - b.id);
  return changes;
}

export function summarizePersonTextChanges(scanned: number, changes: PersonTextChange[]) {
  return {
    scanned,
    unchanged: scanned - changes.length,
    upper: changes.filter((change) => change.category === "upper").length,
    lower: changes.filter((change) => change.category === "lower").length,
    comma: changes.filter((change) => change.category === "comma").length,
    whitespace: changes.filter((change) => change.category === "whitespace").length,
    wouldUpdate: changes.length,
  };
}

function prepareProductionTitle(value: string | null | undefined): string {
  return collapseWhitespace(normalizeCurlyQuotes(value ?? ""));
}

function titleCaseShowCore(core: string, capitalize: boolean): string {
  const possessive = core.match(/^([A-Za-z]+)'[sS]$/);
  if (possessive && TITLE_ACRONYMS.has(possessive[1].toUpperCase())) {
    return `${possessive[1].toUpperCase()}'s`;
  }
  if (TITLE_ACRONYMS.has(core.toUpperCase()) && /^[A-Za-z]+$/.test(core)) {
    return core.toUpperCase();
  }
  const ordinal = core.match(/^(\d+)([A-Za-z]+)$/);
  if (ordinal) return `${ordinal[1]}${ordinal[2].toLowerCase()}`;
  if (/^(jr|sr)\.?$/i.test(core) || /^(ii|iii|iv)\.?$/i.test(core)) {
    return titleCasePersonToken(core);
  }
  if (!capitalize && SMALL_TITLE_WORDS.has(core.toLowerCase())) return core.toLowerCase();
  return titleCasePersonToken(core);
}

function titleCaseShowToken(token: string, capitalize: boolean): string {
  if (!token) return token;
  if (token.includes("-")) {
    return token
      .split("-")
      .map((part, index) => titleCaseShowToken(part, capitalize || index > 0))
      .join("-");
  }
  const match = token.match(/^([^A-Za-z0-9]*)([A-Za-z0-9][A-Za-z0-9']*)([^A-Za-z0-9]*)$/);
  if (!match) return token;
  return `${match[1]}${titleCaseShowCore(match[2], capitalize)}${match[3]}`;
}

function titleCaseShowPhrase(value: string): string {
  return value
    .split(/(\([^)]*\))/g)
    .map((piece) => {
      if (piece.startsWith("(") && piece.endsWith(")")) {
        return `(${titleCaseShowPhrase(piece.slice(1, -1).trim())})`;
      }
      const present = piece.split(" ");
      return present
        .map((word, index) => {
          if (!word) return word;
          const isEdge = index === 0 || index === present.length - 1;
          return titleCaseShowToken(word, isEdge);
        })
        .join(" ");
    })
    .join("");
}

/**
 * Straighten curly quotes and collapse whitespace.
 * All-caps and all-lowercase titles are title-cased. A mixed-case master show
 * title is used when it matches the production title ignoring case, so an
 * intentional acronym stored on the catalog wins over a guessed title case.
 */
export function normalizeProductionTitle(
  value: string | null | undefined,
  masterTitle?: string | null
): string {
  const prepared = prepareProductionTitle(value);
  if (!prepared) return "";
  const casing = letterCase(prepared);
  if (casing !== "upper" && casing !== "lower") return prepared;

  if (masterTitle) {
    const master = prepareProductionTitle(masterTitle);
    if (
      master &&
      letterCase(master) === "mixed" &&
      master.toLowerCase() === prepared.toLowerCase()
    ) {
      return master;
    }
  }
  return collapseWhitespace(titleCaseShowPhrase(prepared));
}

/**
 * Canonical season word when the label is Fall/Winter/Spring/Summer plus an
 * optional year. Any other label is returned with whitespace collapsed.
 * Blank becomes null. This does not guess a season from a date.
 */
export function normalizeSessionLabel(value: string | null | undefined): string | null {
  if (value == null) return null;
  const cleaned = collapseWhitespace(value);
  if (!cleaned) return null;
  const match = cleaned.match(SEASON_WITH_OPTIONAL_YEAR);
  if (!match) return cleaned;
  const word = match[1];
  return word[0].toUpperCase() + word.slice(1).toLowerCase();
}

export function planProductionTextChanges(rows: ProductionTextRow[]): ProductionTextChange[] {
  const changes: ProductionTextChange[] = [];
  for (const row of rows) {
    const nextTitle = normalizeProductionTitle(row.title, row.masterTitle);
    const nextSessionLabel = normalizeSessionLabel(row.sessionLabel);
    if (nextTitle === row.title && nextSessionLabel === row.sessionLabel) continue;
    changes.push({
      id: row.id,
      title: row.title,
      nextTitle,
      sessionLabel: row.sessionLabel,
      nextSessionLabel,
    });
  }
  changes.sort((a, b) => a.id - b.id);
  return changes;
}

export function summarizeProductionTextChanges(
  scanned: number,
  changes: ProductionTextChange[]
) {
  return {
    scanned,
    unchanged: scanned - changes.length,
    titleUpdates: changes.filter((change) => change.title !== change.nextTitle).length,
    sessionUpdates: changes.filter((change) => change.sessionLabel !== change.nextSessionLabel)
      .length,
    wouldUpdate: changes.length,
  };
}

export function referenceKey(column: PersonReferenceColumn): string {
  return `${column.table}.${column.column}`;
}

export function totalReferenceCount(counts: Record<string, number>): number {
  let total = 0;
  for (const count of Object.values(counts)) total += count;
  return total;
}
