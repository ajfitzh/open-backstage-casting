import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { GET as listHistory } from "../../app/api/v1/show-history/route.ts";
import { GET as getHistoryDetail } from "../../app/api/v1/show-history/[productionId]/route.ts";
import { GET as getHistoryAsset } from "../../app/api/v1/show-history/asset/route.ts";

describe("show history routes require a member bearer token", () => {
  before(() => {
    process.env.NEXTAUTH_SECRET = process.env.NEXTAUTH_SECRET || "show-history-test-secret";
    process.env.AUTH_SECRET = process.env.AUTH_SECRET || "show-history-test-secret";
  });

  it("rejects unauthenticated list, detail, and asset requests", async () => {
    const list = await listHistory(new NextRequest("https://qa.open-backstage.org/api/v1/show-history"));
    assert.equal(list.status, 401);

    const detail = await getHistoryDetail(
      new NextRequest("https://qa.open-backstage.org/api/v1/show-history/41"),
      { params: Promise.resolve({ productionId: "41" }) }
    );
    assert.equal(detail.status, 401);

    const asset = await getHistoryAsset(
      new NextRequest("https://qa.open-backstage.org/api/v1/show-history/asset?key=tenants/qa/gallery/poster.png")
    );
    assert.equal(asset.status, 401);
  });
});
