import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { formatZodError } from "../../app/lib/action-schemas.ts";
import {
  createMailboxThreadSchema,
  createPersonAdminSchema,
  registerUserSchema,
  saveClassAttendanceSchema,
  tenantOnlySchema,
} from "../../app/lib/action-input-schemas.ts";

function readRepo(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(`../../${relativePath}`, import.meta.url)), "utf8");
}

const NEWLY_VALIDATED_ACTIONS = [
  "app/actions/admin-crud.ts",
  "app/actions/admin.ts",
  "app/actions/archive.ts",
  "app/actions/attendance.ts",
  "app/actions/auth.ts",
  "app/actions/callsheet.ts",
  "app/actions/casting.ts",
  "app/actions/checkin.ts",
  "app/actions/daily-call.ts",
  "app/actions/equipment.ts",
  "app/actions/family.ts",
  "app/actions/gallery.ts",
  "app/actions/messaging.ts",
  "app/actions/onboarding.ts",
  "app/actions/password-reset.ts",
  "app/actions/people-merge.ts",
  "app/actions/person-profile.ts",
  "app/actions/phase3-ops.ts",
  "app/actions/phase4-ops.ts",
  "app/actions/reporting.ts",
  "app/actions/reports.ts",
  "app/actions/script-revisions.ts",
  "app/actions/season-planner.ts",
  "app/actions/show-week.ts",
  "app/actions/tickets.ts",
  "app/actions/wardrobe.ts",
  "app/actions/workspace-handoff.ts",
];

describe("server action input schemas", () => {
  it("rejects malformed admin, auth, messaging, and attendance input with a readable error", () => {
    const person = createPersonAdminSchema.safeParse({
      tenant: "bad slug",
      input: { fullName: "" },
    });
    assert.equal(person.success, false);
    if (!person.success) {
      const message = formatZodError(person.error);
      assert.match(message, /Invalid tenant|name is required/i);
    }

    const registration = registerUserSchema.safeParse({
      tenant: "cyt-dallas",
      data: { firstName: "Ada", lastName: "Lovelace", email: "ada@example.com", password: "short" },
    });
    assert.equal(registration.success, false);
    if (!registration.success) {
      assert.match(formatZodError(registration.error), /at least 8 characters/i);
    }

    const thread = createMailboxThreadSchema.safeParse({
      tenant: "cyt-dallas",
      input: { kind: "blast", subject: "Hello", body: "Opening night" },
    });
    assert.equal(thread.success, false);

    const attendance = saveClassAttendanceSchema.safeParse({
      tenant: "cyt-dallas",
      classId: 4,
      dateIso: "2026-12-11",
      statuses: { "student-a": "present" },
    });
    assert.equal(attendance.success, false);
    if (!attendance.success) {
      assert.match(formatZodError(attendance.error), /student id/i);
    }

    assert.equal(tenantOnlySchema.safeParse({ tenant: "cyt-dallas" }).success, true);
    assert.equal(
      createPersonAdminSchema.safeParse({
        tenant: "cyt-dallas",
        input: { fullName: "Ada Lovelace", email: "", roles: ["Staff"] },
      }).success,
      true
    );
    assert.equal(
      saveClassAttendanceSchema.safeParse({
        tenant: "cyt-dallas",
        classId: 4,
        dateIso: "2026-12-11",
        statuses: { "12": "present" },
      }).success,
      true
    );
  });

  it("wires safeParse and formatZodError into previously unvalidated server actions", () => {
    for (const file of NEWLY_VALIDATED_ACTIONS) {
      const source = readRepo(file);
      assert.match(source, /@\/app\/lib\/action-input-schemas/, `${file} must import input schemas`);
      assert.match(source, /formatZodError/, `${file} must format Zod errors`);
      assert.match(source, /\.safeParse\(/, `${file} must validate with safeParse`);
    }

    const actionDir = fileURLToPath(new URL("../../app/actions/", import.meta.url));
    for (const name of readdirSync(actionDir)) {
      if (!name.endsWith(".ts")) continue;
      const source = readRepo(`app/actions/${name}`);
      assert.match(source, /\.safeParse\(/, `${name} must validate inputs with Zod`);
    }
  });
});
