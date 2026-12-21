import { test, expect } from "@playwright/test";

const MAX_PAGES = 100; // safety cap so CI stays fast
const SKIP_PATTERNS = [
  /\/api\//,
  /\/signout|\/logout/i,
  /\/delete|\/remove/i,
  /^mailto:|^tel:|^#/,
];

test("no broken internal links (404s) in qa workspace", async ({ page }) => {
  const startUrl = process.env.CRAWL_START_URL ?? "/qa";
  const visited = new Set<string>();
  const queued = new Set<string>([startUrl]);
  const queue: { url: string; from: string }[] = [
    { url: startUrl, from: "(start)" },
  ];
  const broken: { from: string; url: string; reason: string }[] = [];

  await page.goto(startUrl, { waitUntil: "networkidle" });
  const origin = new URL(page.url()).origin;

  while (queue.length > 0 && visited.size < MAX_PAGES) {
    const { url: current, from } = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);

    const response = await page.goto(current, { waitUntil: "domcontentloaded" });
    const status = response?.status() ?? 0;

    // Catch HTTP 4xx/5xx AND Next.js soft 404 pages
    const bodyText = await page.locator("body").innerText().catch(() => "");
    if (status >= 400 || /404|off script/i.test(bodyText)) {
      broken.push({
        from,
        url: page.url(),
        reason: status >= 400 ? `HTTP ${status}` : "Rendered 404 page",
      });
      continue;
    }

    // Grab all same-origin links on the page
    const hrefs = await page
      .locator("a[href]")
      .evaluateAll((els) => els.map((el) => el.getAttribute("href") || ""));

    for (const raw of hrefs) {
      if (!raw || SKIP_PATTERNS.some((re) => re.test(raw))) continue;
      let resolved: URL;
      try {
        resolved = new URL(raw, page.url());
      } catch {
        continue;
      }
      if (resolved.origin !== origin) continue;

      // Strip hash so /qa/hub#top and /qa/hub aren't crawled twice
      resolved.hash = "";
      const nextPath = resolved.pathname + resolved.search;
      if (!visited.has(nextPath) && !queued.has(nextPath)) {
        queued.add(nextPath);
        queue.push({ url: nextPath, from: current });
      }
    }
  }

  expect(
    broken,
    `Broken links found:\n${JSON.stringify(broken, null, 2)}`
  ).toEqual([]);
});
