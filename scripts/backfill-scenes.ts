// scripts/backfill-scenes.ts
// Idempotent Neon PostgreSQL script that populates script scene outlines
// (`scenes` table) for productions in organizationId = 1 (cytfred) that
// currently have 0 scenes.
//
// Usage:
//   npx tsx scripts/backfill-scenes.ts --dry-run
//   npx tsx scripts/backfill-scenes.ts
//   npm run db:backfill-scenes

import { config } from "dotenv";
config({ path: ".env.local" });

import { asc, eq } from "drizzle-orm";
import { getDb, schema } from "../db/index.ts";

const TARGET_ORG_ID = 1;

interface SceneSeed {
  sceneName: string;
  act: "Act 1" | "Act 2" | "One-Act";
  sceneType: "Musical Number" | "Dialogue" | "Dance" | "Finale" | "Reprise";
  musicLoad: number;
  danceLoad: number;
  blockingLoad: number;
}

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

const SCENE_OUTLINES: Array<{
  key: string;
  externalIds?: number[];
  titleMatchers: string[];
  scenes: SceneSeed[];
}> = [
  {
    key: "charlie-brown-christmas",
    externalIds: [139],
    titleMatchers: ["a charlie brown christmas", "charlie brown christmas"],
    scenes: [
      { sceneName: "Christmas Time Is Here (Opening)", act: "One-Act", sceneType: "Musical Number", musicLoad: 4, danceLoad: 2, blockingLoad: 3 },
      { sceneName: "Skating Pond & Mailbox", act: "One-Act", sceneType: "Dialogue", musicLoad: 1, danceLoad: 2, blockingLoad: 4 },
      { sceneName: "Lucy's Psychiatric Booth", act: "One-Act", sceneType: "Dialogue", musicLoad: 0, danceLoad: 0, blockingLoad: 4 },
      { sceneName: "Snoopy's Doghouse Decorating", act: "One-Act", sceneType: "Dialogue", musicLoad: 2, danceLoad: 2, blockingLoad: 4 },
      { sceneName: "Sally's Letter to Santa", act: "One-Act", sceneType: "Dialogue", musicLoad: 0, danceLoad: 0, blockingLoad: 3 },
      { sceneName: "Auditorium Rehearsal / Linus & Lucy", act: "One-Act", sceneType: "Dance", musicLoad: 3, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "Schroeder's Piano & Play Casting", act: "One-Act", sceneType: "Dialogue", musicLoad: 2, danceLoad: 0, blockingLoad: 4 },
      { sceneName: "Tree Lot / Finding the Tree", act: "One-Act", sceneType: "Dialogue", musicLoad: 1, danceLoad: 0, blockingLoad: 4 },
      { sceneName: "Return to Auditorium & Linus's Speech (Luke 2)", act: "One-Act", sceneType: "Dialogue", musicLoad: 1, danceLoad: 0, blockingLoad: 5 },
      { sceneName: "Decorating the Tree & Hark! The Herald Angels Sing", act: "One-Act", sceneType: "Finale", musicLoad: 5, danceLoad: 2, blockingLoad: 4 },
      { sceneName: "Curtain Call / Christmas Time Is Here (Reprise)", act: "One-Act", sceneType: "Reprise", musicLoad: 4, danceLoad: 2, blockingLoad: 2 },
    ],
  },
  {
    key: "frozen",
    externalIds: [140],
    titleMatchers: ["frozen", "frozen jr", "disney s frozen", "disneys frozen"],
    scenes: [
      { sceneName: "Vuelie / Let the Sun Shine On", act: "Act 1", sceneType: "Musical Number", musicLoad: 5, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "A Little Bit of You / Hidden Folk", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "Do You Want to Build a Snowman?", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "For the First Time in Forever", act: "Act 1", sceneType: "Musical Number", musicLoad: 5, danceLoad: 4, blockingLoad: 4 },
      { sceneName: "Coronation & Love Is an Open Door", act: "Act 1", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "Let It Go (Act 1 Finale)", act: "Act 1", sceneType: "Finale", musicLoad: 5, danceLoad: 3, blockingLoad: 5 },
      { sceneName: "Hygge (Wandering Oaken's)", act: "Act 2", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "In Summer (Olaf's Introduction)", act: "Act 2", sceneType: "Musical Number", musicLoad: 4, danceLoad: 4, blockingLoad: 3 },
      { sceneName: "Ice Palace Confrontation", act: "Act 2", sceneType: "Dialogue", musicLoad: 3, danceLoad: 1, blockingLoad: 5 },
      { sceneName: "Fixer Upper", act: "Act 2", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "Colder by the Minute & True Love's Act", act: "Act 2", sceneType: "Dialogue", musicLoad: 4, danceLoad: 2, blockingLoad: 5 },
      { sceneName: "Finale / Let It Go (Reprise)", act: "Act 2", sceneType: "Finale", musicLoad: 5, danceLoad: 3, blockingLoad: 4 },
    ],
  },
  {
    key: "madagascar-kids",
    externalIds: [141],
    titleMatchers: ["madagascar", "madagascar a musical adventure", "madagascar kids"],
    scenes: [
      { sceneName: "It's Showtime / Wild and Free", act: "One-Act", sceneType: "Musical Number", musicLoad: 4, danceLoad: 4, blockingLoad: 4 },
      { sceneName: "Marty's Birthday & Best Friends", act: "One-Act", sceneType: "Musical Number", musicLoad: 3, danceLoad: 3, blockingLoad: 3 },
      { sceneName: "Escape from Central Park Zoo", act: "One-Act", sceneType: "Dialogue", musicLoad: 1, danceLoad: 2, blockingLoad: 4 },
      { sceneName: "Grand Central Station Chase", act: "One-Act", sceneType: "Dialogue", musicLoad: 2, danceLoad: 3, blockingLoad: 5 },
      { sceneName: "Penguins' Sea Shanty", act: "One-Act", sceneType: "Musical Number", musicLoad: 3, danceLoad: 4, blockingLoad: 3 },
      { sceneName: "Welcome to Me / I Like to Move It", act: "One-Act", sceneType: "Dance", musicLoad: 5, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "Steak! (Alex's Hunger)", act: "One-Act", sceneType: "Musical Number", musicLoad: 4, danceLoad: 4, blockingLoad: 4 },
      { sceneName: "Foosa Attack & Rescue", act: "One-Act", sceneType: "Dialogue", musicLoad: 2, danceLoad: 3, blockingLoad: 5 },
      { sceneName: "Together Forever / I Like to Move It (Finale)", act: "One-Act", sceneType: "Finale", musicLoad: 5, danceLoad: 5, blockingLoad: 4 },
    ],
  },
  {
    key: "tuck-everlasting",
    externalIds: [142],
    titleMatchers: ["tuck everlasting"],
    scenes: [
      { sceneName: "Live Like This (Prologue)", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "Good Girl Winnie Foster", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 2, blockingLoad: 4 },
      { sceneName: "Into the Wood & The Spring", act: "Act 1", sceneType: "Dialogue", musicLoad: 2, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "Top of the World", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "The Story of the Tucks", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 2, blockingLoad: 4 },
      { sceneName: "My Most Beautiful Day", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 2, blockingLoad: 3 },
      { sceneName: "Partner in Crime (The Fair)", act: "Act 1", sceneType: "Dance", musicLoad: 5, danceLoad: 5, blockingLoad: 5 },
      { sceneName: "Seventeen", act: "Act 2", sceneType: "Musical Number", musicLoad: 4, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "Everything's Golden (Man in the Yellow Suit)", act: "Act 2", sceneType: "Musical Number", musicLoad: 4, danceLoad: 4, blockingLoad: 4 },
      { sceneName: "Time & The Jailbreak", act: "Act 2", sceneType: "Dialogue", musicLoad: 3, danceLoad: 1, blockingLoad: 5 },
      { sceneName: "Everlasting & The Story of Winnie Foster (Ballet)", act: "Act 2", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 5 },
      { sceneName: "The Wheel / Finale", act: "Act 2", sceneType: "Finale", musicLoad: 5, danceLoad: 2, blockingLoad: 4 },
    ],
  },
  {
    key: "singin-in-the-rain",
    externalIds: [138],
    titleMatchers: ["singin in the rain", "singing in the rain"],
    scenes: [
      { sceneName: "Red Carpet Premiere & Fit as a Fiddle", act: "Act 1", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "You Stepped Out of a Dream / Meeting Kathy", act: "Act 1", sceneType: "Dialogue", musicLoad: 3, danceLoad: 2, blockingLoad: 4 },
      { sceneName: "All I Do Is Dream of You", act: "Act 1", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "Make 'Em Laugh", act: "Act 1", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 5 },
      { sceneName: "You Were Meant for Me (Soundstage)", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 4, blockingLoad: 3 },
      { sceneName: "Moses Supposes", act: "Act 1", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "Good Morning", act: "Act 1", sceneType: "Dance", musicLoad: 5, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "Singin' in the Rain (Act 1 Finale)", act: "Act 1", sceneType: "Finale", musicLoad: 5, danceLoad: 5, blockingLoad: 5 },
      { sceneName: "What's Wrong with Me? (Lina's Solo)", act: "Act 2", sceneType: "Musical Number", musicLoad: 3, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "Broadway Melody", act: "Act 2", sceneType: "Dance", musicLoad: 5, danceLoad: 5, blockingLoad: 5 },
      { sceneName: "The Dancing Cavalier Premiere & Curtain Reveal", act: "Act 2", sceneType: "Dialogue", musicLoad: 2, danceLoad: 1, blockingLoad: 5 },
      { sceneName: "You Are My Lucky Star / Finale", act: "Act 2", sceneType: "Finale", musicLoad: 5, danceLoad: 4, blockingLoad: 4 },
    ],
  },
  {
    key: "wizard-of-oz",
    externalIds: [58],
    titleMatchers: ["the wizard of oz", "wizard of oz"],
    scenes: [
      { sceneName: "Kansas Farm & Over the Rainbow", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 0, blockingLoad: 4 },
      { sceneName: "The Cyclone & Arrival in Munchkinland", act: "Act 1", sceneType: "Musical Number", musicLoad: 5, danceLoad: 4, blockingLoad: 5 },
      { sceneName: "Ding-Dong! The Witch Is Dead / Yellow Brick Road", act: "Act 1", sceneType: "Dance", musicLoad: 5, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "If I Only Had a Brain (Scarecrow)", act: "Act 1", sceneType: "Dance", musicLoad: 4, danceLoad: 4, blockingLoad: 4 },
      { sceneName: "If I Only Had a Heart (Tin Man)", act: "Act 1", sceneType: "Dance", musicLoad: 4, danceLoad: 4, blockingLoad: 4 },
      { sceneName: "Lions and Tigers and Bears / Cowardly Lion", act: "Act 1", sceneType: "Dialogue", musicLoad: 3, danceLoad: 2, blockingLoad: 4 },
      { sceneName: "Poppies & Emerald City Gates", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "The Merry Old Land of Oz", act: "Act 2", sceneType: "Dance", musicLoad: 5, danceLoad: 5, blockingLoad: 5 },
      { sceneName: "If I Were King of the Forest", act: "Act 2", sceneType: "Musical Number", musicLoad: 4, danceLoad: 2, blockingLoad: 4 },
      { sceneName: "Haunted Forest & Jitterbug", act: "Act 2", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "The Witch's Castle & Melting", act: "Act 2", sceneType: "Dialogue", musicLoad: 2, danceLoad: 2, blockingLoad: 5 },
      { sceneName: "Emerald City Farewell & There's No Place Like Home", act: "Act 2", sceneType: "Finale", musicLoad: 4, danceLoad: 2, blockingLoad: 4 },
    ],
  },
  {
    key: "high-school-musical",
    externalIds: [69],
    titleMatchers: ["high school musical", "high school musical jr"],
    scenes: [
      { sceneName: "Wildcat Cheer (Opening)", act: "Act 1", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "Start of Something New", act: "Act 1", sceneType: "Musical Number", musicLoad: 5, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "Get'cha Head in the Game", act: "Act 1", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 5 },
      { sceneName: "Auditions & What I've Been Looking For", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "Stick to the Status Quo (Act 1 Finale)", act: "Act 1", sceneType: "Finale", musicLoad: 5, danceLoad: 5, blockingLoad: 5 },
      { sceneName: "I Can't Take My Eyes Off of You / Counting on You", act: "Act 2", sceneType: "Musical Number", musicLoad: 4, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "When There Was Me and You", act: "Act 2", sceneType: "Musical Number", musicLoad: 4, danceLoad: 0, blockingLoad: 3 },
      { sceneName: "Bop to the Top", act: "Act 2", sceneType: "Dance", musicLoad: 4, danceLoad: 5, blockingLoad: 4 },
      { sceneName: "Breaking Free (Callbacks)", act: "Act 2", sceneType: "Musical Number", musicLoad: 5, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "We're All in This Together (Finale)", act: "Act 2", sceneType: "Finale", musicLoad: 5, danceLoad: 5, blockingLoad: 5 },
    ],
  },
  {
    key: "little-mermaid",
    externalIds: [44],
    titleMatchers: ["the little mermaid", "little mermaid", "little mermaid jr", "the little mermaid jr"],
    scenes: [
      { sceneName: "Fathoms Below", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 3, blockingLoad: 4 },
      { sceneName: "Daughters of Triton", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 4, blockingLoad: 3 },
      { sceneName: "Human Stuff (Scuttle & Gulls)", act: "Act 1", sceneType: "Dance", musicLoad: 3, danceLoad: 4, blockingLoad: 4 },
      { sceneName: "Part of Your World", act: "Act 1", sceneType: "Musical Number", musicLoad: 5, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "The Storm & Rescue of Prince Eric", act: "Act 1", sceneType: "Dialogue", musicLoad: 2, danceLoad: 2, blockingLoad: 5 },
      { sceneName: "Under the Sea", act: "Act 1", sceneType: "Dance", musicLoad: 5, danceLoad: 5, blockingLoad: 5 },
      { sceneName: "Poor Unfortunate Souls", act: "Act 1", sceneType: "Finale", musicLoad: 5, danceLoad: 3, blockingLoad: 5 },
      { sceneName: "Les Poissons (Chef Louis)", act: "Act 2", sceneType: "Dance", musicLoad: 4, danceLoad: 4, blockingLoad: 4 },
      { sceneName: "One Step Closer", act: "Act 2", sceneType: "Dance", musicLoad: 4, danceLoad: 4, blockingLoad: 3 },
      { sceneName: "Kiss the Girl", act: "Act 2", sceneType: "Musical Number", musicLoad: 5, danceLoad: 4, blockingLoad: 4 },
      { sceneName: "The Contest & Ursula's Defeat", act: "Act 2", sceneType: "Dialogue", musicLoad: 3, danceLoad: 2, blockingLoad: 5 },
      { sceneName: "Finale Ultimo", act: "Act 2", sceneType: "Finale", musicLoad: 5, danceLoad: 3, blockingLoad: 4 },
    ],
  },
  {
    key: "into-the-woods",
    externalIds: [1],
    titleMatchers: ["into the woods", "into the woods jr"],
    scenes: [
      { sceneName: "Prologue: Into the Woods", act: "Act 1", sceneType: "Musical Number", musicLoad: 5, danceLoad: 2, blockingLoad: 5 },
      { sceneName: "Cinderella at the Grave & Hello, Little Girl", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "I Guess This Is Goodbye / Maybe They're Magic", act: "Act 1", sceneType: "Musical Number", musicLoad: 4, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "I Know Things Now & Giants in the Sky", act: "Act 1", sceneType: "Musical Number", musicLoad: 5, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "Agony & It Takes Two", act: "Act 1", sceneType: "Musical Number", musicLoad: 5, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "Stay With Me & On the Steps of the Palace", act: "Act 1", sceneType: "Musical Number", musicLoad: 5, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "Ever After (Act 1 Finale)", act: "Act 1", sceneType: "Finale", musicLoad: 5, danceLoad: 2, blockingLoad: 5 },
      { sceneName: "Act 2 Prologue: So Happy / Giant's Arrival", act: "Act 2", sceneType: "Musical Number", musicLoad: 5, danceLoad: 1, blockingLoad: 5 },
      { sceneName: "Moments in the Woods & Your Fault", act: "Act 2", sceneType: "Musical Number", musicLoad: 5, danceLoad: 1, blockingLoad: 5 },
      { sceneName: "Last Midnight", act: "Act 2", sceneType: "Musical Number", musicLoad: 5, danceLoad: 1, blockingLoad: 4 },
      { sceneName: "No More & No One Is Alone", act: "Act 2", sceneType: "Musical Number", musicLoad: 5, danceLoad: 0, blockingLoad: 4 },
      { sceneName: "Children Will Listen / Finale", act: "Act 2", sceneType: "Finale", musicLoad: 5, danceLoad: 1, blockingLoad: 4 },
    ],
  },
];

