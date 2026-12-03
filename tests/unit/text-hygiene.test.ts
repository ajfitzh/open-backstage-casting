import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { splitFullName } from "../../app/lib/admin-crud-helpers.ts";
import {
  KNOWN_PERSON_REFERENCE_COLUMNS,
  assessJunkPersonRow,
  classifyJunkPersonName,
  normalizePersonDisplayName,
  normalizePersonNameFields,
  normalizeProductionTitle,
  normalizeSessionLabel,
  planPersonTextChanges,
  planProductionTextChanges,
  splitPersonName,
  summarizePersonTextChanges,
  summarizeProductionTextChanges,
  totalReferenceCount,
  type PersonNameFields,
} from "../../app/lib/text-hygiene.ts";

const CURLY_APOSTROPHE = "\u2019";
const CURLY_OPEN = "\u201C";
const CURLY_CLOSE = "\u201D";

function twice<T>(value: T, normalize: (input: T) => T): T {
  return normalize(normalize(value));
}

describe("person name normalization", () => {
  it("title-cases all-caps and all-lowercase names and keeps mixed case", () => {
    assert.equal(normalizePersonDisplayName("  JOHN   SMITH  "), "John Smith");
    assert.equal(normalizePersonDisplayName("mary jane watson"), "Mary Jane Watson");
    assert.equal(normalizePersonDisplayName("McDonald"), "McDonald");
    assert.equal(normalizePersonDisplayName("DeVito"), "DeVito");
    assert.equal(normalizePersonDisplayName("LaRue"), "LaRue");
    assert.equal(normalizePersonDisplayName("devito"), "Devito");
    assert.equal(normalizePersonDisplayName("larue"), "Larue");
  });

  it("handles Mc, Mac, apostrophes, hyphens, initials, and suffixes", () => {
    assert.equal(normalizePersonDisplayName("MCDONALD"), "McDonald");
    assert.equal(normalizePersonDisplayName("mcdonald"), "McDonald");
    assert.equal(normalizePersonDisplayName("MACDONALD"), "MacDonald");
    assert.equal(normalizePersonDisplayName("macdonald"), "MacDonald");
    assert.equal(normalizePersonDisplayName("MACBETH"), "Macbeth");
    assert.equal(normalizePersonDisplayName("macy"), "Macy");
    assert.equal(normalizePersonDisplayName("mack"), "Mack");
    assert.equal(normalizePersonDisplayName("machado"), "Machado");
    assert.equal(normalizePersonDisplayName("o'brien"), "O'Brien");
    assert.equal(normalizePersonDisplayName("O'BRIEN"), "O'Brien");
    assert.equal(normalizePersonDisplayName(`O${CURLY_APOSTROPHE}Brien`), "O'Brien");
    assert.equal(normalizePersonDisplayName("d'angelo"), "D'Angelo");
    assert.equal(normalizePersonDisplayName("mary-jane watson"), "Mary-Jane Watson");
    assert.equal(normalizePersonDisplayName("MARY-JANE WATSON"), "Mary-Jane Watson");
    assert.equal(normalizePersonDisplayName("j.r.r. tolkien"), "J.R.R. Tolkien");
    assert.equal(normalizePersonDisplayName("st. john"), "St. John");
    assert.equal(normalizePersonDisplayName("JOHN SMITH JR"), "John Smith Jr.");
    assert.equal(normalizePersonDisplayName("JOHN SMITH JR."), "John Smith Jr.");
    assert.equal(normalizePersonDisplayName("JOHN SMITH, JR."), "John Smith Jr.");
    assert.equal(normalizePersonDisplayName("ada lovelace iii"), "Ada Lovelace III");
    assert.equal(normalizePersonDisplayName("ada lovelace iv"), "Ada Lovelace IV");
    assert.equal(normalizePersonDisplayName("JOHN Q PUBLIC"), "John Q Public");
  });

  it("trims, collapses spaces, and strips stray commas without reordering Last, First", () => {
    assert.equal(normalizePersonDisplayName("  Jane   Doe  "), "Jane Doe");
    assert.equal(normalizePersonDisplayName("Jane Doe,"), "Jane Doe");
    assert.equal(normalizePersonDisplayName("SMITH,"), "Smith");
    assert.equal(normalizePersonDisplayName("Smith, John"), "Smith, John");
    assert.equal(normalizePersonDisplayName("SMITH, JOHN"), "Smith, John");
  });

  it("leaves parenthetical nicknames intact unless the whole name is one case", () => {
    assert.equal(normalizePersonDisplayName("Mary (Meg) Smith"), "Mary (Meg) Smith");
    assert.equal(normalizePersonDisplayName("Mary (MEG) Smith"), "Mary (MEG) Smith");
    assert.equal(normalizePersonDisplayName("John  ( Johnny )  Smith"), "John (Johnny) Smith");
    assert.equal(normalizePersonDisplayName("JOHN (JOHNNY) SMITH"), "John (Johnny) Smith");
    assert.equal(normalizePersonDisplayName("emma (emmy) jones"), "Emma (Emmy) Jones");
    assert.equal(normalizePersonDisplayName("JOHN (Meg) SMITH"), "JOHN (Meg) SMITH");
  });

  it("is idempotent", () => {
    const samples = [
      "  JOHN   SMITH  ",
      "mary-jane o'brien jr",
      "McDonald",
      "DeVito",
      "LaRue",
      "JOHN (JOHNNY) SMITH",
      "Mary (MEG) Smith",
      "Jane Doe,",
      "ada lovelace iii",
      "macdonald",
      "MACBETH",
    ];
    for (const sample of samples) {
      const once = normalizePersonDisplayName(sample);
      assert.equal(twice(sample, normalizePersonDisplayName), once);
    }
  });

  it("normalizes each stored field and fills a blank full name from the parts", () => {
    assert.deepEqual(
      normalizePersonNameFields({
        firstName: "JOHN",
        lastName: "SMITH",
        fullName: "JOHN SMITH",
      }),
      { firstName: "John", lastName: "Smith", fullName: "John Smith" }
    );
    assert.deepEqual(
      normalizePersonNameFields({ firstName: "Ada", lastName: "Lovelace", fullName: "" }),
      { firstName: "Ada", lastName: "Lovelace", fullName: "Ada Lovelace" }
    );
    assert.deepEqual(splitPersonName("  JOHN   SMITH JR "), {
      firstName: "John",
      lastName: "Smith Jr.",
      fullName: "John Smith Jr.",
    });
    assert.deepEqual(splitFullName("  JOHN   SMITH  "), {
      firstName: "John",
      lastName: "Smith",
      fullName: "John Smith",
    });
    assert.deepEqual(splitFullName("McDonald"), {
      firstName: "McDonald",
      lastName: "",
      fullName: "McDonald",
    });
  });

  it("keeps a 2-letter all-caps first name when the last name is not all-caps", () => {
    const rows = [
      ["AJ", "King"],
      ["BJ", "Elliott"],
      ["BJ", "Mitchem"],
      ["JT", "Stenger"],
      ["TJ", "Simms"],
      ["BO", "Smith"],
    ];
    for (const [firstName, lastName] of rows) {
      assert.deepEqual(
        normalizePersonNameFields({
          firstName,
          lastName,
          fullName: `${firstName} ${lastName}`,
        }),
        { firstName, lastName, fullName: `${firstName} ${lastName}` }
      );
    }
    assert.deepEqual(
      normalizePersonNameFields({ firstName: "  AJ  ", lastName: "King", fullName: "AJ King" }),
      { firstName: "AJ", lastName: "King", fullName: "AJ King" }
    );
    assert.deepEqual(
      normalizePersonNameFields({ firstName: "AJ", lastName: "", fullName: "" }),
      { firstName: "AJ", lastName: "", fullName: "AJ" }
    );
    assert.deepEqual(
      normalizePersonNameFields({ firstName: "jt", lastName: "Stenger", fullName: "jt Stenger" }),
      { firstName: "Jt", lastName: "Stenger", fullName: "Jt Stenger" }
    );
    assert.deepEqual(
      normalizePersonNameFields({ firstName: "AJ", lastName: "KING", fullName: "AJ KING" }),
      { firstName: "Aj", lastName: "King", fullName: "Aj King" }
    );
    assert.deepEqual(
      normalizePersonNameFields({ firstName: "JOHN", lastName: "KIN", fullName: "JOHN KIN" }),
      { firstName: "John", lastName: "Kin", fullName: "John Kin" }
    );
  });

  it("rebuilds fullName when it is only the first and last name and one half changes case", () => {
    const rows: Array<[PersonNameFields, PersonNameFields]> = [
      [
        { firstName: "BeccaJoy", lastName: "MCCABE", fullName: "BeccaJoy MCCABE" },
        { firstName: "BeccaJoy", lastName: "McCabe", fullName: "BeccaJoy McCabe" },
      ],
      [
        { firstName: "Calli", lastName: "KNIGHT", fullName: "Calli KNIGHT" },
        { firstName: "Calli", lastName: "Knight", fullName: "Calli Knight" },
      ],
      [
        { firstName: "camille", lastName: "Ojeda", fullName: "camille Ojeda" },
        { firstName: "Camille", lastName: "Ojeda", fullName: "Camille Ojeda" },
      ],
      [
        { firstName: "Grace", lastName: "wielgoszinski", fullName: "Grace wielgoszinski" },
        { firstName: "Grace", lastName: "Wielgoszinski", fullName: "Grace Wielgoszinski" },
      ],
      [
        { firstName: "REBECCA", lastName: "Snoeyenbos", fullName: "REBECCA Snoeyenbos" },
        { firstName: "Rebecca", lastName: "Snoeyenbos", fullName: "Rebecca Snoeyenbos" },
      ],
      [
        { firstName: "BeccaJoy", lastName: "MCCABE", fullName: "  BeccaJoy   MCCABE  " },
        { firstName: "BeccaJoy", lastName: "McCabe", fullName: "BeccaJoy McCabe" },
      ],
    ];
    for (const [input, expected] of rows) {
      const once = normalizePersonNameFields(input);
      assert.deepEqual(once, expected);
      assert.deepEqual(normalizePersonNameFields(once), once);
    }
  });

  it("keeps custom full names, including parenthetical nicknames, and recases only the matching part", () => {
    assert.deepEqual(
      normalizePersonNameFields({
        firstName: "Mary",
        lastName: "Smith",
        fullName: "Mary (Meg) Smith",
      }),
      { firstName: "Mary", lastName: "Smith", fullName: "Mary (Meg) Smith" }
    );
    assert.deepEqual(
      normalizePersonNameFields({
        firstName: "JOHN",
        lastName: "SMITH",
        fullName: "JOHN (JOHNNY) SMITH",
      }),
      { firstName: "John", lastName: "Smith", fullName: "John (Johnny) Smith" }
    );
    assert.deepEqual(
      normalizePersonNameFields({
        firstName: "Sarah",
        lastName: "BLOOM",
        fullName: "Sarah (Sally) BLOOM",
      }),
      { firstName: "Sarah", lastName: "Bloom", fullName: "Sarah (Sally) Bloom" }
    );
    assert.deepEqual(
      normalizePersonNameFields({
        firstName: "Mary",
        lastName: "Smith",
        fullName: "Mary Ann Smith",
      }),
      { firstName: "Mary", lastName: "Smith", fullName: "Mary Ann Smith" }
    );
    assert.deepEqual(
      normalizePersonNameFields({
        firstName: "Mary",
        lastName: "SMITH",
        fullName: "Mary Ann SMITH",
      }),
      { firstName: "Mary", lastName: "Smith", fullName: "Mary Ann Smith" }
    );
    assert.deepEqual(
      normalizePersonNameFields({
        firstName: "JOHN",
        lastName: "SMITH",
        fullName: "SMITH, JOHN",
      }),
      { firstName: "John", lastName: "Smith", fullName: "Smith, John" }
    );
  });
});

