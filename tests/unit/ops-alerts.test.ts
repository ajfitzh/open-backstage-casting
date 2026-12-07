import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  OpsAlertRateLimiter,
  buildOpsAlertWebhookPayload,
  deriveOpsAlertFingerprint,
  formatOpsAlertMessage,
  sendOpsAlert,
} from "../../app/lib/ops-alerts.ts";

describe("Milestone Ops-3 — Lightweight Ops Alerting", () => {
  it("formats concise Discord/Slack dual-compatible payloads with metadata and redacted secrets", () => {
    const payload = buildOpsAlertWebhookPayload({
      source: "stripe-webhook",
      severity: "error",
      title: "Ticket checkout fulfillment failed",
      message: "Database connection refused",
      timestamp: new Date(Date.UTC(2026, 11, 6, 12, 30, 0)),
      metadata: {
        tenant: "cytfred",
        orderId: 42,
        apiKey: "sk_live_should_not_appear",
        webhookSecret: "whsec_secret_value",
        emptyVal: "",
        undefVal: undefined,
      },
    });

    assert.equal(payload.content, payload.text);
    assert.match(payload.content, /^\[ERROR\] \[stripe-webhook\] Ticket checkout fulfillment failed/);
    assert.match(payload.content, /Database connection refused/);
    assert.match(payload.content, /tenant=cytfred/);
    assert.match(payload.content, /orderId=42/);
    assert.match(payload.content, /apiKey=\[REDACTED\]/);
    assert.match(payload.content, /webhookSecret=\[REDACTED\]/);
    assert.equal(payload.content.includes("sk_live_should_not_appear"), false);
    assert.equal(payload.content.includes("whsec_secret_value"), false);
    assert.match(payload.content, /Time: 2026-12-06T12:30:00\.000Z/);
  });

  it("truncates oversized messages to stay safely under Discord's 2000-char limit", () => {
    const hugeMessage = "x".repeat(3_500);
    const formatted = formatOpsAlertMessage({
      source: "next-server",
      title: "Unhandled 500",
      message: hugeMessage,
      timestamp: "2026-12-06T12:00:00.000Z",
    });

    assert.ok(formatted.length <= 1_900);
    assert.match(formatted, /…/);
  });

  it("derives deterministic fingerprints from explicit fingerprint or source+title", () => {
    assert.equal(
      deriveOpsAlertFingerprint({ source: "next-server", title: "500 /tickets" }),
      "next-server:500 /tickets"
    );
    assert.equal(
      deriveOpsAlertFingerprint({
        source: "next-server",
        title: "500 /tickets",
        fingerprint: "custom-key",
      }),
      "custom-key"
    );
  });

  it("enforces per-fingerprint cooldown and resets after window elapses", () => {
    let nowMs = 1_000_000;
    const limiter = new OpsAlertRateLimiter({
      cooldownMs: 60_000,
      globalWindowMs: 60_000,
      maxGlobalPerWindow: 10,
      now: () => nowMs,
    });

    assert.equal(limiter.allow("next-500:/tickets"), true);
    assert.equal(limiter.allow("next-500:/tickets"), false);

    // Distinct fingerprint is allowed immediately
    assert.equal(limiter.allow("stripe:refund-fail"), true);
    assert.equal(limiter.allow("stripe:refund-fail"), false);

    // Still within 60s cooldown
    nowMs += 59_999;
    assert.equal(limiter.allow("next-500:/tickets"), false);

    // Cooldown elapsed
    nowMs += 1;
    assert.equal(limiter.allow("next-500:/tickets"), true);
  });

  it("enforces global burst cap across distinct fingerprints", () => {
    let nowMs = 5_000_000;
    const limiter = new OpsAlertRateLimiter({
      cooldownMs: 60_000,
      globalWindowMs: 60_000,
      maxGlobalPerWindow: 3,
      now: () => nowMs,
    });

    assert.equal(limiter.allow("err-1"), true);
    assert.equal(limiter.allow("err-2"), true);
    assert.equal(limiter.allow("err-3"), true);
    // 4th distinct alert within the same window is suppressed by global cap
    assert.equal(limiter.allow("err-4"), false);

    // After the global window elapses, new alerts are permitted again
    nowMs += 60_001;
    assert.equal(limiter.allow("err-4"), true);
  });

  it("no-ops safely without invoking fetch when OPS_ALERT_WEBHOOK_URL is unset", async () => {
    let called = false;
    const result = await sendOpsAlert(
      {
        source: "test",
        title: "No webhook configured",
        message: "Should not send",
      },
      {
        webhookUrl: "",
        fetchImpl: (async () => {
          called = true;
          return new Response(null, { status: 204 });
        }) as typeof fetch,
      }
    );

    assert.equal(called, false);
    assert.deepEqual(result, { sent: false, reason: "unconfigured" });
  });

  it("dispatches JSON POST payload and rate-limits duplicate calls", async () => {
    let nowMs = 10_000;
    const limiter = new OpsAlertRateLimiter({
      cooldownMs: 30_000,
      now: () => nowMs,
    });

    const requests: Array<{ url: string; body: string }> = [];
    const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
      requests.push({
        url: String(input),
        body: String(init?.body ?? ""),
      });
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    const first = await sendOpsAlert(
      {
        source: "stripe-webhook",
        title: "Fulfillment failed",
        message: "Order #99 failed",
        fingerprint: "order-99",
      },
      {
        webhookUrl: "https://hooks.example.test/ops",
        fetchImpl: fakeFetch,
        rateLimiter: limiter,
      }
    );
    assert.deepEqual(first, { sent: true, status: 204 });
    assert.equal(requests.length, 1);

    const parsedBody = JSON.parse(requests[0].body);
    assert.equal(parsedBody.content, parsedBody.text);
    assert.match(parsedBody.content, /Fulfillment failed/);

    const duplicate = await sendOpsAlert(
      {
        source: "stripe-webhook",
        title: "Fulfillment failed",
        message: "Order #99 failed again",
        fingerprint: "order-99",
      },
      {
        webhookUrl: "https://hooks.example.test/ops",
        fetchImpl: fakeFetch,
        rateLimiter: limiter,
      }
    );
    assert.deepEqual(duplicate, { sent: false, reason: "rate_limited" });
    assert.equal(requests.length, 1);

    nowMs += 30_000;
    const afterCooldown = await sendOpsAlert(
      {
        source: "stripe-webhook",
        title: "Fulfillment failed",
        message: "Order #99 failed after cooldown",
        fingerprint: "order-99",
      },
      {
        webhookUrl: "https://hooks.example.test/ops",
        fetchImpl: fakeFetch,
        rateLimiter: limiter,
      }
    );
    assert.deepEqual(afterCooldown, { sent: true, status: 204 });
    assert.equal(requests.length, 2);
  });

  it("handles non-2xx responses and network errors without throwing", async () => {
    const limiter = new OpsAlertRateLimiter({ cooldownMs: 0 });

    const httpFail = await sendOpsAlert(
      { source: "test", title: "HTTP failure", message: "500 test" },
      {
        webhookUrl: "https://hooks.example.test/ops",
        rateLimiter: limiter,
        fetchImpl: (async () => new Response("bad gateway", { status: 502 })) as typeof fetch,
      }
    );
    assert.deepEqual(httpFail, { sent: false, reason: "http_error", status: 502 });

    const netFail = await sendOpsAlert(
      { source: "test", title: "Network failure", message: "timeout test" },
      {
        webhookUrl: "https://hooks.example.test/ops",
        rateLimiter: limiter,
        fetchImpl: (async () => {
          throw new Error("ECONNRESET");
        }) as typeof fetch,
      }
    );
    assert.deepEqual(netFail, { sent: false, reason: "network_error" });
  });
});
