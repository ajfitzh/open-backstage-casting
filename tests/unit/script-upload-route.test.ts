import "./helpers/set-auth-secret.ts";
import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { POST as postScriptUpload } from "../../app/api/productions/[productionId]/script/upload/route.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";
import { sessionCookie, withRequestContext } from "./helpers/request-context.ts";

const SECRET = "test-secret-key-at-least-32-chars-long!!";

describe("script upload route", () => {
  const original = {
    DATABASE_URL: process.env.DATABASE_URL,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    DEFAULT_TENANT_SLUG: process.env.DEFAULT_TENANT_SLUG,
  };
  let restoreDb: (() => void) | undefined;

  afterEach(() => {
    restoreDb?.();
    restoreDb = undefined;
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  async function post(productionId: string, form?: FormData, tenantQuery = "") {
    const url = `http://localhost:3001/api/productions/${productionId}/script/upload${tenantQuery}`;
    const req = new NextRequest(url, { method: "POST", body: form });
    return postScriptUpload(req, { params: Promise.resolve({ productionId }) });
  }

  it("rejects bad ids, missing tenants, and unauthenticated callers", async () => {
    process.env.NEXTAUTH_SECRET = SECRET;
    const badId = await post("abc");
    assert.equal(badId.status, 400);

    const form = new FormData();
    const missingTenant = await post("12", form);
    assert.equal(missingTenant.status, 400);

    form.set("tenant", "demo");
    const unauth = await withRequestContext({ headers: { host: "localhost:3001" } }, () =>
      post("12", form)
    );
    assert.equal(unauth.status, 401);
  });

  it("rejects missing Gemini, non-PDF, empty, and unknown productions after auth", async () => {
    process.env.NEXTAUTH_SECRET = SECRET;
    process.env.AUTH_SECRET = SECRET;
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      people: [
        {
          id: 9,
          organizationId: 1,
          email: "admin@example.com",
          roles: ["Admin"],
          fullName: "Admin",
          firstName: "Admin",
          lastName: "User",
        },
      ],
      productions: [],
    });
    const token = await sessionCookie({ email: "admin@example.com", role: "Admin" });

    const authed = async (form: FormData) =>
      withRequestContext(
        { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": token } },
        () => post("12", form)
      );

    process.env.DATA_BACKEND = "baserow";
    const noPg = new FormData();
    noPg.set("tenant", "demo");
    noPg.set("file", new File([new Uint8Array([1])], "script.pdf", { type: "application/pdf" }));
    assert.equal((await authed(noPg)).status, 503);
    delete process.env.DATA_BACKEND;

    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      people: [
        {
          id: 9,
          organizationId: 1,
          email: "admin@example.com",
          roles: ["Admin"],
          fullName: "Admin",
        },
      ],
      productions: [],
    });
    delete process.env.GEMINI_API_KEY;
    const noGemini = new FormData();
    noGemini.set("tenant", "demo");
    noGemini.set("file", new File([new Uint8Array([1])], "script.pdf", { type: "application/pdf" }));
    assert.equal((await authed(noGemini)).status, 503);

    process.env.GEMINI_API_KEY = "test-gemini-key";
    const notPdf = new FormData();
    notPdf.set("tenant", "demo");
    notPdf.set("file", new File(["hello"], "notes.txt", { type: "text/plain" }));
    assert.equal((await authed(notPdf)).status, 400);

    const empty = new FormData();
    empty.set("tenant", "demo");
    empty.set("file", new File([], "script.pdf", { type: "application/pdf" }));
    assert.equal((await authed(empty)).status, 400);

    const missingShow = new FormData();
    missingShow.set("tenant", "demo");
    missingShow.set("file", new File([new Uint8Array([1, 2, 3])], "script.pdf", { type: "application/pdf" }));
    assert.equal((await authed(missingShow)).status, 404);
  });

  it("streams an SSE error when PDF ingestion fails", async () => {
    process.env.NEXTAUTH_SECRET = SECRET;
    process.env.AUTH_SECRET = SECRET;
    process.env.GEMINI_API_KEY = "test-gemini-key";
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: "demo", name: "Demo" }],
      people: [
        {
          id: 9,
          organizationId: 1,
          email: "admin@example.com",
          roles: ["Admin"],
          fullName: "Admin",
        },
      ],
      productions: [
        {
          prod: {
            id: 12,
            organizationId: 1,
            baserowId: null,
            title: "Demo Show",
            status: "Active",
          },
          seasonName: "2026",
          venueName: "Main",
        },
      ],
    });
    const token = await sessionCookie({ email: "admin@example.com", role: "Admin" });
    const form = new FormData();
    form.set("tenant", "demo");
    form.set("file", new File([new Uint8Array([1, 2, 3, 4])], "script.pdf", { type: "application/pdf" }));
    const res = await withRequestContext(
      { headers: { host: "localhost:3001" }, cookies: { "authjs.session-token": token } },
      () => post("12", form)
    );
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.match(text, /event: error/);
    assert.match(text, /Script processing failed/);
  });
});
