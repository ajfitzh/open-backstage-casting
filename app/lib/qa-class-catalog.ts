// app/lib/qa-class-catalog.ts
// Seed catalog for the QA / Sample Database: 3 church campuses × 5 classes (15 total).
// Every class meets once a week on Monday 6:00–8:00 PM or Tuesday 6:30–8:30 PM,
// priced $200–$300 for the full season (20000–30000 cents).

export const QA_CHURCH_CAMPUSES = [
  "Grace Fellowship Church Campus",
  "Trinity Community Church Campus",
  "Redeemer Baptist Church Campus",
] as const;

export type QaCampusName = (typeof QA_CHURCH_CAMPUSES)[number];

export interface QaSeedClassDefinition {
  className: string;
  location: QaCampusName;
  roomName: string;
  day: "Monday" | "Tuesday";
  timeSlot: "6:00 PM – 8:00 PM" | "6:30 PM – 8:30 PM";
  minAge: number;
  maxAge: number;
  type: string;
  teacherName: string;
  tuitionCents: number;
  capacity: number;
  description: string;
  objectives: string;
}

const SLOTS = {
  MON: { day: "Monday" as const, timeSlot: "6:00 PM – 8:00 PM" as const },
  TUE: { day: "Tuesday" as const, timeSlot: "6:30 PM – 8:30 PM" as const },
};

