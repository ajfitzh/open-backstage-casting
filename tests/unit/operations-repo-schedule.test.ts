import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  getProductionEventsPg,
  getScenesForShowClientPg,
  getScenesPg,
  getSlotsForShowClientPg,
  saveScheduleBatchPg,
  updateSceneLoadsPg,
  updateSceneStatusPg,
} from "../../app/lib/db/operations-repo";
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
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Annie" };
const baseScene = {
  id: 30,
  baserowId: 300,
  organizationId: 1,
  sceneName: "Act 1 Scene 1",
  sceneType: "Scene",
  act: "Act 1",
  sortOrder: 1,
  musicStatus: "done",
  danceStatus: "in_progress",
  blockingStatus: "new",
  musicLoad: 2,
  danceLoad: 3,
  blockingLoad: 4,
};
const baseEvent = {
  id: 40,
  baserowId: 400,
  organizationId: 1,
  eventDate: "2026-06-01",
  startTime: "17:00",
  endTime: "19:00",
  eventType: "Rehearsal",
  isRequired: true,
  notes: "Notes",
};

test("scene, event, and slot reads", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getScenesPg("missing", 200), null);
  assert.equal(await getScenesForShowClientPg("missing", 200), null);
  assert.equal(await getProductionEventsPg("missing", 200), null);
  assert.equal(await getSlotsForShowClientPg("missing", 200), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.deepEqual(await getScenesPg("demo-org", 200), []);
  assert.deepEqual(await getScenesForShowClientPg("demo-org", 200), []);
  assert.deepEqual(await getProductionEventsPg("demo-org", 200), []);
  assert.deepEqual(await getSlotsForShowClientPg("demo-org", 200), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    scenes: [baseScene],
    events: [baseEvent],
    schedule_slots: [
      { id: 50, baserowId: 500, eventId: 40, sceneId: 30, name: "Slot", track: "Music", startTime: "17:00", endTime: "17:30", duration: 30 },
    ],
  });

  assert.equal((await getScenesPg("demo-org", 200))?.length, 1);
  assert.equal((await getScenesPg("demo-org"))?.length, 1);
  assert.equal((await getScenesForShowClientPg("demo-org", 200))?.length, 1);
  assert.equal((await getProductionEventsPg("demo-org", 200))?.length, 1);
  const slots = await getSlotsForShowClientPg("demo-org", 200);
  assert.ok(slots);
  assert.equal(slots[0].sceneName, "Act 1 Scene 1");
});

test("saveScheduleBatchPg, updateSceneLoadsPg, updateSceneStatusPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await saveScheduleBatchPg("missing", 200, [])).success, false);
  assert.equal((await updateSceneLoadsPg("missing", [])).success, false);
  assert.equal((await updateSceneStatusPg("missing", 300, "music", "done")).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    scenes: [baseScene],
    events: [baseEvent],
  });

  const saved = await saveScheduleBatchPg("demo-org", 200, [
    { date: "2026-06-02", sceneId: 300, track: "Blocking", startTime: 17.5, duration: 45 },
    { date: "2026-06-01", existingParentEventId: 400, sceneId: 300, track: "Music", startTime: "18:00" },
  ]);
  assert.equal(saved.success, true);

  assert.equal(
    (await updateSceneLoadsPg("demo-org", [{ id: 300, load: { music: 5, dance: 4, block: 3 } }])).success,
    true
  );
  assert.equal((await updateSceneStatusPg("demo-org", 300, "music", "done")).success, true);
  assert.equal((await updateSceneStatusPg("demo-org", 300, "dance", "done")).success, true);
  assert.equal((await updateSceneStatusPg("demo-org", 300, "block", "done")).success, true);
});