describe("junk person detection", () => {
  it("flags placeholders, punctuation, and non-alphabetic names", () => {
    assert.equal(classifyJunkPersonName("test test"), "placeholder");
    assert.equal(classifyJunkPersonName("TEST TEST"), "placeholder");
    assert.equal(classifyJunkPersonName("asdc"), "placeholder");
    assert.equal(classifyJunkPersonName("n/a"), "placeholder");
    assert.equal(classifyJunkPersonName(", ."), "non-alphabetic");
    assert.equal(classifyJunkPersonName("."), "non-alphabetic");
    assert.equal(classifyJunkPersonName("123"), "non-alphabetic");
    assert.equal(classifyJunkPersonName("---"), "non-alphabetic");
    assert.equal(classifyJunkPersonName("aaaa"), "repeated-character");
    assert.equal(classifyJunkPersonName("Jane Doe"), null);
    assert.equal(classifyJunkPersonName("Jo"), null);
    assert.equal(classifyJunkPersonName("Al"), null);
    assert.equal(classifyJunkPersonName("McDonald"), null);
    assert.equal(classifyJunkPersonName("Mary (Mae) Ann"), null);
  });

  it("does not flag a row that still has a real name in another field", () => {
    assert.equal(
      assessJunkPersonRow({ id: 1, firstName: "Jane", lastName: "Doe", fullName: "." }),
      null
    );
    assert.deepEqual(
      assessJunkPersonRow({ id: 2, firstName: "", lastName: "", fullName: "." }),
      {
        id: 2,
        firstName: "",
        lastName: "",
        fullName: ".",
        displayName: ".",
        reason: "non-alphabetic",
      }
    );
    assert.equal(
      assessJunkPersonRow({ id: 3, firstName: "test", lastName: "test", fullName: "test test" })
        ?.reason,
      "placeholder"
    );
    assert.equal(
      assessJunkPersonRow({ id: 4, firstName: "", lastName: "", fullName: "" })?.reason,
      "non-alphabetic"
    );
  });
});

