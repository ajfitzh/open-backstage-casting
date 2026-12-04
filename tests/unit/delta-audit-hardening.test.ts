import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  buildAuditionConfirmationEmail,
  buildRoleAcceptanceEmail,
  escapeHtml,
  sanitizeEmailSubject,
} from "../../app/lib/audition-email.ts";

function readRepo(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(`../../${relativePath}`, import.meta.url)), "utf8");
}

describe("delta audit hardening", () => {
  it("HTML-escapes interpolated strings and strips CR/LF from email subjects", () => {
    assert.equal(
      escapeHtml(`<img src=x onerror="alert('xss')">&`),
      "&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt;&amp;"
    );
    assert.equal(sanitizeEmailSubject("Hello\r\nBcc: evil@attacker.test"), "Hello Bcc: evil@attacker.test");

    const roleEmail = buildRoleAcceptanceEmail({
      studentName: `<script>alert(1)</script>`,
      roleName: `Lead "Star" & Co`,
      showTitle: `Show <img src=x>\r\nBcc: evil@test.com`,
    });
    assert.equal(roleEmail.html.includes("<script>"), false);
    assert.equal(roleEmail.html.includes("<img"), false);
    assert.match(roleEmail.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
    assert.match(roleEmail.html, /Lead &quot;Star&quot; &amp; Co/);
    assert.equal(/[\r\n]/.test(roleEmail.subject), false);

    const audEmail = buildAuditionConfirmationEmail({
      firstName: "<b>Jane</b>",
      lastName: "O'Connor",
      showTitle: "Annie & Friends",
      auditionNumber: "101",
      slotLabel: "Fri 5pm",
      songTitle: `<a href="https://evil.test">Click</a>`,
    });
    assert.equal(audEmail.html.includes("<b>Jane</b>"), false);
    assert.equal(audEmail.html.includes('<a href="https://evil.test">'), false);
    assert.match(audEmail.html, /&lt;b&gt;Jane&lt;\/b&gt; O&#39;Connor/);
  });

  it("acceptRoleAndSign resolves email data server-side and never sends to client-supplied parentEmail", () => {
    const source = readRepo("app/actions/auditions.ts");
    const fnStart = source.indexOf("export async function acceptRoleAndSign");
    assert.ok(fnStart > -1);
    const fnBody = source.slice(fnStart);

    assert.match(fnBody, /assertAuditionHouseholdAccess\(tenant, auditionId\)/);
    assert.match(fnBody, /getRoleAcceptanceEmailContextPg\(tenant, auditionId\)/);
    assert.match(fnBody, /buildRoleAcceptanceEmail/);
    assert.match(fnBody, /to: emailContext\.guardianEmails/);
    assert.equal(fnBody.includes("to: parentEmail"), false);
  });

  it("app/actions.ts sanitizes redirect paths in both valid and invalid productionId branches", () => {
    const source = readRepo("app/actions.ts");
    assert.match(source, /sanitizeRelativeRedirectPath/);
    assert.equal(source.includes("currentPath || '/'"), false);
  });

  it("middleware.ts uses explicit static-asset extension regex and rejects unknown hosts", () => {
    const source = readRepo("middleware.ts");
    assert.equal(source.includes('pathname.includes(".")'), false);
    assert.match(
      source,
      /\\\.\(\?:ico\|png\|jpg\|jpeg\|svg\|webp\|gif\|css\|js\|map\|woff2\?\|ttf\|txt\|xml\|json\)\$/
    );
    assert.match(source, /new NextResponse\("Not Found", \{ status: 404 \}\)/);

    const staticAssetRe =
      /\.(?:ico|png|jpg|jpeg|svg|webp|gif|css|js|map|woff2?|ttf|txt|xml|json)$/i;
    assert.equal(staticAssetRe.test("/favicon.ico"), true);
    assert.equal(staticAssetRe.test("/images/logo.png"), true);
    assert.equal(staticAssetRe.test("/production/1.2/casting"), false);
    assert.equal(staticAssetRe.test("/admin.panel"), false);
    assert.equal(staticAssetRe.test("/people/john.doe"), false);
  });

  it("tenant main layout verifies authenticated session and existing organization before rendering", () => {
    const source = readRepo("app/[tenant]/(main)/layout.tsx");
    assert.match(source, /if \(!email\) \{\s*redirect\("\/login"\);/);
    assert.match(source, /getOrganizationBySlugPg\(currentTenant\)/);
    assert.match(source, /if \(!org\) \{\s*notFound\(\);/);
  });

  it("tenant-config.ts queries Postgres organizations before Baserow REST", () => {
    const source = readRepo("app/lib/tenant-config.ts");
    const pgIndex = source.indexOf("schema.organizations");
    const baserowFetchIndex = source.indexOf("await fetch(url");
    assert.ok(pgIndex > -1 && baserowFetchIndex > -1);
    assert.ok(pgIndex < baserowFetchIndex, "Postgres lookup must run before Baserow fetch");
  });

  it("BlockingStage3D uses frameloop='demand', capped DPR, and targeted invalidate() triggers", () => {
    const source = readRepo(
      "app/[tenant]/(main)/production/[id]/blocking/BlockingStage3D.tsx"
    );
    assert.match(source, /frameloop="demand"/);
    assert.match(source, /dpr=\{\[1, 1\.5\]\}/);
    assert.equal(source.includes("dpr={[1, 2]}"), false);
    assert.match(source, /onChange=\{handleOrbitChange\}/);
    assert.match(source, /ANIMATED_FIXTURE_EFFECTS/);
    assert.match(source, /"thunderstorm"/);
    assert.match(source, /"strobe"/);
    assert.match(source, /"pulse"/);
    assert.match(source, /"candle-flicker"/);
    assert.match(source, /StageDemandInvalidator/);
    assert.match(source, /isPlaying,\s*isScrubbing,/);
  });

  it("tickets checkout route logs errors server-side and returns a generic 500 message", () => {
    const source = readRepo("app/api/tickets/checkout/route.ts");
    assert.match(source, /console\.error\("\[Tickets Checkout\] Error:", err\)/);
    assert.equal(source.includes("err.message"), false);
    assert.match(source, /Unable to start ticket checkout/);
  });

  it("stripe webhook automatically refunds paid ticket orders on seat or promo-cap conflicts", () => {
    const source = readRepo("app/api/webhooks/stripe/route.ts");
    assert.match(source, /async function issueConflictAutoRefund/);
    assert.match(source, /stripe\.refunds\.create\(/);
    assert.match(source, /payment_intent: params\.paymentIntentId/);
    const calls = source.match(/await issueConflictAutoRefund\(/g) || [];
    assert.equal(calls.length, 2, "Both payment_intent.succeeded and checkout.session.completed must auto-refund conflicts");
  });
});
