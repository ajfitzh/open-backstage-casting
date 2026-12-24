import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { S3Client } from "@aws-sdk/client-s3";
import {
  clearPrivateSpacesCache,
  readPrivateSpacesBinary,
  readPrivateSpacesText,
} from "../../app/lib/spaces-private.ts";

const originalSend = S3Client.prototype.send;
const originalEnv = {
  DO_SPACES_BUCKET: process.env.DO_SPACES_BUCKET,
  DO_SPACES_KEY: process.env.DO_SPACES_KEY,
  DO_SPACES_SECRET: process.env.DO_SPACES_SECRET,
  DO_SPACES_ENDPOINT: process.env.DO_SPACES_ENDPOINT,
  DO_SPACES_REGION: process.env.DO_SPACES_REGION,
};

function configureSpaces() {
  process.env.DO_SPACES_BUCKET = "private-test-bucket";
  process.env.DO_SPACES_KEY = "test-spaces-key";
  process.env.DO_SPACES_SECRET = "test-spaces-secret";
  process.env.DO_SPACES_ENDPOINT = "https://nyc3.digitaloceanspaces.com";
}

describe("private Spaces readers", () => {
  afterEach(() => {
    S3Client.prototype.send = originalSend;
    clearPrivateSpacesCache();
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("returns null when Spaces credentials are not configured", async () => {
    delete process.env.DO_SPACES_BUCKET;
    delete process.env.DO_SPACES_KEY;
    delete process.env.DO_SPACES_SECRET;
    assert.equal(await readPrivateSpacesText("notes.txt"), null);
    assert.equal(await readPrivateSpacesBinary("poster.png"), null);
  });

  it("reads text objects, strips leading slashes, and serves the TTL cache", async () => {
    configureSpaces();
    let sends = 0;
    S3Client.prototype.send = (async () => {
      sends += 1;
      return {
        Body: { transformToString: async () => "cached-body" },
      };
    }) as typeof S3Client.prototype.send;

    assert.equal(await readPrivateSpacesText("/docs/readme.txt"), "cached-body");
    assert.equal(await readPrivateSpacesText("docs/readme.txt"), "cached-body");
    assert.equal(sends, 1);

    clearPrivateSpacesCache();
    S3Client.prototype.send = (async () => ({ Body: null })) as typeof S3Client.prototype.send;
    assert.equal(await readPrivateSpacesText("empty.txt"), null);
  });

  it("caches missing text objects and warns on unexpected read errors", async () => {
    configureSpaces();
    const warnings: unknown[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => {
      warnings.push(args);
    };
    try {
      S3Client.prototype.send = (async () => {
        const err = new Error("missing") as Error & { name: string };
        err.name = "NoSuchKey";
        throw err;
      }) as typeof S3Client.prototype.send;
      assert.equal(await readPrivateSpacesText("gone.txt"), null);
      assert.equal(warnings.length, 0);

      clearPrivateSpacesCache();
      S3Client.prototype.send = (async () => {
        const err = new Error("boom") as Error & {
          name: string;
          $metadata: { httpStatusCode: number };
        };
        err.name = "TimeoutError";
        err.$metadata = { httpStatusCode: 500 };
        throw err;
      }) as typeof S3Client.prototype.send;
      assert.equal(await readPrivateSpacesText("broken.txt"), null);
      assert.equal(warnings.length, 1);
    } finally {
      console.warn = originalWarn;
    }
  });

  it("reads binary objects and rejects empty, oversized, or blank keys", async () => {
    configureSpaces();
    S3Client.prototype.send = (async () => ({
      Body: { transformToByteArray: async () => Uint8Array.from([1, 2, 3]) },
      ContentType: "Image/PNG",
      ContentLength: 3,
    })) as typeof S3Client.prototype.send;

    const ok = await readPrivateSpacesBinary("/img/poster.png");
    assert.ok(ok);
    assert.deepEqual(Array.from(ok!.bytes), [1, 2, 3]);
    assert.equal(ok!.contentType, "image/png");

    assert.equal(await readPrivateSpacesBinary("///"), null);

    S3Client.prototype.send = (async () => ({
      Body: { transformToByteArray: async () => Uint8Array.from([1, 2, 3, 4]) },
      ContentLength: 4,
    })) as typeof S3Client.prototype.send;
    assert.equal(await readPrivateSpacesBinary("big.bin", { maxBytes: 2 }), null);

    S3Client.prototype.send = (async () => ({ Body: null })) as typeof S3Client.prototype.send;
    assert.equal(await readPrivateSpacesBinary("empty.bin"), null);
  });

  it("returns null for binary NoSuchKey and AbortError without throwing", async () => {
    configureSpaces();
    S3Client.prototype.send = (async () => {
      const err = new Error("missing") as Error & { name: string };
      err.name = "NoSuchKey";
      throw err;
    }) as typeof S3Client.prototype.send;
    assert.equal(await readPrivateSpacesBinary("missing.png"), null);

    S3Client.prototype.send = (async () => {
      const err = new Error("aborted") as Error & { name: string };
      err.name = "AbortError";
      throw err;
    }) as typeof S3Client.prototype.send;
    assert.equal(await readPrivateSpacesBinary("slow.png", { timeoutMs: 5 }), null);
  });
});
