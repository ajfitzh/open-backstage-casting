import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { ShowScriptDocument } from "../../src/types/script.ts";
import {
  diffScriptDocuments,
  formatCutPagesEmailHtml,
  formatCutPagesSummaryText,
  getRevisionColorForVersion,
  normalizeScriptRevisions,
} from "../../app/lib/script-revision-helpers.ts";
import {
  notifyAffectedCastRevisionSchema,
  publishScriptRevisionSchema,
} from "../../app/lib/action-schemas.ts";

function makeScript(
  elements: ShowScriptDocument["scenes"][number]["elements"]
): ShowScriptDocument {
  return {
    schemaVersion: "1.0",
    productionId: "1",
    showTitle: "Test Show",
    licenseStatus: "public_domain",
    characters: [
      { id: "belle", scriptName: "BELLE", badgeColor: "amber" },
      { id: "gaston", scriptName: "GASTON", badgeColor: "rose" },
      { id: "lefou", scriptName: "LEFOU", badgeColor: "sky" },
    ],
    scenes: [
      {
        id: "sc-1",
        act: 1,
        sceneNumber: 1,
        title: "Village Square",
        elements,
      },
    ],
  };
}

describe("B4: Script Revision Diffing & Cut Pages Distribution", () => {
  it("progresses through standard theater revision colors cleanly", () => {
    assert.equal(getRevisionColorForVersion(1), "White");
    assert.equal(getRevisionColorForVersion(2), "Blue");
    assert.equal(getRevisionColorForVersion(3), "Pink");
    assert.equal(getRevisionColorForVersion(4), "Yellow");
    assert.equal(getRevisionColorForVersion(5), "Green");
    assert.equal(getRevisionColorForVersion(6), "White");
  });

  it("diffs added, modified, and cut lines and identifies cue-line affected actors", () => {
    const prev = makeScript([
      { id: "e1", type: "dialogue", characterIds: ["gaston"], text: "Good morning, Belle!" },
      { id: "e2", type: "dialogue", characterIds: ["belle"], text: "I must get back to my father." },
      { id: "e3", type: "dialogue", characterIds: ["lefou"], text: "Wait for me, Gaston!" },
    ]);

    const curr = makeScript([
      { id: "e1", type: "dialogue", characterIds: ["gaston"], text: "Good morning, Belle!" },
      // e2 modified
      { id: "e2", type: "dialogue", characterIds: ["belle"], text: "I must return home at once." },
      // e3 cut, e4 added
      { id: "e4", type: "dialogue", characterIds: ["gaston"], text: "Come along then!" },
    ]);

    const diff = diffScriptDocuments(prev, curr);
    assert.equal(diff.summary.addedCount, 1);
    assert.equal(diff.summary.modifiedCount, 1);
    assert.equal(diff.summary.cutCount, 1);
    assert.equal(diff.summary.affectedSceneCount, 1);

    const mod = diff.lineDiffs.find((d) => d.elementId === "e2");
    assert.equal(mod?.changeType, "modified");
    assert.equal(mod?.previousText, "I must get back to my father.");
    assert.equal(mod?.currentText, "I must return home at once.");

    const cut = diff.lineDiffs.find((d) => d.elementId === "e3");
    assert.equal(cut?.changeType, "cut");

    // Affected includes belle (modified), lefou (cut), AND gaston (preceding cue-line speaker + added)
    assert.deepEqual(diff.affectedCharacterIds, ["belle", "gaston", "lefou"]);
  });

  it("formats Cut Pages plain text summary and HTML-escaped email body", () => {
    const [rev] = normalizeScriptRevisions([
      {
        id: "rev_1",
        versionNumber: 2,
        versionLabel: "Rev 2 — Blue Pages",
        colorCode: "Blue",
        notes: "Trimmed <script>alert(1)</script> intro",
        createdAt: "2027-03-10T12:00:00.000Z",
        createdBy: "SM",
        affectedCharacterIds: ["belle"],
        lineDiffs: [
          {
            sceneId: "sc-1",
            sceneLabel: "Act 1, Sc 1: Village Square",
            elementId: "e2",
            lineIndex: 1,
            changeType: "cut",
            characterIds: ["belle"],
            previousText: "Old <cut> line",
          },
          {
            sceneId: "sc-1",
            sceneLabel: "Act 1, Sc 1: Village Square",
            elementId: "e4",
            lineIndex: 2,
            changeType: "added",
            characterIds: ["belle"],
            currentText: "New opening line!",
          },
        ],
      },
    ]);

    const text = formatCutPagesSummaryText(rev, { belle: "BELLE" });
    assert.match(text, /Rev 2 — Blue Pages \(Blue Pages\)/);
    assert.match(text, /\[CUT L2\] ~~BELLE: Old <cut> line~~/);
    assert.match(text, /\[ADDED L3\] \+ BELLE: New opening line!/);

    const html = formatCutPagesEmailHtml({
      orgName: "CYT <Dallas>",
      productionTitle: "Beauty & The Beast",
      revision: rev,
      characterNameMap: { belle: "BELLE" },
    });
    assert.ok(!html.includes("<script>"));
    assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(html.includes("CYT &lt;Dallas&gt;"));
    assert.ok(html.includes("Old &lt;cut&gt; line"));
  });

  it("validates script revision publish and notify Zod schemas", () => {
    assert.equal(
      publishScriptRevisionSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 9,
        versionLabel: "Rev 2 — Blue Pages",
        colorCode: "Blue",
        lineDiffs: [
          {
            sceneId: "sc-1",
            sceneLabel: "Act 1, Sc 1",
            elementId: "e1",
            lineIndex: 0,
            changeType: "modified",
            characterIds: ["belle"],
            previousText: "A",
            currentText: "B",
          },
        ],
        affectedCharacterIds: ["belle"],
      }).success,
      true
    );

    assert.equal(
      publishScriptRevisionSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 9,
        versionLabel: "Rev 2",
        colorCode: "Purple",
        lineDiffs: [],
      }).success,
      false
    );

    assert.equal(
      notifyAffectedCastRevisionSchema.safeParse({
        tenant: "cyt-dallas",
        productionId: 9,
        revisionId: "rev_123",
      }).success,
      true
    );
  });
});
