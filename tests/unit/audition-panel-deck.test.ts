import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  getAuditionDeckDataPg,
  saveJudgeBallotPg,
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
const baseProd = { id: 20, baserowId: 200, organizationId: 1, title: "Annie", masterShowId: 5 };
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  fullName: "Jordan Lee",
  firstName: "Jordan",
  lastName: "Lee",
  email: "jordan@example.com",
  headshotUrl: "https://cdn.example.com/j.jpg",
  dateOfBirth: "2010-05-01",
  heightInches: 64,
  medicalNotes: "Asthma inhaler",
};

test("getAuditionDeckDataPg: missing org and missing production", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getAuditionDeckDataPg("missing", 200), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [] });
  assert.deepEqual(await getAuditionDeckDataPg("demo-org", 200), {
    performers: [],
    blueprintRoles: [],
    slotLabels: [],
  });
});

test("getAuditionDeckDataPg: populated deck with scheduled, walk-in, video/remote, and callbacksOnly", async () => {
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    auditions: [
      {
        aud: {
          id: 1,
          baserowId: 101,
          performerId: 10,
          slotId: 50,
          status: "Called Back",
          callbackStatus: "Invited",
          callbackNotifiedAt: new Date("2026-05-01T10:00:00Z"),
          auditionVideoUrl: "https://cdn.example.com/a1.mp4",
          adminNotes: "Conflicts: Soccer Tuesdays",
          vocalScore: 8,
          actingScore: 9,
          danceScore: 7,
          stagePresenceScore: 8,
        },
        person: basePerson,
      },
      {
        aud: {
          id: 2,
          baserowId: 102,
          performerId: 10,
          slotId: null,
          status: "Walk-In",
          callbackStatus: "",
          adminNotes: "",
        },
        person: { ...basePerson, headshotUrl: "" },
      },
      {
        aud: {
          id: 3,
          baserowId: 103,
          performerId: 10,
          slotId: null,
          status: "Pending",
          auditionVideoUrl: "https://cdn.example.com/remote.mp4",
          callbackStatus: "",
        },
        person: basePerson,
      },
    ],
    audition_slots: [{ id: 50, baserowId: 500, timeLabel: "10:00 AM" }],
    audition_judge_scores: [
      {
        id: 7,
        auditionId: 1,
        judgeEmail: "dir@example.com",
        judgeName: "Director",
        judgeRole: "Director",
        round: "audition",
        vocalScore: 9,
        actingScore: 9,
        danceScore: 8,
        stagePresenceScore: 9,
        callbackVote: "yes",
        suggestedRoles: "Annie",
        notes: "Strong belt",
        updatedAt: new Date("2026-05-01T12:00:00Z"),
      },
    ],
    conflicts: [
      {
        conflict: { id: 1, personId: 10, conflictType: "Late", notes: "Band" },
        eventName: "Rehearsal",
        eventDate: "2026-06-01",
      },
    ],
    student_bios: [
      { id: 1, personId: 10, productionId: 20, preferredName: "Jordy", priorExperience: "2 shows" },
    ],
    blueprint_roles: [{ id: 30, roleName: "Annie" }],
    assignments: [{ personId: 10, roleId: 30, productionId: 99 }],
  });

  const deck = await getAuditionDeckDataPg("demo-org", 200);
  assert.ok(deck);
  assert.equal(deck.performers.length, 3);
  assert.equal(deck.performers[0].session, "Scheduled");
  assert.equal(deck.performers[0].isCalledBack, true);
  assert.equal(deck.performers[0].preferredName, "Jordy");
  assert.equal(deck.performers[1].session, "Walk-In");
  assert.equal(deck.performers[1].isWalkIn, true);
  assert.ok(deck.performers[1].avatar?.includes("ui-avatars.com"));
  assert.equal(deck.performers[2].session, "Video/Remote");

  const cbOnly = await getAuditionDeckDataPg("demo-org", 200, { callbacksOnly: true });
  assert.ok(cbOnly);
  assert.equal(cbOnly.performers.length, 1);
  assert.equal(cbOnly.performers[0].id, 101);
});

test("saveJudgeBallotPg: error branches, insert, update, and role-synced notes", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await saveJudgeBallotPg("missing", 200, 101, { email: "j@e.com", name: "J", role: "Director" }, {})).success, false);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], productions: [], auditions: [] });
  assert.equal((await saveJudgeBallotPg("demo-org", 200, 101, { email: "j@e.com", name: "J", role: "Director" }, {})).success, false);
  restoreCache();

  const baseAud = { id: 1, baserowId: 101, organizationId: 1, productionId: 20 };
  restoreCache = installDbCache({ organizations: [baseOrg], productions: [baseProd], auditions: [baseAud] });
  assert.equal((await saveJudgeBallotPg("demo-org", 200, 101, { email: "  ", name: "J", role: "Director" }, {})).success, false);

  // Insert path (no existing ballot) with Music role
  const inserted = await saveJudgeBallotPg(
    "demo-org",
    200,
    101,
    { email: "music@example.com", name: "MD", role: "Music Director" },
    { round: "audition", vocalScore: 9, actingScore: 8, danceScore: 7, stagePresenceScore: 8, callbackVote: "yes", notes: "Great pitch" }
  );
  assert.equal(inserted.success, true);
  restoreCache();

  // Update path (existing ballot) across choreo, director, and fallback judge roles
  restoreCache = installDbCache({
    organizations: [baseOrg],
    productions: [baseProd],
    auditions: [baseAud],
    people: [basePerson],
    audition_judge_scores: [
      {
        id: 1,
        auditionId: 1,
        judgeEmail: "j@example.com",
        judgeName: "Judge",
        judgeRole: "Choreographer",
        judgePersonId: 10,
        round: "audition",
        vocalScore: 8,
        actingScore: 8,
        danceScore: 9,
        stagePresenceScore: 8,
        callbackVote: "yes",
        suggestedRoles: "Molly",
        notes: "Sharp moves",
        updatedAt: new Date("2026-05-01T12:00:00Z"),
      },
    ],
  });

  for (const role of ["Choreographer", "Director", "Panelist"]) {
    const res = await saveJudgeBallotPg(
      "demo-org",
      200,
      101,
      { email: "j@example.com", name: "Judge", role },
      { round: "audition", vocalScore: 9, notes: `Note for ${role}` }
    );
    assert.equal(res.success, true);
  }
});
