import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getTableName } from "drizzle-orm";
import { buildTvStageFeed, parseStageFeedKey } from "../../app/lib/tv-stage-feed.ts";

type DbCache = {
  url: string;
  pool: { end: () => Promise<void> };
  db: unknown;
};

const globalForDb = globalThis as typeof globalThis & {
  __openBackstageDbCache?: DbCache;
};

const FAKE_DB_URL = "postgresql://local:local@127.0.0.1:5432/tv_stage_feed_test";

describe("IOS-17 stage feed camera keys", () => {
  it("defaults unknown camera keys to stage", () => {
    assert.equal(parseStageFeedKey(null), "stage");
    assert.equal(parseStageFeedKey("lobby"), "lobby");
    assert.equal(parseStageFeedKey("EXTERIOR"), "exterior");
    assert.equal(parseStageFeedKey("backstage"), "stage");
  });

  it("keeps the legacy liveKit field and adds a feeds array", () => {
    const source = readFileSync("app/lib/tv-stage-feed.ts", "utf8");
    const route = readFileSync("app/api/v1/tv/stage-feed/route.ts", "utf8");
    const contract = JSON.parse(readFileSync("docs/api-contracts/v1-tv-stage-feed.json", "utf8")) as {
      response: { liveKit: { room: string }; feeds: Array<{ key: string }> };
      disabledResponse: { feeds: unknown[] };
    };
    assert.match(source, /feeds/);
    assert.match(route, /includeAllFeeds: principal\.scope === "staff"/);
    assert.equal(contract.response.liveKit.room, "cytfred-feed-stage");
    assert.equal(contract.response.feeds[0]?.key, "stage");
    assert.deepEqual(contract.disabledResponse.feeds, []);
  });
});

describe("IOS-17 buildTvStageFeed", () => {
  const originalEnv = {
    DATABASE_URL: process.env.DATABASE_URL,
    DATA_BACKEND: process.env.DATA_BACKEND,
    LIVEKIT_URL: process.env.LIVEKIT_URL,
    LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET,
  };
  const previousCache = globalForDb.__openBackstageDbCache;

  afterEach(() => {
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    globalForDb.__openBackstageDbCache = previousCache;
  });

  function installDb(handlers: Record<string, unknown[]>) {
    process.env.DATABASE_URL = FAKE_DB_URL;
    delete process.env.DATA_BACKEND;
    const chain = (table: unknown) => {
      const rows = handlers[getTableName(table as never)] ?? [];
      const api: {
        where: () => typeof api;
        limit: () => Promise<unknown[]>;
        then: Promise<unknown[]>["then"];
      } = {
        where: () => api,
        limit: () => Promise.resolve(rows),
        then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
      };
      return api;
    };
    globalForDb.__openBackstageDbCache = {
      url: FAKE_DB_URL,
      pool: { end: async () => {} },
      db: { select: () => ({ from: (table: unknown) => chain(table) }) },
    };
  }

  it("returns null for invalid tenants, ids, or disabled Postgres", async () => {
    delete process.env.DATABASE_URL;
    assert.equal(await buildTvStageFeed({ tenant: "demo", productionId: 1 }), null);

    process.env.DATABASE_URL = FAKE_DB_URL;
    assert.equal(await buildTvStageFeed({ tenant: "  ", productionId: 1 }), null);
    assert.equal(await buildTvStageFeed({ tenant: "demo", productionId: 0 }), null);
    assert.equal(await buildTvStageFeed({ tenant: "demo", productionId: 1.5 }), null);
  });

  it("returns null when the organization or production is missing", async () => {
    installDb({ organizations: [], productions: [] });
    assert.equal(await buildTvStageFeed({ tenant: "demo", productionId: 9 }), null);

    installDb({
      organizations: [{ id: 1, slug: "demo" }],
      productions: [],
    });
    assert.equal(await buildTvStageFeed({ tenant: "demo", productionId: 9 }), null);
  });

  it("returns a disabled payload when parent watch is off or LiveKit is unset", async () => {
    installDb({
      organizations: [{ id: 1, slug: "demo" }],
      productions: [{ id: 9, organizationId: 1, baserowId: 90, allowParentStageFeed: false }],
    });
    assert.deepEqual(await buildTvStageFeed({ tenant: "Demo", productionId: 9 }), {
      productionId: 9,
      watchEnabled: false,
      liveKit: null,
      feeds: [],
    });

    installDb({
      organizations: [{ id: 1, slug: "demo" }],
      productions: [{ id: 9, organizationId: 1, baserowId: 90, allowParentStageFeed: true }],
    });
    delete process.env.LIVEKIT_URL;
    delete process.env.LIVEKIT_API_KEY;
    delete process.env.LIVEKIT_API_SECRET;
    assert.deepEqual(await buildTvStageFeed({ tenant: "demo", productionId: 9 }), {
      productionId: 9,
      watchEnabled: true,
      liveKit: null,
      feeds: [],
    });
  });

  it("mints a selected feed and can include every live camera", async () => {
    installDb({
      organizations: [{ id: 1, slug: "demo" }],
      productions: [{ id: 9, organizationId: 1, baserowId: 90, allowParentStageFeed: true }],
    });
    process.env.LIVEKIT_URL = "wss://livekit.example.test";
    process.env.LIVEKIT_API_KEY = "devkey";
    process.env.LIVEKIT_API_SECRET = "devsecret-devsecret-devsecret-12";

    const single = await buildTvStageFeed({
      tenant: "demo",
      productionId: 9,
      feed: "lobby",
    });
    assert.equal(single?.watchEnabled, true);
    assert.equal(single?.feeds.length, 1);
    assert.equal(single?.feeds[0]?.key, "lobby");
    assert.equal(single?.feeds[0]?.liveKit?.room, "demo-feed-lobby");
    assert.equal(single?.liveKit?.room, "demo-feed-lobby");
    assert.ok(single?.liveKit?.token);

    const all = await buildTvStageFeed({
      tenant: "demo",
      productionId: 9,
      feed: "exterior",
      includeAllFeeds: true,
    });
    assert.deepEqual(
      all?.feeds.map((feed) => feed.key),
      ["stage", "lobby", "exterior"]
    );
    assert.equal(all?.liveKit?.room, "demo-feed-exterior");
  });
});
