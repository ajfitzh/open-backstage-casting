// scripts/backfill-catalog.ts
// Idempotent Neon PostgreSQL enrichment script for organizationId = 1 (cytfred).
//
// Populates missing `master_shows` metadata (preserving any existing curated
// non-null / non-zero / non-empty values) and links orphaned `productions`
// (`master_show_id IS NULL`) to their matching `master_shows` records.
//
// Usage:
//   npx tsx scripts/backfill-catalog.ts --dry-run
//   npx tsx scripts/backfill-catalog.ts
//   npm run db:backfill-catalog -- --dry-run

import { config } from "dotenv";
config({ path: ".env.local" });

import { and, asc, eq, isNull } from "drizzle-orm";
import { getDb, schema } from "../db/index.ts";

const TARGET_ORG_ID = 1;

type StaffingTier =
  | "Tier 1 - Large Musical"
  | "Tier 2 - Standard Musical"
  | "Tier 3 - Lite / KIDS"
  | "Tier 4 - Straight Play";

interface CuratedShowMetadata {
  licensor?: string;
  minimumCast: number;
  maximumCast: number;
  vocalDifficulty: number; // 1-5
  royaltyEstimate: number; // USD
  brandStrength: number; // 1-5
  staffingTier: StaffingTier;
  contentTags: string[];
}

/**
 * Normalize a show title for fuzzy/canonical lookup:
 * - fixes common UTF-8/Win-1252 mojibake (e.g. `â€“`)
 * - strips diacritics (e.g. `Misérables` -> `miserables`)
 * - strips curly/straight quotes & punctuation
 */
