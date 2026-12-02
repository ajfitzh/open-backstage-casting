"use client";

import type {
  ShowScriptDocument,
} from "../../../src/types/script.ts";
import {
  prepareScriptJsonExport,
  type PreparedScriptJsonExport,
} from "../../lib/script-document-export.ts";

export const SCRIPT_DOWNLOAD_CLEANUP_DELAY_MS =
  60_000;

export type ScriptExportMethod =
  | "share"
  | "download"
  | "clipboard"
  | "cancelled";

export interface ScriptDownloadEnvironment {
  createObjectUrl: (blob: Blob) => string;
  revokeObjectUrl: (url: string) => void;
  clickDownload: (
    url: string,
    filename: string
  ) => void;
  scheduleCleanup: (
    callback: () => void,
    delayMs: number
  ) => void;
}

export interface ScriptPortableExportEnvironment {
  createFile: (
    content: string,
    filename: string,
    contentType: string
  ) => File;
  canShareFile: (file: File) => boolean;
  shareFile: (
    file: File,
    title: string
  ) => Promise<void>;
  copyText?: (content: string) => Promise<void>;
  download: ScriptDownloadEnvironment;
}

export interface ScriptPortableExportOptions {
  /**
   * In a native WebView where anchor downloads may be unreliable, copy JSON
   * before trying the browser-download fallback.
   */
  preferClipboardFallback?: boolean;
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

    scheduleCleanup: (
      callback,
      delayMs
    ) => {
      window.setTimeout(
        callback,
        delayMs
      );
    },
  };
}

function getBrowserPortableExportEnvironment(): ScriptPortableExportEnvironment {
  if (
    typeof window === "undefined" ||
    typeof navigator === "undefined"
  ) {
    throw new Error(
      "Portable script export is available only in a browser."
    );
  }

  return {
    createFile: (
      content,
      filename,
      contentType
    ) =>
      new File(
        [content],
        filename,
        {
          type:
            `${contentType};charset=utf-8`,
        }
      ),

    canShareFile: (file) =>
      typeof navigator.share ===
        "function" &&
      typeof navigator.canShare ===
        "function" &&
      navigator.canShare({
        files: [file],
      }),

    shareFile: async (file, title) => {
      await navigator.share({
        files: [file],
        title,
      });
    },

    copyText:
      navigator.clipboard &&
      typeof navigator.clipboard
        .writeText === "function"
        ? async (content) => {
            await navigator.clipboard.writeText(
              content
            );
          }
        : undefined,

    download:
      getBrowserDownloadEnvironment(),
  };
}

function downloadPreparedScript(
  prepared: PreparedScriptJsonExport,
  environment: ScriptDownloadEnvironment
): void {
  const blob = new Blob(
    [prepared.content],
    {
      type:
        `${prepared.contentType};charset=utf-8`,
    }
  );

  const objectUrl =
    environment.createObjectUrl(blob);

  try {
    environment.clickDownload(
      objectUrl,
      prepared.filename
    );
  } catch (error) {
    environment.revokeObjectUrl(
      objectUrl
    );

    throw error;
  }

  environment.scheduleCleanup(
    () => {
      environment.revokeObjectUrl(
        objectUrl
      );
    },
    SCRIPT_DOWNLOAD_CLEANUP_DELAY_MS
  );
}

function isShareCancellation(
  error: unknown
): boolean {
  return (
    error instanceof DOMException &&
    error.name === "AbortError"
  );
}

export function downloadScriptDocument(
  documentToExport: ShowScriptDocument,
  environment?: ScriptDownloadEnvironment
): PreparedScriptJsonExport {
  const prepared =
    prepareScriptJsonExport(
      documentToExport
    );

  downloadPreparedScript(
    prepared,
    environment ||
      getBrowserDownloadEnvironment()
  );

  return prepared;
}

export async function exportScriptDocument(
  documentToExport: ShowScriptDocument,
  options: ScriptPortableExportOptions = {},
  environment?: ScriptPortableExportEnvironment
): Promise<{
  method: ScriptExportMethod;
  prepared: PreparedScriptJsonExport;
}> {
  const prepared =
    prepareScriptJsonExport(
      documentToExport
    );

  const browser =
    environment ||
    getBrowserPortableExportEnvironment();

  const file = browser.createFile(
    prepared.content,
    prepared.filename,
    prepared.contentType
  );

  if (browser.canShareFile(file)) {
    try {
      await browser.shareFile(
        file,
        documentToExport.showTitle
      );

      return {
        method: "share",
        prepared,
      };
    } catch (error) {
      if (isShareCancellation(error)) {
        return {
          method: "cancelled",
          prepared,
        };
      }

      // A platform share failure may still allow download or clipboard export.
    }
  }

  if (
    options.preferClipboardFallback &&
    browser.copyText
  ) {
    await browser.copyText(
      prepared.content
    );

    return {
      method: "clipboard",
      prepared,
    };
  }

  try {
    downloadPreparedScript(
      prepared,
      browser.download
    );

    return {
      method: "download",
      prepared,
    };
  } catch (downloadError) {
    if (!browser.copyText) {
      throw downloadError;
    }

    await browser.copyText(
      prepared.content
    );

    return {
      method: "clipboard",
      prepared,
    };
  }
}
