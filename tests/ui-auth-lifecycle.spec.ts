import { expect, test, type APIRequestContext } from "@playwright/test";
import bcrypt from "bcryptjs";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { hashResetToken } from "../app/lib/phase1-helpers.ts";
import {
  createBiometricToken,
  createHandoffToken,
} from "../app/lib/workspace-handoff.ts";
import {
  copyAuthCookies,
  loginAsQaAdmin,
  loginAsQaUser,
  QA_ORIGIN,
} from "./helpers/qa-tenant.ts";

const LIFECYCLE_EMAIL = "e2e-lifecycle@qa.test";
const PROTECTED_EMAILS = ["admin@qa.test", "parent@qa.test"] as const;
import {
  BASE_ORIGIN,
  CYTFRED_ORIGIN,
} from "./helpers/playwright-origin.ts";

async function withQaClient<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) {
    throw new Error("DATABASE_URL is required for QA auth lifecycle checks.");
  }
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

async function passwordHashes(emails: readonly string[]): Promise<Record<string, string | null>> {
  return withQaClient(async (client) => {
    const result = await client.query<{ email: string; password_hash: string | null }>(
      `SELECT p.email, p.password_hash
       FROM people p
       INNER JOIN organizations o ON o.id = p.organization_id
       WHERE o.slug = 'qa' AND p.email = ANY($1::text[])`,
      [emails]
    );
    const hashes: Record<string, string | null> = {};
    for (const email of emails) hashes[email] = null;
    for (const row of result.rows) hashes[row.email] = row.password_hash;
    return hashes;
  });
}

async function removeLifecycleUser(): Promise<void> {
  await withQaClient(async (client) => {
    await client.query(
      `DELETE FROM password_reset_tokens
       WHERE email = $1
         AND organization_id IN (SELECT id FROM organizations WHERE slug = 'qa')`,
      [LIFECYCLE_EMAIL]
    );
    await client.query(
      `DELETE FROM people
       WHERE email = $1
         AND organization_id IN (SELECT id FROM organizations WHERE slug = 'qa')`,
      [LIFECYCLE_EMAIL]
    );
  });
}

async function insertLifecycleUser(password: string): Promise<{ personId: number; orgId: number }> {
  const passwordHash = await bcrypt.hash(password, 10);
  return withQaClient(async (client) => {
    const inserted = await client.query<{ id: number; organization_id: number }>(
      `INSERT INTO people (
         organization_id, first_name, last_name, full_name, email, roles, password_hash
       )
       SELECT o.id, 'E2E', 'Lifecycle', 'E2E Lifecycle', $1, ARRAY['User']::text[], $2
       FROM organizations o
       WHERE o.slug = 'qa'
       RETURNING id, organization_id`,
      [LIFECYCLE_EMAIL, passwordHash]
    );
    const row = inserted.rows[0];
    if (!row) throw new Error("Could not create the disposable QA lifecycle user.");
    return { personId: row.id, orgId: row.organization_id };
  });
}

async function insertResetToken(input: {
  personId: number;
  orgId: number;
  rawToken: string;
  expiresAt: Date;
}): Promise<void> {
  await withQaClient(async (client) => {
    await client.query(
      `INSERT INTO password_reset_tokens (
         organization_id, person_id, email, token_hash, purpose, expires_at
       )
       VALUES ($1, $2, $3, $4, 'reset', $5)`,
      [
        input.orgId,
        input.personId,
        LIFECYCLE_EMAIL,
        hashResetToken(input.rawToken),
        input.expiresAt,
      ]
    );
  });
}