function normalizeTitle(raw: string): string {
  return raw
    .replace(/â€“|â€”|â€˜|â€™|â€œ|â€/g, " ")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[’‘'“”"]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .toLowerCase();
}

/**
 * Curated metadata for all 76 `master_shows` currently missing cast, vocal,
 * royalty, and brand fields (IDs 1-68 and 157-164), keyed by normalized title.
 */
const CURATED_METADATA_BY_TITLE: Record<string, CuratedShowMetadata> = {
  "the wizard of oz": {
    licensor: "Concord Theatricals (Tams-Witmark)",
    minimumCast: 20,
    maximumCast: 110,
    vocalDifficulty: 3,
    royaltyEstimate: 900,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Family Classic", "Golden Age", "High Dance"],
  },
  "the lion king kids": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 75,
    vocalDifficulty: 2,
    royaltyEstimate: 550,
    brandStrength: 5,
    staffingTier: "Tier 3 - Lite / KIDS",
    contentTags: ["Disney", "Lite / KIDS", "Family Classic"],
  },
  "high school musical": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 100,
    vocalDifficulty: 3,
    royaltyEstimate: 850,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "High Dance", "Contemporary"],
  },
  "into the woods": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 16,
    maximumCast: 40,
    vocalDifficulty: 5,
    royaltyEstimate: 950,
    brandStrength: 5,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Fairytale", "Contemporary"],
  },
  "youre a good man charlie brown": {
    licensor: "Concord Theatricals (Tams-Witmark)",
    minimumCast: 6,
    maximumCast: 35,
    vocalDifficulty: 3,
    royaltyEstimate: 700,
    brandStrength: 5,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Family Classic", "Comedy"],
  },
  "tom sawyer": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 60,
    vocalDifficulty: 3,
    royaltyEstimate: 700,
    brandStrength: 3,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Family Classic", "Literary Classic"],
  },
  "jungle book": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 80,
    vocalDifficulty: 2,
    royaltyEstimate: 650,
    brandStrength: 4,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Disney", "Family Classic"],
  },
  cinderella: {
    licensor: "Concord Theatricals (R&H)",
    minimumCast: 15,
    maximumCast: 85,
    vocalDifficulty: 4,
    royaltyEstimate: 850,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Golden Age", "Fairytale", "Family Classic"],
  },
  annie: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 18,
    maximumCast: 95,
    vocalDifficulty: 3,
    royaltyEstimate: 900,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Family Classic", "High Dance"],
  },
  "snow white": {
    licensor: "Dramatic Publishing / Public Domain",
    minimumCast: 12,
    maximumCast: 50,
    vocalDifficulty: 2,
    royaltyEstimate: 450,
    brandStrength: 4,
    staffingTier: "Tier 3 - Lite / KIDS",
    contentTags: ["Fairytale", "Family Classic"],
  },
  "willy wonka": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 100,
    vocalDifficulty: 3,
    royaltyEstimate: 800,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Family Classic", "Comedy"],
  },
  seussical: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 110,
    vocalDifficulty: 4,
    royaltyEstimate: 850,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Family Classic", "High Dance", "Comedy"],
  },
  "les miserables": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 25,
    maximumCast: 90,
    vocalDifficulty: 5,
    royaltyEstimate: 1100,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Drama", "Literary Classic"],
  },
  "alice in wonderland jr": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 80,
    vocalDifficulty: 2,
    royaltyEstimate: 700,
    brandStrength: 5,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Disney", "JR / Youth", "Family Classic"],
  },
  "the music man": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 100,
    vocalDifficulty: 4,
    royaltyEstimate: 850,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Golden Age", "Family Classic", "High Dance"],
  },
  "aladdin jr": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 80,
    vocalDifficulty: 3,
    royaltyEstimate: 700,
    brandStrength: 5,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Disney", "JR / Youth", "Family Classic"],
  },
  "guys and dolls": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 85,
    vocalDifficulty: 4,
    royaltyEstimate: 850,
    brandStrength: 4,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Golden Age", "High Dance", "Comedy"],
  },
  "a christmas carol": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 95,
    vocalDifficulty: 3,
    royaltyEstimate: 800,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Holiday", "Family Classic", "Literary Classic"],
  },
  "the little princess": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 60,
    vocalDifficulty: 3,
    royaltyEstimate: 650,
    brandStrength: 3,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Family Classic", "Literary Classic"],
  },
  "mulan jr": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 75,
    vocalDifficulty: 3,
    royaltyEstimate: 700,
    brandStrength: 4,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Disney", "JR / Youth", "Family Classic"],
  },
  "the sound of music": {
    licensor: "Concord Theatricals (R&H)",
    minimumCast: 18,
    maximumCast: 85,
    vocalDifficulty: 4,
    royaltyEstimate: 900,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Golden Age", "Family Classic"],
  },
  "miracle on 34th street": {
    licensor: "Dramatic Publishing / Public Domain",
    minimumCast: 15,
    maximumCast: 65,
    vocalDifficulty: 2,
    royaltyEstimate: 550,
    brandStrength: 4,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Holiday", "Family Classic"],
  },
  oliver: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 100,
    vocalDifficulty: 4,
    royaltyEstimate: 850,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Golden Age", "Family Classic", "Literary Classic"],
  },
  "dr doolittle": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 70,
    vocalDifficulty: 3,
    royaltyEstimate: 700,
    brandStrength: 3,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Family Classic"],
  },
  oklahoma: {
    licensor: "Concord Theatricals (R&H)",
    minimumCast: 20,
    maximumCast: 85,
    vocalDifficulty: 4,
    royaltyEstimate: 800,
    brandStrength: 4,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Golden Age", "High Dance"],
  },
  "beauty and the beast": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 105,
    vocalDifficulty: 4,
    royaltyEstimate: 1050,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "Family Classic", "Fairytale"],
  },
  "bye bye birdie": {
    licensor: "Concord Theatricals (Tams-Witmark)",
    minimumCast: 20,
    maximumCast: 90,
    vocalDifficulty: 3,
    royaltyEstimate: 800,
    brandStrength: 4,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Golden Age", "High Dance", "Comedy"],
  },
  "peter pan": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 95,
    vocalDifficulty: 3,
    royaltyEstimate: 900,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Family Classic", "Fairytale"],
  },
  "the little mermaid jr": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 85,
    vocalDifficulty: 3,
    royaltyEstimate: 750,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "JR / Youth", "Family Classic"],
  },
  "joseph and the technicolor dreamcoat": {
    licensor: "Concord Theatricals (R&H)",
    minimumCast: 20,
    maximumCast: 105,
    vocalDifficulty: 4,
    royaltyEstimate: 900,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Family Classic", "High Dance", "Faith / Inspirational"],
  },
  "the little mermaid russell house version": {
    licensor: "Russell House",
    minimumCast: 15,
    maximumCast: 70,
    vocalDifficulty: 3,
    royaltyEstimate: 600,
    brandStrength: 4,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Fairytale", "Family Classic"],
  },
  "mary poppins": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 105,
    vocalDifficulty: 4,
    royaltyEstimate: 1050,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "Family Classic", "High Dance"],
  },
  "101 dalmatians": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 65,
    vocalDifficulty: 2,
    royaltyEstimate: 550,
    brandStrength: 5,
    staffingTier: "Tier 3 - Lite / KIDS",
    contentTags: ["Disney", "Lite / KIDS", "Family Classic"],
  },
  "fiddler on the roof": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 22,
    maximumCast: 95,
    vocalDifficulty: 4,
    royaltyEstimate: 900,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Golden Age", "Drama", "High Dance"],
  },
  honk: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 65,
    vocalDifficulty: 3,
    royaltyEstimate: 700,
    brandStrength: 3,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Family Classic", "Comedy"],
  },
  "james and the giant peach": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 16,
    maximumCast: 80,
    vocalDifficulty: 5,
    royaltyEstimate: 850,
    brandStrength: 4,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Family Classic", "Contemporary"],
  },
  godspell: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 10,
    maximumCast: 65,
    vocalDifficulty: 4,
    royaltyEstimate: 750,
    brandStrength: 4,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Faith / Inspirational", "Pop / Rock"],
  },
  "the jungle book kids": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 75,
    vocalDifficulty: 2,
    royaltyEstimate: 550,
    brandStrength: 5,
    staffingTier: "Tier 3 - Lite / KIDS",
    contentTags: ["Disney", "Lite / KIDS", "Family Classic"],
  },
  "junie b jones": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 10,
    maximumCast: 45,
    vocalDifficulty: 2,
    royaltyEstimate: 600,
    brandStrength: 4,
    staffingTier: "Tier 3 - Lite / KIDS",
    contentTags: ["Lite / KIDS", "Family Classic", "Comedy"],
  },
  "white christmas": {
    licensor: "Concord Theatricals (R&H)",
    minimumCast: 20,
    maximumCast: 85,
    vocalDifficulty: 3,
    royaltyEstimate: 900,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Holiday", "Golden Age", "High Dance"],
  },
  shrek: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 105,
    vocalDifficulty: 4,
    royaltyEstimate: 950,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Family Classic", "Comedy", "Fairytale"],
  },
  "a christmas story": {
    licensor: "Dramatic Publishing / Public Domain",
    minimumCast: 15,
    maximumCast: 60,
    vocalDifficulty: 3,
    royaltyEstimate: 700,
    brandStrength: 5,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Holiday", "Family Classic", "Comedy"],
  },
  "little women": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 10,
    maximumCast: 35,
    vocalDifficulty: 4,
    royaltyEstimate: 750,
    brandStrength: 4,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Literary Classic", "Drama"],
  },
  "big fish": {
    licensor: "Theatrical Rights Worldwide (TRW)",
    minimumCast: 15,
    maximumCast: 65,
    vocalDifficulty: 4,
    royaltyEstimate: 850,
    brandStrength: 3,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Contemporary", "Drama"],
  },
  "the hunchback of notre dame": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 25,
    maximumCast: 95,
    vocalDifficulty: 5,
    royaltyEstimate: 1000,
    brandStrength: 4,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "Drama", "Literary Classic"],
  },
  "frozen jr": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 100,
    vocalDifficulty: 4,
    royaltyEstimate: 800,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "JR / Youth", "Family Classic"],
  },
  "singin in the rain": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 18,
    maximumCast: 80,
    vocalDifficulty: 3,
    royaltyEstimate: 850,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Golden Age", "High Dance", "Comedy"],
  },
  "moana jr": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 90,
    vocalDifficulty: 3,
    royaltyEstimate: 750,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "JR / Youth", "Family Classic"],
  },
  "story of hope": {
    licensor: "Independent (Other)",
    minimumCast: 10,
    maximumCast: 60,
    vocalDifficulty: 3,
    royaltyEstimate: 250,
    brandStrength: 2,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Faith / Inspirational", "Contemporary"],
  },
  "almost maine": {
    licensor: "Dramatists Play Service",
    minimumCast: 4,
    maximumCast: 20,
    vocalDifficulty: 1,
    royaltyEstimate: 250,
    brandStrength: 4,
    staffingTier: "Tier 4 - Straight Play",
    contentTags: ["Straight Play", "Comedy", "Contemporary"],
  },
  "charlottes web": {
    licensor: "Dramatic Publishing / Public Domain",
    minimumCast: 12,
    maximumCast: 45,
    vocalDifficulty: 1,
    royaltyEstimate: 250,
    brandStrength: 4,
    staffingTier: "Tier 4 - Straight Play",
    contentTags: ["Straight Play", "Family Classic", "Literary Classic"],
  },
  "anne of green gables": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 55,
    vocalDifficulty: 3,
    royaltyEstimate: 650,
    brandStrength: 4,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Family Classic", "Literary Classic"],
  },
  "the story": {
    licensor: "Independent (Other)",
    minimumCast: 10,
    maximumCast: 45,
    vocalDifficulty: 1,
    royaltyEstimate: 200,
    brandStrength: 2,
    staffingTier: "Tier 4 - Straight Play",
    contentTags: ["Straight Play", "Faith / Inspirational"],
  },
  "tuck everlasting": {
    licensor: "Concord Theatricals (Samuel French)",
    minimumCast: 15,
    maximumCast: 70,
    vocalDifficulty: 4,
    royaltyEstimate: 850,
    brandStrength: 4,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Family Classic", "Contemporary", "Literary Classic"],
  },
  elf: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 95,
    vocalDifficulty: 3,
    royaltyEstimate: 950,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Holiday", "Comedy", "High Dance"],
  },
  "matilda jr": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 25,
    maximumCast: 85,
    vocalDifficulty: 4,
    royaltyEstimate: 775,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["JR / Youth", "Family Classic", "High Dance"],
  },
  newsies: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 105,
    vocalDifficulty: 4,
    royaltyEstimate: 1000,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "High Dance", "Contemporary"],
  },
  "steel magnolias": {
    licensor: "Dramatists Play Service",
    minimumCast: 6,
    maximumCast: 12,
    vocalDifficulty: 1,
    royaltyEstimate: 250,
    brandStrength: 4,
    staffingTier: "Tier 4 - Straight Play",
    contentTags: ["Straight Play", "Drama", "Comedy"],
  },
  "12 angry men": {
    licensor: "Dramatic Publishing / Public Domain",
    minimumCast: 12,
    maximumCast: 15,
    vocalDifficulty: 1,
    royaltyEstimate: 200,
    brandStrength: 4,
    staffingTier: "Tier 4 - Straight Play",
    contentTags: ["Straight Play", "Drama"],
  },
  "you cant take it with you": {
    licensor: "Dramatists Play Service",
    minimumCast: 16,
    maximumCast: 22,
    vocalDifficulty: 1,
    royaltyEstimate: 250,
    brandStrength: 4,
    staffingTier: "Tier 4 - Straight Play",
    contentTags: ["Straight Play", "Comedy"],
  },
  "freaky friday": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 15,
    maximumCast: 65,
    vocalDifficulty: 4,
    royaltyEstimate: 800,
    brandStrength: 4,
    staffingTier: "Tier 2 - Standard Musical",
    contentTags: ["Disney", "Comedy", "Contemporary"],
  },
  "star bucks": {
    licensor: "Musicplay",
    minimumCast: 10,
    maximumCast: 45,
    vocalDifficulty: 2,
    royaltyEstimate: 350,
    brandStrength: 2,
    staffingTier: "Tier 3 - Lite / KIDS",
    contentTags: ["Lite / KIDS", "Holiday"],
  },
  descendants: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 85,
    vocalDifficulty: 4,
    royaltyEstimate: 800,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "High Dance", "Pop / Rock"],
  },
  anastasia: {
    licensor: "Concord Theatricals (Tams-Witmark)",
    minimumCast: 18,
    maximumCast: 85,
    vocalDifficulty: 5,
    royaltyEstimate: 950,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Contemporary", "Drama", "Fairytale"],
  },
  "starry night noisy night": {
    licensor: "Independent (Other)",
    minimumCast: 10,
    maximumCast: 45,
    vocalDifficulty: 2,
    royaltyEstimate: 300,
    brandStrength: 2,
    staffingTier: "Tier 3 - Lite / KIDS",
    contentTags: ["Lite / KIDS", "Holiday", "Faith / Inspirational"],
  },
  "the magic treehouse knight at dawn": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 12,
    maximumCast: 55,
    vocalDifficulty: 2,
    royaltyEstimate: 550,
    brandStrength: 3,
    staffingTier: "Tier 3 - Lite / KIDS",
    contentTags: ["Lite / KIDS", "Family Classic"],
  },
  footloose: {
    licensor: "Concord Theatricals (R&H)",
    minimumCast: 18,
    maximumCast: 85,
    vocalDifficulty: 4,
    royaltyEstimate: 850,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["High Dance", "Pop / Rock"],
  },
  // IDs 157-164 (also missing licensor)
  frozen: {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 110,
    vocalDifficulty: 5,
    royaltyEstimate: 1150,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "Family Classic", "Fairytale"],
  },
  "lost in yonkers": {
    licensor: "Concord Theatricals (Samuel French)",
    minimumCast: 7,
    maximumCast: 10,
    vocalDifficulty: 1,
    royaltyEstimate: 250,
    brandStrength: 4,
    staffingTier: "Tier 4 - Straight Play",
    contentTags: ["Straight Play", "Drama", "Comedy"],
  },
  "disneys beauty and the beast": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 105,
    vocalDifficulty: 4,
    royaltyEstimate: 1050,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "Family Classic", "Fairytale"],
  },
  "elf the musical": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 95,
    vocalDifficulty: 3,
    royaltyEstimate: 950,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Holiday", "Comedy", "High Dance"],
  },
  "les miserables school edition": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 25,
    maximumCast: 90,
    vocalDifficulty: 5,
    royaltyEstimate: 950,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Drama", "Literary Classic"],
  },
  "roald dahls james and the giant peach": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 16,
    maximumCast: 80,
    vocalDifficulty: 5,
    royaltyEstimate: 850,
    brandStrength: 4,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Family Classic", "Contemporary"],
  },
  "disneys the little mermaid": {
    licensor: "Music Theatre International (MTI)",
    minimumCast: 20,
    maximumCast: 100,
    vocalDifficulty: 4,
    royaltyEstimate: 1050,
    brandStrength: 5,
    staffingTier: "Tier 1 - Large Musical",
    contentTags: ["Disney", "Family Classic", "Fairytale"],
  },
  "a charlie brown christmas": {
    licensor: "Concord Theatricals (Tams-Witmark)",
    minimumCast: 10,
    maximumCast: 45,
    vocalDifficulty: 2,
    royaltyEstimate: 500,
    brandStrength: 5,
    staffingTier: "Tier 3 - Lite / KIDS",
    contentTags: ["Holiday", "Lite / KIDS", "Family Classic"],
  },
};

