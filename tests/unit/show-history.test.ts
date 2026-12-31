import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  compareShowHistoryNewestFirst,
  extractYearFromText,
  isAllowedHistoryMediaUrl,
  isPastProduction,
  isWithinHistoryWindow,
  memberCanReadShowHistory,
  paginateShowHistory,
  parseIsoDate,
  parsePositiveId,
  parseShowHistoryAssetKey,
  parseShowHistoryCursor,
  parseShowHistoryLimit,
  productionYear,
  seasonLabel,
  toShowHistoryClientMediaUrl,
} from "../../app/lib/show-history.ts";
import {
  QA_SHOW_HISTORY_PRODUCTIONS,
  qaShowHistoryPosterUrl,
  starlightRevueCast,
} from "../../app/lib/qa-show-history.ts";

const NOW = new Date("2026-12-30T12:00:00Z");

describe("show history membership gate", () => {
  it("requires a signed-in member of the token organization", () => {
    assert.deepEqual(
      memberCanReadShowHistory({ authenticated: false, memberOfTokenOrg: false }),
      { ok: false, status: 401, error: "Sign in required." }
    );
    assert.deepEqual(
      memberCanReadShowHistory({ authenticated: true, memberOfTokenOrg: false }),
      {
        ok: false,
        status: 403,
        error: "Show history is available to members of this organization.",
      }
    );
    assert.deepEqual(
      memberCanReadShowHistory({ authenticated: true, memberOfTokenOrg: true }),
      { ok: true }
    );
  });
});

describe("show history past-show window", () => {
  it("treats archived and closed-date productions as past", () => {
    assert.equal(isPastProduction({ status: "Archived" }, NOW), true);
    assert.equal(
      isPastProduction(
        { status: "Active", closingNight: "2024-11-10", openingNight: "2024-11-08" },
        NOW
      ),
      true
    );
    assert.equal(
      isPastProduction(
        { status: "In Rehearsal", openingNight: "2027-02-19" },
        NOW
      ),
      false
    );
    assert.equal(isPastProduction({ status: "Upcoming" }, NOW), false);
  });

  it("keeps shows from the last 20 years and undated rows", () => {
    assert.equal(isWithinHistoryWindow(2014, NOW), true);
    assert.equal(isWithinHistoryWindow(2006, NOW), true);
    assert.equal(isWithinHistoryWindow(2005, NOW), false);
    assert.equal(isWithinHistoryWindow(null, NOW), true);
  });

  it("reads year from closing night, then season text", () => {
    assert.equal(
      productionYear({ closingNight: "2019-11-17", seasonName: "2019-2020" }),
      2019
    );
    assert.equal(productionYear({ seasonName: "Spring 2017" }), 2017);
  });
});

