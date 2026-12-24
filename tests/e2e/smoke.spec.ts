import { test, expect, type Page } from "@playwright/test";

const QA_PASSWORD = process.env.QA_TEST_PASSWORD || "test1234";

// WebKit surfaces cancelled in-flight fetches as pageerror messages when a
// navigation aborts them: Next.js <Link> prefetch (?_rsc=), live-state polling,
// and Worship Presenter intercom status/feeds polls. Those cancellations are
// expected during smoke navigations; real errors still fail.
function isBenignWebKitCancelledFetch(message: string): boolean {
  return (
    /due to access control checks/i.test(message) &&
    (message.includes("_rsc=") ||
      message.includes("live-state") ||
      message.includes("/api/intercom/status") ||
      message.includes("/api/intercom/feeds"))
  );
}

function collectPageErrors(page: Page): string[] {
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => {
    if (!isBenignWebKitCancelledFetch(err.message)) {
      pageErrors.push(err.message);
    }
  });
  return pageErrors;
}

async function loginWithCredentials(page: Page, email: string, password: string) {
  // Match loginAsQaUser: wait for hydration, type into controlled inputs, then
  // wait until React has the values so Enter Dashboard is enabled.
  await page.goto("/login", { waitUntil: "networkidle" });

  const emailInput = page.getByPlaceholder(/Email or Username|Email Address/i);
  const passwordInput = page.getByPlaceholder(/Password/i);
  const submit = page.getByRole("button", { name: /Enter Dashboard/i });

  await expect(emailInput).toBeVisible();
  await expect(emailInput).toBeEditable();
  await expect(passwordInput).toBeVisible();
  await expect(passwordInput).toBeEditable();

  await emailInput.click();
  await emailInput.pressSequentially(email, { delay: 10 });
  await passwordInput.click();
  await passwordInput.pressSequentially(password, { delay: 10 });

  await expect(emailInput).toHaveValue(email);
  await expect(passwordInput).toHaveValue(password);
  await expect(submit).toBeEnabled({ timeout: 15_000 });
  await submit.click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), {
    timeout: 20_000,
  });
}