const STRAIGHT_PLAY_KEYWORDS = [
  "clue on stage",
  "puffs",
  "she kills monsters",
  "radium girls",
  "almost maine",
  "charlottes web",
  "steel magnolias",
  "12 angry men",
  "you cant take it with you",
  "lost in yonkers",
  "the story",
];

const DISNEY_KEYWORDS = [
  "disney",
  "lion king",
  "high school musical",
  "jungle book",
  "alice in wonderland",
  "aladdin",
  "mulan",
  "beauty and the beast",
  "little mermaid",
  "mary poppins",
  "101 dalmatians",
  "hunchback of notre dame",
  "frozen",
  "moana",
  "newsies",
  "freaky friday",
  "descendants",
  "finding nemo",
  "aristocats",
  "winnie the pooh",
  "camp rock",
  "peter pan jr",
];

const HOLIDAY_KEYWORDS = [
  "christmas",
  "elf",
  "holiday inn",
  "miracle on 34th",
  "starry night",
  "star bucks",
];

const GOLDEN_AGE_KEYWORDS = [
  "wizard of oz",
  "cinderella",
  "music man",
  "guys and dolls",
  "sound of music",
  "oliver",
  "oklahoma",
  "bye bye birdie",
  "fiddler on the roof",
  "white christmas",
  "singin in the rain",
  "king and i",
  "anything goes",
  "annie get your gun",
  "south pacific",
  "carousel",
  "west side story",
  "my fair lady",
  "pajama game",
  "seven brides",
  "hello dolly",
  "kiss me kate",
  "damn yankees",
  "brigadoon",
  "camelot",
  "holiday inn",
];

