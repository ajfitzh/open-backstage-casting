import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  handleIntercomFeedsGet,
  handleIntercomTokenPost,
  readLiveKitServerConfig,
  type IntercomFeedsDeps,
  type IntercomTokenDeps,
  type IntercomTokenUser,
} from "../../app/api/intercom/token/handle-post.ts";
import { validateHostBoundTenant } from "../../app/lib/tenant-server.ts";
import type { FeedKey } from "../../app/lib/permissions.ts";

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

function tokenRequest(
  body: unknown,
  url = "http://cytfred.localhost:3001/api/intercom/token",
  hostHeader?: string
): Request {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (hostHeader !== undefined) {
    headers.host = hostHeader;
  }
  return new Request(url, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

function feedsRequest(
  tenantSlug?: string,
  baseUrl = "http://cytfred.localhost:3001/api/intercom/feeds",
  hostHeader?: string
): Request {
  const url =
    tenantSlug === undefined
      ? baseUrl
      : `${baseUrl}?tenantSlug=${encodeURIComponent(tenantSlug)}`;
  const headers: Record<string, string> = {};
  if (hostHeader !== undefined) {
    headers.host = hostHeader;
  }
  return new Request(url, {
    method: "GET",
    headers,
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

function feedsDeps(overrides: Partial<IntercomFeedsDeps> = {}): IntercomFeedsDeps {
  return {
    getLiveKitConfig: () => {
      throw new Error("LiveKit config must not be read before authorization succeeds");
    },
    getAuthenticatedUser: async () => null,
    getOrganizationBySlug: async () => {
      throw new Error("organization lookup should not run before auth succeeds");
    },
    getUserProfile: async () => {
      throw new Error("profile lookup should not run before auth succeeds");
    },
    listRooms: async () => {
      throw new Error("LiveKit rooms must not be queried before authorization succeeds");
    },
    ...overrides,
  };
}

async function responseBody(response: Response): Promise<{
  error?: string;
  token?: string;
  url?: string;
  roomName?: string;
  activeFeeds?: FeedKey[];
}> {
  return (await response.json()) as {
    error?: string;
    token?: string;
    url?: string;
    roomName?: string;
    activeFeeds?: FeedKey[];
  };
}

function assertNoSecretLeakage(payload: unknown) {
  const serialized = JSON.stringify(payload);
  assert.equal(serialized.includes("secret"), false);
  assert.equal(serialized.includes("apiKey"), false);
  assert.equal(serialized.includes("apiSecret"), false);
  assert.equal(serialized.includes("wss://"), false);
  assert.equal(serialized.includes("livekit.example.test"), false);
}

describe("validateHostBoundTenant", () => {
  it("accepts matching workspace host and supplied tenantSlug in dev and production", () => {
    const devReq = new Request("http://cytfred.localhost:3001/api/intercom/token", {
      headers: { host: "cytfred.localhost:3001" },
    });
    assert.deepEqual(validateHostBoundTenant(devReq, "CytFred"), {
      ok: true,
      tenantSlug: "cytfred",
    });
  });

  it("rejects missing, malformed, main-domain, and unknown hosts with 400", () => {
    for (const badSlug of ["", "   ", "-bad", "bad_slug", "a".repeat(64), null, undefined, 42]) {
      const req = new Request("http://cytfred.localhost:3001/api/intercom/token", {
        headers: { host: "cytfred.localhost:3001" },
      });
      const res = validateHostBoundTenant(req, badSlug);
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.status, 400);
    }

    for (const [url, host] of [
      ["http://localhost:3001/api/intercom/token", "localhost:3001"],
      ["http://www.localhost:3001/api/intercom/token", "www.localhost:3001"],
      ["https://open-backstage.org/api/intercom/token", "open-backstage.org"],
      ["https://www.open-backstage.org/api/intercom/token", "www.open-backstage.org"],
      ["https://example.com/api/intercom/token", "example.com"],
    ] as const) {
      const req = new Request(url, { headers: { host } });
      const res = validateHostBoundTenant(req, "cytfred");
      assert.equal(res.ok, false);
      if (!res.ok) assert.equal(res.status, 400);
    }
  });

  it("rejects cross-tenant host vs payload mismatch with 403", () => {
    const req = new Request("http://cytfred.localhost:3001/api/intercom/token", {
      headers: { host: "cytfred.localhost:3001" },
    });
    const res = validateHostBoundTenant(req, "cythouston");
    assert.deepEqual(res, {
      ok: false,
      status: 403,
      error: "Forbidden: tenantSlug does not match the request host.",
    });
  });
});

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

  it("rejects Tenant A host with Tenant B body tenantSlug before auth, org lookup, or token generation", async () => {
    let authCalled = false;
    let configRead = false;
    const response = await handleIntercomTokenPost(
      tokenRequest(
        { tenantSlug: "cythouston", channel: "crew-comms" },
        "http://cytfred.localhost:3001/api/intercom/token",
        "cytfred.localhost:3001"
      ),
      deps({
        getLiveKitConfig: () => {
          configRead = true;
          return { url: "wss://livekit.example.test", apiKey: "key", apiSecret: "secret" };
        },
        getAuthenticatedUser: async () => {
          authCalled = true;
          return { id: "1", email: "admin@cytfred.org", name: "Admin", role: "Admin" };
        },
      })
    );
    const payload = await responseBody(response);

    assert.equal(response.status, 403);
    assert.match(payload.error ?? "", /does not match the request host/i);
    assert.equal(payload.token, undefined);
    assert.equal(authCalled, false);
    assert.equal(configRead, false);
    assertNoSecretLeakage(payload);
  });

  it("rejects missing, malformed, or main-domain host context before auth or LiveKit access", async () => {
    for (const [url, host, body] of [
      ["http://localhost:3001/api/intercom/token", "localhost:3001", PUBLISH_BODY],
      ["http://www.localhost:3001/api/intercom/token", "www.localhost:3001", PUBLISH_BODY],
      ["https://open-backstage.org/api/intercom/token", "open-backstage.org", PUBLISH_BODY],
      ["https://example.com/api/intercom/token", "example.com", PUBLISH_BODY],
      [
        "http://cytfred.localhost:3001/api/intercom/token",
        "cytfred.localhost:3001",
        { tenantSlug: "", channel: "crew-comms" },
      ],
    ] as const) {
      let configRead = false;
      const response = await handleIntercomTokenPost(
        tokenRequest(body, url, host),
        deps({
          getLiveKitConfig: () => {
            configRead = true;
            return null;
          },
        })
      );
      const payload = await responseBody(response);
      assert.equal(response.status, 400);
      assert.equal(payload.token, undefined);
      assert.equal(configRead, false);
      assertNoSecretLeakage(payload);
    }
  });

  it("returns 404 for unknown tenant before consulting LiveKit config", async () => {
    let configRead = false;
    const response = await handleIntercomTokenPost(
      tokenRequest(PUBLISH_BODY),
      deps({
        getLiveKitConfig: () => {
          configRead = true;
          return { url: "wss://livekit.example.test", apiKey: "key", apiSecret: "secret" };
        },
        getAuthenticatedUser: async () => ({
          id: "1",
          email: "admin@example.com",
          name: "Ada Admin",
          role: "Admin",
        }),
        getOrganizationBySlug: async () => null,
      })
    );
    const payload = await responseBody(response);

    assert.equal(response.status, 404);
    assert.equal(payload.error, "Tenant not found.");
    assert.equal(configRead, false);
    assertNoSecretLeakage(payload);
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
        assertNoSecretLeakage(payload);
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
      let configRead = false;
      const response = await handleIntercomTokenPost(
        tokenRequest(PUBLISH_BODY),
        deps({
          getLiveKitConfig: () => {
            configRead = true;
            return null;
          },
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
      assert.equal(configRead, false);
      assertNoSecretLeakage(payload);

      const watchResponse = await handleIntercomTokenPost(
        tokenRequest(WATCH_BODY),
        deps({
          getLiveKitConfig: () => {
            configRead = true;
            return null;
          },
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
      assert.equal(configRead, false);
      assertNoSecretLeakage(watchPayload);
    });
  });

  it("returns 403 when a foreign Admin or Staff session only has a parent profile in the target tenant", async () => {
    await withLiveKitEnvUnset(async () => {
      for (const foreignSessionRole of ["Admin", "Executive Director", "Staff", "Director"]) {
        let minted = false;
        let configRead = false;
        const response = await handleIntercomTokenPost(
          tokenRequest(PUBLISH_BODY),
          deps({
            getLiveKitConfig: () => {
              configRead = true;
              return null;
            },
            getAuthenticatedUser: async () => ({
              id: "9",
              email: "admin@tenant-a.example",
              name: "Ada Admin",
              role: foreignSessionRole,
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
        assert.equal(configRead, false);
        assertNoSecretLeakage(payload);
      }
    });
  });

  it("returns 403 for an Admin or Staff session that has no profile in the target tenant", async () => {
    await withLiveKitEnvUnset(async () => {
      for (const sessionRole of ["Admin", "Executive Director", "Staff", "Parent/Guardian"]) {
        let minted = false;
        let configRead = false;
        const response = await handleIntercomTokenPost(
          tokenRequest(PUBLISH_BODY),
          deps({
            getLiveKitConfig: () => {
              configRead = true;
              return null;
            },
            getAuthenticatedUser: async () => ({
              id: "1",
              email: "user@example.com",
              name: "User",
              role: sessionRole,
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
        assert.equal(configRead, false);
        assertNoSecretLeakage(payload);
      }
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
      assertNoSecretLeakage(payload);
    });
  });

  it("mints a token for an authorized tenant member when LiveKit is configured", async () => {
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
          role: "Guest",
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

  it("allows platform SuperAdmin to mint a token on a valid host-bound tenant even without a tenant profile", async () => {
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
          id: "99",
          email: "superadmin@open-backstage.org",
          name: "Platform Operator",
          role: "SuperAdmin",
        }),
        getOrganizationBySlug: async () => ({ id: 7 }),
        getUserProfile: async () => null,
        createAccessToken: async (input) => {
          minted = true;
          assert.equal(input.roomName, "cytfred-feed-stage");
          return "superadmin-token";
        },
      })
    );
    const payload = await responseBody(response);

    assert.equal(response.status, 200);
    assert.equal(payload.token, "superadmin-token");
    assert.equal(payload.roomName, "cytfred-feed-stage");
    assert.equal(minted, true);
  });
});

describe("GET /api/intercom/feeds", () => {
  it("wires route.ts GET through handleIntercomFeedsGet", () => {
    const source = readFileSync(
      fileURLToPath(new URL("../../app/api/intercom/feeds/route.ts", import.meta.url)),
      "utf8"
    );
    assert.match(source, /handleIntercomFeedsGet\(/);
  });

  it("rejects Tenant A host with Tenant B query tenantSlug before auth, org lookup, or room listing", async () => {
    let authCalled = false;
    let configRead = false;
    let roomsListed = false;

    const response = await handleIntercomFeedsGet(
      feedsRequest(
        "cythouston",
        "http://cytfred.localhost:3001/api/intercom/feeds",
        "cytfred.localhost:3001"
      ),
      feedsDeps({
        getLiveKitConfig: () => {
          configRead = true;
          return { url: "wss://livekit.example.test", apiKey: "key", apiSecret: "secret" };
        },
        getAuthenticatedUser: async () => {
          authCalled = true;
          return { id: "1", email: "admin@cytfred.org", name: "Admin", role: "Admin" };
        },
        listRooms: async () => {
          roomsListed = true;
          return [];
        },
      })
    );
    const payload = await responseBody(response);

    assert.equal(response.status, 403);
    assert.match(payload.error ?? "", /does not match the request host/i);
    assert.equal(payload.activeFeeds, undefined);
    assert.equal(authCalled, false);
    assert.equal(configRead, false);
    assert.equal(roomsListed, false);
    assertNoSecretLeakage(payload);
  });

  it("rejects missing, malformed, or main-domain host context on feeds route before auth or LiveKit access", async () => {
    for (const [slug, url, host] of [
      [undefined, "http://cytfred.localhost:3001/api/intercom/feeds", "cytfred.localhost:3001"],
      ["", "http://cytfred.localhost:3001/api/intercom/feeds", "cytfred.localhost:3001"],
      ["cytfred", "http://localhost:3001/api/intercom/feeds", "localhost:3001"],
      ["cytfred", "http://www.localhost:3001/api/intercom/feeds", "www.localhost:3001"],
      ["cytfred", "https://open-backstage.org/api/intercom/feeds", "open-backstage.org"],
      ["cytfred", "https://example.com/api/intercom/feeds", "example.com"],
    ] as const) {
      let configRead = false;
      const response = await handleIntercomFeedsGet(
        feedsRequest(slug, url, host),
        feedsDeps({
          getLiveKitConfig: () => {
            configRead = true;
            return null;
          },
        })
      );
      const payload = await responseBody(response);
      assert.equal(response.status, 400);
      assert.equal(payload.activeFeeds, undefined);
      assert.equal(configRead, false);
      assertNoSecretLeakage(payload);
    }
  });

  it("denies unauthenticated callers and callers without a target-tenant profile before reading LiveKit config", async () => {
    const unauthRes = await handleIntercomFeedsGet(feedsRequest("cytfred"), feedsDeps());
    const unauthPayload = await responseBody(unauthRes);
    assert.equal(unauthRes.status, 403);
    assert.equal(unauthPayload.error, "Forbidden");
    assert.equal(unauthPayload.activeFeeds, undefined);
    assertNoSecretLeakage(unauthPayload);

    for (const foreignRole of ["Admin", "Executive Director", "Staff", "Parent/Guardian"]) {
      let configRead = false;
      let roomsListed = false;
      const response = await handleIntercomFeedsGet(
        feedsRequest("cytfred"),
        feedsDeps({
          getLiveKitConfig: () => {
            configRead = true;
            return { url: "wss://livekit.example.test", apiKey: "key", apiSecret: "secret" };
          },
          getAuthenticatedUser: async () => ({
            id: "5",
            email: "foreign@tenant-a.example",
            name: "Foreign User",
            role: foreignRole,
          }),
          getOrganizationBySlug: async () => ({ id: 7 }),
          getUserProfile: async () => null,
          listRooms: async () => {
            roomsListed = true;
            return [{ name: "cytfred-feed-stage", numPublishers: 1, numParticipants: 2 }];
          },
        })
      );
      const payload = await responseBody(response);

      assert.equal(response.status, 403);
      assert.equal(payload.error, "Forbidden");
      assert.equal(payload.activeFeeds, undefined);
      assert.equal(configRead, false);
      assert.equal(roomsListed, false);
      assertNoSecretLeakage(payload);
    }
  });

  it("returns 404 when target organization does not exist before reading LiveKit config", async () => {
    let configRead = false;
    const response = await handleIntercomFeedsGet(
      feedsRequest("cytfred"),
      feedsDeps({
        getLiveKitConfig: () => {
          configRead = true;
          return { url: "wss://livekit.example.test", apiKey: "key", apiSecret: "secret" };
        },
        getAuthenticatedUser: async () => ({
          id: "1",
          email: "member@cytfred.org",
          name: "Member",
          role: "Parent/Guardian",
        }),
        getOrganizationBySlug: async () => null,
      })
    );
    const payload = await responseBody(response);

    assert.equal(response.status, 404);
    assert.equal(payload.error, "Tenant not found.");
    assert.equal(configRead, false);
    assertNoSecretLeakage(payload);
  });

  it("returns active feeds for a valid target-tenant member and for a platform SuperAdmin", async () => {
    let queriedRooms: string[] = [];
    const memberRes = await handleIntercomFeedsGet(
      feedsRequest("cytfred"),
      feedsDeps({
        getLiveKitConfig: () => ({
          url: "wss://livekit.example.test",
          apiKey: "key",
          apiSecret: "secret",
        }),
        getAuthenticatedUser: async () => ({
          id: "12",
          email: "parent@cytfred.org",
          name: "Pat Parent",
          role: "Guest",
        }),
        getOrganizationBySlug: async () => ({ id: 7 }),
        getUserProfile: async () => ({
          id: "12",
          name: "Pat Parent",
          role: "Parent/Guardian",
        }),
        listRooms: async (httpUrl, apiKey, apiSecret, roomNames) => {
          assert.equal(httpUrl, "https://livekit.example.test");
          assert.equal(apiKey, "key");
          assert.equal(apiSecret, "secret");
          queriedRooms = roomNames;
          return [
            { name: "cytfred-feed-stage", numPublishers: 1, numParticipants: 3 },
            { name: "cytfred-feed-lobby", numPublishers: 0, numParticipants: 2 },
            { name: "cytfred-feed-exterior", numParticipants: 1 },
          ];
        },
      })
    );
    const memberPayload = await responseBody(memberRes);

    assert.equal(memberRes.status, 200);
    assert.deepEqual(queriedRooms, [
      "cytfred-feed-stage",
      "cytfred-feed-lobby",
      "cytfred-feed-exterior",
    ]);
    assert.deepEqual(memberPayload.activeFeeds, ["stage", "exterior"]);
    assertNoSecretLeakage(memberPayload);

    const superAdminRes = await handleIntercomFeedsGet(
      feedsRequest("cytfred"),
      feedsDeps({
        getLiveKitConfig: () => ({
          url: "wss://livekit.example.test",
          apiKey: "key",
          apiSecret: "secret",
        }),
        getAuthenticatedUser: async () => ({
          id: "99",
          email: "superadmin@open-backstage.org",
          name: "SuperAdmin",
          role: "SuperAdmin",
        }),
        getOrganizationBySlug: async () => ({ id: 7 }),
        getUserProfile: async () => null,
        listRooms: async () => [
          { name: "cytfred-feed-lobby", numPublishers: 1, numParticipants: 1 },
        ],
      })
    );
    const superAdminPayload = await responseBody(superAdminRes);

    assert.equal(superAdminRes.status, 200);
    assert.deepEqual(superAdminPayload.activeFeeds, ["lobby"]);
    assertNoSecretLeakage(superAdminPayload);
  });
});
