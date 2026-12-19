import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { POST } from "../../app/api/v1/auth/exchange/route.ts";
import { NextRequest } from "next/server";
import { verifyBearerToken } from "../../app/lib/mobile-bearer.ts";

process.env.NEXTAUTH_SECRET = "test-secret-value-for-unit-testing-32b!";

function createJsonPostRequest(url: string, payload: unknown): NextRequest {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      host: new URL(url).host,
    },
    body: JSON.stringify(payload),
  }) as unknown as NextRequest;
}

describe("Tester Auth Exchange API Route", () => {
  it("authenticates tester@qa.test via method=tester and issues mobile bearer tokens", async () => {
    const req = createJsonPostRequest("http://qa.localhost:3001/api/v1/auth/exchange", {
      method: "tester",
      email: "tester@qa.test",
      fullName: "QA Tester",
      tenant: "qa",
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.email, "tester@qa.test");
    assert.equal(body.tenant, "qa");
    assert.equal(body.name, "QA Tester");
    assert.ok(body.accessToken);
    assert.ok(body.refreshToken);

    const decoded = verifyBearerToken(body.accessToken);
    assert.ok(decoded);
    assert.equal(decoded.email, "tester@qa.test");
    assert.equal(decoded.tenant, "qa");
  });

  it("authenticates Pat Parent via method=tester", async () => {
    const req = createJsonPostRequest("http://qa.localhost:3001/api/v1/auth/exchange", {
      method: "tester",
      email: "parent@qa.test",
      fullName: "Pat Parent",
      tenant: "qa",
    });

    const res = await POST(req);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.email, "parent@qa.test");
    assert.equal(body.tenant, "qa");
    assert.equal(body.scope, "parent");
  });

  it("rejects non-test emails in production-like restrictions", async () => {
    const originalEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    delete process.env.ENABLE_TEST_USERS;
    delete process.env.ENABLE_TEST_APPLE_AUTH;

    try {
      const req = createJsonPostRequest("http://cytfred.open-backstage.org/api/v1/auth/exchange", {
        method: "tester",
        email: "stranger@gmail.com",
        tenant: "cytfred",
      });

      const res = await POST(req);
      assert.equal(res.status, 403);
    } finally {
      if (originalEnv !== undefined) {
        process.env.NODE_ENV = originalEnv;
      } else {
        delete process.env.NODE_ENV;
      }
    }
  });
});
