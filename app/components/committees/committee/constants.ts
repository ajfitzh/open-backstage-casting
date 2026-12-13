import type { CommitteePhase, CommitteeVolunteer } from "@/app/lib/committee-matcher";

export type CommitteeViewMode = "board" | "list" | "families";
export type FamilyFilter = "all" | "missing" | "partial" | "fulfilled";

export interface CommitteeStudent {
  id?: number | string;
  Name?: string;
  name?: string;
  fullName?: string;
  Email?: string;
  email?: string;
}

export interface DirectoryPerson {
  id: number;
  name: string;
  email: string;
  phone: string;
}

export interface VolunteerEditForm {
  name: string;
  email: string;
  phone: string;
  existingPersonId: string;
}

export interface CommitteeDashboardProps {
  volunteers?: CommitteeVolunteer[];
  students?: CommitteeStudent[];
  activeId: number;
  initialSavedTargets?: Record<string, number> | null;
  directoryPeople?: DirectoryPerson[];
}

export const COMMITTEES: Record<CommitteePhase, string[]> = {
  "Pre-Show": [
    "Show Chair",
    "Publicity",
    "Sets",
    "Set Dressing",
    "Raffles",
    "Green Room",
    "Costumes",
    "Props",
    "Makeup",
    "Hair",
    "Tech",
    "Floater",
  ],
  "Show Week": [
    "Show Chair",
    "Raffles",
    "Green Room",
    "Costumes",
    "Props",
    "Makeup",
    "Hair",
    "Tech",
    "Ninjas/Set Movers",
    "Box Office",
    "Concessions",
    "Security",
    "Floater",
  ],
};

export const DEFAULT_RULES: Record<
  string,
  { type: "fixed" | "ratio"; val: number; min?: number; reason: string }
> = {
  "Show Chair": { type: "fixed", val: 1, reason: "The Boss" },
  "Green Room": { type: "ratio", val: 13, min: 2, reason: "Jenny's Ratio: 1 per 13 Actors" },
  Costumes: { type: "ratio", val: 13, min: 3, reason: "Jenny's Ratio: 1 per 13 Actors" },
  Hair: { type: "ratio", val: 15, min: 2, reason: "Jenny's Ratio: 1 per 15 Actors" },
  Makeup: { type: "ratio", val: 25, min: 2, reason: "Jenny's Ratio: 1 per 25 Actors" },
  Publicity: { type: "fixed", val: 9, reason: "Jenny's Target" },
  Raffles: { type: "fixed", val: 7, reason: "Jenny's Target" },
  Sets: { type: "fixed", val: 6, reason: "Jenny's Target" },
  "Set Dressing": { type: "fixed", val: 6, reason: "Jenny's Target" },
  Props: { type: "fixed", val: 5, reason: "Jenny's Target" },
  Tech: { type: "fixed", val: 2, reason: "Jenny's Target" },
  Security: { type: "fixed", val: 3, reason: "Door & Perimeter" },
  "Box Office": { type: "fixed", val: 3, reason: "Ticket Window" },
  Concessions: { type: "fixed", val: 4, reason: "Prep & Sales" },
  "Ninjas/Set Movers": { type: "fixed", val: 4, reason: "Deck Crew" },
  Floater: { type: "fixed", val: 3, reason: "Flex Helpers" },
  default: { type: "fixed", val: 3, reason: "Standard Size" },
};

export function getVolunteerPrefs(p: CommitteeVolunteer, groupBy: CommitteePhase) {
  return groupBy === "Pre-Show"
    ? { first: p.preShow1, second: p.preShow2, third: p.preShow3 }
    : { first: p.showWeek1, second: p.showWeek2, third: p.showWeek3 };
}