test.describe("Staged E2E Smoke Suite (Milestone Ops-1)", () => {
  test.describe.configure({ mode: "serial" });

  test("GET /api/health returns HTTP 200 and { ok: true }", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.backend).toBe("postgres");
  });

  test("Public /tickets loads cleanly with zero uncaught pageerror exceptions", async ({
    page,
  }) => {
    const pageErrors = collectPageErrors(page);

    const resp = await page.goto("/tickets", { waitUntil: "networkidle" });
    expect(resp?.status() ?? 0).toBeLessThan(400);
    await expect(page.locator("body")).not.toBeEmpty();
    expect(pageErrors).toEqual([]);
  });

  test("Parent login, Family Hub, Audition form & staff-only route guards", async ({
    page,
  }) => {
    const pageErrors = collectPageErrors(page);

    await loginWithCredentials(page, "parent@qa.test", QA_PASSWORD);

    // 1. Family Hub (root "/") & Master Family Profile ("/settings/family")
    const hubResp = await page.goto("/", { waitUntil: "networkidle" });
    expect(hubResp?.status() ?? 0).toBeLessThan(400);
    await expect(page.locator("body")).not.toBeEmpty();

    const familyResp = await page.goto("/settings/family", { waitUntil: "networkidle" });
    expect(familyResp?.status() ?? 0).toBeLessThan(400);

    // 2. Audition registration flow
    const auditionResp = await page.goto("/audition-form", { waitUntil: "networkidle" });
    expect(auditionResp?.status() ?? 0).toBeLessThan(400);
    await expect(page.locator("body")).not.toBeEmpty();

    // 3. Staff-only Worship Presenter routes must be blocked or redirected for Parent/Guardian
    for (const staffPath of ["/present/plan", "/present/operator"]) {
      await page
        .goto(staffPath, { waitUntil: "domcontentloaded" })
        .catch((err: Error) => {
          if (!/ERR_ABORTED/i.test(err.message)) throw err;
        });
      await page.waitForLoadState("networkidle");
      await expect(
        page.getByRole("heading", { name: /Worship Song Library/i })
      ).toHaveCount(0);
      await expect(
        page.getByText(/Live Booth Operator Console/i)
      ).toHaveCount(0);
    }

    expect(pageErrors).toEqual([]);
  });

  test("Admin login & Worship Presenter multi-tab BroadcastChannel sync", async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const operatorPage = await context.newPage();
    const pageErrors = collectPageErrors(operatorPage);

    await loginWithCredentials(operatorPage, "admin@qa.test", QA_PASSWORD);

    // 1. Ensure a smoke-test song & service exist on /present/plan
    await operatorPage.goto("/present/plan", { waitUntil: "networkidle" });
    await expect(
      operatorPage.getByRole("heading", {
        name: /Worship Song Library & Order of Service/i,
      })
    ).toBeVisible({ timeout: 15_000 });

    const headerSummary = await operatorPage.locator("header p").first().innerText();
    const hasService = !/\b0 service plans\b/i.test(headerSummary);

    if (!hasService) {
      // Create a minimal 2-block song
      await operatorPage.getByRole("button", { name: /New Song/i }).click();
      await operatorPage
        .getByPlaceholder(/e\.g\. Great Are You Lord/i)
        .fill("Smoke Test Amazing Grace");
      const firstTextarea = operatorPage
        .getByPlaceholder(/Enter congregation lyrics/i)
        .first();
      await firstTextarea.fill("Amazing grace how sweet the sound");

      await operatorPage.getByRole("button", { name: "+ Chorus" }).click();
      const secondTextarea = operatorPage
        .getByPlaceholder(/Enter congregation lyrics/i)
        .nth(1);
      await secondTextarea.fill("My chains are gone I've been set free");

      await operatorPage.getByRole("button", { name: /Save Song/i }).click();
      await expect(
        operatorPage.getByText(/Saved "Smoke Test Amazing Grace"/i)
      ).toBeVisible({ timeout: 15_000 });

      // Switch to Order of Service tab, add the song, and save
      await operatorPage
        .getByRole("button", { name: /Order of Service/i })
        .click();
      await operatorPage
        .getByRole("button", { name: /Smoke Test Amazing Grace/i })
        .first()
        .click();
      await operatorPage.getByRole("button", { name: /Save Service/i }).click();
      await expect(operatorPage.getByText(/Saved "/i)).toBeVisible({
        timeout: 15_000,
      });
    }

    // 2. Open Operator Console & Main Projector (/present/live) in the SAME BrowserContext
    await operatorPage.goto("/present/operator", { waitUntil: "networkidle" });
    await expect(
      operatorPage.getByText(/Live Booth Operator Console/i)
    ).toBeVisible({ timeout: 15_000 });

    const serviceSelect = operatorPage.locator("header select").first();
    const selectedServiceId = await serviceSelect.inputValue();
    expect(selectedServiceId).not.toBe("default");

    const livePage = await context.newPage();
    livePage.on("pageerror", (err) => {
      if (!isBenignWebKitCancelledFetch(err.message)) {
        pageErrors.push(err.message);
      }
    });
    await livePage.goto(
      `/present/live?serviceId=${encodeURIComponent(selectedServiceId)}`,
      { waitUntil: "domcontentloaded" }
    );

    // 3. Click "Load Service for Booth" to cache in IndexedDB & broadcast PACK_SYNC + STATE_SYNC
    await operatorPage
      .getByRole("button", {
        name: /Load Service for Booth|Cached for Offline Booth/i,
      })
      .click();

    // Verify slide 1 renders on /present/live
    const slideCards = operatorPage.locator("section button.rounded-xl");
    const slideCount = await slideCards.count();
    expect(slideCount).toBeGreaterThanOrEqual(2);

    const secondSlideFirstLine = (
      await slideCards.nth(1).locator("p").first().innerText()
    ).trim();
    expect(secondSlideFirstLine.length).toBeGreaterThan(0);

    // 4. Advance to next slide and assert /present/live syncs via BroadcastChannel within <1000ms
    await operatorPage.getByRole("button", { name: /^Next$/i }).click();
    await expect(livePage.getByText(secondSlideFirstLine)).toBeVisible({
      timeout: 1000,
    });

    // 5. Panic Controls: Clear Text -> Logo Screen -> Black Screen -> Back to Live
    const clearBtn = operatorPage.getByRole("button", { name: /Clear \[C\]/i });
    const logoBtn = operatorPage.getByRole("button", { name: /Logo \[L\]/i });
    const blackBtn = operatorPage.getByRole("button", { name: /Black \[B\]/i });

    await clearBtn.click();
    await expect(livePage.getByText(secondSlideFirstLine)).toBeHidden({
      timeout: 1000,
    });

    await logoBtn.click();
    await expect(livePage.getByRole("heading")).toBeVisible({ timeout: 1000 });

    await blackBtn.click();
    await expect(livePage.getByRole("heading")).toBeHidden({ timeout: 1000 });

    // Clear all panic flags back to live
    await blackBtn.click();
    await logoBtn.click();
    await clearBtn.click();
    await expect(livePage.getByText(secondSlideFirstLine)).toBeVisible({
      timeout: 1000,
    });

    // 6. Nursery / Parent Alert Ticker sync & dismiss
    await operatorPage.getByPlaceholder(/Code \(#14\)/i).fill("14");
    await operatorPage.getByRole("button", { name: /Send Alert/i }).click();
    await expect(
      livePage.getByText("Parent #14 — please check the nursery")
    ).toBeVisible({ timeout: 1000 });

    await operatorPage.getByRole("button", { name: /Dismiss/i }).click();
    await expect(
      livePage.getByText("Parent #14 — please check the nursery")
    ).toBeHidden({ timeout: 1000 });

    expect(pageErrors).toEqual([]);
    await context.close();
  });
});
