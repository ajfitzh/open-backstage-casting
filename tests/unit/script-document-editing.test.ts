import {
  describe,
  it,
} from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  generateNextScriptElementId,
  insertScriptElementInDocument,
  updateScriptElementInDocument,
} from "../../app/lib/script-document-editing.ts";
import type {
  ShowScriptDocument,
} from "../../src/types/script.ts";

async function loadTemplate(): Promise<ShowScriptDocument> {
  const raw = await readFile(
    path.join(
      process.cwd(),
      "src",
      "data",
      "scripts",
      "charlie-brown-christmas.template.json"
    ),
    "utf8"
  );

  return JSON.parse(
    raw
  ) as ShowScriptDocument;
}

describe(
  "generateNextScriptElementId",
  () => {
    it("continues the established scene prefix", async () => {
      const document = await loadTemplate();

      assert.equal(
        generateNextScriptElementId(
          document,
          "act1-sc1"
        ),
        "sc1-el006"
      );
    });

    it("avoids collisions anywhere in the document", async () => {
      const document = await loadTemplate();

      const withGlobalCollision = {
        ...document,
        scenes: document.scenes.map(
          (scene, index) =>
            index === 1
              ? {
                  ...scene,
                  elements: [
                    ...scene.elements,
                    {
                      id: "sc1-el006",
                      type:
                        "stage_direction" as const,
                      text:
                        "Global collision fixture.",
                    },
                  ],
                }
              : scene
        ),
      };

      assert.equal(
        generateNextScriptElementId(
          withGlobalCollision,
          "act1-sc1"
        ),
        "sc1-el007"
      );
    });

    it("creates a deterministic prefix for a scene without numbered ids", () => {
      const document: ShowScriptDocument = {
        schemaVersion: "1.0.0",
        productionId: "new-show",
        showTitle: "New Show",
        licenseStatus:
          "public_domain",
        characters: [],
        scenes: [
          {
            id: "Act Two / Finale",
            act: 2,
            sceneNumber: 3,
            title: "Finale",
            elements: [],
          },
        ],
      };

      assert.equal(
        generateNextScriptElementId(
          document,
          "Act Two / Finale"
        ),
        "act-two-finale-el001"
      );
    });
  }
);

