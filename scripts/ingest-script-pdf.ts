#!/usr/bin/env tsx
/**
 * CLI helper to ingest a play or musical script PDF (e.g. Newsies) via Gemini Structured Outputs
 * and optionally persist it directly to PostgreSQL (e.g. qa.open-backstage.org) + save a local JSON fixture.
 *
 * Usage:
 *   npx tsx scripts/ingest-script-pdf.ts ./newsies.pdf --title "Newsies" --tenant qa --production 12
 *   npx tsx scripts/ingest-script-pdf.ts ./newsies.pdf --title "Newsies" --out scripts/fixtures/ingested-scripts/newsies.json
 */

import "dotenv/config";
import { promises as fs } from "node:fs";
import path from "node:path";
import { ingestScriptPdf } from "../app/lib/script-pdf-ingestion.ts";
import { persistIngestedScriptPg } from "../app/lib/db/script-ingestion-repo.ts";
import { slugifyShowTitle } from "../app/lib/script-helpers.ts";

function parseArg(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

async function main() {
  const args = process.argv.slice(2);
  const pdfPathArg = args.find((a) => !a.startsWith("--"));

  if (!pdfPathArg) {
    console.error(
      "Usage: npx tsx scripts/ingest-script-pdf.ts <path/to/script.pdf> [--title <Show Title>] [--tenant <slug>] [--production <id>] [--model gemini-2.5-flash|gemini-2.5-pro] [--out <output.json>]"
    );
    process.exit(1);
  }

  const resolvedPdfPath = path.resolve(process.cwd(), pdfPathArg);
  const pdfBuffer = await fs.readFile(resolvedPdfPath);
  const titleHint =
    parseArg(args, "--title") ||
    path.basename(resolvedPdfPath, path.extname(resolvedPdfPath));
  const tenant = parseArg(args, "--tenant");
  const productionIdRaw = parseArg(args, "--production");
  const productionId = productionIdRaw ? Number(productionIdRaw) : undefined;
  const model = parseArg(args, "--model");
  const outPathArg = parseArg(args, "--out");

  console.log(
    `Ingesting "${path.basename(resolvedPdfPath)}" (${(
      pdfBuffer.byteLength /
      (1024 * 1024)
    ).toFixed(2)} MB)...`
  );

  const ingested = await ingestScriptPdf(new Uint8Array(pdfBuffer), {
    productionId: productionId ?? (slugifyShowTitle(titleHint) || "cli-import"),
    showTitleHint: titleHint,
    model,
    onProgress: (ev) => {
      console.log(
        `[${ev.stage.toUpperCase()}] ${ev.message} | Scenes: ${
          ev.scenesDetected
        } | Characters: ${ev.charactersDetected.length}`
      );
    },
  });

  const defaultSlug = slugifyShowTitle(ingested.document.showTitle) || "script";
  const outputPath = path.resolve(
    process.cwd(),
    outPathArg ||
      path.join("scripts", "fixtures", "ingested-scripts", `${defaultSlug}.json`)
  );
  await fs.mkdir(path.dirname(outputPath), { recursive: true });
  await fs.writeFile(
    outputPath,
    `${JSON.stringify(ingested.document, null, 2)}\n`,
    "utf-8"
  );

  console.log(`\nSaved validated ShowScriptDocument JSON -> ${outputPath}`);
  console.log(
    `Summary: ${ingested.summary.actsCount} Act(s), ${ingested.summary.scenesCount} Scene(s), ${ingested.summary.linesCount} Element(s), ${ingested.summary.musicalCuesCount} Musical Cue(s), ${ingested.summary.characters.length} Character(s) (${ingested.summary.scannedPagesCount} scanned-PDF fallback page(s)).`
  );

  if (tenant && productionId && Number.isInteger(productionId) && productionId > 0) {
    console.log(
      `\nPersisting to PostgreSQL tenant="${tenant}" production=#${productionId}...`
    );
    const persisted = await persistIngestedScriptPg({
      tenantSlug: tenant,
      productionId,
      document: ingested.document,
      syncScenes: true,
      populateRoles: true,
      saveFallbackJson: false,
    });
    console.log(
      `Done! Synced ${persisted.scenesSyncedCount} scenes, ${persisted.linesSyncedCount} script lines, and created ${persisted.rolesCreatedCount} new blueprint roles.`
    );
  }
}

main().catch((err) => {
  console.error("Script PDF ingestion failed:", err);
  process.exit(1);
});
