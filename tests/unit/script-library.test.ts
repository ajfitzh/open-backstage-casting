import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  attachScriptLibraryItemSchema,
  createScriptLibraryItemSchema,
  normalizeScriptLibraryTags,
  parsePositiveLibraryId,
  summarizeScriptDocument,
  updateScriptLibraryItemSchema,
} from "../../app/lib/script-library-validation.ts";

describe("script-library-validation", () => {
  it("normalizes, deduplicates, trims, and caps tags", () => {
    assert.deepEqual(
      normalizeScriptLibraryTags(" 1-Act, comedy , 1-act,  Fall  Show , , "),
      ["1-Act", "comedy", "Fall Show"]
    );
    assert.deepEqual(
      normalizeScriptLibraryTags(["Musical", "musical", " Spring "]),
      ["Musical", "Spring"]
    );
    assert.deepEqual(normalizeScriptLibraryTags(null), []);
  });

  it("parses positive numeric IDs strictly", () => {
    assert.equal(parsePositiveLibraryId("42"), 42);
    assert.equal(parsePositiveLibraryId(" 7 "), 7);
    assert.equal(parsePositiveLibraryId("0"), null);
    assert.equal(parsePositiveLibraryId("-3"), null);
    assert.equal(parsePositiveLibraryId("12abc"), null);
    assert.equal(parsePositiveLibraryId(""), null);
  });

  it("summarizes script documents accurately", () => {
    assert.deepEqual(summarizeScriptDocument(null), {
      hasScript: false,
      sceneCount: 0,
      characterCount: 0,
    });
    assert.deepEqual(
      summarizeScriptDocument({
        characters: [{ id: "a" }, { id: "b" }],
        scenes: [{ id: "s1" }],
      }),
      { hasScript: true, sceneCount: 1, characterCount: 2 }
    );
  });

  it("validates create, update, and attach schemas", () => {
    const created = createScriptLibraryItemSchema.safeParse({
      tenant: "qa",
      title: "She Stoops to Conquer",
      author: "Oliver Goldsmith",
      status: "idea",
      tags: "Comedy, Classic",
    });
    assert.equal(created.success, true);

    const badStatus = createScriptLibraryItemSchema.safeParse({
      tenant: "qa",
      title: "Test",
      status: "public",
    });
    assert.equal(badStatus.success, false);

    const updated = updateScriptLibraryItemSchema.safeParse({
      tenant: "qa",
      status: "archived",
      notes: "Great cast size for fall.",
    });
    assert.equal(updated.success, true);

    const attached = attachScriptLibraryItemSchema.safeParse({
      tenant: "qa",
      productionId: 10,
    });
    assert.equal(attached.success, true);
    assert.equal(
      attachScriptLibraryItemSchema.safeParse({ tenant: "qa", productionId: 0 }).success,
      false
    );
  });
});