async function tokenCount(email: string): Promise<number> {
  return withQaClient(async (client) => {
    const result = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count
       FROM password_reset_tokens t
       INNER JOIN organizations o ON o.id = t.organization_id
       WHERE o.slug = 'qa' AND t.email = $1`,
      [email]
    );
    return Number(result.rows[0]?.count ?? 0);
  });
}

function tokenTenant(token: string): string {
  const encoded = token.split(".")[0] || "";
  const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8")) as {
    tenant?: string;
  };
  return payload.tenant || "";
}

async function readJson(response: Awaited<ReturnType<APIRequestContext["post"]>>) {
  const body: unknown = await response.json();
  return { status: response.status(), body };
}

test.describe("Auth and account lifecycle", () => {
  test("validates signup and rejects a duplicate email without changing passwords", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const before = await passwordHashes(PROTECTED_EMAILS);

    await page.goto(`${QA_ORIGIN}/signup`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: /Join the Cast/i })).toBeVisible();
    await page.getByRole("button", { name: /Sign Up/i }).click();
    await expect(page.getByText("All fields are required.")).toBeVisible();
    await expect(page.getByText(/Account Created/i)).toHaveCount(0);

    await page.getByPlaceholder("First Name").fill("QA");
    await page.getByPlaceholder("Last Name").fill("Admin");
    await page.getByPlaceholder("Email Address").fill("admin@qa.test");
    await page.getByPlaceholder("Create a Password").fill("signup-should-not-stick");
    await page.getByRole("button", { name: /Sign Up/i }).click();
    await expect(page.getByText("An account with this email already exists.")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByText(/Account Created/i)).toHaveCount(0);

    const after = await passwordHashes(PROTECTED_EMAILS);
    expect(after["admin@qa.test"]).toBe(before["admin@qa.test"]);
    expect(after["parent@qa.test"]).toBe(before["parent@qa.test"]);
    expect(after["admin@qa.test"]).toBeTruthy();
  });

  test("accepts a forgot-password request without revealing whether the email exists", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto(`${QA_ORIGIN}/forgot-password`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Reset Password" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Send Reset Link" })).toBeDisabled();

    const email = page.getByPlaceholder("you@example.com");
    await email.fill("not-an-email");
    expect(
      await email.evaluate((element: HTMLInputElement) => element.validity.typeMismatch)
    ).toBe(true);
    await page.getByRole("button", { name: "Send Reset Link" }).click();
    await expect(page.getByText(/If an account matches that email/i)).toHaveCount(0);

    await email.fill("nobody-e2e@qa.test");
    await page.getByRole("button", { name: "Send Reset Link" }).click();
    await expect(page.getByText(/If an account matches that email/i)).toBeVisible();
    expect(await tokenCount("nobody-e2e@qa.test")).toBe(0);
  });

  test("rejects a missing, mismatched, or unknown reset token", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto(`${QA_ORIGIN}/reset-password`, { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "Choose New Password" })).toBeVisible();
    await expect(page.getByText(/Missing reset token/i)).toBeVisible();
    await expect(page.getByRole("button", { name: "Save New Password" })).toHaveCount(0);

    await page.goto(`${QA_ORIGIN}/reset-password?token=not-a-real-token`, {
      waitUntil: "networkidle",
    });
    const password = page.getByPlaceholder("New password (min 8 characters)");
    const confirm = page.getByPlaceholder("Confirm new password");
    await password.fill("short");
    await confirm.fill("short");
    await page.getByRole("button", { name: "Save New Password" }).click();
    expect(
      await password.evaluate((element: HTMLInputElement) => element.validity.tooShort)
    ).toBe(true);
    await expect(page.getByText(/Password Updated/i)).toHaveCount(0);

    await password.fill("mismatch-1");
    await confirm.fill("mismatch-2");
    await page.getByRole("button", { name: "Save New Password" }).click();
    await expect(page.getByText("Passwords do not match.")).toBeVisible();

    await password.fill("invalid-pass-1");
    await confirm.fill("invalid-pass-1");
    await page.getByRole("button", { name: "Save New Password" }).click();
    await expect(
      page.getByText(/This reset link is invalid or has expired/i)
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Password Updated/i)).toHaveCount(0);
  });

  test("resets a disposable user and leaves the seeded QA passwords unchanged", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const before = await passwordHashes(PROTECTED_EMAILS);
    const nextPassword = "lifecycle-pass-1";
    const validToken = randomBytes(32).toString("base64url");
    const expiredToken = randomBytes(32).toString("base64url");

    try {
      await removeLifecycleUser();
      const account = await insertLifecycleUser("test1234");

      await page.goto(`${QA_ORIGIN}/forgot-password`, { waitUntil: "networkidle" });
      const lifecycleEmail = page.getByPlaceholder("you@example.com");
      await lifecycleEmail.fill(LIFECYCLE_EMAIL);
      await expect(lifecycleEmail).toHaveValue(LIFECYCLE_EMAIL);
      await expect(page.getByRole("button", { name: "Send Reset Link" })).toBeEnabled();
      await page.getByRole("button", { name: "Send Reset Link" }).click();
      await expect(page.getByText(/If an account matches that email/i)).toBeVisible({
        timeout: 20_000,
      });
      expect(await tokenCount(LIFECYCLE_EMAIL)).toBeGreaterThan(0);

      await withQaClient(async (client) => {
        await client.query(
          `DELETE FROM password_reset_tokens
           WHERE email = $1
             AND organization_id IN (SELECT id FROM organizations WHERE slug = 'qa')`,
          [LIFECYCLE_EMAIL]
        );
      });
      await insertResetToken({
        ...account,
        rawToken: validToken,
        expiresAt: new Date(Date.now() + 30 * 60 * 1000),
      });
      await insertResetToken({
        ...account,
        rawToken: expiredToken,
        expiresAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      });

      await page.goto(`${QA_ORIGIN}/reset-password?token=${encodeURIComponent(validToken)}`, {
        waitUntil: "networkidle",
      });
      await page.getByPlaceholder("New password (min 8 characters)").fill(nextPassword);
      await page.getByPlaceholder("Confirm new password").fill(nextPassword);
      await page.getByRole("button", { name: "Save New Password" }).click();
      await expect(page.getByText("Password Updated!")).toBeVisible({ timeout: 20_000 });

      await page.goto(`${QA_ORIGIN}/reset-password?token=${encodeURIComponent(validToken)}`, {
        waitUntil: "networkidle",
      });
      await page.getByPlaceholder("New password (min 8 characters)").fill(nextPassword);
      await page.getByPlaceholder("Confirm new password").fill(nextPassword);
      await page.getByRole("button", { name: "Save New Password" }).click();
      await expect(page.getByText(/invalid or has expired/i)).toBeVisible({ timeout: 20_000 });

      await page.goto(`${QA_ORIGIN}/reset-password?token=${encodeURIComponent(expiredToken)}`, {
        waitUntil: "networkidle",
      });
      await page.getByPlaceholder("New password (min 8 characters)").fill("expired-pass-1");
      await page.getByPlaceholder("Confirm new password").fill("expired-pass-1");
      await page.getByRole("button", { name: "Save New Password" }).click();
      await expect(page.getByText(/invalid or has expired/i)).toBeVisible({ timeout: 20_000 });

      await loginAsQaUser(page, LIFECYCLE_EMAIL, nextPassword);
      await expect(page).not.toHaveURL(/\/login/);
    } finally {
      await removeLifecycleUser();
      const after = await passwordHashes(PROTECTED_EMAILS);
      expect(after["admin@qa.test"]).toBe(before["admin@qa.test"]);
      expect(after["parent@qa.test"]).toBe(before["parent@qa.test"]);
    }
  });

  test("rejects missing, invalid, and cross-tenant native auth credentials", async ({
    page,
    browser,
    request,
  }) => {
    test.setTimeout(60_000);

    const appleMissing = await readJson(
      await request.post(`${QA_ORIGIN}/api/auth/apple-native`, { data: {} })
    );
    expect(appleMissing.status).toBe(400);
    expect(JSON.stringify(appleMissing.body)).not.toContain("launchUrl");

    const appleInvalid = await readJson(
      await request.post(`${QA_ORIGIN}/api/auth/apple-native`, {
        data: { identityToken: "not-a-jwt", tenant: "cytfred" },
      })
    );
    expect(appleInvalid.status).toBe(401);
    expect(JSON.stringify(appleInvalid.body)).not.toContain("launchUrl");

    const biometricMissing = await readJson(
      await request.post(`${QA_ORIGIN}/api/auth/biometric-exchange`, { data: {} })
    );
    expect(biometricMissing.status).toBe(400);

    const biometricInvalid = await readJson(
      await request.post(`${QA_ORIGIN}/api/auth/biometric-exchange`, {
        data: { token: "not-a-token", tenant: "qa" },
      })
    );
    expect(biometricInvalid.status).toBe(401);

    const qaBiometric = createBiometricToken({
      email: "admin@qa.test",
      name: "QA Admin",
      tenant: "qa",
    });
    const qaExchange = await readJson(
      await request.post(`${QA_ORIGIN}/api/auth/biometric-exchange`, {
        data: { token: qaBiometric, tenant: "qa" },
      })
    );
    expect(qaExchange.status).toBe(200);
    expect(JSON.stringify(qaExchange.body)).toContain("/api/auth/handoff");
    expect(JSON.stringify(qaExchange.body)).toContain("qa");

    const swappedTenant = await readJson(
      await request.post(`${QA_ORIGIN}/api/auth/biometric-exchange`, {
        data: { token: qaBiometric, tenant: "cytfred" },
      })
    );
    expect(swappedTenant.status).toBe(401);
    expect(JSON.stringify(swappedTenant.body)).not.toContain("launchUrl");

    const foreignBiometric = createBiometricToken({
      email: "admin@qa.test",
      name: "QA Admin",
      tenant: "cytfred",
    });
    const foreignExchange = await readJson(
      await request.post(`${CYTFRED_ORIGIN}/api/auth/biometric-exchange`, {
        data: { token: foreignBiometric, tenant: "cytfred" },
      })
    );
    expect(foreignExchange.status).toBe(403);
    expect(JSON.stringify(foreignExchange.body)).toMatch(/no longer active/i);
    expect(JSON.stringify(foreignExchange.body)).not.toContain("launchUrl");

    const nativeAnonymous = await request.post(`${QA_ORIGIN}/api/auth/native-token`);
    expect(nativeAnonymous.status()).toBe(401);

    await loginAsQaAdmin(page);
    const nativeQa = await readJson(await page.request.post(`${QA_ORIGIN}/api/auth/native-token`));
    expect(nativeQa.status).toBe(200);
    const nativeBody = nativeQa.body as { token?: string; tenant?: string; email?: string };
    expect(nativeBody.tenant).toBe("qa");
    expect(nativeBody.email).toBe("admin@qa.test");
    expect(tokenTenant(nativeBody.token || "")).toBe("qa");

    const bareHost = await browser.newContext();
    try {
      await copyAuthCookies(page.context(), bareHost, "localhost");
      const outsideWorkspace = await bareHost.request.post(
        `${BASE_ORIGIN}/api/auth/native-token`
      );
      expect(outsideWorkspace.status()).toBe(400);
      expect(await outsideWorkspace.json()).toMatchObject({
        error: "Biometric enrollment must happen inside a workspace.",
      });
    } finally {
      await bareHost.close();
    }

    const mobileComplete = await request.get(`${QA_ORIGIN}/api/auth/mobile-complete`);
    expect(mobileComplete.status()).toBe(200);
    const mobileHtml = await mobileComplete.text();
    expect(mobileHtml).toContain("GoogleAuthFailed");
    expect(mobileHtml).not.toContain("admin@qa.test");
    expect(mobileHtml).not.toContain("mode=tenant");

    const mobileGoogle = await request.get(`${QA_ORIGIN}/api/auth/mobile-google?tenant=qa`, {
      maxRedirects: 0,
    });
    const googleBody = await mobileGoogle.text();
    expect(googleBody).not.toContain("admin@qa.test");
    expect(googleBody).not.toContain("openbackstage://auth/callback");
    expect([200, 302, 303, 307, 308, 400, 500]).toContain(mobileGoogle.status());

    const missingHandoff = await request.get(`${QA_ORIGIN}/api/auth/handoff`, {
      maxRedirects: 0,
    });
    expect(missingHandoff.status()).toBeGreaterThanOrEqual(300);
    expect(missingHandoff.status()).toBeLessThan(400);
    expect(missingHandoff.headers().location || "").toContain("error=HandoffMissing");

    const badHandoff = await request.get(`${QA_ORIGIN}/api/auth/handoff?token=not-a-token`, {
      maxRedirects: 0,
    });
    expect(badHandoff.headers().location || "").toContain("error=HandoffExpired");

    const qaHandoff = createHandoffToken({
      email: "admin@qa.test",
      name: "QA Admin",
      tenant: "qa",
    });
    const crossTenantHandoff = await request.get(
      `${CYTFRED_ORIGIN}/api/auth/handoff?token=${encodeURIComponent(qaHandoff)}`,
      { maxRedirects: 0 }
    );
    expect(crossTenantHandoff.status()).toBeGreaterThanOrEqual(300);
    expect(crossTenantHandoff.status()).toBeLessThan(400);
    expect(crossTenantHandoff.headers().location || "").toContain("error=HandoffExpired");
    expect(crossTenantHandoff.headers().location || "").not.toContain(qaHandoff);
  });
});
