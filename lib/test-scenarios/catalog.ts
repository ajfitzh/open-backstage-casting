export const SCENARIO_NAMES = [
  "auditions-open",
  "callbacks",
  "casting-night",
  "rehearsals-week-1",
  "rehearsals-week-5",
  "tech-week",
  "volunteer-check-in",
  "tickets-on-sale",
  "ticket-purchased",
] as const;

export type ScenarioName = (typeof SCENARIO_NAMES)[number];

export const SCENARIO_PERSONAS = [
  "director",
  "artistic",
  "volunteerCoordinator",
  "checkin",
  "parent",
  "customer",
] as const;

export type ScenarioPersona = (typeof SCENARIO_PERSONAS)[number];

export interface ScenarioPersonaSpec {
  key: ScenarioPersona;
  label: string;
  firstName: string;
  lastName: string;
  emailLocal: string;
  roles: string[];
  productionPosition?: string;
}

export const SCENARIO_PERSONA_SPECS: readonly ScenarioPersonaSpec[] = [
  {
    key: "director",
    label: "Director",
    firstName: "Faye",
    lastName: "Fake",
    emailLocal: "director",
    roles: ["Director"],
    productionPosition: "Director",
  },
  {
    key: "artistic",
    label: "Artistic Team",
    firstName: "Artie",
    lastName: "Score",
    emailLocal: "artistic",
    roles: ["Staff"],
    productionPosition: "Music Director",
  },
  {
    key: "volunteerCoordinator",
    label: "Volunteer Coordinator",
    firstName: "Val",
    lastName: "Coordinator",
    emailLocal: "coordinator",
    roles: ["Production Coordinator"],
  },
  {
    key: "checkin",
    label: "Check-In Volunteer",
    firstName: "Chip",
    lastName: "Checkin",
    emailLocal: "checkin",
    roles: ["Check In Team"],
  },
  {
    key: "parent",
    label: "Parent / Family",
    firstName: "Pat",
    lastName: "Placeholder",
    emailLocal: "parent",
    roles: ["Parent/Guardian"],
  },
  {
    key: "customer",
    label: "Ticket Customer",
    firstName: "Chris",
    lastName: "Customer",
    emailLocal: "customer",
    roles: ["Parent/Guardian"],
  },
];

export interface ScenarioCatalogEntry {
  name: ScenarioName;
  title: string;
  summary: string;
  buildsOn: ScenarioName | null;
  clockNow: string;
  personas: ScenarioPersona[];
}

export const SCENARIO_CATALOG: readonly ScenarioCatalogEntry[] = [
  {
    name: "auditions-open",
    title: "Auditions open",
    summary: "Registration is open, auditionees are checked in, and the cast list is empty.",
    buildsOn: null,
    clockNow: "2027-02-01T18:00:00.000Z",
    personas: ["director", "artistic", "parent"],
  },
  {
    name: "callbacks",
    title: "Callbacks",
    summary: "A subset of auditionees has been called back for dance and reading calls.",
    buildsOn: "auditions-open",
    clockNow: "2027-02-08T18:00:00.000Z",
    personas: ["director", "artistic", "parent"],
  },
  {
    name: "casting-night",
    title: "Casting night",
    summary: "Roles are assigned on the casting grid and the cast list is still a draft.",
    buildsOn: "callbacks",
    clockNow: "2027-02-15T19:00:00.000Z",
    personas: ["director", "artistic", "parent"],
  },
  {
    name: "rehearsals-week-1",
    title: "Rehearsal week 1",
    summary: "The cast list is published and the first week of rehearsals is on the calendar.",
    buildsOn: "casting-night",
    clockNow: "2027-02-22T18:00:00.000Z",
    personas: ["director", "artistic", "parent", "checkin"],
  },
  {
    name: "rehearsals-week-5",
    title: "Rehearsal week 5",
    summary: "Mid-process rehearsals are underway, five weeks after the first rehearsal.",
    buildsOn: "rehearsals-week-1",
    clockNow: "2027-03-22T18:00:00.000Z",
    personas: ["director", "artistic", "parent", "checkin"],
  },
  {
    name: "tech-week",
    title: "Tech week",
    summary: "Tech rehearsals are scheduled and opening night is three days away.",
    buildsOn: "rehearsals-week-5",
    clockNow: "2027-05-12T18:00:00.000Z",
    personas: ["director", "artistic", "parent", "checkin", "volunteerCoordinator"],
  },
  {
    name: "volunteer-check-in",
    title: "Volunteer check-in",
    summary: "Opening day: volunteer shifts are staffed and the check-in kiosk has today's call.",
    buildsOn: "tech-week",
    clockNow: "2027-05-15T16:00:00.000Z",
    personas: ["checkin", "volunteerCoordinator", "director", "parent"],
  },
  {
    name: "tickets-on-sale",
    title: "Tickets on sale",
    summary: "Performances are on sale with remaining inventory and no completed customer order yet.",
    buildsOn: "tech-week",
    clockNow: "2027-04-20T15:00:00.000Z",
    personas: ["customer", "director", "parent"],
  },
  {
    name: "ticket-purchased",
    title: "Ticket purchased",
    summary: "A fake customer already holds a paid general-admission order.",
    buildsOn: "tickets-on-sale",
    clockNow: "2027-04-21T15:00:00.000Z",
    personas: ["customer", "director"],
  },
];

export function isScenarioName(value: string): value is ScenarioName {
  return (SCENARIO_NAMES as readonly string[]).includes(value);
}

export function isScenarioPersona(value: string): value is ScenarioPersona {
  return (SCENARIO_PERSONAS as readonly string[]).includes(value);
}

export function getScenarioCatalogEntry(name: ScenarioName): ScenarioCatalogEntry {
  const entry = SCENARIO_CATALOG.find((item) => item.name === name);
  if (!entry) {
    throw new Error(`Unknown scenario: ${name}`);
  }
  return entry;
}

export function scenarioEmail(tenantSlug: string, persona: ScenarioPersona): string {
  const spec = SCENARIO_PERSONA_SPECS.find((item) => item.key === persona);
  if (!spec) throw new Error(`Unknown persona: ${persona}`);
  return `${spec.emailLocal}@${tenantSlug}.scn.test`;
}
