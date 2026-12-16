import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  createSyntheticDevelopmentAdmin,
  createUnresolvedHandoffIdentity,
  hasConfiguredDatabase,
  isDevelopmentPasswordBypass,
} from "../../app/lib/auth-policy.ts";
import { resolveAuthCookiePolicy } from "../../auth.config.ts";

describe("development credential policy", () => {
  it("allows only the explicit bypass password in development", () => {
    assert.equal(
      isDevelopmentPasswordBypass(
        "development",
        "dev-mode-bypass"
      ),
      true
    );

    assert.equal(
      isDevelopmentPasswordBypass("development", "admin"),
      false
    );

    assert.equal(
      isDevelopmentPasswordBypass(
        "production",
        "dev-mode-bypass"
      ),
      false
    );

    assert.equal(
      isDevelopmentPasswordBypass(
        "test",
        "dev-mode-bypass"
      ),
      false
    );
  });

  it("detects configured pooled or direct database URLs", () => {
    assert.equal(hasConfiguredDatabase({}), false);

    assert.equal(
      hasConfiguredDatabase({
        databaseUrl: "postgresql://local",
      }),
      true
    );

    assert.equal(
      hasConfiguredDatabase({
        databaseUrlUnpooled: "postgresql://direct",
      }),
      true
    );
  });

  it("creates a normalized synthetic development administrator", () => {
    assert.deepEqual(
      createSyntheticDevelopmentAdmin(
        " E2E-ADMIN@Example.Test "
      ),
      {
        id: "dev-bypass-9999",
        name: "Local Admin",
        email: "e2e-admin@example.test",
        role: "Admin",
      }
    );
  });
});

describe("handoff authorization policy", () => {
  it("does not elevate a special email on a tenant handoff", () => {
    const identity = createUnresolvedHandoffIdentity(
      {
        email: "admin@open-backstage.org",
        name: "Claimed Admin",
      },
      "qa"
    );

    assert.equal(identity.role, "Guest");
    assert.equal(
      identity.email,
      "admin@open-backstage.org"
    );
  });

  it("uses ordinary User role for unresolved main-domain handoffs", () => {
    const identity = createUnresolvedHandoffIdentity(
      {
        email: "user@example.test",
        name: "Example User",
      },
      ""
    );

    assert.equal(identity.role, "User");
  });
});

describe("auth cookie policy", () => {
  it("keeps deployed production cookies secure and parent-domain scoped", () => {
    assert.deepEqual(
      resolveAuthCookiePolicy({
        NODE_ENV: "production",
        PLAYWRIGHT_HTTP_ORIGIN: "",
      }),
      {
        useSecureCookies: true,
        sharedDomain: ".open-backstage.org",
      }
    );
  });

  it("uses host-only http cookies for the Playwright production server", () => {
    assert.deepEqual(
      resolveAuthCookiePolicy({
        NODE_ENV: "production",
        PLAYWRIGHT_HTTP_ORIGIN: "1",
      }),
      {
        useSecureCookies: false,
        sharedDomain: undefined,
      }
    );
  });

  it("keeps development cookies host-only", () => {
    assert.deepEqual(
      resolveAuthCookiePolicy({ NODE_ENV: "development" }),
      {
        useSecureCookies: false,
        sharedDomain: undefined,
      }
    );
  });
});
