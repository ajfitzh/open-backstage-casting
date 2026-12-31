// QA stand-in productions for the member show-history carousel.
// Titles, cast names, and poster paths are fictional. Posters are generated
// artwork with no photographs of people.

export interface QaShowHistoryCastSpec {
  firstName: string;
  lastName: string;
  roleName: string;
}

export interface QaShowHistoryMediaSpec {
  fileName: string;
  caption: string;
  type: "Playbill" | "Photo";
}

export interface QaShowHistoryProductionSpec {
  title: string;
  seasonName: string;
  sessionLabel: string;
  openingNight: string;
  closingNight: string;
  posterFile: string;
  historicalCastSize: number;
  cast: QaShowHistoryCastSpec[];
  media: QaShowHistoryMediaSpec[];
}

export const QA_SHOW_HISTORY_POSTER_DIR = "/qa/show-history";

export const QA_SHOW_HISTORY_PRODUCTIONS: readonly QaShowHistoryProductionSpec[] = [
  {
    title: "The Paper Lantern",
    seasonName: "2014-2015",
    sessionLabel: "Fall 2014",
    openingNight: "2014-11-07",
    closingNight: "2014-11-09",
    posterFile: "paper-lantern.png",
    historicalCastSize: 4,
    cast: [
      { firstName: "Alex", lastName: "Quinn", roleName: "Narrator" },
      { firstName: "Riley", lastName: "Chen", roleName: "Lantern Keeper" },
      { firstName: "Morgan", lastName: "Blake", roleName: "Night Watch" },
      { firstName: "Remy", lastName: "Adler", roleName: "Village Singer" },
    ],
    media: [
      { fileName: "paper-lantern.png", caption: "Show poster", type: "Playbill" },
      { fileName: "paper-lantern-stage.png", caption: "Stage wash, no performers", type: "Photo" },
    ],
  },
  {
    title: "The Paper Lantern",
    seasonName: "2017-2018",
    sessionLabel: "Spring 2018",
    openingNight: "2018-04-13",
    closingNight: "2018-04-15",
    posterFile: "paper-lantern.png",
    historicalCastSize: 4,
    cast: [
      { firstName: "Riley", lastName: "Chen", roleName: "Narrator" },
      { firstName: "Morgan", lastName: "Blake", roleName: "Lantern Keeper" },
      { firstName: "Casey", lastName: "Ortiz", roleName: "Night Watch" },
      { firstName: "Alex", lastName: "Quinn", roleName: "Village Singer" },
    ],
    media: [
      { fileName: "paper-lantern.png", caption: "Show poster", type: "Playbill" },
      { fileName: "paper-lantern-stage.png", caption: "Stage wash, no performers", type: "Photo" },
    ],
  },
  {
    title: "Harbor Lights",
    seasonName: "2016-2017",
    sessionLabel: "Spring 2017",
    openingNight: "2017-04-21",
    closingNight: "2017-04-23",
    posterFile: "harbor-lights.png",
    historicalCastSize: 4,
    cast: [
      { firstName: "Jamie", lastName: "Brooks", roleName: "Harbor Master" },
      { firstName: "Remy", lastName: "Adler", roleName: "Lookout" },
      { firstName: "Quinn", lastName: "Patel", roleName: "Cartographer" },
      { firstName: "Sam", lastName: "Nguyen", roleName: "Chorus" },
    ],
    media: [
      { fileName: "harbor-lights.png", caption: "Show poster", type: "Playbill" },
      { fileName: "harbor-lights-stage.png", caption: "Empty pier set", type: "Photo" },
    ],
  },
  {
    title: "The Clockwork Garden",
    seasonName: "2019-2020",
    sessionLabel: "Fall 2019",
    openingNight: "2019-11-15",
    closingNight: "2019-11-17",
    posterFile: "clockwork-garden.png",
    historicalCastSize: 4,
    cast: [
      { firstName: "Drew", lastName: "Hale", roleName: "Inventor" },
      { firstName: "Eden", lastName: "Walsh", roleName: "Garden Sprite" },
      { firstName: "Finley", lastName: "Ross", roleName: "Timekeeper" },
      { firstName: "Harper", lastName: "Diaz", roleName: "Chorus" },
    ],
    media: [
      { fileName: "clockwork-garden.png", caption: "Show poster", type: "Playbill" },
      { fileName: "clockwork-garden-stage.png", caption: "Garden gears set", type: "Photo" },
    ],
  },
  {
    title: "Midwinter Carols",
    seasonName: "2021-2022",
    sessionLabel: "Winter 2021",
    openingNight: "2021-12-10",
    closingNight: "2021-12-12",
    posterFile: "midwinter-carols.png",
    historicalCastSize: 4,
    cast: [
      { firstName: "Indigo", lastName: "Shaw", roleName: "Carol Leader" },
      { firstName: "Jules", lastName: "Kim", roleName: "Bell Ringer" },
      { firstName: "Kai", lastName: "Bennett", roleName: "Storyteller" },
      { firstName: "Logan", lastName: "Price", roleName: "Chorus" },
    ],
    media: [
      { fileName: "midwinter-carols.png", caption: "Show poster", type: "Playbill" },
      { fileName: "midwinter-carols-stage.png", caption: "Winter backdrop", type: "Photo" },
    ],
  },
  {
    title: "The Painted Door",
    seasonName: "2022-2023",
    sessionLabel: "Spring 2023",
    openingNight: "2023-04-14",
    closingNight: "2023-04-16",
    posterFile: "painted-door.png",
    historicalCastSize: 4,
    cast: [
      { firstName: "Marley", lastName: "Cole", roleName: "Painter" },
      { firstName: "Noel", lastName: "Grant", roleName: "Doorkeeper" },
      { firstName: "Oakley", lastName: "Frost", roleName: "Neighbor" },
      { firstName: "Parker", lastName: "Wells", roleName: "Chorus" },
    ],
    media: [
      { fileName: "painted-door.png", caption: "Show poster", type: "Playbill" },
      { fileName: "painted-door-stage.png", caption: "Painted doorway set", type: "Photo" },
    ],
  },
  {
    title: "Starlight Revue",
    seasonName: "2024-2025",
    sessionLabel: "Fall 2024",
    openingNight: "2024-11-08",
    closingNight: "2024-11-10",
    posterFile: "starlight-revue.png",
    historicalCastSize: 40,
    cast: starlightRevueCast(),
    media: [
      { fileName: "starlight-revue.png", caption: "Show poster", type: "Playbill" },
      { fileName: "starlight-revue-stage.png", caption: "Star drop, empty stage", type: "Photo" },
    ],
  },
];

export function qaShowHistoryPosterUrl(fileName: string): string {
  return `${QA_SHOW_HISTORY_POSTER_DIR}/${fileName}`;
}

/** Forty fictional names so the collapsed cast preview can be exercised. */
export function starlightRevueCast(): QaShowHistoryCastSpec[] {
  const leads: QaShowHistoryCastSpec[] = [
    { firstName: "Remy", lastName: "Adler", roleName: "Host" },
    { firstName: "Sawyer", lastName: "Boone", roleName: "Comet" },
    { firstName: "Tatum", lastName: "Ellis", roleName: "Moon Singer" },
    { firstName: "Val", lastName: "Hart", roleName: "Chorus" },
  ];
  const extras: QaShowHistoryCastSpec[] = [];
  for (let index = 5; index <= 40; index += 1) {
    extras.push({
      firstName: "Ensemble",
      lastName: String(index).padStart(2, "0"),
      roleName: "Chorus",
    });
  }
  return [...leads, ...extras];
}
