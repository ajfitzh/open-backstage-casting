import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  getActiveProductionPg,
  getAllShowsPg,
  getAuditionProductionPg,
  getCreativeTeamPg,
  getMasterShowsPg,
  getProductionScriptDocumentPg,
  getSeasonsPg,
  getShowByIdPg,
  getStaffPositionsPg,
  getUserProductionRolePg,
} from "../../app/lib/db/productions-repo";
import { installDbCache } from "./helpers/db-cache-mock";

const originalDatabaseUrl = process.env.DATABASE_URL;
const originalDataBackend = process.env.DATA_BACKEND;
let restoreCache: (() => void) | null = null;

afterEach(() => {
  if (restoreCache) {
    restoreCache();
    restoreCache = null;
  }
  if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
  else process.env.DATABASE_URL = originalDatabaseUrl;
  if (originalDataBackend === undefined) delete process.env.DATA_BACKEND;
  else process.env.DATA_BACKEND = originalDataBackend;
});

const baseOrg = { id: 1, slug: "demo-org", name: "Demo Org" };
const baseProd = {
  id: 20,
  baserowId: 200,
  organizationId: 1,
  title: "Annie",
  status: "Active",
  type: "Musical",
  location: "Main",
  seasonId: 2,
  productionFee: 100,
  openingNight: "2099-08-01",
  closingNight: "2099-08-10",
};

test("shows, active/audition production, script document", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getAllShowsPg("missing"), null);
  assert.equal(await getShowByIdPg("missing", 20), null);
  assert.equal(await getProductionScriptDocumentPg("missing", 20), null);
  assert.equal(await getActiveProductionPg("missing"), null);
  assert.equal(await getAuditionProductionPg("missing"), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [
      { ...baseProd, prod: baseProd, seasonName: "Fall 2026", venueName: "Grand Hall" },
    ],
    production_script_documents: [{ document: { title: "Annie Script", scenes: [] } }],
  });

  assert.equal(await getShowByIdPg("demo-org", 0), null);
  assert.equal(await getProductionScriptDocumentPg("demo-org", -1), null);

  const shows = await getAllShowsPg("demo-org");
  assert.ok(shows);
  assert.equal(shows.length, 1);
  assert.equal(shows[0].title, "Annie");
  assert.equal(shows[0].venue, "Grand Hall");

  const show = await getShowByIdPg("demo-org", 20);
  assert.ok(show);
  assert.equal(show.id, 20);

  const doc = await getProductionScriptDocumentPg("demo-org", 200);
  assert.ok(doc);

  const active = await getActiveProductionPg("demo-org");
  assert.ok(active);
  assert.equal(active.id, 20);

  const audProd = await getAuditionProductionPg("demo-org");
  assert.equal(audProd, null);
});

test("seasons, master shows, staff positions, creative team, user role", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getSeasonsPg("missing"), null);
  assert.equal(await getMasterShowsPg("missing"), null);
  assert.equal(await getStaffPositionsPg("missing"), null);
  assert.equal(await getCreativeTeamPg("missing", 200), null);
  assert.equal(await getUserProductionRolePg("missing", 100, 200), null);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    seasons: [{ id: 2, baserowId: 20, name: "Fall 2026", startDate: "2026-09-01", endDate: "2026-12-01", status: "Active" }],
    productions: [{ ...baseProd, seasonId: 2, count: 3 }],
    master_shows: [{ id: 3, baserowId: 30, title: "Annie" }],
    staff_positions: [{ id: 4, baserowId: 40, roleName: "Director", department: "Creative" }],
    people: [{ id: 10, baserowId: 100, organizationId: 1 }],
    show_team: [
      {
        team: { id: 6, baserowId: 60 },
        personId: 10,
        personBaserowId: 100,
        personName: "Dana Director",
        positionId: 4,
        positionBaserowId: 40,
        positionName: "Director",
        roleName: "Director",
      },
    ],
  });

  const seasons = await getSeasonsPg("demo-org");
  assert.ok(seasons);
  assert.equal(seasons[0].productionCount, 3);

  assert.equal((await getMasterShowsPg("demo-org"))?.length, 1);
  assert.equal((await getStaffPositionsPg("demo-org"))?.length, 1);

  const team = await getCreativeTeamPg("demo-org", 200);
  assert.ok(team);
  assert.equal(team[0].name, "Dana Director");
  assert.equal(team[0].color, "bg-blue-600");

  assert.equal(await getUserProductionRolePg("demo-org", 100, 200), "Director");
});
