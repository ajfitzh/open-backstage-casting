import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import {
  claimBountyPg,
  getClassRosterPg,
  getClassesPg,
  getProposalsClientPg,
  getTeacherApplicantsClientPg,
  reviewClassProposalPg,
  submitProposalPg,
  updateApplicantStatusPg,
  updateClassSchedulePg,
  updateClassSyllabusPg,
} from "../../app/lib/db/wardrobe-academy-repo";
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
const basePerson = {
  id: 10,
  baserowId: 100,
  organizationId: 1,
  fullName: "Ms. Rivera",
  firstName: "Ms.",
  lastName: "Rivera",
  email: "rivera@example.com",
  roles: ["Faculty Applicant"],
};
const baseStudent = {
  id: 11,
  baserowId: 110,
  organizationId: 1,
  fullName: "Kid Student",
  firstName: "Kid",
  lastName: "Student",
  email: "kid@example.com",
  roles: ["Student"],
};
const baseClass = {
  id: 5,
  baserowId: 50,
  organizationId: 1,
  className: "Jazz Dance",
  sessionId: 2,
  teacherId: 10,
  spaceId: 3,
  status: "Proposed",
  minAge: 8,
  maxAge: 14,
};

test("class reads: getClassesPg, getProposalsClientPg, getClassRosterPg, getTeacherApplicantsClientPg", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal(await getClassesPg("missing"), null);
  assert.equal(await getProposalsClientPg("missing"), null);
  assert.equal(await getClassRosterPg("missing", 50), null);
  assert.equal(await getTeacherApplicantsClientPg("missing"), null);
  restoreCache();

  restoreCache = installDbCache({ organizations: [baseOrg], classes: [] });
  assert.deepEqual(await getClassRosterPg("demo-org", 50), []);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    classes: [baseClass, { ...baseClass, id: 6, baserowId: 60, status: "Approved" }],
    sessions: [{ id: 2, name: "Fall 2026" }],
    venues: [{ id: 4, name: "Studio Center" }],
    spaces: [{ id: 3, baserowId: 30, roomName: "Room A", venueId: 4, capacity: 20 }],
    people: [basePerson, baseStudent],
    class_enrollments: [{ classId: 5, person: baseStudent }],
  });

  const classes = await getClassesPg("demo-org");
  assert.ok(classes);
  assert.equal(classes.length, 2);
  assert.equal(classes[0].session, "Fall 2026");
  assert.equal(classes[0].spaceName, "Studio Center - Room A");

  const proposals = await getProposalsClientPg("demo-org");
  assert.ok(proposals);
  assert.equal(proposals.length, 1);

  const roster = await getClassRosterPg("demo-org", 50);
  assert.ok(roster);
  assert.equal(roster.length, 2);
  assert.equal(roster[0].status, "Instructor");
  assert.equal(roster[1].status, "Student");

  const applicants = await getTeacherApplicantsClientPg("demo-org");
  assert.ok(applicants);
  assert.equal(applicants.length, 1);
  assert.equal(applicants[0].name, "Ms. Rivera");
});

test("class mutations: submitProposal, syllabus, bounty, applicant status, schedule, review", async () => {
  restoreCache = installDbCache({ organizations: [] });
  assert.equal((await submitProposalPg("missing", { name: "Tap" })).success, false);
  assert.equal((await updateClassSyllabusPg("missing", 50, "https://x")).success, false);
  assert.equal((await claimBountyPg("missing", 50, "Ms. Rivera")).success, false);
  assert.equal((await updateApplicantStatusPg("missing", 100, [], "Active Faculty")).success, false);
  assert.equal((await updateClassSchedulePg("missing", 50, { day: "Mon", time: "4pm", location: "A", status: "Approved" })).success, false);
  assert.equal((await reviewClassProposalPg("missing", 50, "Approved")).success, false);
  restoreCache();

  restoreCache = installDbCache({
    organizations: [baseOrg],
    sessions: [{ id: 2, name: "Fall 2026" }],
    people: [basePerson],
    classes: [baseClass],
  });

  assert.equal((await submitProposalPg("demo-org", { name: "Tap 101", session: "Fall 2026", teacher: "Ms. Rivera" })).success, true);
  assert.equal((await updateClassSyllabusPg("demo-org", 50, "https://cdn.example.com/syl.pdf")).success, true);
  assert.equal((await claimBountyPg("demo-org", 50, "Ms. Rivera")).success, true);
  assert.equal((await updateApplicantStatusPg("demo-org", 100, ["Faculty Applicant"], "Active Faculty")).success, true);
  assert.equal((await updateClassSchedulePg("demo-org", 50, { day: "Tue", time: "5pm", location: "Studio A", status: "Approved" })).success, true);
  assert.equal((await reviewClassProposalPg("demo-org", 50, "Approved")).success, true);
  assert.equal((await reviewClassProposalPg("demo-org", 50, "Rejected")).success, true);
});
