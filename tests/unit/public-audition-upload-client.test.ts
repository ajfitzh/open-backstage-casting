import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  uploadPublicAuditionFile,
  type PublicAuditionUploadContext,
} from "../../app/lib/public-audition-upload-client.ts";

const context: PublicAuditionUploadContext = {
  tenant: "qa",
  productionId: 42,
  intentToken: "signed-intent-token",
};

describe("uploadPublicAuditionFile", () => {
  it("requests a scoped form and submits all signed fields plus the file", async () => {
    const originalFetch = globalThis.fetch;
    const calls: Array<{
      input: string;
      method: string;
      body: unknown;
    }> = [];

    globalThis.fetch = async (
      input: string | URL | Request,
      init?: RequestInit
    ): Promise<Response> => {
      const inputString =
        typeof input === "string"
          ? input
          : input instanceof URL
          ? input.toString()
          : input.url;

      calls.push({
        input: inputString,
        method: init?.method || "GET",
        body: init?.body,
      });

      if (calls.length === 1) {
        return new Response(
          JSON.stringify({
            method: "POST",
            uploadUrl:
              "https://storage.example.test/",
            fields: {
              key: "tenants/qa/auditions/42/image/file.jpg",
              acl: "private",
              policy: "signed-policy",
              "x-amz-signature": "signature",
              "Content-Type": "image/jpeg",
            },
            publicUrl:
              "/api/media/tenants/qa/auditions/42/image/file.jpg",
            contentType: "image/jpeg",
          }),
          {
            status: 200,
            headers: {
              "Content-Type": "application/json",
            },
          }
        );
      }

      return new Response(null, { status: 204 });
    };

    try {
      const blob = new Blob(["image-bytes"], {
        type: "image/jpeg",
      });

      const result = await uploadPublicAuditionFile(
        blob,
        "headshot.jpg",
        "image/jpeg",
        context
      );

      assert.equal(
        result,
        "/api/media/tenants/qa/auditions/42/image/file.jpg"
      );

      assert.equal(calls.length, 2);
      assert.equal(
        calls[0].input,
        "/api/auditions/upload"
      );
      assert.equal(calls[0].method, "POST");

      const presignBody = JSON.parse(
        String(calls[0].body)
      );

      assert.deepEqual(presignBody, {
        intentToken: "signed-intent-token",
        tenant: "qa",
        productionId: 42,
        filename: "headshot.jpg",
        fileType: "image/jpeg",
        sizeBytes: blob.size,
      });

      assert.equal(
        calls[1].input,
        "https://storage.example.test/"
      );
      assert.equal(calls[1].method, "POST");
      assert.ok(calls[1].body instanceof FormData);

      const form = calls[1].body as FormData;

      assert.equal(
        form.get("key"),
        "tenants/qa/auditions/42/image/file.jpg"
      );
      assert.equal(form.get("acl"), "private");
      assert.equal(
        form.get("Content-Type"),
        "image/jpeg"
      );

      const uploaded = form.get("file");
      assert.ok(uploaded instanceof Blob);
      assert.equal(uploaded.size, blob.size);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("does not contact storage when presigning is rejected", async () => {
    const originalFetch = globalThis.fetch;
    let calls = 0;

    globalThis.fetch = async (): Promise<Response> => {
      calls += 1;

      return new Response(
        JSON.stringify({
          error: "Invalid or expired intent.",
        }),
        {
          status: 403,
          headers: {
            "Content-Type": "application/json",
          },
        }
      );
    };

    try {
      await assert.rejects(
        () =>
          uploadPublicAuditionFile(
            new Blob(["x"], {
              type: "image/jpeg",
            }),
            "headshot.jpg",
            "image/jpeg",
            context
          ),
        /Invalid or expired intent/
      );

      assert.equal(calls, 1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
