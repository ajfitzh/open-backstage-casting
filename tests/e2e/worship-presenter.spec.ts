import { expect, test } from "@playwright/test";

const TENANT = process.env.PLAYWRIGHT_TENANT?.trim() || "e2e-sandbox";
const SERVICE_ID = "e2e-worship-svc";
const CHANNEL_NAME = `staged-present:${TENANT.toLowerCase()}:${SERVICE_ID}`;

test.describe("Worship Presenter Live Loop E2E", () => {
  test("BroadcastChannel sync updates /present/live and /present/lower-third including panic clear", async ({
    context,
  }) => {
    const livePage = await context.newPage();
    const lowerThirdPage = await context.newPage();

    await Promise.all([
      livePage.goto(`/${TENANT}/present/live?serviceId=${encodeURIComponent(SERVICE_ID)}`),
      lowerThirdPage.goto(
        `/${TENANT}/present/lower-third?serviceId=${encodeURIComponent(SERVICE_ID)}`
      ),
    ]);

    // Broadcast a sample service pack + live state from an operator tab on the same origin
    const operatorPage = await context.newPage();
    await operatorPage.goto(`/${TENANT}/present/operator`, { waitUntil: "domcontentloaded" });

    // Dispatch a sample BroadcastChannel PACK_SYNC + STATE_SYNC matching OperatorConsoleClient
    await operatorPage.evaluate(
      ({ channelName, serviceId, tenantSlug }) => {
        const ch = new BroadcastChannel(channelName);
        const now = Date.now();
        const samplePack = {
          version: 1,
          exportedAt: new Date(now).toISOString(),
          tenantSlug,
          organizationName: "Staged E2E",
          service: {
            id: serviceId,
            title: "Sunday Morning E2E",
            date: "2026-12-22",
            items: [],
          },
          theme: {
            fontFamily: "Inter, system-ui, sans-serif",
            textColor: "#fafafa",
            backgroundColor: "#09090b",
          },
          frames: [
            {
              frameId: "frame-1",
              itemIndex: 0,
              itemTitle: "Amazing Grace",
              blockLabel: "Verse 1",
              kind: "lyric",
              lines: ["Amazing grace, how sweet the sound", "That saved a wretch like me"],
            },
          ],
        };

        ch.postMessage({ type: "PACK_SYNC", sender: "operator", pack: samplePack });
        ch.postMessage({
          type: "STATE_SYNC",
          sender: "operator",
          state: {
            tenantSlug,
            serviceId,
            serviceTitle: "Sunday Morning E2E",
            activeFrameIndex: 0,
            activeItemIndex: 0,
            backgroundId: "midnight-blue",
            motionBackgroundUrl: null,
            panic: { clearText: false, blackScreen: false, logoOnly: false },
            alert: null,
            stageNote: null,
            liveTextOverrides: {},
            countdown: { active: false, targetEpochMs: null, label: "" },
            videoTransport: {
              playing: false,
              muted: true,
              volume: 1,
              seekToSec: null,
              seekNonce: 0,
            },
            updatedAt: now,
          },
        });
        ch.close();
      },
      { channelName: CHANNEL_NAME, serviceId: SERVICE_ID, tenantSlug: TENANT }
    );

    // Both receiver screens should reflect the synced lyric line
    await expect(livePage.getByText(/Amazing grace, how sweet the sound/i)).toBeVisible({
      timeout: 5000,
    });
    await expect(lowerThirdPage.getByText(/Amazing grace, how sweet the sound/i)).toBeVisible({
      timeout: 5000,
    });

    // Trigger panic clear control via BroadcastChannel (equivalent to clicking Clear [C])
    await operatorPage.evaluate(
      ({ channelName, serviceId, tenantSlug }) => {
        const ch = new BroadcastChannel(channelName);
        ch.postMessage({
          type: "STATE_SYNC",
          sender: "operator",
          state: {
            tenantSlug,
            serviceId,
            serviceTitle: "Sunday Morning E2E",
            activeFrameIndex: 0,
            activeItemIndex: 0,
            backgroundId: "midnight-blue",
            motionBackgroundUrl: null,
            panic: { clearText: true, blackScreen: false, logoOnly: false },
            alert: null,
            stageNote: null,
            liveTextOverrides: {},
            countdown: { active: false, targetEpochMs: null, label: "" },
            videoTransport: {
              playing: false,
              muted: true,
              volume: 1,
              seekToSec: null,
              seekNonce: 0,
            },
            updatedAt: Date.now(),
          },
        });
        ch.close();
      },
      { channelName: CHANNEL_NAME, serviceId: SERVICE_ID, tenantSlug: TENANT }
    );

    // Lower-third overlay hides its text when panic clear is active
    await expect(lowerThirdPage.getByText(/Amazing grace, how sweet the sound/i)).toBeHidden({
      timeout: 5000,
    });

    await operatorPage.close();
    await livePage.close();
    await lowerThirdPage.close();
  });
});
