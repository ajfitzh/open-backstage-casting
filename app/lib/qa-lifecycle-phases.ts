// app/lib/qa-lifecycle-phases.ts
// Seed definitions for 3 lifecycle-stage productions in the `qa` tenant:
// Show A (Auditions Open), Show B (In Rehearsal), Show C (Tech / Show Week).

export interface QaLifecycleProductionSpec {
  key: "auditions_open" | "in_rehearsal" | "tech_show_week";
  title: string;
  phaseLabel: string;
  status: string;
  type: string;
  description: string;
  openingDate: string;
}

export const QA_LIFECYCLE_PRODUCTIONS: readonly QaLifecycleProductionSpec[] = [
  {
    key: "auditions_open",
    title: "QA Show A — Auditions Open",
    phaseLabel: "Auditions Open",
    status: "Upcoming",
    type: "Mainstage",
    description:
      "Registration is open and casting is empty. Seeded QA parent kids have no active submission here so re-signup prefill can be tested repeatedly.",
    openingDate: "2027-04-16",
  },
  {
    key: "in_rehearsal",
    title: "QA Show B — In Rehearsal",
    phaseLabel: "In Rehearsal",
    status: "In Rehearsal",
    type: "Mainstage",
    description:
      "Cast list published, rehearsal schedule active, blocking and student conflict views populated.",
    openingDate: "2027-02-19",
  },
  {
    key: "tech_show_week",
    title: "QA Show C — Tech / Show Week",
    phaseLabel: "Tech / Show Week",
    status: "Show Week",
    type: "Mainstage",
    description:
      "Call times locked, Digital Playbill live, tickets available, and Production Team bios visible.",
    openingDate: "2027-01-15",
  },
] as const;