describe("production title and session label normalization", () => {
  it("straightens curly quotes on mixed-case titles without recasing them", () => {
    assert.equal(
      normalizeProductionTitle(`Charlotte${CURLY_APOSTROPHE}s Web`),
      "Charlotte's Web"
    );
    assert.equal(
      normalizeProductionTitle(`Singin${CURLY_APOSTROPHE} in the Rain`),
      "Singin' in the Rain"
    );
    assert.equal(
      normalizeProductionTitle(`You Can${CURLY_APOSTROPHE}t Take it With You`),
      "You Can't Take it With You"
    );
    assert.equal(
      normalizeProductionTitle(`The Little Princess (not Lippa${CURLY_APOSTROPHE}s)`),
      "The Little Princess (not Lippa's)"
    );
    assert.equal(
      normalizeProductionTitle(`${CURLY_OPEN}Story of Hope${CURLY_CLOSE} - Self made Cabaret`),
      '"Story of Hope" - Self made Cabaret'
    );
    assert.equal(normalizeProductionTitle("The  Sound of Music"), "The Sound of Music");
  });

  it("title-cases all-caps titles and keeps intentional acronyms", () => {
    assert.equal(normalizeProductionTitle("HONK"), "Honk");
    assert.equal(normalizeProductionTitle("HONK!"), "Honk!");
    assert.equal(normalizeProductionTitle("THE SOUND OF MUSIC"), "The Sound of Music");
    assert.equal(normalizeProductionTitle("SINGIN' IN THE RAIN"), "Singin' in the Rain");
    assert.equal(normalizeProductionTitle("A CHRISTMAS CAROL"), "A Christmas Carol");
    assert.equal(normalizeProductionTitle("CYT HONK"), "CYT Honk");
    assert.equal(normalizeProductionTitle("OKLAHOMA!"), "Oklahoma!");
    assert.equal(normalizeProductionTitle("ALADDIN JR"), "Aladdin Jr.");
    assert.equal(normalizeProductionTitle("BYE-BYE BIRDIE"), "Bye-Bye Birdie");
    assert.equal(normalizeProductionTitle("Annie JR"), "Annie JR");
  });

  it("adopts a mixed-case master title only when the text matches ignoring case", () => {
    assert.equal(normalizeProductionTitle("HONK", "Honk!"), "Honk");
    assert.equal(normalizeProductionTitle("HONK!", "Honk!"), "Honk!");
    assert.equal(normalizeProductionTitle("RENT", "Rent"), "Rent");
    assert.equal(normalizeProductionTitle("HONK", "HONK"), "Honk");
    assert.equal(twice("HONK", (value) => normalizeProductionTitle(value)), "Honk");
    assert.equal(
      twice("The Sound of Music", (value) => normalizeProductionTitle(value)),
      "The Sound of Music"
    );
  });

  it("reduces a season-plus-year label to the canonical season and leaves other labels", () => {
    assert.equal(normalizeSessionLabel("Summer 2024"), "Summer");
    assert.equal(normalizeSessionLabel("Summer 2020"), "Summer");
    assert.equal(normalizeSessionLabel("Spring 2020"), "Spring");
    assert.equal(normalizeSessionLabel("Winter 2018"), "Winter");
    assert.equal(normalizeSessionLabel("  fall   2026 "), "Fall");
    assert.equal(normalizeSessionLabel("Fall"), "Fall");
    assert.equal(normalizeSessionLabel("SUMMER 2024"), "Summer");
    assert.equal(normalizeSessionLabel("Summer Intensive"), "Summer Intensive");
    assert.equal(normalizeSessionLabel("Box Office QA"), "Box Office QA");
    assert.equal(normalizeSessionLabel(null), null);
    assert.equal(normalizeSessionLabel("   "), null);
    assert.equal(normalizeSessionLabel(normalizeSessionLabel("Winter 2018")), "Winter");
  });
});