describe("show history pagination and media URLs", () => {
  it("pages newest-first ids with a cursor", () => {
    const items = [{ id: 9 }, { id: 7 }, { id: 3 }, { id: 1 }];
    const first = paginateShowHistory(items, { limit: 2, cursor: null });
    assert.deepEqual(first.items.map((item) => item.id), [9, 7]);
    assert.equal(first.nextCursor, 7);
    const second = paginateShowHistory(items, { limit: 2, cursor: 7 });
    assert.deepEqual(second.items.map((item) => item.id), [3, 1]);
    assert.equal(second.nextCursor, null);
  });

  it("sorts by closing night descending", () => {
    const rows = [
      { id: 1, year: 2014, closingNight: "2014-11-09", openingNight: "2014-11-07" },
      { id: 2, year: 2024, closingNight: "2024-11-10", openingNight: "2024-11-08" },
    ];
    rows.sort(compareShowHistoryNewestFirst);
    assert.deepEqual(rows.map((row) => row.id), [2, 1]);
  });

  it("parses limit, cursor, ids, and rewrites private media URLs", () => {
    assert.equal(parseShowHistoryLimit(null), 8);
    assert.equal(parseShowHistoryLimit("50"), 20);
    assert.equal(parseShowHistoryCursor("12"), 12);
    assert.equal(parsePositiveId("0"), null);
    assert.equal(
      toShowHistoryClientMediaUrl("/api/media/tenants/qa/gallery/poster.png"),
      "/api/v1/show-history/asset?key=tenants%2Fqa%2Fgallery%2Fposter.png"
    );
    assert.equal(
      toShowHistoryClientMediaUrl("/qa/show-history/paper-lantern.png"),
      "/qa/show-history/paper-lantern.png"
    );
    assert.equal(parseShowHistoryAssetKey("tenants/qa/gallery/poster.png"), "tenants/qa/gallery/poster.png");
    assert.equal(parseShowHistoryAssetKey("../secret"), null);
  });

  it("covers remaining date, status, and media URL branches", () => {
    assert.equal(parseIsoDate("not-a-date"), null);
    assert.equal(extractYearFromText("no year here"), null);
    assert.equal(productionYear({ openingNight: "2017-04-21" }), 2017);
    assert.equal(seasonLabel({ year: 2014 }), "2014");
    assert.equal(seasonLabel({}), "Past season");
    assert.equal(isAllowedHistoryMediaUrl(""), false);
    assert.equal(isAllowedHistoryMediaUrl("https://cdn.example.test/poster.png"), true);
    assert.equal(isAllowedHistoryMediaUrl("http://cdn.example.test/poster.png"), false);
    assert.equal(toShowHistoryClientMediaUrl(null), null);
    assert.equal(parseShowHistoryLimit("nope"), 8);
    assert.equal(parseShowHistoryCursor("nope"), null);
    assert.equal(
      isPastProduction({ status: "Completed", openingNight: "2010-01-01" }, NOW),
      true
    );
    assert.equal(
      isPastProduction({ status: "Planning", openingNight: "2018-05-01" }, NOW),
      false
    );
    assert.equal(
      isPastProduction({ status: "Closed", openingNight: "2018-05-01" }, NOW),
      true
    );
    assert.equal(parseIsoDate("2020-13-01"), null);
    assert.equal(parseShowHistoryLimit("0"), 8);
    assert.equal(parseShowHistoryCursor("0"), null);
    assert.equal(parseShowHistoryAssetKey("%E0%A4%A"), null);
    assert.equal(parseShowHistoryAssetKey("/abs"), null);
    assert.equal(toShowHistoryClientMediaUrl("   "), null);
    assert.equal(toShowHistoryClientMediaUrl("/api/media/"), null);
    assert.equal(isAllowedHistoryMediaUrl("/api/v1/show-history/asset?key=x"), true);
    assert.equal(seasonLabel({ sessionLabel: "Fall 2014" }), "Fall 2014");
    const undated = [
      { id: 1, year: 2014, closingNight: null, openingNight: null },
      { id: 4, year: 2014, closingNight: null, openingNight: null },
    ];
    undated.sort(compareShowHistoryNewestFirst);
    assert.deepEqual(undated.map((row) => row.id), [4, 1]);
    assert.equal(isPastProduction({ status: "Mystery" }, NOW), false);
  });
});

describe("QA show history stand-in catalog", () => {
  it("uses fictional titles, fake cast names, and local placeholder posters", () => {
    assert.ok(QA_SHOW_HISTORY_PRODUCTIONS.length >= 6);
    assert.equal(starlightRevueCast().length, 40);
    const starlight = QA_SHOW_HISTORY_PRODUCTIONS.find((show) => show.title === "Starlight Revue");
    assert.equal(starlight?.cast.length, 40);
    for (const show of QA_SHOW_HISTORY_PRODUCTIONS) {
      assert.match(qaShowHistoryPosterUrl(show.posterFile), /^\/qa\/show-history\/.+\.png$/);
      assert.ok(show.cast.length >= 3);
      for (const member of show.cast) {
        assert.ok(member.firstName);
        assert.ok(member.roleName);
      }
    }
    const seed = readFileSync("scripts/seed-qa-tenant.ts", "utf8");
    assert.match(seed, /QA_SHOW_HISTORY_PRODUCTIONS/);
    assert.match(seed, /qaShowHistoryPosterUrl/);
  });
});
