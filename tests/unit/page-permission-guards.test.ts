import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

function read(relativePath: string) {
  return readFileSync(new URL(relativePath, import.meta.url), "utf8");
}

const guardedPages: Array<{ file: string; permission: string; reads: string[] }> = [
  {
    file: "../../app/[tenant]/(main)/production/[id]/conflicts/page.tsx",
    permission: "view_cast_list",
    reads: ["getConflictsForShow", "getRosterForShow"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/costumes/page.tsx",
    permission: "view_cast_list",
    reads: ["getCastWithMeasurementsPg(tenant", "getGarmentInventoryWithQr(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/rehearsal-check-in/page.tsx",
    permission: "view_checkin",
    reads: ["await getTodayAttendance(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/report/page.tsx",
    permission: "manage_casting",
    reads: ["getAssignments(tenant", "getAttendanceForEventPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/schedule/page.tsx",
    permission: "view_cast_list",
    reads: ["BaserowClient.getEventsForShow", "buildCalendarFeedPath({"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/analysis/page.tsx",
    permission: "manage_casting",
    reads: ["BaserowClient.getScenesForShow"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/audition-check-in/page.tsx",
    permission: "view_checkin",
    reads: ["getAuditionees(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/auditions/page.tsx",
    permission: "view_auditions",
    reads: ["getAuditionDeckDataPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/callbacks/page.tsx",
    permission: "manage_casting",
    reads: ["getAuditionDeckDataPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/cast/page.tsx",
    permission: "manage_casting",
    reads: ["getAssignmentsForShow", "getRosterForShow"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/committees/page.tsx",
    permission: "manage_committees",
    reads: ["getCommitteeData(tenant", "getPeople(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/committees/reports/page.tsx",
    permission: "manage_committees",
    reads: ["await getCommitteeReports(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/volunteers/page.tsx",
    permission: "manage_committees",
    reads: ["getVolunteerShiftsDashboardPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/(creative)/production/page.tsx",
    permission: "view_cast_list",
    reads: ["getAuditionees(tenant", "getCastDemographics(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/(staff)/season/page.tsx",
    permission: "view_cast_list",
    reads: ["getPeople(tenant", "getComplianceData(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/(staff)/season-planner/page.tsx",
    permission: "view_cast_list",
    reads: ["getSeasonPlannerDataPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/(staff)/archive-vault/page.tsx",
    permission: "manage_casting",
    reads: ["getShowArchiveVaultDashboardPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/(staff)/present/plan/page.tsx",
    permission: "manage_casting",
    reads: ["getWorshipPresenterDashboardPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/(staff)/present/operator/page.tsx",
    permission: "manage_casting",
    reads: ["getWorshipPresenterDashboardPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/(staff)/reports/page.tsx",
    permission: "view_financials",
    reads: ["getProductionFinancialReportPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/(staff)/reports/ledgers/page.tsx",
    permission: "view_financials",
    reads: ["getFamilyLedgersDashboardPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/(staff)/reports/playbill/page.tsx",
    permission: "view_financials",
    reads: ["await getPlaybillData(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/inventory/page.tsx",
    permission: "view_cast_list",
    reads: ["getEquipmentInventoryWithQr(tenant", "getEquipmentCheckoutOptions(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/venues/page.tsx",
    permission: "view_cast_list",
    reads: ["getVenueExplorerBundlePg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/analytics/page.tsx",
    permission: "view_financials",
    reads: ["BaserowClient.getPerformances", "getAnalyticsEnrichmentPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/box-office/page.tsx",
    permission: "view_checkin",
    reads: ["getBoxOfficeDashboardPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/production/[id]/foh/page.tsx",
    permission: "view_checkin",
    reads: ["getFohCheckInDashboardPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/education/page.tsx",
    permission: "edit_compliance",
    reads: ["getAllClasses(tenant", "getAcademyAdminOptionsPg(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/education/hiring/page.tsx",
    permission: "edit_compliance",
    reads: ["getTeacherApplicants(tenant"],
  },
  {
    file: "../../app/[tenant]/(main)/education/proposals/page.tsx",
    permission: "edit_compliance",
    reads: ["BaserowClient.getProposals"],
  },
  {
    file: "../../app/[tenant]/(main)/education/planning/page.tsx",
    permission: "edit_compliance",
    reads: ["getClassroomPlannerDataPg(tenant"],
  },
];

describe("staff and production pages authorize before loading data", () => {
  const helper = read("../../app/lib/page-access.tsx");

  it("redirects unauthenticated visitors and renders a denial for everyone else", () => {
    const guard = helper.indexOf("export async function enforcePagePermission");
    assert.ok(guard >= 0);
    const body = helper.slice(guard);
    assert.match(body, /requirePermission\(/);
    assert.match(body, /guard\.error\.startsWith\("Unauthorized"\)/);
    assert.match(body, /redirect\("\/login"\)/);
    assert.match(body, /<PermissionDenied/);
  });

  for (const page of guardedPages) {
    it(`${page.permission} precedes data reads in ${page.file}`, () => {
      const source = read(page.file);
      const guardAt = source.indexOf("enforcePagePermission");
      const permissionAt = source.indexOf(`"${page.permission}"`, guardAt);
      assert.ok(guardAt >= 0, "missing enforcePagePermission");
      assert.ok(permissionAt > guardAt, "missing permission");
      for (const readName of page.reads) {
        const readAt = source.indexOf(readName);
        assert.ok(readAt > permissionAt, `${readName} loads before the permission check`);
      }
    });
  }

  it("does not authorize audition or callback pages from the session role", () => {
    for (const file of [
      "../../app/[tenant]/(main)/production/[id]/auditions/page.tsx",
      "../../app/[tenant]/(main)/production/[id]/callbacks/page.tsx",
    ]) {
      const source = read(file);
      assert.equal(source.includes("hasPermission("), false);
      assert.equal(source.includes("session.user"), false);
    }
  });

  it("uses tenant staff access for the staff layout instead of the session role", () => {
    const source = read("../../app/[tenant]/(main)/(staff)/layout.tsx");
    const guardAt = source.indexOf("requireStaffAccess");
    assert.ok(guardAt >= 0);
    assert.ok(source.indexOf("redirect(\"/login\")") > guardAt);
    assert.equal(source.includes("isStaffRole"), false);
  });

  it("requires a signed-in viewer before the blocking board loads unshared scenes", () => {
    const source = read("../../app/[tenant]/(main)/production/[id]/blocking/page.tsx");
    const authAt = source.indexOf("requireAuthenticatedUser");
    const boardAt = source.indexOf("getBlockingBoardDataPg(tenant");
    assert.ok(authAt >= 0);
    assert.ok(boardAt > authAt);
    assert.match(source, /sharedOnly: !canEdit/);
    assert.equal(source.includes('"view_cast_list"'), false);
  });
  it("loads the organization directory only after an admin decision on the team page", () => {
    const source = read("../../app/[tenant]/(main)/production/[id]/team/page.tsx");
    const authAt = source.indexOf("requireAuthenticatedUser");
    const teamAt = source.indexOf("getCreativeTeam(tenant");
    const adminAt = source.indexOf("const canManage = isAdminRole");
    const peopleAt = source.indexOf("getPeople(tenant)");
    assert.ok(authAt >= 0);
    assert.ok(teamAt > authAt);
    assert.ok(adminAt > teamAt);
    assert.ok(peopleAt > adminAt);
  });

  it("strips cast contact details unless the viewer is tenant staff", () => {
    const source = read("../../app/[tenant]/(main)/@modal/(.)production/[id]/cast/page.tsx");
    const authAt = source.indexOf("requireAuthenticatedUser");
    const staffAt = source.indexOf("requireStaffAccess");
    const loadAt = source.indexOf("getAssignments(tenant");
    assert.ok(authAt >= 0);
    assert.ok(staffAt > authAt);
    assert.ok(loadAt > staffAt);
    assert.match(source, /canSeeContact \? extractString\(assignment\.email/);
  });
});
