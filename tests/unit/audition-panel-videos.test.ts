import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  bulkCreateAuditionSlotsPg,
  loadCallbackInviteRecipientsPg,
  markCallbackAuditionsNotifiedPg,
  saveAuditionVideoPg,
  saveGroupDanceVideoPg,
  updateAuditionSlotLegacyPg,
  updateCallbackStatusPg,
} from "../../app/lib/db/audition-panel-repo";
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
const baseAud = { id: 5, baserowId: 50, organizationId: 1, productionId: 20, checkedIn: true, callbackStatus: "Group A", callbackNotifiedAt: null as Date | null };
const basePerson = { id: 10, fullName: "Kid One", firstName: "Kid", lastName: "One", email: "kid@example.com", secondaryEmail: "parent@example.com", familyEmail: "fam@example.com" };

test("saveAuditionVideoPg, saveGroupDanceVideoPg, updateCallbackStatusPg, updateAuditionSlotLegacyPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await saveAuditionVideoPg("missing", 50, "dance", "https://v.mp4")).success, false);
  assert.equal((await saveGroupDanceVideoPg("missing", [50], "https://v.mp4")).success, false);
  assert.equal((await updateCallbackStatusPg("missing", 50, true)).success, false);
  assert.equal((await updateAuditionSlotLegacyPg("missing", 50, {}) as { error?: boolean }).error, true);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], auditions: [] });
  assert.equal((await saveAuditionVideoPg("demo-org", 50, "dance", "https://v.mp4")).success, false);
  assert.equal((await saveGroupDanceVideoPg("demo-org", [], "https://v.mp4")).success, false);
  assert.equal((await saveGroupDanceVideoPg("demo-org", [50], "https://v.mp4")).success, false);
  assert.equal((await updateCallbackStatusPg("demo-org", 50, true)).success, false);
  assert.equal((await updateAuditionSlotLegacyPg("demo-org", 50, {}) as { error?: boolean }).error, true);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], auditions: [baseAud] });
  assert.equal((await saveAuditionVideoPg("demo-org", 50, "dance", "https://d.mp4")).success, true);
  assert.equal((await saveAuditionVideoPg("demo-org", 50, "callback", "https://c.mp4")).success, true);
  assert.equal((await saveAuditionVideoPg("demo-org", 50, "audition", "https://a.mp4")).success, true);
  assert.equal((await saveGroupDanceVideoPg("demo-org", [50], "https://gd.mp4")).success, true);
  assert.equal((await updateCallbackStatusPg("demo-org", 50, true, "Principals")).success, true);
  assert.equal((await updateCallbackStatusPg("demo-org", 50, false)).success, true);

  const legacy = await updateAuditionSlotLegacyPg("demo-org", 50, {
    "Vocal Score": 9,
    "Acting Score": 8,
    "Dance Score": 7,
    "Stage Presence Score": 9,
    "Acting Notes": "a",
    "Music Notes": "m",
    "Choreography Notes": "c",
    "Drop-In Notes": "d",
    "Admin Notes": "ad",
    "Dance Video": "https://d.mp4",
    "Audition Video": "https://a.mp4",
    "Callback Video": "https://c.mp4",
  });
  assert.ok(legacy);
});

test("bulkCreateAuditionSlotsPg, loadCallbackInviteRecipientsPg, markCallbackAuditionsNotifiedPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await bulkCreateAuditionSlotsPg("missing", 200, [])).success, false);
  assert.equal((await loadCallbackInviteRecipientsPg("missing", 200, [50])).success, false);
  assert.equal((await markCallbackAuditionsNotifiedPg("missing", [5], new Date())).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.equal((await bulkCreateAuditionSlotsPg("demo-org", 200, [])).success, false);
  assert.equal((await loadCallbackInviteRecipientsPg("demo-org", 200, [50])).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    audition_slots: [{ id: 1 }],
    auditions: [{ ...baseAud, aud: baseAud, person: basePerson, family: { email: "family@example.com" } }],
  });

  assert.equal((await bulkCreateAuditionSlotsPg("demo-org", 200, [])).success, false);
  assert.equal(
    (await bulkCreateAuditionSlotsPg("demo-org", 200, [{ timeLabel: "Mon 4pm", dateTime: "2026-06-01", capacity: 10 }])).success,
    true
  );

  assert.equal((await loadCallbackInviteRecipientsPg("demo-org", 200, [])).success, false);
  const loaded = await loadCallbackInviteRecipientsPg("demo-org", 200, [50]);
  assert.equal(loaded.success, true);
  if (loaded.success) {
    assert.equal(loaded.recipients.length, 1);
    assert.equal(loaded.recipients[0].studentName, "Kid One");
  }

  assert.equal((await markCallbackAuditionsNotifiedPg("demo-org", [], new Date())).updatedCount, 0);
  const marked = await markCallbackAuditionsNotifiedPg("demo-org", [5], new Date("2026-06-01T12:00:00Z"));
  assert.equal(marked.success, true);
  assert.equal(marked.updatedCount, 1);
});
