import { describe, it, before } from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";
import { createMobileAccessToken } from "../../app/lib/mobile-bearer.ts";
import { MobileAuthError } from "../../app/lib/mobile-bearer.ts";
import { GET as listHistory } from "../../app/api/v1/show-history/route.ts";
import { GET as getHistoryDetail } from "../../app/api/v1/show-history/[productionId]/route.ts";
import { GET as getHistoryAsset } from "../../app/api/v1/show-history/asset/route.ts";
import { GET as getActorHistory } from "../../app/api/v1/show-history/actors/[personId]/route.ts";
import { GET as getRoleHistory } from "../../app/api/v1/show-history/roles/route.ts";
import {
  handleActorHistory,
  handleRoleHistory,
  handleShowHistoryAsset,
} from "../../app/lib/show-history-handlers.ts";
import {
  getMemberActorHistoryPg,
  getMemberRoleHistoryPg,
  getMemberShowHistoryDetailPg,
  listMemberShowHistoryPg,
} from "../../app/lib/db/show-history-repo.ts";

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

    const actor = await getActorHistory(
      new NextRequest("https://qa.open-backstage.org/api/v1/show-history/actors/12"),
      { params: Promise.resolve({ personId: "12" }) }
    );
    assert.equal(actor.status, 401);

    const role = await getRoleHistory(
      new NextRequest(
        "https://qa.open-backstage.org/api/v1/show-history/roles?title=The%20Paper%20Lantern&role=Narrator"
      )
    );
    assert.equal(role.status, 401);
  });

  it("denies a signed-in non-member and returns org-scoped actor and role history", async () => {
    const token = createMobileAccessToken({
      email: "parent@qa.test",
      name: "Pat Parent",
      tenant: "qa",
      role: "Parent",
      scope: "parent",
    });
    const authed = (url: string) =>
      new NextRequest(url, { headers: { authorization: `Bearer ${token}` } });

    const denied = await handleActorHistory(
      authed("https://qa.open-backstage.org/api/v1/show-history/actors/501"),
      { params: Promise.resolve({ personId: "501" }) },
      {
        requireMember: async () => {
          throw new MobileAuthError(
            "Show history is available to members of this organization.",
            403
          );
        },
      }
    );
    assert.equal(denied.status, 403);

    const actor = await handleActorHistory(
      authed("https://qa.open-backstage.org/api/v1/show-history/actors/501"),
      { params: Promise.resolve({ personId: "501" }) },
      {
        requireMember: async () => ({
          bearer: {
            purpose: "mobile-access",
            email: "parent@qa.test",
            name: "Pat Parent",
            tenant: "qa",
            role: "Parent",
            scope: "parent",
            productionId: null,
            exp: 0,
            iat: 0,
          },
          organizationId: 1,
          orgName: "QA",
        }),
        loadHistory: async () => ({
          personId: 501,
          name: "Remy Adler",
          items: [
            {
              assignmentId: 90,
              productionId: 41,
              title: "Starlight Revue",
              season: "2024-2025",
              year: 2024,
              role: "Host",
            },
          ],
          nextCursor: null,
        }),
      }
    );
    assert.equal(actor.status, 200);
    const actorBody = await actor.json();
    assert.equal(actorBody.tenant, "qa");
    assert.equal(actorBody.items[0].role, "Host");

    const missing = await handleActorHistory(
      authed("https://qa.open-backstage.org/api/v1/show-history/actors/999"),
      { params: Promise.resolve({ personId: "999" }) },
      {
        requireMember: async () => ({
          bearer: {
            purpose: "mobile-access",
            email: "parent@qa.test",
            name: "Pat Parent",
            tenant: "qa",
            role: "Parent",
            scope: "parent",
            productionId: null,
            exp: 0,
            iat: 0,
          },
          organizationId: 1,
          orgName: "QA",
        }),
        loadHistory: async () => null,
      }
    );
    assert.equal(missing.status, 404);

    const role = await handleRoleHistory(
      authed(
        "https://qa.open-backstage.org/api/v1/show-history/roles?title=The%20Paper%20Lantern&role=Narrator"
      ),
      {
        requireMember: async () => ({
          bearer: {
            purpose: "mobile-access",
            email: "parent@qa.test",
            name: "Pat Parent",
            tenant: "qa",
            role: "Parent",
            scope: "parent",
            productionId: null,
            exp: 0,
            iat: 0,
          },
          organizationId: 1,
          orgName: "QA",
        }),
        loadHistory: async () => ({
          title: "The Paper Lantern",
          role: "Narrator",
          items: [
            {
              assignmentId: 12,
              personId: 601,
              actorName: "Riley Chen",
              productionId: 22,
              title: "The Paper Lantern",
              season: "2017-2018",
              year: 2018,
            },
          ],
          nextCursor: null,
        }),
      }
    );
    assert.equal(role.status, 200);
    const roleBody = await role.json();
    assert.equal(roleBody.items.length, 1);

    const member = async () => ({
      bearer: {
        purpose: "mobile-access" as const,
        email: "parent@qa.test",
        name: "Pat Parent",
        tenant: "qa",
        role: "Parent",
        scope: "parent" as const,
        productionId: null,
        exp: 0,
        iat: 0,
      },
      organizationId: 1,
      orgName: "QA",
    });

    const missingKey = await handleShowHistoryAsset(
      authed("https://qa.open-backstage.org/api/v1/show-history/asset"),
      { requireMember: member }
    );
    assert.equal(missingKey.status, 400);

    const crossTenant = await handleShowHistoryAsset(
      authed(
        "https://qa.open-backstage.org/api/v1/show-history/asset?key=tenants/cytfred/gallery/poster.png"
      ),
      { requireMember: member }
    );
    assert.equal(crossTenant.status, 404);

    const previousBucket = process.env.DO_SPACES_BUCKET;
    delete process.env.DO_SPACES_BUCKET;
    const unconfigured = await handleShowHistoryAsset(
      authed(
        "https://qa.open-backstage.org/api/v1/show-history/asset?key=tenants/qa/gallery/poster.png"
      ),
      { requireMember: member }
    );
    if (previousBucket) process.env.DO_SPACES_BUCKET = previousBucket;
    assert.equal(unconfigured.status, 503);
  });

  it("does not query history tables until a database is configured", async () => {
    const previous = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    await assert.rejects(() => listMemberShowHistoryPg("qa", { limit: 8, cursor: null }));
    await assert.rejects(() => getMemberShowHistoryDetailPg("qa", 41));
    await assert.rejects(() =>
      getMemberActorHistoryPg("qa", 501, { limit: 8, cursor: null })
    );
    await assert.rejects(() =>
      getMemberRoleHistoryPg("qa", "The Paper Lantern", "Narrator", { limit: 8, cursor: null })
    );
    if (previous) process.env.DATABASE_URL = previous;
  });
});
