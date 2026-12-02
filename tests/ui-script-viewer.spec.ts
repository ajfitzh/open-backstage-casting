import { test, expect, type Page } from "@playwright/test";

const TENANT_ORIGIN = "http://cytfred.localhost:3001";
const QA_ORIGIN = "http://qa.localhost:3001";

async function loginAsQaAdmin(page: Page) {
  await page.goto(`${QA_ORIGIN}/login`, { waitUntil: "networkidle" });
  const emailInput = page.getByPlaceholder(/Email or Username|Email Address/i);
  const passwordInput = page.getByPlaceholder(/Password/i);
  const submitBtn = page.getByRole("button", { name: /Enter Dashboard/i });

  // Seeded people row in the hidden qa tenant (scripts/seed-qa-tenant.ts).
  // A cytfred dev-bypass session has no profile, so tenant-scoped auth treats it as a guest.
  await emailInput.fill("admin@qa.test");
  await passwordInput.fill("test1234");
  await expect(submitBtn).toBeEnabled({ timeout: 10000 });
  await submitBtn.click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15000 });
}

test.describe("Script Viewer, My Lines Rehearsal Mode & Cast Attribution RBAC", () => {
  test("unauthenticated visitors cannot see the Script link or access /shows/[slug]/script", async ({
    page,
    request,
  }) => {
    // 1. Public archive page must never expose a Script link
    await page.goto(`${TENANT_ORIGIN}/archive`, { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("show-hub-script-link")).toHaveCount(0);

    // 2. Visiting /shows/charlie-brown-christmas/script unauthenticated must redirect to /login
    await page.goto(`${TENANT_ORIGIN}/shows/charlie-brown-christmas/script`, {
      waitUntil: "domcontentloaded",
    });
    expect(page.url()).toContain("/login");
    await expect(page.getByText(/A Charlie Brown Christmas/i)).toHaveCount(0);

    // 3. Unauthenticated request to the MusicXML API route must be rejected (401/403)
    const musicRes = await request.get(
      `${TENANT_ORIGIN}/api/shows/charlie-brown-christmas/music/christmas-time-sample`
    );
    expect([401, 403]).toContain(musicRes.status());
  });

  test("authenticated staff can view Show Hub links, open script, switch to My Lines, and inspect cast attribution popover", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await loginAsQaAdmin(page);

    // 1. Verify Show Hub info card renders Cast • Team (and Script or Script (Pending))
    await page.goto(`${QA_ORIGIN}/`, { waitUntil: "domcontentloaded" });
    const infoLinks = page.getByTestId("show-hub-info-links");
    await expect(infoLinks).toBeVisible();
    await expect(infoLinks.getByRole("link", { name: /Team/i })).toBeVisible();
    const hasScriptLink = await page.getByTestId("show-hub-script-link").count();
    const hasPendingPill = await page.getByTestId("show-hub-script-pending").count();
    expect(hasScriptLink + hasPendingPill).toBeGreaterThan(0);

    // 2. Open the Charlie Brown Christmas template script route
    await page.goto(`${QA_ORIGIN}/shows/charlie-brown-christmas/script`, {
      waitUntil: "networkidle",
    });
    await expect(
      page.getByRole("heading", { name: /A Charlie Brown Christmas/i })
    ).toBeVisible();

    // 3. Click a dialogue line in Full Script mode to open the Cast Attribution popover
    const firstDialogueLine = page.getByTestId("script-line-sc1-el003");
    await expect(firstDialogueLine).toBeVisible();
    await firstDialogueLine.click();
    const popover = page.getByTestId("cast-attribution-popover");
    await expect(popover).toBeVisible();
    await expect(popover).toContainText(/CHARLIE BROWN/i);
    await expect(popover).toContainText(/Cast Attribution|Unassigned \/ Open Role/i);

    // Close popover via Escape
    await page.keyboard.press("Escape");
    await expect(popover).toHaveCount(0);

    // 4. Switch to "My Lines" rehearsal mode and verify Cue Line + Tap-to-Reveal memorization toggle
    await page.getByRole("tab", { name: /My Lines/i }).click();
    await expect(page.getByText(/Rehearsal Mode/i)).toBeVisible();
    await expect(page.getByText(/Cue Line/i).first()).toBeVisible();

    // Toggle Hide My Lines (Memorize) and verify Tap to Reveal appears
    await page.getByRole("button", { name: /Hide My Lines/i }).click();
    const revealBtn = page.getByRole("button", { name: /Tap to Reveal/i }).first();
    await expect(revealBtn).toBeVisible();
    await revealBtn.click();
    await expect(page.getByText(/\[TEMPLATE\]/).first()).toBeVisible();

    // 5. Switch back to Full Script and test the MusicXML Rehearsal Player (Verovio SVG + BPM + Key shift)
    await page.getByRole("tab", { name: /Full Script/i }).click();
    const musicCard = page.getByTestId("music-cue-player-christmas-time-sample");
    await expect(musicCard).toBeVisible();
    await musicCard.getByRole("button", { name: /Rehearse Music/i }).click();

    // Wait for Verovio WASM to render the SVG sheet music inside the viewport
    const scoreViewport = musicCard.getByTestId("music-score-viewport");
    await expect(scoreViewport.locator("svg").first()).toBeVisible({ timeout: 20000 });

    // Adjust BPM slider and verify live readout updates
    const bpmSlider = musicCard.getByLabel(/Tempo BPM/i);
    await bpmSlider.fill("140");
    await expect(musicCard.getByTestId("music-bpm-readout")).toHaveText("140 BPM");

    // Transpose key up (+1) and verify readout + SVG remains rendered
    await musicCard.getByRole("button", { name: /Transpose up/i }).click();
    await expect(musicCard.getByTestId("music-transpose-readout")).toHaveText("+1");
    await expect(scoreViewport.locator("svg").first()).toBeVisible();

    // Reset returns BPM to 120 and Key to 0
    await musicCard.getByRole("button", { name: /Reset/i }).click();
    await expect(musicCard.getByTestId("music-bpm-readout")).toHaveText("120 BPM");
    await expect(musicCard.getByTestId("music-transpose-readout")).toHaveText("0");
  });
});