const HIGH_DANCE_KEYWORDS = [
  "newsies",
  "footloose",
  "high school musical",
  "singin in the rain",
  "anything goes",
  "west side story",
  "seven brides",
  "bring it on",
  "hairspray",
  "mary poppins",
  "bye bye birdie",
  "guys and dolls",
  "music man",
  "oklahoma",
  "white christmas",
  "hello dolly",
  "pajama game",
  "damn yankees",
  "elf",
  "seussical",
  "annie",
  "matilda",
  "descendants",
  "something rotten",
  "mamma mia",
  "legally blonde",
  "grease",
  "pippin",
  "joseph",
  "fiddler on the roof",
  "wizard of oz",
];

const FAMILY_CLASSIC_KEYWORDS = [
  "wizard of oz",
  "lion king",
  "charlie brown",
  "tom sawyer",
  "jungle book",
  "cinderella",
  "annie",
  "snow white",
  "willy wonka",
  "seussical",
  "alice in wonderland",
  "music man",
  "aladdin",
  "christmas",
  "little princess",
  "mulan",
  "sound of music",
  "miracle on 34th",
  "oliver",
  "doolittle",
  "dolittle",
  "beauty and the beast",
  "peter pan",
  "little mermaid",
  "joseph",
  "mary poppins",
  "101 dalmatians",
  "honk",
  "james and the giant peach",
  "junie b",
  "shrek",
  "frozen",
  "moana",
  "charlottes web",
  "anne of green gables",
  "tuck everlasting",
  "matilda",
  "magic treehouse",
  "chitty chitty",
  "madagascar",
  "finding nemo",
  "spongebob",
  "aristocats",
  "winnie the pooh",
  "schoolhouse rock",
  "dear edwina",
  "bugsy malone",
  "addams family",
];

