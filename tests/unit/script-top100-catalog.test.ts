import test from "node:test";
import assert from "node:assert/strict";
import {
  TOP_100_SCRIPTS,
  buildBatchMissingAiPrompt,
  buildSingleScriptAiPrompt,
  matchTop100Checklist,
} from "../../app/lib/script-top100-catalog.ts";

test("TOP_100_SCRIPTS contains exactly 100 unique ranked entries", () => {
  assert.equal(TOP_100_SCRIPTS.length, 100);
  const ranks = new Set(TOP_100_SCRIPTS.map((e) => e.rank));
  assert.equal(ranks.size, 100);
  for (let i = 1; i <= 100; i += 1) {
    assert.ok(ranks.has(i), `Missing rank ${i}`);
  }
  const titles = new Set(TOP_100_SCRIPTS.map((e) => e.title.toLowerCase()));
  assert.equal(titles.size, 100);
});

test("matchTop100Checklist matches library titles and Spaces slugs", () => {
  const result = matchTop100Checklist([
    "She Stoops to Conquer",
    "wizard-of-oz",
    "Charlie Brown Script.pdf",
    "Unrelated Original One-Act",
  ]);

  assert.equal(result.totalCount, 100);
  assert.equal(result.foundCount, 3);
  assert.equal(result.missing.length, 97);

  const sheStoops = result.items.find((i) => i.title === "She Stoops to Conquer");
  const wizard = result.items.find((i) => i.title === "The Wizard of Oz");
  const charlie = result.items.find((i) => i.title === "You're a Good Man, Charlie Brown");
  const hamlet = result.items.find((i) => i.title === "Hamlet");

  assert.equal(sheStoops?.inLibrary, true);
  assert.equal(sheStoops?.matchedSource, "She Stoops to Conquer");
  assert.equal(wizard?.inLibrary, true);
  assert.equal(wizard?.matchedSource, "wizard-of-oz");
  assert.equal(charlie?.inLibrary, true);
  assert.equal(charlie?.matchedSource, "Charlie Brown Script.pdf");
  assert.equal(hamlet?.inLibrary, false);
  assert.equal(hamlet?.matchedSource, null);
});

test("AI prompt builders include tenant slug and copyright-safe instructions", () => {
  const pdEntry = TOP_100_SCRIPTS.find((e) => e.title === "She Stoops to Conquer");
  const licensedEntry = TOP_100_SCRIPTS.find((e) => e.title === "Into the Woods");
  assert.ok(pdEntry && licensedEntry);

  const pdPrompt = buildSingleScriptAiPrompt(pdEntry, "mvwa");
  assert.match(pdPrompt, /\/mvwa\/scripts/);
  assert.match(pdPrompt, /Project Gutenberg/);
  assert.match(pdPrompt, /Public Domain/);

  const licensedPrompt = buildSingleScriptAiPrompt(licensedEntry, "mvwa");
  assert.match(licensedPrompt, /Do NOT pirate/);
  assert.match(licensedPrompt, /\/api\/scripts\/scan-queue/);

  const result = matchTop100Checklist(["She Stoops to Conquer"]);
  const batchPd = buildBatchMissingAiPrompt(result.missing, "mvwa", {
    publicDomainOnly: true,
  });
  assert.ok(!batchPd.includes("She Stoops to Conquer"));
  assert.ok(batchPd.includes("Hamlet"));
  assert.ok(!batchPd.includes("Into the Woods"));
});
