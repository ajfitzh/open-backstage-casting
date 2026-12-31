import { describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import {
  resolveAppleClientSecret,
  verifyAppleIdentityToken,
  type AppleJwk,
} from "../../app/lib/apple-auth.ts";

function signTestRs256Jwt(
  header: Record<string, unknown>,
  payload: Record<string, unknown>,
  privateKey: crypto.KeyObject
): string {
  const h = Buffer.from(JSON.stringify(header), "utf8").toString("base64url");
  const p = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signingInput = `${h}.${p}`;
  const sig = crypto
    .sign("RSA-SHA256", Buffer.from(signingInput, "utf8"), privateKey)
    .toString("base64url");
  return `${signingInput}.${sig}`;
}

describe("Apple Auth Helpers", () => {
  it("generates a valid ES256 client secret JWT from team/key/privateKey", () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", {
      namedCurve: "prime256v1",
    });
    const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();

    const secret = resolveAppleClientSecret({
      clientId: "org.openbackstage.web",
      teamId: "DGYA45S96K",
      keyId: "ABC123DEF4",
      privateKey: privatePem,
      nowMs: 1_700_000_000_000,
    });

    assert.ok(secret, "Expected ES256 client secret JWT");
    const parts = secret.split(".");
    assert.equal(parts.length, 3);

    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));

    assert.equal(header.alg, "ES256");
    assert.equal(header.kid, "ABC123DEF4");
    assert.equal(payload.iss, "DGYA45S96K");
    assert.equal(payload.sub, "org.openbackstage.web");
    assert.equal(payload.aud, "https://appleid.apple.com");
    assert.ok(payload.exp > payload.iat);

    const verified = crypto.verify(
      "sha256",
      Buffer.from(`${parts[0]}.${parts[1]}`, "utf8"),
      { key: publicKey, dsaEncoding: "ieee-p1363" },
      Buffer.from(parts[2], "base64url")
    );
    assert.equal(verified, true);
  });

  it("falls back to static APPLE_SECRET when dynamic keys are absent", () => {
    const secret = resolveAppleClientSecret({
      staticSecret: "static-jwt-secret",
      clientId: "",
      teamId: "",
      keyId: "",
      privateKey: "",
    });
    assert.equal(secret, "static-jwt-secret");
  });

  it("verifies a valid native iOS Apple identityToken against JWKS", async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const jwk = publicKey.export({ format: "jwk" }) as unknown as AppleJwk;
    jwk.kid = "test-apple-key-1";
    jwk.alg = "RS256";
    jwk.use = "sig";

    const nowMs = 1_700_000_000_000;
    const nowSec = Math.floor(nowMs / 1000);
    const token = signTestRs256Jwt(
      { alg: "RS256", kid: "test-apple-key-1", typ: "JWT" },
      {
        iss: "https://appleid.apple.com",
        aud: "org.openbackstage.app",
        sub: "001234.abcdef123456.7890",
        email: "Parent@Example.com",
        email_verified: "true",
        iat: nowSec - 10,
        exp: nowSec + 600,
      },
      privateKey
    );

    const verified = await verifyAppleIdentityToken(token, {
      allowedAudiences: ["org.openbackstage.app"],
      jwks: [jwk],
      nowMs,
    });

    assert.ok(verified);
    assert.equal(verified.sub, "001234.abcdef123456.7890");
    assert.equal(verified.email, "parent@example.com");
    assert.equal(verified.emailVerified, true);
    assert.equal(verified.aud, "org.openbackstage.app");
  });

  it("accepts a later Apple identityToken that omits email but still includes sub", async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const jwk = publicKey.export({ format: "jwk" }) as unknown as AppleJwk;
    jwk.kid = "test-apple-key-sub-only";
    jwk.alg = "RS256";
    jwk.use = "sig";

    const nowMs = 1_700_000_000_000;
    const nowSec = Math.floor(nowMs / 1000);
    const token = signTestRs256Jwt(
      { alg: "RS256", kid: "test-apple-key-sub-only", typ: "JWT" },
      {
        iss: "https://appleid.apple.com",
        aud: "org.openbackstage.app",
        sub: "001234.abcdef123456.7890",
        iat: nowSec - 10,
        exp: nowSec + 600,
      },
      privateKey
    );

    const verified = await verifyAppleIdentityToken(token, {
      allowedAudiences: ["org.openbackstage.app"],
      jwks: [jwk],
      nowMs,
    });

    assert.ok(verified);
    assert.equal(verified.sub, "001234.abcdef123456.7890");
    assert.equal(verified.email, "");
  });

  it("rejects Apple identityToken with wrong audience, expired timestamp, or tampered signature", async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
    });
    const jwk = publicKey.export({ format: "jwk" }) as unknown as AppleJwk;
    jwk.kid = "test-apple-key-2";

    const nowMs = 1_700_000_000_000;
    const nowSec = Math.floor(nowMs / 1000);

    const wrongAudToken = signTestRs256Jwt(
      { alg: "RS256", kid: "test-apple-key-2" },
      {
        iss: "https://appleid.apple.com",
        aud: "com.attacker.app",
        sub: "user-1",
        email: "a@b.com",
        exp: nowSec + 600,
      },
      privateKey
    );
    assert.equal(
      await verifyAppleIdentityToken(wrongAudToken, {
        allowedAudiences: ["org.openbackstage.app"],
        jwks: [jwk],
        nowMs,
      }),
      null
    );

    const expiredToken = signTestRs256Jwt(
      { alg: "RS256", kid: "test-apple-key-2" },
      {
        iss: "https://appleid.apple.com",
        aud: "org.openbackstage.app",
        sub: "user-1",
        email: "a@b.com",
        exp: nowSec - 120,
      },
      privateKey
    );
    assert.equal(
      await verifyAppleIdentityToken(expiredToken, {
        allowedAudiences: ["org.openbackstage.app"],
        jwks: [jwk],
        nowMs,
      }),
      null
    );

    const validToken = signTestRs256Jwt(
      { alg: "RS256", kid: "test-apple-key-2" },
      {
        iss: "https://appleid.apple.com",
        aud: "org.openbackstage.app",
        sub: "user-1",
        email: "a@b.com",
        exp: nowSec + 600,
      },
      privateKey
    );
    const tampered = `${validToken.slice(0, -4)}AAAA`;
    assert.equal(
      await verifyAppleIdentityToken(tampered, {
        allowedAudiences: ["org.openbackstage.app"],
        jwks: [jwk],
        nowMs,
      }),
      null
    );
  });
});
