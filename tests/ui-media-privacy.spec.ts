import { expect, test, type Page } from "@playwright/test";

import { QA_ORIGIN } from "./helpers/playwright-origin.ts";

async function loginAsQaAdmin(page: Page): Promise<void> {
  await page.goto(`${QA_ORIGIN}/login`, {
    waitUntil: "networkidle",
  });

  const email = page.getByPlaceholder(
    /Email or Username|Email Address/i
  );
  const password = page.getByPlaceholder(/Password/i);

  await expect(email).toBeEditable();
  await expect(password).toBeEditable();

  await email.pressSequentially("admin@qa.test", {
    delay: 5,
  });
  await password.pressSequentially("test1234", {
    delay: 5,
  });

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

test.describe("private media delivery and upload ACL privacy", () => {
  test("rejects denied prefixes, cross-tenant keys, and unauthenticated personal media", async ({
    request,
  }) => {
    const deniedPaths = [
      "/api/media/backups/postgres/latest.sql.gpg",
      "/api/media/scripts/seed.ts",
      "/api/media/tracks/click.mp3",
      "/api/media/tenants/qa/mailbox-private/123-att.pdf",
      "/api/media/tenants/other/headshots/secret.jpg",
    ];

    for (const pathname of deniedPaths) {
      const res = await request.get(`${QA_ORIGIN}${pathname}`, {
        maxRedirects: 0,
      });
      expect(res.status()).toBe(404);
      expect(res.headers()["cache-control"]).toBe(
        "no-store, private"
      );
      const bodyText = await res.text();
      expect(bodyText).not.toMatch(
        /digitaloceanspaces|X-Amz-/i
      );
    }

    const privatePaths = [
      "/api/media/tenants/qa/auditions/1/video/private-audition.mp4",
      "/api/media/tenants/qa/headshots/nonexistent-private-headshot.jpg",
      "/api/media/tenants/qa/gallery/nonexistent-stage-photo.jpg",
      "/api/media/tenants/qa/uploads/nonexistent-costume-photo.jpg",
      "/api/media/tenants/qa/present-slides/nonexistent-slide.png",
    ];

    for (const pathname of privatePaths) {
      const res = await request.get(`${QA_ORIGIN}${pathname}`, {
        maxRedirects: 0,
      });
      expect(res.status()).toBe(401);
      expect(res.headers()["cache-control"]).toBe(
        "no-store, private"
      );
      const bodyText = await res.text();
      expect(bodyText).not.toMatch(
        /digitaloceanspaces|X-Amz-/i
      );
    }
  });

  test("presigns headshots, auditions, gallery, and uploads as private /api/media URLs while keeping posters public-read", async ({
    page,
  }) => {
    await loginAsQaAdmin(page);

    const headshotRes = await page.request.post(
      `${QA_ORIGIN}/api/upload`,
      {
        data: {
          tenant: "qa",
          folder: "headshots",
          filename: "Performer Headshot.jpg",
          fileType: "image/jpeg",
          sizeBytes: 2048,
        },
      }
    );

    expect(headshotRes.status()).toBe(200);
    const headshotBody = await headshotRes.json();
    expect(headshotBody.acl).toBe("private");
    expect(headshotBody.headers?.["x-amz-acl"]).toBe(
      "private"
    );
    expect(headshotBody.objectKey).toMatch(
      /^tenants\/qa\/headshots\//
    );
    expect(headshotBody.publicUrl).toBe(
      `/api/media/${headshotBody.objectKey}`
    );

    const auditionRes = await page.request.post(
      `${QA_ORIGIN}/api/upload`,
      {
        data: {
          tenant: "qa",
          folder: "auditions",
          filename: "Slate Clip.mp4",
          fileType: "video/mp4",
          sizeBytes: 4096,
        },
      }
    );

    expect(auditionRes.status()).toBe(200);
    const auditionBody = await auditionRes.json();
    expect(auditionBody.acl).toBe("private");
    expect(auditionBody.headers?.["x-amz-acl"]).toBe(
      "private"
    );
    expect(auditionBody.publicUrl).toBe(
      `/api/media/${auditionBody.objectKey}`
    );

    const galleryRes = await page.request.post(
      `${QA_ORIGIN}/api/upload`,
      {
        data: {
          tenant: "qa",
          folder: "gallery",
          filename: "Stage Photo.jpg",
          fileType: "image/jpeg",
          sizeBytes: 2048,
        },
      }
    );

    expect(galleryRes.status()).toBe(200);
    const galleryBody = await galleryRes.json();
    expect(galleryBody.acl).toBe("private");
    expect(galleryBody.headers?.["x-amz-acl"]).toBe(
      "private"
    );
    expect(galleryBody.publicUrl).toBe(
      `/api/media/${galleryBody.objectKey}`
    );

    const uploadsRes = await page.request.post(
      `${QA_ORIGIN}/api/upload`,
      {
        data: {
          tenant: "qa",
          folder: "uploads",
          filename: "Costume Ref.jpg",
          fileType: "image/jpeg",
          sizeBytes: 2048,
        },
      }
    );

    expect(uploadsRes.status()).toBe(200);
    const uploadsBody = await uploadsRes.json();
    expect(uploadsBody.acl).toBe("private");
    expect(uploadsBody.headers?.["x-amz-acl"]).toBe(
      "private"
    );
    expect(uploadsBody.publicUrl).toBe(
      `/api/media/${uploadsBody.objectKey}`
    );

    const posterRes = await page.request.post(
      `${QA_ORIGIN}/api/upload`,
      {
        data: {
          tenant: "qa",
          folder: "posters",
          filename: "Show Poster.png",
          fileType: "image/png",
          sizeBytes: 2048,
        },
      }
    );

    expect(posterRes.status()).toBe(200);
    const posterBody = await posterRes.json();
    expect(posterBody.acl).toBe("public-read");
    expect(posterBody.headers?.["x-amz-acl"]).toBe(
      "public-read"
    );
    expect(posterBody.publicUrl).not.toMatch(
      /^\/api\/media\//
    );
  });
});
