import type { ScenarioName, ScenarioPersona } from "./catalog.ts";

export interface DemoJourney {
  id: string;
  title: string;
  summary: string;
  scenario: ScenarioName;
  persona: ScenarioPersona;
}

export const DEMO_JOURNEYS: readonly DemoJourney[] = [
  {
    id: "check-in",
    title: "Try check-in in a fresh theater",
    summary: "You are a volunteer on opening day. Tap kids in as they arrive.",
    scenario: "volunteer-check-in",
    persona: "checkin",
  },
  {
    id: "auditions",
    title: "Try being the director at auditions",
    summary: "Auditions are open. Score a singer and look around the audition deck.",
    scenario: "auditions-open",
    persona: "director",
  },
  {
    id: "casting-night",
    title: "Try casting night with the artistic team",
    summary: "Roles are drafted. Review the cast list before it is published.",
    scenario: "casting-night",
    persona: "artistic",
  },
  {
    id: "family",
    title: "Try the parent and family view",
    summary: "See the week from a family's side: schedule, call times, and check-in.",
    scenario: "rehearsals-week-1",
    persona: "parent",
  },
  {
    id: "tickets",
    title: "Try buying a ticket",
    summary: "You are a customer. Performances are on sale in this practice theater.",
    scenario: "tickets-on-sale",
    persona: "customer",
  },
];

export function getDemoJourney(id: string): DemoJourney | null {
  return DEMO_JOURNEYS.find((journey) => journey.id === id) ?? null;
}