const CONTEMPORARY_POP_KEYWORDS = [
  "heathers",
  "be more chill",
  "the prom",
  "bring it on",
  "lightning thief",
  "mean girls",
  "legally blonde",
  "mamma mia",
  "spongebob",
  "addams family",
  "something rotten",
  "spelling bee",
  "zombie prom",
  "camp rock",
  "grease",
  "footloose",
  "hairspray",
  "anastasia",
  "big fish",
  "freaky friday",
  "descendants",
];

function deriveStaffingTier(
  title: string,
  minCast: number | null,
  maxCast: number | null,
  vocalDifficulty: number | null
): StaffingTier {
  const norm = normalizeTitle(title);
  const curated = CURATED_METADATA_BY_TITLE[norm];
  if (curated) return curated.staffingTier;

  if (
    STRAIGHT_PLAY_KEYWORDS.some((kw) => norm.includes(kw)) ||
    (vocalDifficulty === 1 && (maxCast ?? 0) <= 45 && !/\bkids\b/.test(norm))
  ) {
    return "Tier 4 - Straight Play";
  }

  if (/\bkids\b/.test(norm) || norm.includes("cyt lite") || norm.includes("junie b")) {
    return "Tier 3 - Lite / KIDS";
  }

  if ((maxCast ?? 0) >= 80 || (minCast ?? 0) >= 20) {
    return "Tier 1 - Large Musical";
  }

  return "Tier 2 - Standard Musical";
}