describe(
  "updateScriptElementInDocument",
  () => {
    it("updates a block without mutating its stable id or source document", async () => {
      const document = await loadTemplate();

      const sourceElement =
        document.scenes[0].elements[0];

      const updated =
        updateScriptElementInDocument(
          document,
          document.scenes[0].id,
          sourceElement.id,
          {
            text: "Updated musical cue.",
            pageNumber: 12,
          }
        );

      assert.notEqual(updated, document);

      assert.notEqual(
        updated.scenes[0],
        document.scenes[0]
      );

      assert.equal(
        updated.scenes[0]
          .elements[0].id,
        sourceElement.id
      );

      assert.equal(
        updated.scenes[0]
          .elements[0].text,
        "Updated musical cue."
      );

      assert.equal(
        updated.scenes[0]
          .elements[0].pageNumber,
        12
      );

      assert.equal(
        document.scenes[0]
          .elements[0].text,
        sourceElement.text
      );
    });

    it("returns the original document for a no-op edit", async () => {
      const document = await loadTemplate();
      const element =
        document.scenes[0].elements[2];

      const unchanged =
        updateScriptElementInDocument(
          document,
          "act1-sc1",
          element.id,
          {
            type: element.type,
            text: element.text,
            characterIds:
              element.characterIds
                ? [...element.characterIds]
                : undefined,
            parenthetical:
              element.parenthetical,
            pageNumber:
              element.pageNumber,
            presentation:
              element.presentation,
          }
        );

      assert.equal(
        unchanged,
        document
      );
    });

    it("preserves unknown future fields", async () => {
      const document = await loadTemplate();

      const source = {
        ...document,
        futureRoot: "root",
        scenes: document.scenes.map(
          (scene, sceneIndex) =>
            sceneIndex === 0
              ? {
                  ...scene,
                  futureScene: "scene",
                  elements:
                    scene.elements.map(
                      (
                        element,
                        elementIndex
                      ) =>
                        elementIndex === 0
                          ? {
                              ...element,
                              futureElement: {
                                transition_ms:
                                  700,
                              },
                            }
                          : element
                    ),
                }
              : scene
        ),
      } as ShowScriptDocument;

      const updated =
        updateScriptElementInDocument(
          source,
          source.scenes[0].id,
          source.scenes[0]
            .elements[0].id,
          {
            text: "Updated.",
          }
        );

      assert.equal(
        (
          updated as unknown as Record<
            string,
            unknown
          >
        ).futureRoot,
        "root"
      );

      assert.equal(
        (
          updated.scenes[0] as unknown as Record<
            string,
            unknown
          >
        ).futureScene,
        "scene"
      );

      assert.deepEqual(
        (
          updated.scenes[0]
            .elements[0] as unknown as Record<
            string,
            unknown
          >
        ).futureElement,
        {
          transition_ms: 700,
        }
      );
    });

    it("removes cleared optional properties from the normalized element", async () => {
      const document = await loadTemplate();

      const source = {
        ...document,
        scenes: document.scenes.map(
          (scene, sceneIndex) =>
            sceneIndex === 0
              ? {
                  ...scene,
                  elements:
                    scene.elements.map(
                      (
                        element,
                        elementIndex
                      ) =>
                        elementIndex === 2
                          ? {
                              ...element,
                              presentation: {
                                frontMatter: true,
                                tocNoise: true,
                              },
                              futureElement:
                                "preserved",
                            }
                          : element
                    ),
                }
              : scene
        ),
      } as ShowScriptDocument;

      const updated =
        updateScriptElementInDocument(
          source,
          "act1-sc1",
          "sc1-el003",
          {
            characterIds: undefined,
            parenthetical: undefined,
            pageNumber: undefined,
            presentation: undefined,
          }
        );

      const element =
        updated.scenes[0]
          .elements[2];

      assert.equal(
        Object.hasOwn(
          element,
          "characterIds"
        ),
        false
      );

      assert.equal(
        Object.hasOwn(
          element,
          "parenthetical"
        ),
        false
      );

      assert.equal(
        Object.hasOwn(
          element,
          "pageNumber"
        ),
        false
      );

      assert.equal(
        Object.hasOwn(
          element,
          "presentation"
        ),
        false
      );

      assert.equal(
        (
          element as unknown as Record<
            string,
            unknown
          >
        ).futureElement,
        "preserved"
      );
    });

    it("rejects missing elements and invalid edits", async () => {
      const document = await loadTemplate();

      assert.throws(
        () =>
          updateScriptElementInDocument(
            document,
            "act1-sc1",
            "missing-element",
            {
              text: "Updated.",
            }
          ),
        /Script element not found/
      );

      assert.throws(
        () =>
          updateScriptElementInDocument(
            document,
            "act1-sc1",
            "sc1-el001",
            {
              text: "   ",
            }
          ),
        /must be a nonblank string/
      );
    });
  }
);

describe(
  "insertScriptElementInDocument",
  () => {
    it("appends a generated block to a scene", async () => {
      const document = await loadTemplate();

      const updated =
        insertScriptElementInDocument(
          document,
          "act1-sc1",
          {
            type: "cue",
            text:
              "Stand by the next cue.",
          }
        );

      const elements =
        updated.scenes[0].elements;

      assert.equal(elements.length, 6);

      assert.equal(
        elements[5].id,
        "sc1-el006"
      );

      assert.equal(
        elements[5].type,
        "cue"
      );
    });

    it("inserts after an existing block", async () => {
      const document = await loadTemplate();

      const updated =
        insertScriptElementInDocument(
          document,
          "act1-sc1",
          {
            type: "stage_direction",
            text:
              "A new direction follows.",
          },
          {
            afterElementId:
              "sc1-el002",
          }
        );

      assert.equal(
        updated.scenes[0]
          .elements[2].id,
        "sc1-el006"
      );

      assert.equal(
        updated.scenes[0]
          .elements[3].id,
        "sc1-el003"
      );
    });

    it("rejects missing scenes, anchors, and duplicate ids", async () => {
      const document = await loadTemplate();

      assert.throws(
        () =>
          insertScriptElementInDocument(
            document,
            "missing-scene",
            {
              type: "cue",
              text: "Cue.",
            }
          ),
        /Script scene not found/
      );

      assert.throws(
        () =>
          insertScriptElementInDocument(
            document,
            "act1-sc1",
            {
              type: "cue",
              text: "Cue.",
            },
            {
              afterElementId:
                "missing-anchor",
            }
          ),
        /Insertion anchor not found/
      );

      assert.throws(
        () =>
          insertScriptElementInDocument(
            document,
            "act1-sc1",
            {
              id: "sc1-el001",
              type: "cue",
              text:
                "Duplicate identifier.",
            }
          ),
        /Duplicate element id/
      );
    });
  }
);