describe("text hygiene repair plans", () => {
  it("plans the cytfred people and production diffs and skips clean rows", () => {
    const people = planPersonTextChanges([
      { id: 8, firstName: "Mary", lastName: "Ann", fullName: "Mary  Ann" },
      { id: 2, firstName: "ada", lastName: "lovelace", fullName: "ada lovelace" },
      { id: 1, firstName: "JOHN", lastName: "SMITH", fullName: "JOHN SMITH" },
      { id: 3, firstName: "McDonald", lastName: "", fullName: "McDonald" },
      { id: 4, firstName: "Jane", lastName: "Doe", fullName: "Jane Doe," },
    ]);
    assert.deepEqual(
      people.map((change) => ({
        id: change.id,
        category: change.category,
        fullName: change.nextFullName,
      })),
      [
        { id: 1, category: "upper", fullName: "John Smith" },
        { id: 2, category: "lower", fullName: "Ada Lovelace" },
        { id: 4, category: "comma", fullName: "Jane Doe" },
        { id: 8, category: "whitespace", fullName: "Mary Ann" },
      ]
    );
    assert.deepEqual(summarizePersonTextChanges(5, people), {
      scanned: 5,
      unchanged: 1,
      upper: 1,
      lower: 1,
      comma: 1,
      whitespace: 1,
      wouldUpdate: 4,
    });

    const productions = planProductionTextChanges([
      { id: 14, title: "HONK", sessionLabel: "Fall", masterTitle: "Honk!" },
      { id: 23, title: `Charlotte${CURLY_APOSTROPHE}s Web`, sessionLabel: "Fall" },
      { id: 57, title: `Singin${CURLY_APOSTROPHE} in the Rain`, sessionLabel: "Winter" },
      {
        id: 59,
        title: `You Can${CURLY_APOSTROPHE}t Take it With You`,
        sessionLabel: "Spring",
      },
      {
        id: 60,
        title: `The Little Princess (not Lippa${CURLY_APOSTROPHE}s)`,
        sessionLabel: "Fall",
      },
      {
        id: 68,
        title: `${CURLY_OPEN}Story of Hope${CURLY_CLOSE} - Self made Cabaret`,
        sessionLabel: "Summer",
      },
      { id: 143, title: "The Music Man", sessionLabel: "Summer 2024" },
      { id: 144, title: "Annie", sessionLabel: "Summer 2020" },
      { id: 145, title: "Seussical", sessionLabel: "Spring 2020" },
      { id: 146, title: "The Wizard of Oz", sessionLabel: "Winter 2018" },
      { id: 200, title: "The Sound of Music", sessionLabel: "Fall" },
    ]);
    assert.deepEqual(
      productions.map((change) => ({
        id: change.id,
        title: change.nextTitle,
        sessionLabel: change.nextSessionLabel,
      })),
      [
        { id: 14, title: "Honk", sessionLabel: "Fall" },
        { id: 23, title: "Charlotte's Web", sessionLabel: "Fall" },
        { id: 57, title: "Singin' in the Rain", sessionLabel: "Winter" },
        { id: 59, title: "You Can't Take it With You", sessionLabel: "Spring" },
        { id: 60, title: "The Little Princess (not Lippa's)", sessionLabel: "Fall" },
        { id: 68, title: '"Story of Hope" - Self made Cabaret', sessionLabel: "Summer" },
        { id: 143, title: "The Music Man", sessionLabel: "Summer" },
        { id: 144, title: "Annie", sessionLabel: "Summer" },
        { id: 145, title: "Seussical", sessionLabel: "Spring" },
        { id: 146, title: "The Wizard of Oz", sessionLabel: "Winter" },
      ]
    );
    assert.equal(summarizeProductionTextChanges(11, productions).titleUpdates, 6);
    assert.equal(summarizeProductionTextChanges(11, productions).sessionUpdates, 4);
  });

  it("plans initialisms and split-case names without rewriting nicknames", () => {
    const changes = planPersonTextChanges([
      { id: 1, firstName: "AJ", lastName: "King", fullName: "AJ King" },
      { id: 2, firstName: "JT", lastName: "Stenger", fullName: "JT Stenger" },
      { id: 3, firstName: "BeccaJoy", lastName: "MCCABE", fullName: "BeccaJoy MCCABE" },
      { id: 4, firstName: "Calli", lastName: "KNIGHT", fullName: "Calli KNIGHT" },
      { id: 5, firstName: "camille", lastName: "Ojeda", fullName: "camille Ojeda" },
      { id: 6, firstName: "Grace", lastName: "wielgoszinski", fullName: "Grace wielgoszinski" },
      { id: 7, firstName: "JOHN", lastName: "KIN", fullName: "JOHN KIN" },
      { id: 8, firstName: "Mary", lastName: "Smith", fullName: "Mary (Meg) Smith" },
    ]);
    assert.deepEqual(
      changes.map((change) => ({
        id: change.id,
        firstName: change.nextFirstName,
        lastName: change.nextLastName,
        fullName: change.nextFullName,
        category: change.category,
      })),
      [
        {
          id: 3,
          firstName: "BeccaJoy",
          lastName: "McCabe",
          fullName: "BeccaJoy McCabe",
          category: "upper",
        },
        {
          id: 4,
          firstName: "Calli",
          lastName: "Knight",
          fullName: "Calli Knight",
          category: "upper",
        },
        {
          id: 5,
          firstName: "Camille",
          lastName: "Ojeda",
          fullName: "Camille Ojeda",
          category: "lower",
        },
        {
          id: 6,
          firstName: "Grace",
          lastName: "Wielgoszinski",
          fullName: "Grace Wielgoszinski",
          category: "lower",
        },
        { id: 7, firstName: "John", lastName: "Kin", fullName: "John Kin", category: "upper" },
      ]
    );
  });

  it("tracks the people foreign keys the repair script must count before any delete", () => {
    const keys = KNOWN_PERSON_REFERENCE_COLUMNS.map((column) => `${column.table}.${column.column}`);
    assert.ok(keys.includes("assignments.person_id"));
    assert.ok(keys.includes("auditions.performer_id"));
    assert.ok(keys.includes("class_enrollments.student_id"));
    assert.ok(keys.includes("people.parent_1_id"));
    assert.equal(keys.includes("families.id"), false);
    assert.equal(totalReferenceCount({ "assignments.person_id": 2, "auditions.performer_id": 0 }), 2);
  });
});

describe("import and write paths call the hygiene helpers", () => {
  it("wires normalization into the importers and the admin name splitter", () => {
    const baserow = readFileSync(new URL("../../scripts/import-baserow.ts", import.meta.url), "utf8");
    const cytfred = readFileSync(
      new URL("../../scripts/import-cytfred-admin.ts", import.meta.url),
      "utf8"
    );
    const admin = readFileSync(
      new URL("../../app/lib/admin-crud-helpers.ts", import.meta.url),
      "utf8"
    );
    const repair = readFileSync(
      new URL("../../scripts/repair-text-hygiene.ts", import.meta.url),
      "utf8"
    );
    assert.match(baserow, /normalizePersonNameFields\(/);
    assert.match(baserow, /normalizeProductionTitle\(/);
    assert.match(baserow, /normalizeSessionLabel\(/);
    assert.match(cytfred, /normalizePersonNameFields\(/);
    assert.match(cytfred, /normalizeProductionTitle\(/);
    assert.match(cytfred, /normalizeSessionLabel\(/);
    assert.match(admin, /splitPersonName\(/);
    assert.match(repair, /IS NOT DISTINCT FROM/);
    assert.match(repair, /--delete-unreferenced-junk/);
    assert.match(repair, /--apply/);
  });
});
