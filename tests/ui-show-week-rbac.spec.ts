import { test, expect, type APIResponse, type Page } from "@playwright/test";

const TENANT_ORIGIN = "http://cytfred.localhost:3001";
const QA_ORIGIN = "http://qa.localhost:3001";

async function loginAsDevAdmin(page: Page) {
  await page.goto(`${TENANT_ORIGIN}/login`, { waitUntil: "networkidle" });
  const emailInput = page.getByPlaceholder(/Email or Username|Email Address/i);
  const passwordInput = page.getByPlaceholder(/Password/i);
  const submitBtn = page.getByRole("button", { name: /Enter Dashboard/i });

  await emailInput.fill("e2e-ui-admin@open-backstage.org");
  await passwordInput.fill("dev-mode-bypass");
  await expect(submitBtn).toBeEnabled({ timeout: 10000 });
  await submitBtn.click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15000 });
}

async function loginAsQaAdmin(page: Page) {
  await page.goto(`${QA_ORIGIN}/login`, { waitUntil: "networkidle" });
  const emailInput = page.getByPlaceholder(/Email or Username|Email Address/i);
  const passwordInput = page.getByPlaceholder(/Password/i);
  const submitBtn = page.getByRole("button", { name: /Enter Dashboard/i });

  await emailInput.fill("admin@qa.test");
  await passwordInput.fill("test1234");
  await expect(submitBtn).toBeEnabled({ timeout: 10000 });
  await submitBtn.click();
  await page.waitForURL((url) => !url.pathname.includes("/login"), { timeout: 15000 });
}

async function expectUnauthenticatedIntercom(response: APIResponse) {
  expect([401, 403]).toContain(response.status());
  const body: unknown = await response.json();
  expect(
    JSON.stringify(body),
    "unauthenticated intercom responses must not include a token"
  ).not.toMatch(/"token"\s*:/);
}

test.describe("Show-Week RBAC, Kiosk Chrome Gate & Mobile Overflow Smoke Tests", () => {
  test("unauthenticated requests are blocked from live-state, intercom tokens, and broadcaster", async ({
    request,
    page,
  }) => {
    // 1. Live-state API must reject unauthenticated callers (never leaking activeRunnerAlerts)
    const liveStateRes = await request.get(
      `${TENANT_ORIGIN}/api/productions/115/live-state?tenant=cytfred`
    );
    expect(liveStateRes.status()).toBe(401);
    const liveStateBody = await liveStateRes.json();
    expect(liveStateBody.activeRunnerAlerts).toBeUndefined();

    // 2. Intercom token API must reject unauthenticated feed-publish & feed-watch
    const publishRes = await request.post(`${TENANT_ORIGIN}/api/intercom/token`, {
      data: { tenantSlug: "cytfred", channel: "feed-publish", feedKey: "stage" },
    });
    await expectUnauthenticatedIntercom(publishRes);

    const watchRes = await request.post(`${TENANT_ORIGIN}/api/intercom/token`, {
      data: { tenantSlug: "cytfred", channel: "feed-watch", feedKey: "lobby" },
    });
    await expectUnauthenticatedIntercom(watchRes);

    // 3. Unauthenticated visitor to /stage-feed/broadcast must be gated (redirect to /login or Sign In Required)
    await page.goto(`${TENANT_ORIGIN}/stage-feed/broadcast`, {
      waitUntil: "domcontentloaded",
    });
    const isOnLogin = page.url().includes("/login");
    if (!isOnLogin) {
      await expect(page.getByText(/Sign In Required|Access Restricted/i)).toBeVisible();
    }
    await expect(page.getByText(/Start Broadcast/i)).toHaveCount(0);
  });

  test("Parent/Guardian role simulation blocks restricted camera feeds on /stage-feed", async ({
    page,
    context,
  }) => {
    test.setTimeout(45000);
    await loginAsDevAdmin(page);

    // Simulate Parent/Guardian via role-simulation cookie
    await context.addCookies([
      {
        name: "sim_global_role",
        value: "Parent%2FGuardian",
        url: TENANT_ORIGIN,
      },
    ]);

    await page.goto(`${TENANT_ORIGIN}/stage-feed`, { waitUntil: "domcontentloaded" });

    // Parent/Guardian must not see Broadcast Camera CTA or Lobby/Exterior tabs
    await expect(page.getByRole("link", { name: /Broadcast Camera/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Lobby/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Exterior/i })).toHaveCount(0);

    // Clear simulation cookie so subsequent checks see real role cleanly
    await context.clearCookies({ name: "sim_global_role" });
  });

  test("Kiosk mode (?kiosk=1) hides sidebar and global header chrome on /stage-feed", async ({
    page,
  }) => {
    test.setTimeout(45000);
    await loginAsQaAdmin(page);

    // 1. Standard mode renders global header
    await page.goto(`${QA_ORIGIN}/stage-feed`, { waitUntil: "domcontentloaded" });
    await expect(page.locator("header").first()).toBeVisible();
    await expect(
      page.getByRole("heading", { name: /Live Feeds & Greenroom Monitor/i })
    ).toBeVisible();

    // 2. Kiosk mode (?kiosk=1) hides sidebar, global header, and monitor page chrome
    await page.goto(`${QA_ORIGIN}/stage-feed?kiosk=1&feed=stage`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: /Live Feeds & Greenroom Monitor/i })
    ).toHaveCount(0);
    // Stage video badge should still be rendered inside the full-bleed kiosk viewport
    await expect(page.getByText(/Stage (LIVE|OFFLINE)/i)).toBeVisible();
  });

  test("iPhone 14 Pro (393x852) renders /stage-feed and Blocking Board with zero horizontal overflow", async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width: 393, height: 852 });

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await loginAsDevAdmin(page);

    // 1. Check /stage-feed at 393px
    await page.goto(`${TENANT_ORIGIN}/stage-feed`, { waitUntil: "domcontentloaded" });
    await page.waitForTimeout(300);
    const stageFeedOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(
      stageFeedOverflow.scrollWidth,
      `/stage-feed overflowed horizontally (${stageFeedOverflow.scrollWidth}px > ${stageFeedOverflow.innerWidth}px)`
    ).toBeLessThanOrEqual(stageFeedOverflow.innerWidth);

    // 2. Discover an active production's Blocking Board route via mobile nav drawer (fallback to 115)
    let blockingHref = "/production/115/blocking";
    await page.getByRole("button", { name: /Toggle navigation/i }).click();
    const blockingLink = page.getByRole("link", { name: /Blocking Board/i }).first();
    if (await blockingLink.isVisible().catch(() => false)) {
      const href = await blockingLink.getAttribute("href");
      if (href && href.includes("/blocking")) {
        blockingHref = href;
      }
    }

    await page.goto(`${TENANT_ORIGIN}${blockingHref}`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForTimeout(400);

    const blockingOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(
      blockingOverflow.scrollWidth,
      `Blocking Board (${blockingHref}) overflowed horizontally (${blockingOverflow.scrollWidth}px > ${blockingOverflow.innerWidth}px)`
    ).toBeLessThanOrEqual(blockingOverflow.innerWidth);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join("; ")}`).toEqual([]);
  });
});
