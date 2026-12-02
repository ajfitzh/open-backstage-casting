import {
  describe,
  it,
} from "node:test";
import assert from "node:assert/strict";
import {
  resolveScriptForProduction,
} from "../../app/lib/script-loader.ts";

function createDocument(
  title: string,
  overrides: Record<string, unknown> = {}
): string {
  return JSON.stringify({
    schemaVersion: "1.0.0",
    productionId: "loader-validation",
    showTitle: title,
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
        act: 1,
        sceneNumber: 1,
        title: "Opening",
        elements: [
          {
            id: "element-1",
            type: "dialogue",
            characterIds: ["actor"],
            text: "A valid line.",
          },
        ],
      },
    ],
    ...overrides,
  });
}

describe(
  "resolveScriptForProduction runtime validation",
  () => {
    it("skips an invalid local document and loads valid Spaces JSON", async () => {
      const invalidLocal = createDocument(
        "Invalid Local",
        {
          scenes: [
            {
              id: "scene-1",
              act: 1,
              sceneNumber: 1,
              title: "Opening",
              elements: [
                {
                  id: "element-1",
                  type: "unknown-block",
                  text: "Invalid.",
                },
              ],
            },
          ],
        }
      );

      const result =
        await resolveScriptForProduction(
          {
            id: 1,
            title:
              "A Charlie Brown Christmas",
          },
          null,
          null,
          {
            readLocalFile: async (
              filePath
            ) => {
              if (
                filePath.endsWith(
                  "charlie-brown-christmas.json"
                )
              ) {
                return invalidLocal;
              }

              return null;
            },

            readSpacesFile: async () =>
              createDocument(
                "Valid Spaces Script"
              ),
          }
        );

      assert.equal(
        result.source,
        "spaces"
      );

      assert.equal(
        result.script?.showTitle,
        "Valid Spaces Script"
      );
    });

    it("preserves valid authored whitespace and unknown extension fields", async () => {
      const localDocument = JSON.stringify({
        schemaVersion: "1.0.0",
        productionId: "loader-validation",
        showTitle: "Local Script",
        licenseStatus: "licensed",
        futureRoot: {
          enabled: true,
        },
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
            title: "Opening",
            futureScene: "preserve",
            elements: [
              {
                id: "element-1",
                type: "dialogue",
                characterIds: [
                  "actor",
                ],
                text:
                  "  Preserve this authored spacing.  ",
                futureElement: {
                  transition_ms: 500,
                },
              },
            ],
          },
        ],
      });

      const result =
        await resolveScriptForProduction(
          {
            id: 1,
            title:
              "A Charlie Brown Christmas",
          },
          null,
          null,
          {
            readLocalFile: async (
              filePath
            ) =>
              filePath.endsWith(
                "charlie-brown-christmas.json"
              )
                ? localDocument
                : null,

            readSpacesFile: async () =>
              null,
          }
        );

      assert.equal(result.source, "local");

      assert.equal(
        result.script?.scenes[0]
          .elements[0].text,
        "  Preserve this authored spacing.  "
      );

      const root =
        result.script as unknown as Record<
          string,
          unknown
        >;

      const scene =
        result.script?.scenes[0] as unknown as Record<
          string,
          unknown
        >;

      const element =
        result.script?.scenes[0]
          .elements[0] as unknown as Record<
          string,
          unknown
        >;

      assert.deepEqual(
        root.futureRoot,
        { enabled: true }
      );

      assert.equal(
        scene.futureScene,
        "preserve"
      );

      assert.deepEqual(
        element.futureElement,
        {
          transition_ms: 500,
        }
      );
    });

    it("returns no script when every candidate is invalid", async () => {
      const result =
        await resolveScriptForProduction(
          {
            id: 1,
            title:
              "A Charlie Brown Christmas",
          },
          null,
          null,
          {
            readLocalFile: async () =>
              JSON.stringify({
                scenes: "invalid",
                characters: [],
              }),

            readSpacesFile: async () =>
              JSON.stringify({
                schemaVersion: "1.0.0",
                productionId: "invalid",
                showTitle: "Invalid",
                licenseStatus: "licensed",
                characters: [],
                scenes: "not-an-array",
              }),
          }
        );

      assert.equal(result.script, null);
      assert.equal(result.source, "none");
    });
  }
);
