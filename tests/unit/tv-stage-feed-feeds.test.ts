import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseStageFeedKey } from "../../app/lib/tv-stage-feed.ts";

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
