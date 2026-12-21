import test from "node:test";
import assert from "node:assert/strict";
import {
  QA_CHURCH_CAMPUSES,
  QA_MULTI_CAMPUS_CLASSES,
} from "../../app/lib/qa-class-catalog.ts";

test("seeds exactly 3 church campuses with 5 classes each (15 total)", () => {
  assert.equal(QA_CHURCH_CAMPUSES.length, 3);
  assert.equal(QA_MULTI_CAMPUS_CLASSES.length, 15);

  for (const campus of QA_CHURCH_CAMPUSES) {
    const count = QA_MULTI_CAMPUS_CLASSES.filter((c) => c.location === campus).length;
    assert.equal(count, 5, `Expected 5 classes at ${campus}, got ${count}`);
  }
});

test("every class meets once a week on Monday 6:00–8:00 PM or Tuesday 6:30–8:30 PM", () => {
  for (const cls of QA_MULTI_CAMPUS_CLASSES) {
    const validMon = cls.day === "Monday" && cls.timeSlot === "6:00 PM – 8:00 PM";
    const validTue = cls.day === "Tuesday" && cls.timeSlot === "6:30 PM – 8:30 PM";
    assert.ok(validMon || validTue, `Invalid slot for ${cls.className}: ${cls.day} ${cls.timeSlot}`);
  }
});

test("every class has seasonal tuition between $200 and $300 and a non-empty syllabus", () => {
  for (const cls of QA_MULTI_CAMPUS_CLASSES) {
    assert.ok(
      cls.tuitionCents >= 20000 && cls.tuitionCents <= 30000,
      `Expected seasonal tuition $200-$300 for ${cls.className}, got ${cls.tuitionCents}`
    );
    assert.ok(cls.objectives.trim().length > 20, `Missing syllabus for ${cls.className}`);
    assert.ok(cls.teacherName.trim().length > 0, `Missing teacher for ${cls.className}`);
    assert.ok(cls.roomName.trim().length > 0, `Missing room for ${cls.className}`);
  }
});
