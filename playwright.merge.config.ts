import { defineConfig } from "@playwright/test";

const htmlDirectory =
  process.env.PLAYWRIGHT_MERGED_HTML_DIR?.trim() ||
  "playwright-report";
const jsonFile =
  process.env.PLAYWRIGHT_MERGED_JSON_FILE?.trim() ||
  "playwright-merged-results.json";

export default defineConfig({
  testDir: "./tests",
  reporter: [
    [
      "html",
      {
        outputFolder: htmlDirectory,
        open: "never",
      },
    ],
    [
      "json",
      {
        outputFile: jsonFile,
      },
    ],
  ],
});
