"use client";

import type {
  ShowScriptDocument,
} from "../../../src/types/script.ts";
import {
  prepareScriptJsonExport,
  type PreparedScriptJsonExport,
} from "../../lib/script-document-export.ts";

export interface ScriptDownloadEnvironment {
  createObjectUrl: (blob: Blob) => string;
  revokeObjectUrl: (url: string) => void;
  clickDownload: (
    url: string,
    filename: string
  ) => void;
  scheduleCleanup: (
    callback: () => void
  ) => void;
}

function getBrowserDownloadEnvironment(): ScriptDownloadEnvironment {
  if (
    typeof window === "undefined" ||
    typeof document === "undefined"
  ) {
    throw new Error(
      "Script download is available only in a browser."
    );
  }

  return {
    createObjectUrl: (blob) =>
      URL.createObjectURL(blob),

    revokeObjectUrl: (url) =>
      URL.revokeObjectURL(url),

    clickDownload: (url, filename) => {
      const anchor =
        document.createElement("a");

      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = "none";

      document.body.appendChild(anchor);

      try {
        anchor.click();
      } finally {
        anchor.remove();
      }
    },

    scheduleCleanup: (callback) => {
      window.setTimeout(callback, 0);
    },
  };
}

export function downloadScriptDocument(
  documentToExport: ShowScriptDocument,
  environment?: ScriptDownloadEnvironment
): PreparedScriptJsonExport {
  const prepared =
    prepareScriptJsonExport(
      documentToExport
    );

  const browser =
    environment ||
    getBrowserDownloadEnvironment();

  const blob = new Blob(
    [prepared.content],
    {
      type:
        `${prepared.contentType};charset=utf-8`,
    }
  );

  const objectUrl =
    browser.createObjectUrl(blob);

  try {
    browser.clickDownload(
      objectUrl,
      prepared.filename
    );
  } catch (error) {
    browser.revokeObjectUrl(objectUrl);
    throw error;
  }

  browser.scheduleCleanup(() => {
    browser.revokeObjectUrl(objectUrl);
  });

  return prepared;
}
