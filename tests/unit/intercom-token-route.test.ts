import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  handleIntercomTokenPost,
  readLiveKitServerConfig,
  type IntercomTokenDeps,
  type IntercomTokenUser,
} from "../../app/api/intercom/token/handle-post.ts";

const LIVEKIT_ENV_KEYS = ["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"] as const;

const PUBLISH_BODY = {
  tenantSlug: "cytfred",
  channel: "feed-publish",
  feedKey: "stage",
};

const WATCH_BODY = {
  tenantSlug: "cytfred",
  channel: "feed-watch",
  feedKey: "lobby",
};

function tokenRequest(body: unknown): Request {
  return new Request("http://cytfred.localhost:3001/api/intercom/token", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function withLiveKitEnvUnset<T>(run: () => Promise<T>): Promise<T> {
  const saved = LIVEKIT_ENV_KEYS.map((key) => [key, process.env[key]] as const);
  for (const key of LIVEKIT_ENV_KEYS) {
    delete process.env[key];
  }
  try {
    return await run();
  } finally {
    for (const [key, value] of saved) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

function deps(overrides: Partial<IntercomTokenDeps> = {}): IntercomTokenDeps {
  return {
    getLiveKitConfig: () => readLiveKitServerConfig(process.env),
    getAuthenticatedUser: async () => null,
    getOrganizationBySlug: async () => {
      throw new Error("organization lookup should not run before auth succeeds");
    },
    getUserProfile: async () => {
      throw new Error("profile lookup should not run before auth succeeds");
    },
    isPersonOnShowTeam: async () => {
      throw new Error("show-team lookup should not run before auth succeeds");
    },
    resolveAllowParentStageFeed: async () => {
      throw new Error("production lookup should not run before auth succeeds");
    },
    createAccessToken: async () => {
      throw new Error("LiveKit token must not be minted");
    },
    ...overrides,
  };
}

async function responseBody(response: Response): Promise<{
  error?: string;
  token?: string;
  url?: string;
  roomName?: string;
}> {
  return (await response.json()) as {
    error?: string;
    token?: string;
    url?: string;
    roomName?: string;
  };
}

describe("POST /api/intercom/token", () => {
  it("keeps the route handler from returning 503 before authentication", () => {
    const source = readFileSync(
      fileURLToPath(new URL("../../app/api/intercom/token/route.ts", import.meta.url)),
      "utf8"
    );
    const postFn = source.slice(source.indexOf("export async function POST"));
    assert.match(postFn, /handleIntercomTokenPost\(/);
    assert.equal(postFn.includes("503"), false);
  });

  it("returns 403 and no token for unauthenticated feed requests when LiveKit env is unset", async () => {
    await withLiveKitEnvUnset(async () => {
      assert.equal(readLiveKitServerConfig(process.env), null);

      for (const body of [PUBLISH_BODY, WATCH_BODY]) {
        const response = await handleIntercomTokenPost(tokenRequest(body), deps());
        const payload = await responseBody(response);

        assert.equal(response.status, 403);
        assert.equal(payload.error, "Forbidden");
        assert.equal(payload.token, undefined);
        assert.equal(payload.url, undefined);
        assert.equal(payload.roomName, undefined);
        assert.equal(Object.hasOwn(payload, "token"), false);
      }
    });
  });

  it("returns 403 and no token for an authenticated but unauthorized caller when LiveKit env is unset", async () => {
    await withLiveKitEnvUnset(async () => {
      const parent: IntercomTokenUser = {
        id: "42",
        email: "parent@example.com",
        name: "Pat Parent",
        role: "Parent/Guardian",
      };
      let minted = false;
      const response = await handleIntercomTokenPost(
        tokenRequest(PUBLISH_BODY),
        deps({
          getAuthenticatedUser: async () => parent,
          getOrganizationBySlug: async () => ({ id: 7 }),
          getUserProfile: async () => ({
            id: "42",
            name: "Pat Parent",
            role: "Parent/Guardian",
          }),
          isPersonOnShowTeam: async () => false,
          resolveAllowParentStageFeed: async () => false,
          createAccessToken: async () => {
            minted = true;
            return "should-not-mint";
          },
        })
      );
      const payload = await responseBody(response);

      assert.equal(response.status, 403);
      assert.match(payload.error ?? "", /Forbidden/);
      assert.equal(payload.token, undefined);
      assert.equal(minted, false);

      const watchResponse = await handleIntercomTokenPost(
        tokenRequest(WATCH_BODY),
        deps({
          getAuthenticatedUser: async () => parent,
          getOrganizationBySlug: async () => ({ id: 7 }),
          getUserProfile: async () => ({
            id: "42",
            name: "Pat Parent",
            role: "Parent/Guardian",
          }),
          isPersonOnShowTeam: async () => false,
          resolveAllowParentStageFeed: async () => false,
          createAccessToken: async () => {
            minted = true;
            return "should-not-mint";
          },
        })
      );
      const watchPayload = await responseBody(watchResponse);
      assert.equal(watchResponse.status, 403);
      assert.equal(watchPayload.token, undefined);
      assert.equal(minted, false);
    });
  });

  it("returns 403 when a foreign Admin session only has a parent profile in the target tenant", async () => {
    await withLiveKitEnvUnset(async () => {
      let minted = false;
      const response = await handleIntercomTokenPost(
        tokenRequest(PUBLISH_BODY),
        deps({
          getAuthenticatedUser: async () => ({
            id: "9",
            email: "admin@tenant-a.example",
            name: "Ada Admin",
            role: "Admin",
          }),
          getOrganizationBySlug: async () => ({ id: 7 }),
          getUserProfile: async () => ({
            id: "9",
            name: "Ada Admin",
            role: "Parent/Guardian",
          }),
          isPersonOnShowTeam: async () => false,
          createAccessToken: async () => {
            minted = true;
            return "should-not-mint";
          },
        })
      );
      const payload = await responseBody(response);
      assert.equal(response.status, 403);
      assert.equal(payload.token, undefined);
      assert.equal(minted, false);
    });
  });

  it("returns 403 for an Admin session that has no profile in the target tenant", async () => {
    await withLiveKitEnvUnset(async () => {
      let minted = false;
      const response = await handleIntercomTokenPost(
        tokenRequest(PUBLISH_BODY),
        deps({
          getAuthenticatedUser: async () => ({
            id: "1",
            email: "admin@example.com",
            name: "Ada Admin",
            role: "Admin",
          }),
          getOrganizationBySlug: async () => ({ id: 7 }),
          getUserProfile: async () => null,
          createAccessToken: async () => {
            minted = true;
            return "should-not-mint";
          },
        })
      );
      const payload = await responseBody(response);

      assert.equal(response.status, 403);
      assert.equal(payload.error, "Forbidden");
      assert.equal(payload.token, undefined);
      assert.equal(minted, false);
    });
  });

  it("still returns 503 with no token for a tenant Admin when LiveKit env is unset", async () => {
    await withLiveKitEnvUnset(async () => {
      let minted = false;
      const response = await handleIntercomTokenPost(
        tokenRequest(PUBLISH_BODY),
        deps({
          getAuthenticatedUser: async () => ({
            id: "1",
            email: "admin@example.com",
            name: "Ada Admin",
            role: "Parent/Guardian",
          }),
          getOrganizationBySlug: async () => ({ id: 7 }),
          getUserProfile: async () => ({
            id: "1",
            name: "Ada Admin",
            role: "Admin",
          }),
          createAccessToken: async () => {
            minted = true;
            return "should-not-mint";
          },
        })
      );
      const payload = await responseBody(response);

      assert.equal(response.status, 503);
      assert.equal(payload.error, "Intercom is not configured on this server.");
      assert.equal(payload.token, undefined);
      assert.equal(minted, false);
    });
  });

  it("mints a token for an authorized caller when LiveKit is configured", async () => {
    let minted = false;
    const response = await handleIntercomTokenPost(
      tokenRequest(PUBLISH_BODY),
      deps({
        getLiveKitConfig: () => ({
          url: "wss://livekit.example.test",
          apiKey: "key",
          apiSecret: "secret",
        }),
        getAuthenticatedUser: async () => ({
          id: "1",
          email: "admin@example.com",
          name: "Ada Admin",
          role: "Admin",
        }),
        getOrganizationBySlug: async () => ({ id: 7 }),
        getUserProfile: async () => ({
          id: "1",
          name: "Ada Admin",
          role: "Admin",
        }),
        createAccessToken: async (input) => {
          minted = true;
          assert.equal(input.roomName, "cytfred-feed-stage");
          assert.equal(input.canPublish, true);
          assert.equal(input.canSubscribe, false);
          assert.equal(input.apiKey, "key");
          assert.equal(input.apiSecret, "secret");
          return "signed-token";
        },
      })
    );
    const payload = await responseBody(response);

    assert.equal(response.status, 200);
    assert.equal(payload.token, "signed-token");
    assert.equal(payload.url, "wss://livekit.example.test");
    assert.equal(payload.roomName, "cytfred-feed-stage");
    assert.equal(minted, true);
  });
});
