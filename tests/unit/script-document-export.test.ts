import {
  describe,
  it,
} from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  createScriptExportFilename,
  prepareScriptJsonExport,
  serializeScriptDocumentToJson,
} from "../../app/lib/script-document-export.ts";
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
  "createScriptExportFilename",
  () => {
    it("creates a deterministic sanitized filename", () => {
      assert.equal(
        createScriptExportFilename({
          showTitle:
            "A Charlie Brown Christmas!",
          productionId:
            "charlie-brown-christmas-2026",
        }),
        "a-charlie-brown-christmas-charlie-brown-christmas-2026.script.json"
      );
    });

    it("falls back safely for blank titles", () => {
      assert.equal(
        createScriptExportFilename({
          showTitle: "   ",
          productionId: "",
        }),
        "production.script.json"
      );
    });

    it("avoids repeating a matching production slug", () => {
      assert.equal(
        createScriptExportFilename({
          showTitle: "Example Show",
          productionId: "example-show",
        }),
        "example-show.script.json"
      );
    });
  }
);

describe(
  "serializeScriptDocumentToJson",
  () => {
    it("writes validated two-space JSON with a trailing newline", async () => {
      const document = await loadTemplate();

      const serialized =
        serializeScriptDocumentToJson(
          document
        );

      assert.equal(
        serialized.endsWith("\n"),
        true
      );

      assert.match(
        serialized,
        /\n  "schemaVersion":/
      );

      const parsed = JSON.parse(
        serialized
      );

      assert.equal(
        parsed.showTitle,
        document.showTitle
      );

      assert.equal(
        parsed.scenes.length,
        4
      );
    });

    it("preserves stable ids and unknown extension fields", async () => {
      const document = await loadTemplate();

      const extended = {
        ...document,
        futureRoot: {
          enabled: true,
        },
        scenes: document.scenes.map(
          (scene, sceneIndex) =>
            sceneIndex === 0
              ? {
                  ...scene,
                  futureScene:
                    "preserved",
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
                                fade_ms:
                                  800,
                              },
                            }
                          : element
                    ),
                }
              : scene
        ),
      } as ShowScriptDocument;

      const serialized =
        serializeScriptDocumentToJson(
          extended
        );

      const parsed = JSON.parse(
        serialized
      );

      assert.equal(
        parsed.scenes[0]
          .elements[0].id,
        document.scenes[0]
          .elements[0].id
      );

      assert.deepEqual(
        parsed.futureRoot,
        { enabled: true }
      );

      assert.equal(
        parsed.scenes[0]
          .futureScene,
        "preserved"
      );

      assert.deepEqual(
        parsed.scenes[0]
          .elements[0].futureCue,
        {
          fade_ms: 800,
        }
      );
    });

    it("rejects an invalid document rather than exporting it", async () => {
      const document = await loadTemplate();

      const invalid = {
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
                        elementIndex === 0
                          ? {
                              ...element,
                              text: "   ",
                            }
                          : element
                    ),
                }
              : scene
        ),
      };

      assert.throws(
        () =>
          serializeScriptDocumentToJson(
            invalid
          ),
        /must be a nonblank string/
      );
    });
  }
);

describe(
  "prepareScriptJsonExport",
  () => {
    it("returns content, MIME type, filename, and exact UTF-8 byte length", async () => {
      const document = await loadTemplate();

      const prepared =
        prepareScriptJsonExport(
          document
        );

      assert.equal(
        prepared.contentType,
        "application/json"
      );

      assert.equal(
        prepared.filename,
        "a-charlie-brown-christmas-template-charlie-brown-christmas-2026.script.json"
      );

      assert.equal(
        prepared.byteLength,
        Buffer.byteLength(
          prepared.content,
          "utf8"
        )
      );

      assert.equal(
        JSON.parse(
          prepared.content
        ).productionId,
        document.productionId
      );
    });
  }
);
