import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  UPLOAD_SIZE_POLICIES,
  buildAuditionUploadObjectKey,
  classifyUploadContentType,
  createAuditionUploadIntent,
  normalizeUploadTenant,
  validateUploadSize,
  verifyAuditionUploadIntent,
} from "../../app/lib/upload-policy.ts";

const SECRET = "test-upload-intent-secret";
const NOW = 1_800_000_000_000;

describe("upload media policy", () => {
  it("classifies supported content types", () => {
    assert.equal(
      classifyUploadContentType("image/jpeg"),
      "image"
    );
    assert.equal(
      classifyUploadContentType(
        "video/webm;codecs=vp8,opus"
      ),
      "video"
    );
    assert.equal(
      classifyUploadContentType("audio/mpeg"),
      "audio"
    );
    assert.equal(
      classifyUploadContentType("application/pdf"),
      "pdf"
    );
    assert.equal(
      classifyUploadContentType("text/html"),
      null
    );
  });

  it("enforces positive integer upload sizes", () => {
    assert.equal(
      validateUploadSize("image/png", 0).ok,
      false
    );
    assert.equal(
      validateUploadSize("image/png", -1).ok,
      false
    );
    assert.equal(
      validateUploadSize("image/png", 1.5).ok,
      false
    );

    const valid = validateUploadSize(
      "image/png",
      UPLOAD_SIZE_POLICIES.image
    );

    assert.equal(valid.ok, true);

    const tooLarge = validateUploadSize(
      "image/png",
      UPLOAD_SIZE_POLICIES.image + 1
    );

    assert.equal(tooLarge.ok, false);
  });

  it("normalizes valid tenant slugs", () => {
    assert.equal(normalizeUploadTenant(" QA "), "qa");
    assert.equal(
      normalizeUploadTenant("west-side-theater"),
      "west-side-theater"
    );
    assert.equal(normalizeUploadTenant("../qa"), null);
    assert.equal(normalizeUploadTenant("qa/folder"), null);
    assert.equal(normalizeUploadTenant("---"), null);
  });
});

describe("audition upload intents", () => {
  it("round-trips a scoped signed intent", () => {
    const token = createAuditionUploadIntent(
      {
        tenant: "qa",
        productionId: 42,
      },
      {
        secret: SECRET,
        nowMs: NOW,
        ttlSeconds: 600,
        nonce: "0123456789abcdef",
      }
    );

    const verified = verifyAuditionUploadIntent(
      token,
      {
        tenant: "qa",
        productionId: 42,
      },
      {
        secret: SECRET,
        nowMs: NOW + 300_000,
      }
    );

    assert.ok(verified);
    assert.equal(verified.tenant, "qa");
    assert.equal(verified.productionId, 42);
  });

  it("rejects wrong tenant, production, secret, and expiry", () => {
    const token = createAuditionUploadIntent(
      {
        tenant: "qa",
        productionId: 42,
      },
      {
        secret: SECRET,
        nowMs: NOW,
        ttlSeconds: 60,
        nonce: "0123456789abcdef",
      }
    );

    assert.equal(
      verifyAuditionUploadIntent(
        token,
        { tenant: "other", productionId: 42 },
        { secret: SECRET, nowMs: NOW }
      ),
      null
    );

    assert.equal(
      verifyAuditionUploadIntent(
        token,
        { tenant: "qa", productionId: 99 },
        { secret: SECRET, nowMs: NOW }
      ),
      null
    );

    assert.equal(
      verifyAuditionUploadIntent(
        token,
        { tenant: "qa", productionId: 42 },
        { secret: "wrong", nowMs: NOW }
      ),
      null
    );

    assert.equal(
      verifyAuditionUploadIntent(
        token,
        { tenant: "qa", productionId: 42 },
        { secret: SECRET, nowMs: NOW + 61_000 }
      ),
      null
    );
  });

  it("rejects malformed or tampered tokens", () => {
    assert.equal(
      verifyAuditionUploadIntent(
        "",
        { tenant: "qa", productionId: 42 },
        { secret: SECRET, nowMs: NOW }
      ),
      null
    );

    const token = createAuditionUploadIntent(
      {
        tenant: "qa",
        productionId: 42,
      },
      {
        secret: SECRET,
        nowMs: NOW,
        nonce: "0123456789abcdef",
      }
    );

    assert.equal(
      verifyAuditionUploadIntent(
        `${token}tampered`,
        { tenant: "qa", productionId: 42 },
        { secret: SECRET, nowMs: NOW }
      ),
      null
    );
  });
});

describe("audition upload object keys", () => {
  it("builds a server-controlled tenant and production path", () => {
    const result = buildAuditionUploadObjectKey({
      tenant: "QA",
      productionId: 42,
      filename: "../../My Headshot (2026).JPG",
      contentType: "image/jpeg",
      sizeBytes: 1024,
      objectNonce:
        "0123456789abcdef0123456789abcdef",
    });

    assert.equal(result.ok, true);

    if (result.ok) {
      assert.equal(
        result.objectKey,
        "tenants/qa/auditions/42/image/" +
          "0123456789abcdef0123456789abcdef-" +
          "My-Headshot-2026.JPG"
      );

      assert.equal(result.objectKey.includes(".."), false);
    }
  });

  it("rejects invalid sizes and object nonces", () => {
    assert.equal(
      buildAuditionUploadObjectKey({
        tenant: "qa",
        productionId: 42,
        filename: "video.webm",
        contentType: "video/webm",
        sizeBytes:
          UPLOAD_SIZE_POLICIES.video + 1,
        objectNonce:
          "0123456789abcdef0123456789abcdef",
      }).ok,
      false
    );

    assert.equal(
      buildAuditionUploadObjectKey({
        tenant: "qa",
        productionId: 42,
        filename: "headshot.jpg",
        contentType: "image/jpeg",
        sizeBytes: 1024,
        objectNonce: "short",
      }).ok,
      false
    );
  });
});