function matchOutline(prod: { id: number; baserowId: number | null; title: string }): SceneSeed[] | null {
  const norm = normalizeTitle(prod.title || "");

  for (const outline of SCENE_OUTLINES) {
    for (const matcher of outline.titleMatchers) {
      if (norm === matcher || norm.includes(matcher)) {
        return outline.scenes;
      }
    }
  }

  return null;
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const db = getDb();

  console.log(
    `[backfill-scenes] Starting for organizationId=${TARGET_ORG_ID} (${dryRun ? "DRY RUN" : "LIVE"})...`
  );

  const [productions, existingScenes] = await Promise.all([
    db
      .select({
        id: schema.productions.id,
        baserowId: schema.productions.baserowId,
        title: schema.productions.title,
        status: schema.productions.status,
      })
      .from(schema.productions)
      .where(eq(schema.productions.organizationId, TARGET_ORG_ID))
      .orderBy(asc(schema.productions.id)),
    db
      .select({
        id: schema.scenes.id,
        productionId: schema.scenes.productionId,
      })
      .from(schema.scenes)
      .where(eq(schema.scenes.organizationId, TARGET_ORG_ID)),
  ]);

  const sceneCountByProdId = new Map<number, number>();
  for (const s of existingScenes) {
    if (s.productionId != null) {
      sceneCountByProdId.set(s.productionId, (sceneCountByProdId.get(s.productionId) ?? 0) + 1);
    }
  }

  let productionsBackfilled = 0;
  let productionsSkippedExisting = 0;
  let totalScenesInserted = 0;

  for (const prod of productions) {
    const existingCount = sceneCountByProdId.get(prod.id) ?? 0;
    const outline = matchOutline(prod);

    if (!outline) continue;

    if (existingCount > 0) {
      productionsSkippedExisting++;
      console.log(
        `  [skip] #${prod.baserowId ?? prod.id} "${prod.title}" already has ${existingCount} scene(s).`
      );
      continue;
    }

    const rowsToInsert = outline.map((seed, index) => ({
      organizationId: TARGET_ORG_ID,
      productionId: prod.id,
      sceneName: seed.sceneName,
      act: seed.act,
      sceneType: seed.sceneType,
      sortOrder: index + 1,
      musicLoad: seed.musicLoad,
      danceLoad: seed.danceLoad,
      blockingLoad: seed.blockingLoad,
      musicStatus: seed.musicLoad > 0 ? "New" : null,
      danceStatus: seed.danceLoad > 0 ? "New" : null,
      blockingStatus: seed.blockingLoad > 0 ? "New" : null,
    }));

    if (dryRun) {
      console.log(
        `  [dry-run] Would insert ${rowsToInsert.length} scenes for #${prod.baserowId ?? prod.id} "${prod.title}" (internal id=${prod.id})`
      );
    } else {
      await db.insert(schema.scenes).values(rowsToInsert);
      console.log(
        `  [inserted] ${rowsToInsert.length} scenes for #${prod.baserowId ?? prod.id} "${prod.title}" (internal id=${prod.id})`
      );
    }

    productionsBackfilled++;
    totalScenesInserted += rowsToInsert.length;
  }

  console.log("\n[backfill-scenes] Summary:");
  console.log(`  Productions backfilled:      ${productionsBackfilled}`);
  console.log(`  Productions skipped (exist): ${productionsSkippedExisting}`);
  console.log(`  Total scenes ${dryRun ? "planned" : "inserted"}:      ${totalScenesInserted}`);
}

main().catch((err) => {
  console.error("[backfill-scenes] Fatal error:", err);
  process.exit(1);
});