function deriveContentTags(title: string, tier: StaffingTier): string[] {
  const norm = normalizeTitle(title);
  const curated = CURATED_METADATA_BY_TITLE[norm];
  if (curated && curated.contentTags.length > 0) {
    return [...curated.contentTags];
  }

  const tags = new Set<string>();
  if (tier === "Tier 4 - Straight Play") tags.add("Straight Play");
  if (tier === "Tier 3 - Lite / KIDS") tags.add("Lite / KIDS");
  if (/\b(jr|youth edition|g2k|young@part|young performers|school edition|teen edition|one act)\b/.test(norm)) {
    tags.add("JR / Youth");
  }
  if (DISNEY_KEYWORDS.some((kw) => norm.includes(kw))) tags.add("Disney");
  if (HOLIDAY_KEYWORDS.some((kw) => norm.includes(kw))) tags.add("Holiday");
  if (GOLDEN_AGE_KEYWORDS.some((kw) => norm.includes(kw))) tags.add("Golden Age");
  if (HIGH_DANCE_KEYWORDS.some((kw) => norm.includes(kw))) tags.add("High Dance");
  if (FAMILY_CLASSIC_KEYWORDS.some((kw) => norm.includes(kw))) tags.add("Family Classic");
  if (CONTEMPORARY_POP_KEYWORDS.some((kw) => norm.includes(kw))) tags.add("Contemporary");
  if (norm.includes("godspell") || norm.includes("joseph")) tags.add("Faith / Inspirational");

  if (tags.size === 0) {
    tags.add(tier === "Tier 4 - Straight Play" ? "Straight Play" : "Family Classic");
  }

  return Array.from(tags);
}

/**
 * Explicit production-title -> master_show-title aliases for orphaned productions
 * whose historical labels differ from the canonical `master_shows.title`.
 */
const PRODUCTION_TITLE_ALIASES: Record<string, string[]> = {
  "the little princess not lippas": ["the little princess"],
  "doctor doolittle": ["dr doolittle", "doctor dolittle jr"],
  joseph: ["joseph and the technicolor dreamcoat"],
  "101 dalmatians cyt lite": ["disneys 101 dalmatians kids", "101 dalmatians"],
  "aladdin jr stafford": ["aladdin jr", "disneys aladdin jr"],
  "charlie brown stafford": ["youre a good man charlie brown"],
  "junie b jones stafford": ["junie b jones", "junie b jones the musical jr"],
  "story of hope self made cabaret": ["story of hope"],
  "the jungle book": ["jungle book", "disneys the jungle book jr"],
  "seussical the musical": ["seussical", "seussical jr"],
  "willy wonka jr": ["willy wonka jr", "willy wonka"],
  "the little mermaid": ["disneys the little mermaid", "the little mermaid jr"],
  "moana jr canceled due to covid": ["moana jr"],
  "madagascar a musical adventure kids": ["madagascar a musical adventure jr"],
  "disneys mulan jr": ["mulan jr"],
};

function stripParentheticals(raw: string): string {
  return raw.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
}

function matchOrphanProductionToMasterShow(
  prodTitle: string,
  masterByNormTitle: Map<string, { id: number; title: string }>
): { id: number; title: string; matchReason: string } | null {
  const norm = normalizeTitle(prodTitle);

  // 1. Exact normalized match
  const exact = masterByNormTitle.get(norm);
  if (exact) return { ...exact, matchReason: "exact" };

  // 2. Explicit alias table
  const aliases = PRODUCTION_TITLE_ALIASES[norm];
  if (aliases) {
    for (const alias of aliases) {
      const hit = masterByNormTitle.get(alias);
      if (hit) return { ...hit, matchReason: `alias:${alias}` };
    }
  }

  // 3. Strip parentheticals (e.g. "(STAFFORD)", "(Canceled due to COVID)")
  const stripped = normalizeTitle(stripParentheticals(prodTitle));
  if (stripped && stripped !== norm) {
    const hit = masterByNormTitle.get(stripped);
    if (hit) return { ...hit, matchReason: "stripped-parens" };
  }

  // 4. Strip leading "disney's " / "the " / "roald dahl's " or trailing " the musical"
  const variants = new Set<string>([norm, stripped]);
  for (const base of [norm, stripped]) {
    if (!base) continue;
    variants.add(base.replace(/^(disneys|roald dahls|rodgers hammersteins|irving berlins)\s+/, ""));
    variants.add(base.replace(/^the\s+/, ""));
    variants.add(base.replace(/\s+the musical$/, ""));
    variants.add(base.replace(/\bkids\b/, "jr"));
  }

  for (const v of variants) {
    const hit = masterByNormTitle.get(v);
    if (hit) return { ...hit, matchReason: `normalized:${v}` };
  }

  return null;
}

function isMissingNumber(val: number | null | undefined): boolean {
  return val === null || val === undefined || val <= 0;
}

