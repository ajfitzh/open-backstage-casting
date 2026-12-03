import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { normalizeEmail } from "../../scripts/baserow-import-helpers.ts";
import {
  classifyPersonEmail,
  mapImportedPersonEmails,
  planPersonEmailRepair,
  sanitizePersonEmail,
  summarizePersonEmailRepairs,
} from "../../app/lib/person-email.ts";

describe("person email sanitizing", () => {
  it("accepts a normal address and rejects datetimes and other non-emails", () => {
    assert.equal(sanitizePersonEmail("  Parent@Example.COM "), "parent@example.com");
    assert.equal(normalizeEmail("  User@Example.COM "), "user@example.com");
    assert.equal(sanitizePersonEmail("2024-03-02 16:27:46"), null);
    assert.equal(normalizeEmail("2024-03-02 16:27:46"), null);
    assert.equal(sanitizePersonEmail("2020-03-13T15:19:55Z"), null);
    assert.equal(sanitizePersonEmail("2016-12-05"), null);
    assert.equal(sanitizePersonEmail("not-an-email"), null);
    assert.equal(sanitizePersonEmail(""), null);
    assert.equal(sanitizePersonEmail(null), null);
    assert.equal(classifyPersonEmail("2023-06-09 10:57:56"), "datetime");
    assert.equal(classifyPersonEmail("actor@example.com"), "valid");
  });

  it("picks the first real address out of a Baserow list", () => {
    assert.equal(
      sanitizePersonEmail([{ value: "2024-03-02 16:27:46" }, { value: "Actor@Example.com" }]),
      "actor@example.com"
    );
  });
});

describe("Baserow people email mapping", () => {
  it("does not store a personal-email timestamp and falls back to the individual email", () => {
    const mapped = mapImportedPersonEmails({
      personalEmail: "2024-03-02 16:27:46",
      individualEmail: "Actor@Example.com",
      familyEmail: "family@example.com",
    });
    assert.deepEqual(mapped, {
      email: "actor@example.com",
      secondaryEmail: "actor@example.com",
      familyEmail: "family@example.com",
    });
  });

  it("nulls people.email when the only other address is the shared family email", () => {
    const mapped = mapImportedPersonEmails({
      personalEmail: "2020-03-13 15:19:55",
      individualEmail: "",
      familyEmail: "family@example.com",
    });
    assert.equal(mapped.email, null);
    assert.equal(mapped.secondaryEmail, null);
    assert.equal(mapped.familyEmail, "family@example.com");
  });

  it("keeps a real personal email ahead of the individual email", () => {
    const mapped = mapImportedPersonEmails({
      personalEmail: "personal@example.com",
      individualEmail: "national@example.com",
      familyEmail: "not-an-email",
    });
    assert.equal(mapped.email, "personal@example.com");
    assert.equal(mapped.secondaryEmail, "national@example.com");
    assert.equal(mapped.familyEmail, null);
  });

  it("is what the Baserow importer uses for people.email", () => {
    const source = readFileSync(new URL("../../scripts/import-baserow.ts", import.meta.url), "utf8");
    assert.match(source, /mapImportedPersonEmails\(/);
    assert.doesNotMatch(source, /email:\s*normalizeEmail\(r\[F\.CYT_ACCOUNT_PERSONAL_EMAIL\]\)/);
  });
});

describe("people.email repair plans", () => {
  it("backfills a timestamp from secondary_email and ignores family_email", () => {
    const plan = planPersonEmailRepair({
      id: 2,
      email: "2024-03-02 16:27:46",
      secondaryEmail: "actor@example.com",
      familyEmail: "family@example.com",
    });
    assert.equal(plan.action, "backfill-secondary");
    assert.equal(plan.nextEmail, "actor@example.com");
    assert.equal(plan.hadFamilyEmail, true);
  });

  it("nulls a timestamp when secondary_email is missing, even if family_email is valid", () => {
    const plan = planPersonEmailRepair({
      id: 9,
      email: "2016-12-05 14:30:16",
      secondaryEmail: null,
      familyEmail: "family@example.com",
    });
    assert.equal(plan.action, "null-invalid");
    assert.equal(plan.nextEmail, null);
    assert.equal(plan.hadFamilyEmail, true);
  });

  it("leaves valid emails and NULLs unchanged", () => {
    assert.equal(
      planPersonEmailRepair({ email: "Actor@Example.com", secondaryEmail: "other@example.com" }).action,
      "unchanged"
    );
    assert.equal(
      planPersonEmailRepair({ email: null, secondaryEmail: "actor@example.com" }).action,
      "unchanged"
    );
  });

  it("is idempotent after a backfill or a null-out", () => {
    const backfill = planPersonEmailRepair({
      email: "2024-03-02 16:27:46",
      secondaryEmail: "actor@example.com",
      familyEmail: "family@example.com",
    });
    const again = planPersonEmailRepair({
      email: backfill.nextEmail,
      secondaryEmail: "actor@example.com",
      familyEmail: "family@example.com",
    });
    assert.equal(again.action, "unchanged");
    assert.equal(again.nextEmail, "actor@example.com");

    const cleared = planPersonEmailRepair({
      email: "not-an-email",
      secondaryEmail: "also-not-an-email",
      familyEmail: "family@example.com",
    });
    assert.equal(cleared.action, "null-invalid");
    const clearedAgain = planPersonEmailRepair({
      email: cleared.nextEmail,
      secondaryEmail: "also-not-an-email",
      familyEmail: "family@example.com",
    });
    assert.equal(clearedAgain.action, "unchanged");
  });

  it("summarizes counts, shared secondary addresses, and a short sample", () => {
    const summary = summarizePersonEmailRepairs(
      [
        planPersonEmailRepair({
          id: 1,
          email: "ok@example.com",
          secondaryEmail: null,
        }),
        planPersonEmailRepair({
          id: 2,
          email: "2024-03-02 16:27:46",
          secondaryEmail: "shared@example.com",
        }),
        planPersonEmailRepair({
          id: 3,
          email: "2020-03-13 15:19:55",
          secondaryEmail: "shared@example.com",
        }),
        planPersonEmailRepair({
          id: 4,
          email: "2023-06-09 10:57:56",
          secondaryEmail: null,
          familyEmail: "family@example.com",
        }),
      ],
      2
    );
    assert.equal(summary.scanned, 4);
    assert.equal(summary.unchanged, 1);
    assert.equal(summary.backfillSecondary, 2);
    assert.equal(summary.backfillSharedSecondary, 2);
    assert.equal(summary.nulled, 1);
    assert.equal(summary.nulledWithFamilyEmail, 1);
    assert.equal(summary.samples.length, 2);
    assert.equal(summary.samples[0]?.id, 2);
  });
});
