import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  isValidHttpsSyllabusUrl,
  updateClassSyllabusSchema,
} from "../../app/lib/action-schemas.ts";
import {
  detectRoomConflicts,
  eventDateToWeekday,
  type ProductionRehearsalSlot,
} from "../../app/lib/reporting-helpers.ts";

const REPO_ROOT = process.cwd();

function readRepo(relPath: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, relPath), "utf8");
}

describe("Education Spring 2027 upgrade: syllabus upload & class-vs-rehearsal room conflicts", () => {
  it("validates syllabusUrl with https:// requirement and allows null/empty clearing", () => {
    assert.equal(
      isValidHttpsSyllabusUrl("https://bucket.nyc3.digitaloceanspaces.com/qa/syllabi/improv.pdf"),
      true
    );
    assert.equal(isValidHttpsSyllabusUrl("http://insecure.example.com/syllabus.pdf"), false);
    assert.equal(isValidHttpsSyllabusUrl("javascript:alert(1)"), false);

    assert.equal(
      updateClassSyllabusSchema.safeParse({
        tenant: "qa",
        classId: 42,
        syllabusUrl: "https://bucket.nyc3.digitaloceanspaces.com/qa/syllabi/spring2027.pdf",
      }).success,
      true
    );
    assert.equal(
      updateClassSyllabusSchema.safeParse({
        tenant: "qa",
        classId: 42,
        syllabusUrl: null,
      }).success,
      true
    );
    assert.equal(
      updateClassSyllabusSchema.safeParse({
        tenant: "qa",
        classId: -5,
        syllabusUrl: "https://bucket.nyc3.digitaloceanspaces.com/qa/syllabi/spring2027.pdf",
      }).success,
      false
    );
    assert.equal(
      updateClassSyllabusSchema.safeParse({
        tenant: "qa",
        classId: 42,
        syllabusUrl: "javascript:alert(1)",
      }).success,
      false
    );
  });

  it("includes syllabus_url in schema, Drizzle migration 0007, and repo queries", () => {
    const schemaSrc = readRepo("db/schema/wardrobe-academy.ts");
    assert.match(schemaSrc, /syllabusUrl:\s*text\("syllabus_url"\)/);

    const migrationSrc = readRepo("drizzle/0007_class_syllabus_url.sql");
    assert.match(migrationSrc, /ALTER TABLE "classes" ADD COLUMN "syllabus_url" text;/);

    const repoSrc = readRepo("app/lib/db/wardrobe-academy-repo.ts");
    assert.match(repoSrc, /export async function updateClassSyllabusPg/);
    assert.match(repoSrc, /syllabusUrl:\s*row\.syllabusUrl \|\| null/);
  });

  it("maps ISO event dates to UTC weekdays accurately", () => {
    // 2027-03-04 is a Thursday
    assert.equal(eventDateToWeekday("2027-03-04"), "Thursday");
    // 2027-03-06 is a Saturday
    assert.equal(eventDateToWeekday("2027-03-06"), "Saturday");
    assert.equal(eventDateToWeekday("invalid-date"), null);
    assert.equal(eventDateToWeekday(null), null);
  });

  it("detects both class-vs-class and class-vs-rehearsal overlaps at the same venue", () => {
    const classes = [
      {
        id: 1,
        name: "Improv 101",
        spaceId: 10,
        venueId: 100,
        day: "Thursday",
        time: "4:30 PM - 5:30 PM",
      },
      {
        id: 2,
        name: "Tap Fundamentals",
        spaceId: 11,
        venueId: 100,
        day: "Thursday",
        time: "6:00 PM - 7:00 PM",
      },
      {
        id: 3,
        name: "Voice Lab",
        spaceId: 20,
        venueId: 200,
        day: "Thursday",
        time: "5:00 PM - 6:00 PM",
      },
    ];

    const rehearsals: ProductionRehearsalSlot[] = [
      {
        eventId: 501,
        productionId: 77,
        productionTitle: "She Stoops to Conquer",
        venueId: 100,
        venueName: "Spotsylvania HS",
        eventDate: "2027-03-04",
        day: "Thursday",
        time: "5:00 PM - 7:30 PM",
        eventType: "Rehearsal",
      },
    ];

    const conflicts = detectRoomConflicts(classes, rehearsals);
    assert.equal(conflicts.length, 2, "Both venue-100 Thursday classes overlap the 5:00-7:30 PM rehearsal");
    assert.equal(conflicts[0].conflictKind, "rehearsal");
    assert.equal(conflicts[0].classIds[0], 1);
    assert.equal(conflicts[0].rehearsalEvent?.productionTitle, "She Stoops to Conquer");
    assert.equal(conflicts[1].conflictKind, "rehearsal");
    assert.equal(conflicts[1].classIds[0], 2);

    // Venue 200 class must NOT conflict with Venue 100 rehearsal
    assert.equal(
      conflicts.some((c) => c.classIds[0] === 3),
      false
    );
  });
});
