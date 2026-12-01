import type {
  ShowScriptDocument,
} from "../../src/types/script.ts";
import {
  validateAndNormalizeScriptDocument,
} from "./script-document-validation.ts";
import {
  slugifyShowTitle,
} from "./script-helpers.ts";

export interface PreparedScriptJsonExport {
  filename: string;
  content: string;
  contentType: "application/json";
  byteLength: number;
}

export function createScriptExportFilename(
  document: Pick<
    ShowScriptDocument,
    "showTitle" | "productionId"
  >
): string {
  const titleSlug =
    slugifyShowTitle(
      document.showTitle
    ) || "production";

  const productionSlug =
    slugifyShowTitle(
      document.productionId
    );

  if (
    productionSlug &&
    productionSlug !== titleSlug &&
    !titleSlug.includes(productionSlug)
  ) {
    return (
      `${titleSlug}-${productionSlug}` +
      ".script.json"
    );
  }

  return `${titleSlug}.script.json`;
}

export function serializeScriptDocumentToJson(
  document: ShowScriptDocument
): string {
  const validation =
    validateAndNormalizeScriptDocument(
      document
    );

  if (!validation.ok) {
    throw new Error(
      validation.errors.join("\n")
    );
  }

  return (
    JSON.stringify(
      validation.document,
      null,
      2
    ) + "\n"
  );
}

export function prepareScriptJsonExport(
  document: ShowScriptDocument
): PreparedScriptJsonExport {
  const content =
    serializeScriptDocumentToJson(document);

  return {
    filename:
      createScriptExportFilename(
        document
      ),
    content,
    contentType: "application/json",
    byteLength:
      new TextEncoder()
        .encode(content)
        .byteLength,
  };
}
