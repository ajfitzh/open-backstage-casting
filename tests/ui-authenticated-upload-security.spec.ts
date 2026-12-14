import {
  expect,
  test,
  type Page,
} from "@playwright/test";

import { QA_ORIGIN } from "./helpers/playwright-origin.ts";

async function loginAsQaAdmin(
  page: Page
): Promise<void> {
  await page.goto(`${QA_ORIGIN}/login`, {
    waitUntil: "networkidle",
  });

  const email = page.getByPlaceholder(
    /Email or Username|Email Address/i
  );
  const password =
    page.getByPlaceholder(/Password/i);

  await expect(email).toBeEditable();
  await expect(password).toBeEditable();

  await email.pressSequentially(
    "admin@qa.test",
    { delay: 5 }
  );

  await password.pressSequentially(
    "test1234",
    { delay: 5 }
  );

  const submit = page.getByRole("button", {
    name: /Enter Dashboard/i,
  });

  await expect(submit).toBeEnabled();
  await submit.click();

  await page.waitForURL(
    (url) => !url.pathname.includes("/login"),
    { timeout: 20_000 }
  );
}

test.describe(
  "authenticated general upload authorization",
  () => {
    test("rejects cross-tenant requests and accepts tenant-scoped signing", async ({
      page,
    }) => {
      await loginAsQaAdmin(page);

      const mismatch = await page.request.post(
        `${QA_ORIGIN}/api/upload`,
        {
          data: {
            tenant: "other",
            filename: "photo.jpg",
            fileType: "image/jpeg",
          },
        }
      );

      expect(mismatch.status()).toBe(403);

      const invalidType = await page.request.post(
        `${QA_ORIGIN}/api/upload`,
        {
          data: {
            tenant: "qa",
            filename: "payload.html",
            fileType: "text/html",
          },
        }
      );

      expect(invalidType.status()).toBe(400);

      const valid = await page.request.post(
        `${QA_ORIGIN}/api/upload`,
        {
          data: {
            tenant: "qa",
            folder: "gallery",
            filename: "../../Production Photo.jpg",
            fileType: "image/jpeg",
            sizeBytes: 1024,
          },
        }
      );

      expect(valid.status()).toBe(200);

      const body = await valid.json();

      expect(body.method).toBe("PUT");
      expect(typeof body.uploadUrl).toBe(
        "string"
      );
      expect(body.contentType).toBe(
        "image/jpeg"
      );

      expect(body.acl).toBe("private");
      expect(body.headers?.["x-amz-acl"]).toBe("private");

      expect(body.objectKey).toMatch(
        /^tenants\/qa\/gallery\/[0-9]+-[a-f0-9]{16}-Production-Photo\.jpg$/
      );

      expect(body.objectKey).not.toContain(
        ".."
      );

      expect(body.publicUrl).toBe(
        `/api/media/${body.objectKey}`
      );
    });
  }
);