export const QA_MULTI_CAMPUS_CLASSES: readonly QaSeedClassDefinition[] = [
  // Grace Fellowship Church Campus (5 classes)
  {
    className: "Acting Foundations",
    location: "Grace Fellowship Church Campus",
    roomName: "Fellowship Hall A",
    ...SLOTS.MON,
    minAge: 8,
    maxAge: 12,
    type: "Acting",
    teacherName: "Hannah Brooks",
    tuitionCents: 22500,
    capacity: 18,
    description: "Build confidence, stage presence, and truthful scene work through improv and short scripts.",
    objectives: "Overview: Ensemble basics & truthful listening.\nWeeks 1–3: Theater games, projection & stage directions.\nWeeks 4–7: Two-person scenes & character objectives.\nWeeks 8–10: Rehearsal & showcase performance.\nMaterials: Comfortable movement clothes, closed-toe shoes, water bottle, pencil.",
  },
  {
    className: "Musical Theater Dance",
    location: "Grace Fellowship Church Campus",
    roomName: "Youth Room 102",
    ...SLOTS.MON,
    minAge: 10,
    maxAge: 16,
    type: "Dance",
    teacherName: "Marcus Rivera",
    tuitionCents: 25000,
    capacity: 20,
    description: "High-energy Broadway choreography fundamentals including jazz squares, grapevines, and storytelling movement.",
    objectives: "Overview: Rhythm, musicality & ensemble choreography.\nWeeks 1–3: Warm-ups, isolations & classic steps.\nWeeks 4–7: Full chorus combination with formations.\nWeeks 8–10: Performance polish & showcase.\nMaterials: Jazz shoes or sneakers, athletic attire, water bottle.",
  },
  {
    className: "Voice & Ensemble Singing",
    location: "Grace Fellowship Church Campus",
    roomName: "Choir Loft",
    ...SLOTS.TUE,
    minAge: 9,
    maxAge: 15,
    type: "Vocal",
    teacherName: "Rachel Kim",
    tuitionCents: 24000,
    capacity: 20,
    description: "Healthy vocal technique, breath support, harmonies, and acting through song.",
    objectives: "Overview: Pitch accuracy, diction & two-part harmony.\nWeeks 1–3: Breath support & vocal warm-ups.\nWeeks 4–7: Group medley & solo storytelling.\nWeeks 8–10: Staging & final recital.\nMaterials: Binder for sheet music, pencil, water bottle.",
  },
  {
    className: "Creative Dramatics",
    location: "Grace Fellowship Church Campus",
    roomName: "Room 105",
    ...SLOTS.TUE,
    minAge: 6,
    maxAge: 9,
    type: "Acting",
    teacherName: "Claire Bennett",
    tuitionCents: 20000,
    capacity: 15,
    description: "Playful introduction to storytelling, pantomime, and character imagination for younger performers.",
    objectives: "Overview: Imagination, teamwork & speaking clearly.\nWeeks 1–3: Story circles & expressive movement.\nWeeks 4–7: Short fable dramatizations.\nWeeks 8–10: Share-a-story family showcase.\nMaterials: Comfortable clothes, sneakers, water bottle.",
  },
  {
    className: "Stagecraft & Props Workshop",
    location: "Grace Fellowship Church Campus",
    roomName: "Activity Center",
    ...SLOTS.MON,
    minAge: 12,
    maxAge: 18,
    type: "Technical Theater",
    teacherName: "David Okafor",
    tuitionCents: 27500,
    capacity: 14,
    description: "Hands-on scenic painting, prop building, and backstage crew cueing for live productions.",
    objectives: "Overview: Safe shop practices & backstage leadership.\nWeeks 1–3: Tool safety, measuring & prop design.\nWeeks 4–7: Building & painting set pieces.\nWeeks 8–10: Run-crew transitions & cueing.\nMaterials: Closed-toe shoes, work shirt, safety glasses provided.",
  },

  // Trinity Community Church Campus (5 classes)
  {
    className: "Scene Study Intensive",
    location: "Trinity Community Church Campus",
    roomName: "Sanctuary Annex",
    ...SLOTS.MON,
    minAge: 13,
    maxAge: 18,
    type: "Acting",
    teacherName: "Jonathan Patel",
    tuitionCents: 28000,
    capacity: 16,
    description: "Script analysis, beats, tactics, and emotionally grounded scene work for teen actors.",
    objectives: "Overview: Deep script breakdown & partner connection.\nWeeks 1–3: Cold readings & beat mapping.\nWeeks 4–7: Rehearsed contemporary scenes.\nWeeks 8–10: Critiques & final showcase.\nMaterials: Printed scripts, highlighter, notebook, pencil.",
  },
  {
    className: "Tap & Rhythm Lab",
    location: "Trinity Community Church Campus",
    roomName: "Multipurpose Room B",
    ...SLOTS.MON,
    minAge: 8,
    maxAge: 14,
    type: "Dance",
    teacherName: "Tessa Nguyen",
    tuitionCents: 23500,
    capacity: 16,
    description: "Crisp footwork, timing, and joyful percussive movement for beginner and intermediate tappers.",
    objectives: "Overview: Clean sound clarity & rhythmic confidence.\nWeeks 1–3: Shuffles, flaps & cramp rolls.\nWeeks 4–7: Syncopated combinations & turns.\nWeeks 8–10: Showcase routine.\nMaterials: Tap shoes, comfortable pants, water bottle.",
  },
  {
    className: "Improv Comedy Troupe",
    location: "Trinity Community Church Campus",
    roomName: "Room 204",
    ...SLOTS.TUE,
    minAge: 11,
    maxAge: 17,
    type: "Improv",
    teacherName: "Benji Morales",
    tuitionCents: 21500,
    capacity: 16,
    description: "Fast-paced short-form improv games emphasizing 'Yes, And!', character choices, and comedic timing.",
    objectives: "Overview: Active listening & fearless ensemble play.\nWeeks 1–3: Spontaneity & agreement games.\nWeeks 4–7: Scene building & heightening.\nWeeks 8–10: Live improv jam night.\nMaterials: Movement-friendly clothes, closed-toe shoes.",
  },
  {
    className: "Audition Prep & Monologues",
    location: "Trinity Community Church Campus",
    roomName: "Chapel Loft",
    ...SLOTS.TUE,
    minAge: 12,
    maxAge: 18,
    type: "Audition Prep",
    teacherName: "Lauren Foster",
    tuitionCents: 26000,
    capacity: 14,
    description: "Build a confident 16-bar cut, polish contrasting monologues, and practice slating for callbacks.",
    objectives: "Overview: Audition book readiness & room poise.\nWeeks 1–3: Material selection & slating.\nWeeks 4–7: Mock auditions & feedback.\nWeeks 8–10: Final audition showcase.\nMaterials: Sheet music binder, monologue copies, character shoes/sneakers.",
  },
  {
    className: "Junior Musical Theater",
    location: "Trinity Community Church Campus",
    roomName: "Youth Loft",
    ...SLOTS.TUE,
    minAge: 7,
    maxAge: 11,
    type: "Musical Theater",
    teacherName: "Megan Gallagher",
    tuitionCents: 22000,
    capacity: 20,
    description: "Sing, dance, and act together while learning a mini-revue from start to finish.",
    objectives: "Overview: Triple-threat fundamentals for young performers.\nWeeks 1–3: Opening song & character voices.\nWeeks 4–7: Simple blocking & choreography.\nWeeks 8–10: Mini-revue performance.\nMaterials: Closed-toe shoes, water bottle, script folder.",
  },

  // Redeemer Baptist Church Campus (5 classes)
  {
    className: "Choreography & Movement",
    location: "Redeemer Baptist Church Campus",
    roomName: "Gymnasium Stage",
    ...SLOTS.MON,
    minAge: 11,
    maxAge: 18,
    type: "Dance",
    teacherName: "Sofia Alvarez",
    tuitionCents: 25500,
    capacity: 22,
    description: "Dynamic theater dance covering staging transitions, storytelling arcs, and partner work.",
    objectives: "Overview: Spatial awareness & expressive stage movement.\nWeeks 1–3: Core strength & across-the-floor drills.\nWeeks 4–7: Ensemble production number.\nWeeks 8–10: Performance polish.\nMaterials: Jazz shoes or sneakers, athletic wear, water bottle.",
  },
  {
    className: "Storytelling & Speech",
    location: "Redeemer Baptist Church Campus",
    roomName: "Room 110",
    ...SLOTS.MON,
    minAge: 8,
    maxAge: 13,
    type: "Acting",
    teacherName: "Noah Wallace",
    tuitionCents: 20500,
    capacity: 15,
    description: "Develop clear articulation, vocal variety, and confident public speaking through dramatic readings.",
    objectives: "Overview: Diction, pacing & audience engagement.\nWeeks 1–3: Vocal projection & tongue twisters.\nWeeks 4–7: Expressive storytelling pieces.\nWeeks 8–10: Final reading showcase.\nMaterials: Folder, pencil, water bottle.",
  },
  {
    className: "Costume & Makeup Design",
    location: "Redeemer Baptist Church Campus",
    roomName: "Craft Studio",
    ...SLOTS.TUE,
    minAge: 12,
    maxAge: 18,
    type: "Technical Theater",
    teacherName: "Natalie Grant",
    tuitionCents: 29500,
    capacity: 14,
    description: "Explore character sketching, fabric choices, quick-changes, and stage makeup basics.",
    objectives: "Overview: Visual storytelling through costume & makeup.\nWeeks 1–3: Color theory & character renderings.\nWeeks 4–7: Costume sourcing & quick-change planning.\nWeeks 8–10: Design portfolio presentation.\nMaterials: Sketchbook, colored pencils, apron.",
  },
  {
    className: "Lighting & Sound Basics",
    location: "Redeemer Baptist Church Campus",
    roomName: "Sanctuary Booth",
    ...SLOTS.TUE,
    minAge: 13,
    maxAge: 18,
    type: "Technical Theater",
    teacherName: "Caleb Simmons",
    tuitionCents: 30000,
    capacity: 12,
    description: "Learn mic checks, wireless pack placement, sound cueing, and theatrical lighting plots.",
    objectives: "Overview: Live audio & lighting console fundamentals.\nWeeks 1–3: Signal flow & wireless mic prep.\nWeeks 4–7: Cue sheets & basic light programming.\nWeeks 8–10: Live tech rehearsal simulation.\nMaterials: Closed-toe shoes, notebook, black shirt for tech.",
  },
  {
    className: "Showcase Ensemble",
    location: "Redeemer Baptist Church Campus",
    roomName: "Fellowship Room C",
    ...SLOTS.TUE,
    minAge: 9,
    maxAge: 15,
    type: "Musical Theater",
    teacherName: "Emily Cho",
    tuitionCents: 26500,
    capacity: 20,
    description: "Combine singing, dancing, and acting in a collaborative end-of-season theater showcase.",
    objectives: "Overview: Full rehearsal process from table read to bow.\nWeeks 1–3: Casting & music learning.\nWeeks 4–7: Blocking & choreography.\nWeeks 8–10: Tech run & family showcase.\nMaterials: Script binder, jazz shoes/sneakers, water bottle.",
  },
] as const;
