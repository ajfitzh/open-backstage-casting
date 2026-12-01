import {
  describe,
  it,
} from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  validateAndNormalizeScriptDocument,
} from "../../app/lib/script-document-validation.ts";
import {
  SCRIPT_ELEMENT_TYPES,
} from "../../app/lib/script-structure-validation.ts";
import type {
  ScriptElementType,
  ShowScriptDocument,
} from "../../src/types/script.ts";

async function loadTemplate(): Promise<ShowScriptDocument> {
  const filePath = path.join(
    process.cwd(),
    "src",
    "data",
    "scripts",
    "charlie-brown-christmas.template.json"
  );

  const raw = await readFile(
    filePath,
    "utf8"
  );

  return JSON.parse(
    raw
  ) as ShowScriptDocument;
}

describe(
  "validateAndNormalizeScriptDocument",
  () => {
    it("validates the committed Charlie Brown template", async () => {
      const template = await loadTemplate();

      const result =
        validateAndNormalizeScriptDocument(
          template
        );

      assert.equal(result.ok, true);

      if (result.ok) {
        assert.equal(
          result.document.scenes.length,
          4
        );

        assert.equal(
          result.document.characters.length,
          7
        );

        assert.equal(
          result.document.scenes[0]
            .elements[0].id,
          "sc1-el001"
        );
      }
    });

    it("supports all nine theatrical element types", () => {
      const elementTypes: ScriptElementType[] =
        [
          "dialogue",
          "lyric",
          "stage_direction",
          "musical_cue",
          "transition",
          "song",
          "cue",
          "vamp",
          "underscore",
        ];

      assert.deepEqual(
        [...SCRIPT_ELEMENT_TYPES].sort(),
        [...elementTypes].sort()
      );

      const document = {
        schemaVersion: "1.0.0",
        productionId: "validation-show",
        showTitle: "Validation Show",
        licenseStatus: "public_domain",
        characters: [
          {
            id: "actor",
            scriptName: "ACTOR",
            badgeColor: "#ffffff",
          },
        ],
        scenes: [
          {
            id: "scene-1",
            act: 1,
            sceneNumber: 1,
            title: "All Types",
            elements: elementTypes.map(
              (type, index) => ({
                id: `element-${index + 1}`,
                type,
                text: `Example ${type}`,
                ...(type === "dialogue" ||
                type === "lyric"
                  ? {
                      characterIds: [
                        "actor",
                      ],
                    }
                  : {}),
              })
            ),
          },
        ],
      };

      const result =
        validateAndNormalizeScriptDocument(
          document
        );

      assert.equal(result.ok, true);
    });

    it("preserves unknown root, scene, element, and music fields", async () => {
      const template = await loadTemplate();

      const input = {
        ...template,
        futureRoot: {
          enabled: true,
        },
        scenes: template.scenes.map(
          (scene, sceneIndex) =>
            sceneIndex === 0
              ? {
                  ...scene,
                  futureScene:
                    "scene-extension",
                  elements:
                    scene.elements.map(
                      (
                        element,
                        elementIndex
                      ) =>
                        elementIndex === 0
                          ? {
                              ...element,
                              futureCue: {
                                transition_ms:
                                  750,
                              },
                              musicAttachment:
                                element.musicAttachment
                                  ? {
                                      ...element.musicAttachment,
                                      futureMusic:
                                        "music-extension",
                                    }
                                  : undefined,
                            }
                          : element
                    ),
                }
              : scene
        ),
      };

      const result =
        validateAndNormalizeScriptDocument(
          input
        );

      assert.equal(result.ok, true);

      if (!result.ok) return;

      const root =
        result.document as unknown as Record<
          string,
          unknown
        >;

      const scene =
        result.document.scenes[0] as unknown as Record<
          string,
          unknown
        >;

      const element =
        result.document.scenes[0]
          .elements[0] as unknown as Record<
          string,
          unknown
        >;

      const attachment =
        result.document.scenes[0]
          .elements[0]
          .musicAttachment as unknown as Record<
          string,
          unknown
        >;

      assert.deepEqual(
        root.futureRoot,
        { enabled: true }
      );

      assert.equal(
        scene.futureScene,
        "scene-extension"
      );

      assert.deepEqual(
        element.futureCue,
        {
          transition_ms: 750,
        }
      );

      assert.equal(
        attachment.futureMusic,
        "music-extension"
      );
    });

    it("rejects unsupported element and license types", async () => {
      const template = await loadTemplate();

      const input = {
        ...template,
        licenseStatus:
          "unrecognized-license",
        scenes: template.scenes.map(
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
                        elementIndex === 0
                          ? {
                              ...element,
                              type:
                                "not-a-block",
                            }
                          : element
                    ),
                }
              : scene
        ),
      };

      const result =
        validateAndNormalizeScriptDocument(
          input
        );

      assert.equal(result.ok, false);

      if (result.ok) return;

      assert.ok(
        result.errors.some((error) =>
          error.includes(
            "type is unsupported"
          )
        )
      );

      assert.ok(
        result.errors.some((error) =>
          error.includes(
            "licenseStatus is unsupported"
          )
        )
      );
    });

    it("rejects duplicate character, scene, and element ids", async () => {
      const template = await loadTemplate();

      const input = {
        ...template,
        characters: [
          ...template.characters,
          {
            ...template.characters[0],
          },
        ],
        scenes: [
          {
            ...template.scenes[0],
            elements: [
              ...template.scenes[0]
                .elements,
              {
                ...template.scenes[0]
                  .elements[0],
              },
            ],
          },
          {
            ...template.scenes[0],
            elements: [],
          },
          ...template.scenes.slice(1),
        ],
      };

      const result =
        validateAndNormalizeScriptDocument(
          input
        );

      assert.equal(result.ok, false);

      if (result.ok) return;

      assert.ok(
        result.errors.some((error) =>
          error.includes(
            "Duplicate character id"
          )
        )
      );

      assert.ok(
        result.errors.some((error) =>
          error.includes(
            "Duplicate scene id"
          )
        )
      );

      assert.ok(
        result.errors.some((error) =>
          error.includes(
            "Duplicate element id"
          )
        )
      );
    });

    it("rejects dangling character references", async () => {
      const template = await loadTemplate();

      const input = {
        ...template,
        scenes: template.scenes.map(
          (scene, sceneIndex) =>
            sceneIndex === 0
              ? {
                  ...scene,
                  castCharacterIds: [
                    ...(scene.castCharacterIds ||
                      []),
                    "missing-cast-character",
                  ],
                  elements:
                    scene.elements.map(
                      (
                        element,
                        elementIndex
                      ) =>
                        elementIndex === 0
                          ? {
                              ...element,
                              characterIds: [
                                "missing-element-character",
                              ],
                            }
                          : element
                    ),
                }
              : scene
        ),
      };

      const result =
        validateAndNormalizeScriptDocument(
          input
        );

      assert.equal(result.ok, false);

      if (result.ok) return;

      assert.ok(
        result.errors.some((error) =>
          error.includes(
            "missing-cast-character"
          )
        )
      );

      assert.ok(
        result.errors.some((error) =>
          error.includes(
            "missing-element-character"
          )
        )
      );
    });

    it("rejects malformed nested values without throwing", () => {
      const result =
        validateAndNormalizeScriptDocument({
          schemaVersion: "1.0.0",
          productionId: "bad-show",
          showTitle: "Bad Show",
          licenseStatus: "licensed",
          characters: [
            {
              id: "actor",
              scriptName: "ACTOR",
              badgeColor: "#ffffff",
            },
          ],
          scenes: [
            {
              id: "scene-1",
              act: "one",
              sceneNumber: 1,
              title: "Malformed",
              castCharacterIds:
                "not-an-array",
              elements: [
                {
                  id: "element-1",
                  type: "dialogue",
                  text: "",
                  characterIds:
                    "not-an-array",
                  pageNumber: "one",
                  presentation: {
                    frontMatter: "yes",
                  },
                  musicAttachment: {
                    assetId: "",
                    title: 123,
                    defaultBpm: "fast",
                    parts: "not-an-array",
                  },
                },
              ],
            },
          ],
        });

      assert.equal(result.ok, false);

      if (result.ok) return;

      assert.ok(
        result.errors.length >= 8
      );
    });

    it("returns structured errors for a non-object root", () => {
      const result =
        validateAndNormalizeScriptDocument(
          null
        );

      assert.deepEqual(result, {
        ok: false,
        errors: [
          "script must be an object.",
        ],
      });
    });
  }
);
