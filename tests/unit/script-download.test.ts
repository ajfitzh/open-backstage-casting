import {
  describe,
  it,
} from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  SCRIPT_DOWNLOAD_CLEANUP_DELAY_MS,
  downloadScriptDocument,
  exportScriptDocument,
  type ScriptDownloadEnvironment,
  type ScriptPortableExportEnvironment,
} from "../../app/components/script/downloadScriptDocument.ts";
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

describe("downloadScriptDocument", () => {
  it("creates a JSON Blob, clicks the download, and revokes the object URL", async () => {
    const document = await loadTemplate();

    let capturedBlob: Blob | null = null;
    let clickedUrl = "";
    let clickedFilename = "";
    const revoked: string[] = [];
    let cleanupDelay = -1;

    const environment: ScriptDownloadEnvironment = {
      createObjectUrl: (blob) => {
        capturedBlob = blob;
        return "blob:test-script";
      },

      revokeObjectUrl: (url) => {
        revoked.push(url);
      },

      clickDownload: (
        url,
        filename
      ) => {
        clickedUrl = url;
        clickedFilename = filename;
      },

      scheduleCleanup: (
        callback,
        delayMs
      ) => {
        cleanupDelay = delayMs;
        callback();
      },
    };

    const prepared =
      downloadScriptDocument(
        document,
        environment
      );

    assert.equal(
      clickedUrl,
      "blob:test-script"
    );

    assert.equal(
      clickedFilename,
      prepared.filename
    );

    assert.deepEqual(
      revoked,
      ["blob:test-script"]
    );

    assert.equal(
      cleanupDelay,
      SCRIPT_DOWNLOAD_CLEANUP_DELAY_MS
    );

    assert.equal(
      cleanupDelay,
      60_000
    );

    assert.ok(capturedBlob);

    const blob = capturedBlob as Blob;

    assert.equal(
      blob.type,
      "application/json;charset=utf-8"
    );

    const content =
      await blob.text();

    assert.equal(
      content,
      prepared.content
    );

    assert.equal(
      JSON.parse(content).showTitle,
      document.showTitle
    );
  });

  it("revokes immediately if the browser click fails", async () => {
    const document = await loadTemplate();
    const revoked: string[] = [];
    let cleanupScheduled = false;

    const environment: ScriptDownloadEnvironment = {
      createObjectUrl: () =>
        "blob:failed-script",

      revokeObjectUrl: (url) => {
        revoked.push(url);
      },

      clickDownload: () => {
        throw new Error(
          "Synthetic click failure"
        );
      },

      scheduleCleanup: (
        _callback,
        _delayMs
      ) => {
        cleanupScheduled = true;
      },
    };

    assert.throws(
      () =>
        downloadScriptDocument(
          document,
          environment
        ),
      /Synthetic click failure/
    );

    assert.deepEqual(
      revoked,
      ["blob:failed-script"]
    );

    assert.equal(
      cleanupScheduled,
      false
    );
  });
});


describe("exportScriptDocument", () => {
  function createEnvironment(input?: {
    canShare?: boolean;
    shareError?: unknown;
    preferDownloadFailure?: boolean;
  }) {
    const actions: string[] = [];
    const copied: string[] = [];

    const environment: ScriptPortableExportEnvironment = {
      createFile: (
        _content,
        _filename,
        _contentType
      ) => ({} as File),

      canShareFile: () =>
        Boolean(input?.canShare),

      shareFile: async () => {
        actions.push("share");

        if (input?.shareError) {
          throw input.shareError;
        }
      },

      copyText: async (content) => {
        actions.push("clipboard");
        copied.push(content);
      },

      download: {
        createObjectUrl: () =>
          "blob:portable-export",

        revokeObjectUrl: () => {
          actions.push("revoke");
        },

        clickDownload: () => {
          actions.push("download");

          if (
            input?.preferDownloadFailure
          ) {
            throw new Error(
              "Synthetic download failure"
            );
          }
        },

        scheduleCleanup: (
          callback,
          _delayMs
        ) => {
          callback();
        },
      },
    };

    return {
      actions,
      copied,
      environment,
    };
  }

  it("prefers file sharing when supported", async () => {
    const document = await loadTemplate();
    const fixture = createEnvironment({
      canShare: true,
    });

    const result =
      await exportScriptDocument(
        document,
        {},
        fixture.environment
      );

    assert.equal(result.method, "share");
    assert.deepEqual(
      fixture.actions,
      ["share"]
    );
  });

  it("treats a dismissed share sheet as cancellation", async () => {
    const document = await loadTemplate();
    const fixture = createEnvironment({
      canShare: true,
      shareError: new DOMException(
        "Dismissed",
        "AbortError"
      ),
    });

    const result =
      await exportScriptDocument(
        document,
        {},
        fixture.environment
      );

    assert.equal(
      result.method,
      "cancelled"
    );

    assert.deepEqual(
      fixture.actions,
      ["share"]
    );
  });

  it("uses clipboard before download when requested for a native WebView", async () => {
    const document = await loadTemplate();
    const fixture = createEnvironment();

    const result =
      await exportScriptDocument(
        document,
        {
          preferClipboardFallback: true,
        },
        fixture.environment
      );

    assert.equal(
      result.method,
      "clipboard"
    );

    assert.deepEqual(
      fixture.actions,
      ["clipboard"]
    );

    assert.equal(
      JSON.parse(
        fixture.copied[0]
      ).productionId,
      document.productionId
    );
  });

  it("uses normal download when sharing is unavailable", async () => {
    const document = await loadTemplate();
    const fixture = createEnvironment();

    const result =
      await exportScriptDocument(
        document,
        {},
        fixture.environment
      );

    assert.equal(
      result.method,
      "download"
    );

    assert.deepEqual(
      fixture.actions,
      ["download", "revoke"]
    );
  });

  it("falls back to clipboard if browser download throws", async () => {
    const document = await loadTemplate();
    const fixture = createEnvironment({
      preferDownloadFailure: true,
    });

    const result =
      await exportScriptDocument(
        document,
        {},
        fixture.environment
      );

    assert.equal(
      result.method,
      "clipboard"
    );

    assert.deepEqual(
      fixture.actions,
      [
        "download",
        "revoke",
        "clipboard",
      ]
    );
  });
});
