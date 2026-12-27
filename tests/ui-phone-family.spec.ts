import { expect, test } from "@playwright/test";
import { loginAsQaParent, QA_ORIGIN } from "./helpers/qa-tenant.ts";
import {
  assertInViewport,
  assertNoHorizontalOverflow,
  assertTouchTarget,
  PHONE_TARGET_HARD_FLOOR_PX,
} from "./helpers/phone.ts";

test.describe("Phone journey: Family Hub (iPhone 13 390×844)", () => {
  test("parent can use Family Hub and family profile settings on a phone viewport", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await loginAsQaParent(page);

    // Family Hub (/)
    await page.goto(`${QA_ORIGIN}/`, { waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load").catch(() => undefined);
    await page
      .locator("main .animate-pulse")
      .first()
      .waitFor({ state: "detached", timeout: 15_000 })
      .catch(() => undefined);
    await expect(
      page.getByRole("heading", { name: /Family Hub/i })
    ).toBeVisible({ timeout: 15_000 });
    await assertNoHorizontalOverflow(page);

    await expect(
      page.getByText(/Sam Tester|Maya Tester/i).first()
    ).toBeVisible();

    const hubThemeToggle = page
      .getByRole("radio", { name: /Light/i })
      .first();
    await assertTouchTarget(
      hubThemeToggle,
      PHONE_TARGET_HARD_FLOOR_PX,
      "Family Hub theme toggle"
    );

    const conflictBtn = page
      .getByRole("button", { name: /Report Rehearsal Conflict/i })
      .first();
    if ((await conflictBtn.count()) > 0) {
      await conflictBtn.scrollIntoViewIfNeeded();
      await assertTouchTarget(
        conflictBtn,
        PHONE_TARGET_HARD_FLOOR_PX,
        "Report Rehearsal Conflict button"
      );
      await assertInViewport(
        page,
        conflictBtn,
        "Report Rehearsal Conflict button"
      );
    }

    // Master Family Profile (/settings/family)
    await page.goto(`${QA_ORIGIN}/settings/family`, {
      waitUntil: "domcontentloaded",
    });
    await page.waitForLoadState("load").catch(() => undefined);
    await expect(
      page.getByRole("heading", { name: /Master Family Profile/i })
    ).toBeVisible({ timeout: 15_000 });
    await assertNoHorizontalOverflow(page);

    const profileThemeToggle = page
      .getByRole("radio", { name: /Light/i })
      .first();
    await assertTouchTarget(
      profileThemeToggle,
      PHONE_TARGET_HARD_FLOOR_PX,
      "Family Profile theme toggle"
    );

    const saveBtn = page
      .getByRole("button", { name: /Save Profile/i })
      .first();
    await saveBtn.scrollIntoViewIfNeeded();
    await assertTouchTarget(
      saveBtn,
      PHONE_TARGET_HARD_FLOOR_PX,
      "Save Profile button"
    );
    await assertInViewport(page, saveBtn, "Save Profile button");
  });
});
