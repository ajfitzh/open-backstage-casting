import { expect, test } from "@playwright/test";
import { getAuditionProduction } from "../app/lib/baserow.ts";
import { createAuditionUploadIntent } from "../app/lib/upload-policy.ts";

import { QA_ORIGIN } from "./helpers/playwright-origin.ts";

test.describe("public audition upload authorization", () => {
  test("rejects missing or invalid upload intents", async ({
    request,
  }) => {
    const active =
      await getAuditionProduction("qa");

    expect(active).toBeTruthy();

    const productionId = Number(active!.id);

    const missing = await request.post(
      `${QA_ORIGIN}/api/auditions/upload`,
      {
        data: {
          tenant: "qa",
          productionId,
          filename: "headshot.jpg",
          fileType: "image/jpeg",
          sizeBytes: 1024,
        },
      }
    );

    expect(missing.status()).toBe(403);

    const invalid = await request.post(
      `${QA_ORIGIN}/api/auditions/upload`,
      {
        data: {
          intentToken: "invalid.token",
          tenant: "qa",
          productionId,
          filename: "headshot.jpg",
          fileType: "image/jpeg",
          sizeBytes: 1024,
        },
      }
    );

    expect(invalid.status()).toBe(403);
  });

  test("rejects host mismatch and oversized declarations", async ({
    request,
  }) => {
    const active =
      await getAuditionProduction("qa");

    expect(active).toBeTruthy();

    const productionId = Number(active!.id);

    const token = createAuditionUploadIntent({
      tenant: "qa",
      productionId,
    });

    const mismatch = await request.post(
      `${QA_ORIGIN}/api/auditions/upload`,
      {
        data: {
          intentToken: token,
          tenant: "other",
          productionId,
          filename: "headshot.jpg",
          fileType: "image/jpeg",
          sizeBytes: 1024,
        },
      }
    );

    expect(mismatch.status()).toBe(403);

    const oversized = await request.post(
      `${QA_ORIGIN}/api/auditions/upload`,
      {
        data: {
          intentToken: token,
          tenant: "qa",
          productionId,
          filename: "headshot.jpg",
          fileType: "image/jpeg",
          sizeBytes: 20 * 1024 * 1024 + 1,
        },
      }
    );

    expect(oversized.status()).toBe(400);
  });

  test("returns a scoped presigned POST without contacting storage", async ({
    request,
  }) => {
    const active =
      await getAuditionProduction("qa");

    expect(active).toBeTruthy();

    const productionId = Number(active!.id);

    const token = createAuditionUploadIntent({
      tenant: "qa",
      productionId,
    });

    const response = await request.post(
      `${QA_ORIGIN}/api/auditions/upload`,
      {
        data: {
          intentToken: token,
          tenant: "qa",
          productionId,
          filename: "../../Headshot (Final).jpg",
          fileType: "image/jpeg",
          sizeBytes: 4096,
        },
      }
    );

    expect(response.status()).toBe(200);

    const body = await response.json();

    expect(body.method).toBe("POST");
    expect(typeof body.uploadUrl).toBe("string");
    expect(typeof body.fields).toBe("object");
    expect(body.fields.acl).toBe("private");
    expect(body.acl).toBe("private");
    expect(body.fields["Content-Type"]).toBe(
      "image/jpeg"
    );

    expect(body.objectKey).toMatch(
      new RegExp(
        `^tenants/qa/auditions/${productionId}/image/` +
          "[a-f0-9]{32}-Headshot-Final.jpg$"
      )
    );

    expect(body.objectKey).not.toContain("..");
    expect(body.publicUrl).toBe(
      `/api/media/${body.objectKey}`
    );
    expect(body.sizeBytes).toBe(4096);
  });
});