function isMissingText(val: string | null | undefined): boolean {
  return !val || val.trim().length === 0;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const db = getDb();

  console.log(
    `[backfill-catalog] Starting for organizationId=${TARGET_ORG_ID} (mode: ${dryRun ? "DRY RUN" : "APPLY"})`
  );

  // -------------------------------------------------------------------------
  // 1. Backfill `master_shows` metadata (update only null/zero/empty fields)
  // -------------------------------------------------------------------------
  const allShows = await db
    .select()
    .from(schema.masterShows)
    .where(eq(schema.masterShows.organizationId, TARGET_ORG_ID))
    .orderBy(asc(schema.masterShows.id));

  console.log(`[backfill-catalog] Loaded ${allShows.length} master_shows rows.`);

  const fieldUpdateCounts = {
    licensor: 0,
    minimumCast: 0,
    maximumCast: 0,
    vocalDifficulty: 0,
    royaltyEstimate: 0,
    brandStrength: 0,
    staffingTier: 0,
    contentTags: 0,
  };

  interface ShowUpdatePlan {
    id: number;
    title: string;
    patch: Partial<typeof schema.masterShows.$inferInsert>;
  }

  const showUpdates: ShowUpdatePlan[] = [];
  const missingCuratedWarnings: string[] = [];

  for (const row of allShows) {
    const norm = normalizeTitle(row.title);
    const curated = CURATED_METADATA_BY_TITLE[norm];
    const patch: Partial<typeof schema.masterShows.$inferInsert> = {};

    const needsCoreMeta =
      isMissingNumber(row.minimumCast) ||
      isMissingNumber(row.maximumCast) ||
      isMissingNumber(row.vocalDifficulty) ||
      isMissingNumber(row.royaltyEstimate) ||
      isMissingNumber(row.brandStrength);

    if (needsCoreMeta && !curated) {
      missingCuratedWarnings.push(`#${row.id} "${row.title}" (norm="${norm}")`);
    }

    if (curated) {
      if (isMissingText(row.licensor) && curated.licensor) {
        patch.licensor = curated.licensor;
        fieldUpdateCounts.licensor++;
      }
      if (isMissingNumber(row.minimumCast)) {
        patch.minimumCast = curated.minimumCast;
        fieldUpdateCounts.minimumCast++;
      }
      if (isMissingNumber(row.maximumCast)) {
        patch.maximumCast = curated.maximumCast;
        fieldUpdateCounts.maximumCast++;
      }
      if (isMissingNumber(row.vocalDifficulty)) {
        patch.vocalDifficulty = curated.vocalDifficulty;
        fieldUpdateCounts.vocalDifficulty++;
      }
      if (isMissingNumber(row.royaltyEstimate)) {
        patch.royaltyEstimate = curated.royaltyEstimate;
        fieldUpdateCounts.royaltyEstimate++;
      }
      if (isMissingNumber(row.brandStrength)) {
        patch.brandStrength = curated.brandStrength;
        fieldUpdateCounts.brandStrength++;
      }
    }

    const effectiveMin = patch.minimumCast ?? row.minimumCast;
    const effectiveMax = patch.maximumCast ?? row.maximumCast;
    const effectiveVoc = patch.vocalDifficulty ?? row.vocalDifficulty;

    const derivedTier = deriveStaffingTier(row.title, effectiveMin, effectiveMax, effectiveVoc);
    if (isMissingText(row.staffingTier)) {
      patch.staffingTier = derivedTier;
      fieldUpdateCounts.staffingTier++;
    }

    const effectiveTier = (patch.staffingTier ?? row.staffingTier ?? derivedTier) as StaffingTier;
    const derivedTags = deriveContentTags(row.title, effectiveTier);
    if (!Array.isArray(row.contentTags) || row.contentTags.length === 0) {
      patch.contentTags = derivedTags;
      fieldUpdateCounts.contentTags++;
    }

    if (Object.keys(patch).length > 0) {
      showUpdates.push({ id: row.id, title: row.title, patch });
    }
  }

  if (missingCuratedWarnings.length > 0) {
    console.warn(
      `[backfill-catalog] WARNING: ${missingCuratedWarnings.length} shows missing curated metadata:`
    );
    for (const w of missingCuratedWarnings) {
      console.warn(`  - ${w}`);
    }
  }

  console.log(`\n--- Master Shows Enrichment Plan ---`);
  console.log(`Rows to update: ${showUpdates.length} / ${allShows.length}`);
  console.log(`Field updates:`, fieldUpdateCounts);

  if (dryRun) {
    console.log(`\nSample master_shows updates (first 15):`);
    for (const u of showUpdates.slice(0, 15)) {
      console.log(`  #${u.id} "${u.title}" -> ${JSON.stringify(u.patch)}`);
    }
    if (showUpdates.length > 15) {
      console.log(`  ... and ${showUpdates.length - 15} more master_shows rows.`);
    }
  } else {
    for (const u of showUpdates) {
      await db
        .update(schema.masterShows)
        .set({
          ...u.patch,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(schema.masterShows.id, u.id),
            eq(schema.masterShows.organizationId, TARGET_ORG_ID)
          )
        );
    }
    console.log(`[backfill-catalog] Applied ${showUpdates.length} master_shows updates.`);
  }

  // -------------------------------------------------------------------------
  // 2. Link orphaned `productions` where `master_show_id IS NULL`
  // -------------------------------------------------------------------------
  const masterByNormTitle = new Map<string, { id: number; title: string }>();
  for (const ms of allShows) {
    const key = normalizeTitle(ms.title);
    if (key && !masterByNormTitle.has(key)) {
      masterByNormTitle.set(key, { id: ms.id, title: ms.title });
    }
  }

  const orphanProductions = await db
    .select({
      id: schema.productions.id,
      title: schema.productions.title,
      status: schema.productions.status,
      type: schema.productions.type,
      sessionLabel: schema.productions.sessionLabel,
    })
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, TARGET_ORG_ID),
        isNull(schema.productions.masterShowId)
      )
    )
    .orderBy(asc(schema.productions.id));

  const prodLinks: {
    prodId: number;
    prodTitle: string;
    prodStatus: string | null;
    masterShowId: number;
    masterShowTitle: string;
    matchReason: string;
  }[] = [];
  const unmatchedOrphans: { id: number; title: string }[] = [];

  for (const prod of orphanProductions) {
    const match = matchOrphanProductionToMasterShow(prod.title, masterByNormTitle);
    if (match) {
      prodLinks.push({
        prodId: prod.id,
        prodTitle: prod.title,
        prodStatus: prod.status,
        masterShowId: match.id,
        masterShowTitle: match.title,
        matchReason: match.matchReason,
      });
    } else {
      unmatchedOrphans.push({ id: prod.id, title: prod.title });
    }
  }

  console.log(`\n--- Orphaned Productions Linking Plan ---`);
  console.log(
    `Orphaned productions found: ${orphanProductions.length} | Matched: ${prodLinks.length} | Unmatched: ${unmatchedOrphans.length}`
  );
  for (const link of prodLinks) {
    console.log(
      `  prod #${link.prodId} [${link.prodStatus || "?"}] "${link.prodTitle}" -> master_show #${link.masterShowId} "${link.masterShowTitle}" (${link.matchReason})`
    );
  }
  if (unmatchedOrphans.length > 0) {
    console.warn(`Unmatched orphaned productions:`);
    for (const u of unmatchedOrphans) {
      console.warn(`  - prod #${u.id} "${u.title}"`);
    }
  }

  if (dryRun) {
    console.log(`\n[backfill-catalog] DRY RUN complete. No rows were mutated in Neon.`);
    return;
  }

  for (const link of prodLinks) {
    await db
      .update(schema.productions)
      .set({
        masterShowId: link.masterShowId,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.productions.id, link.prodId),
          eq(schema.productions.organizationId, TARGET_ORG_ID),
          isNull(schema.productions.masterShowId)
        )
      );
  }
  console.log(`[backfill-catalog] Linked ${prodLinks.length} orphaned productions.`);

  // -------------------------------------------------------------------------
  // 3. Final verification counts of remaining nulls/empties
  // -------------------------------------------------------------------------
  const verifiedShows = await db
    .select()
    .from(schema.masterShows)
    .where(eq(schema.masterShows.organizationId, TARGET_ORG_ID));

  const remainingOrphans = await db
    .select({ id: schema.productions.id, title: schema.productions.title })
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, TARGET_ORG_ID),
        isNull(schema.productions.masterShowId)
      )
    );

  const remainingNulls = {
    licensor: verifiedShows.filter((s) => isMissingText(s.licensor)).length,
    minimumCast: verifiedShows.filter((s) => isMissingNumber(s.minimumCast)).length,
    maximumCast: verifiedShows.filter((s) => isMissingNumber(s.maximumCast)).length,
    vocalDifficulty: verifiedShows.filter((s) => isMissingNumber(s.vocalDifficulty)).length,
    royaltyEstimate: verifiedShows.filter((s) => isMissingNumber(s.royaltyEstimate)).length,
    brandStrength: verifiedShows.filter((s) => isMissingNumber(s.brandStrength)).length,
    staffingTier: verifiedShows.filter((s) => isMissingText(s.staffingTier)).length,
    contentTagsEmpty: verifiedShows.filter(
      (s) => !Array.isArray(s.contentTags) || s.contentTags.length === 0
    ).length,
    orphanedProductions: remainingOrphans.length,
  };

  console.log(`\n--- Final Verification (organizationId=${TARGET_ORG_ID}) ---`);
  console.log(`Total master_shows: ${verifiedShows.length}`);
  console.log(`Remaining nulls/zeros/empties:`, remainingNulls);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error("[backfill-catalog] Fatal error:", err);
    process.exit(1);
  });
