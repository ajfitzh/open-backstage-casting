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

describe("resolveScriptForProduction database fallback", () => {
  const licensed = createDocument("Database Licensed");

  it("reads a licensed database document after local, Spaces, and template miss", async () => {
    const calls: string[] = [];
    const result = await resolveScriptForProduction(
      { id: 42, title: "She Stoops to Conquer" },
      null,
      null,
      {
        readLocalFile: async (filePath) => {
          calls.push(`local:${filePath.split("/").pop()}`);
          return null;
        },
        readSpacesFile: async (key) => {
          calls.push(`spaces:${key}`);
          return null;
        },
        readDatabaseScript: async () => {
          calls.push("database");
          return licensed;
        },
      }
    );

    assert.equal(result.source, "database");
    assert.equal(result.isTemplate, false);
    assert.equal(result.script?.licenseStatus, "licensed");
    assert.equal(result.script?.showTitle, "Database Licensed");
    assert.deepEqual(calls, [
      "local:she-stoops-to-conquer.json",
      "spaces:scripts/she-stoops-to-conquer.json",
      "local:she-stoops-to-conquer.template.json",
      "database",
    ]);
  });

  it("does not consult the database when a local licensed file exists", async () => {
    let databaseReads = 0;
    const result = await resolveScriptForProduction(
      { id: 42, title: "She Stoops to Conquer" },
      null,
      null,
      {
        readLocalFile: async (filePath) =>
          filePath.endsWith("she-stoops-to-conquer.json")
            ? createDocument("Local Licensed")
            : null,
        readSpacesFile: async () => createDocument("Spaces Licensed"),
        readDatabaseScript: async () => {
          databaseReads += 1;
          return licensed;
        },
      }
    );

    assert.equal(result.source, "local");
    assert.equal(result.script?.showTitle, "Local Licensed");
    assert.equal(databaseReads, 0);
  });

  it("ignores an invalid database payload and stays unpublished", async () => {
    const result = await resolveScriptForProduction(
      { id: 42, title: "She Stoops to Conquer" },
      null,
      null,
      {
        readLocalFile: async () => null,
        readSpacesFile: async () => null,
        readDatabaseScript: async () => "{not json",
      }
    );

    assert.equal(result.script, null);
    assert.equal(result.source, "none");
  });
});
