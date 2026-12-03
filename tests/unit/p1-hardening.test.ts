import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { hasPermission } from "../../app/lib/permissions.ts";
import {
  buildCalendarFeedPath,
  verifyCalendarToken,
} from "../../app/lib/phase1-helpers.ts";
import { promoUsesToRecord } from "../../app/lib/phase2-helpers.ts";
import {
  canSimulateInTenant,
  resolveTenantScopedRole,
} from "../../app/lib/p0-auth.ts";
import {
  collapseOfflineAttendanceQueue,
  dropQueuedAttendanceForPerson,
  isStaleAttendanceReplay,
  latestAttendanceUpdateMs,
  type OfflineCheckInMutation,
} from "../../app/lib/show-week-types.ts";

function readRepo(relativePath: string): string {
  return readFileSync(fileURLToPath(new URL(`../../${relativePath}`, import.meta.url)), "utf8");
}

describe("calendar feed tokens", () => {
  it("builds a subscribe path whose token matches the tenant, production, and student", () => {
    const path = buildCalendarFeedPath({
      tenant: "Cytfred",
      productionId: 115,
      studentId: 42,
    });
    const url = new URL(path, "http://localhost");
    assert.equal(url.pathname, "/api/calendar");
    assert.equal(url.searchParams.get("tenant"), "cytfred");
    assert.equal(url.searchParams.get("productionId"), "115");
    assert.equal(url.searchParams.get("studentId"), "42");
    assert.equal(
      verifyCalendarToken(url.searchParams.get("token"), {
        tenant: "cytfred",
        productionId: 115,
        studentId: 42,
      }),
      true
    );
    assert.equal(
      verifyCalendarToken(url.searchParams.get("token"), {
        tenant: "cytfred",
        productionId: 115,
        studentId: null,
      }),
      false
    );
  });

  it("signs a production-wide feed without a student id", () => {
    const path = buildCalendarFeedPath({ tenant: "cytfred", productionId: 8 });
    const url = new URL(path, "http://localhost");
    assert.equal(url.searchParams.get("studentId"), null);
    assert.equal(
      verifyCalendarToken(url.searchParams.get("token"), {
        tenant: "cytfred",
        productionId: 8,
        studentId: null,
      }),
      true
    );
  });

  it("rejects unsigned and invalid calendar requests in the route", () => {
    const route = readRepo("app/api/calendar/route.ts");
    assert.match(route, /A signed calendar token is required/);
    assert.match(route, /status: 401/);
    assert.match(route, /verifyCalendarToken/);
    assert.equal(route.includes("if (token)"), false);

    const callers = [
      "app/components/casting/FamilyHubStudentCard.tsx",
      "app/components/casting/StudentQrPassModal.tsx",
      "app/components/schedule/CallboardView.tsx",
      "app/components/schedule/SchedulerClient.tsx",
      "app/actions/callsheet.ts",
    ];
    for (const file of callers) {
      const source = readRepo(file);
      assert.equal(source.includes("/api/calendar?"), false, file);
    }
    assert.match(readRepo("app/actions/callsheet.ts"), /buildCalendarFeedPath/);
    assert.match(readRepo("app/[tenant]/(main)/page.tsx"), /buildCalendarFeedPath/);
    assert.match(
      readRepo("app/[tenant]/(main)/production/[id]/schedule/page.tsx"),
      /buildCalendarFeedPath/
    );
  });
});

describe("blocking and script mutation permissions", () => {
  it("denies Contractor, Parent, and Student, and allows Director, Admin, and Stage Manager", () => {
    assert.equal(hasPermission("Contractor", null, "manage_casting"), false);
    assert.equal(hasPermission("Parent/Guardian", null, "manage_casting"), false);
    assert.equal(hasPermission("Student", null, "manage_casting"), false);
    assert.equal(hasPermission("Admin", null, "manage_casting"), true);
    assert.equal(hasPermission("Director", null, "manage_casting"), true);
    assert.equal(hasPermission("Executive Director", null, "manage_casting"), true);
    assert.equal(hasPermission("Parent/Guardian", "Stage Manager", "manage_casting"), true);
    assert.equal(hasPermission("Contractor", "Director", "manage_casting"), true);
    assert.equal(hasPermission("Contractor", "Stage Manager", "view_cast_list"), true);
  });

  it("requires manage_casting on every blocking and script mutation", () => {
    const source = readRepo("app/actions/blocking.ts");
    assert.equal(source.includes("view_cast_list"), false);
    assert.equal((source.match(/"manage_casting"/g) || []).length, 6);
    const board = readRepo("app/[tenant]/(main)/production/[id]/blocking/page.tsx");
    assert.match(board, /hasPermission\(effectiveGlobalRole, effectiveProductionRole, "manage_casting"\)/);
    assert.equal(board.includes('"view_cast_list"'), false);
  });
});

describe("promo currentUses accounting", () => {
  it("does not count a use when a paid checkout or payment intent is only created", () => {
    assert.equal(
      promoUsesToRecord({ stage: "pending_checkout", hasPromo: true }),
      0
    );
    assert.equal(
      promoUsesToRecord({ stage: "pending_checkout", hasPromo: false }),
      0
    );
  });

  it("counts a free comp immediately and a paid fulfillment once", () => {
    assert.equal(promoUsesToRecord({ stage: "free_comp", hasPromo: true }), 1);
    assert.equal(promoUsesToRecord({ stage: "free_comp", hasPromo: false }), 0);
    assert.equal(
      promoUsesToRecord({
        stage: "paid_fulfillment",
        hasPromo: true,
        alreadyFulfilled: false,
      }),
      1
    );
    assert.equal(
      promoUsesToRecord({
        stage: "paid_fulfillment",
        hasPromo: true,
        alreadyFulfilled: true,
      }),
      0
    );
    assert.equal(
      promoUsesToRecord({
        stage: "paid_fulfillment",
        hasPromo: false,
        alreadyFulfilled: false,
      }),
      0
    );
  });

  it("keeps the comp increment, stores the promo on the pending order, and redeems it only inside fulfillment", () => {
    const checkout = readRepo("app/api/tickets/checkout/route.ts");
    const pendingStart = checkout.indexOf("const order = await createPendingTicketOrderPg");
    assert.ok(pendingStart > 0);
    assert.match(checkout.slice(0, pendingStart), /stage: "free_comp"/);
    assert.equal(checkout.slice(pendingStart).includes("currentUses"), false);
    assert.match(checkout, /promoCodeId: appliedPromo\?\.promoId/);

    const applePay = readRepo("app/api/tickets/apple-pay-intent/route.ts");
    assert.equal(applePay.includes("currentUses"), false);
    assert.match(applePay, /promoCodeId: appliedPromo\?\.promoId/);

    const fulfill = readRepo("app/lib/db/tickets-repo.ts");
    const fn = fulfill.slice(fulfill.indexOf("export async function fulfillTicketOrderPg"));
    const body = fn.slice(0, fn.indexOf("export async function markTicketOrderEmailSentPg"));
    const guard = body.indexOf("if (claimed)");
    const increment = body.indexOf("redeemPromoUses");
    assert.ok(guard > -1);
    assert.ok(increment > guard);
    assert.match(body, /stage: "paid_fulfillment"/);
    assert.match(body, /alreadyFulfilled: false/);
    assert.match(readRepo("app/lib/ticketing-integrity.ts"), /maxUses\} <= 0/);
    assert.match(readRepo("app/lib/ticketing-integrity.ts"), /currentUses\}, 0\) \+ \$\{additionalUses\}/);
  });
});

describe("offline check-in replay protection", () => {
  const queued: OfflineCheckInMutation[] = [
    { id: "a", personId: 7, action: "IN", timestamp: "2026-12-01T18:00:00.000Z" },
    { id: "b", personId: 7, action: "OUT", timestamp: "2026-12-01T18:05:00.000Z" },
    { id: "c", personId: 8, action: "ABSENT", timestamp: "2026-12-01T18:01:00.000Z" },
    { id: "d", personId: 7, action: "IN", timestamp: "2026-12-01T17:00:00.000Z" },
  ];

  it("keeps only the latest queued action per person", () => {
    const collapsed = collapseOfflineAttendanceQueue(queued);
    assert.deepEqual(
      collapsed.map((item) => [item.personId, item.action, item.timestamp]),
      [
        [7, "OUT", "2026-12-01T18:05:00.000Z"],
        [8, "ABSENT", "2026-12-01T18:01:00.000Z"],
      ]
    );
  });

  it("drops queued mutations for a person after a newer online tap succeeds", () => {
    const remaining = dropQueuedAttendanceForPerson(queued, 7);
    assert.deepEqual(
      remaining.map((item) => item.personId),
      [8]
    );
    assert.equal(dropQueuedAttendanceForPerson(remaining, 8).length, 0);
  });

  it("ignores a replay older than the attendance row's latest update", () => {
    const latest = latestAttendanceUpdateMs({
      checkInTime: "2026-12-01T18:00:00.000Z",
      checkOutTime: null,
      updatedAt: "2026-12-01T18:10:00.000Z",
      createdAt: "2026-12-01T17:00:00.000Z",
    });
    assert.equal(latest, Date.parse("2026-12-01T18:10:00.000Z"));
    assert.equal(isStaleAttendanceReplay("2026-12-01T18:05:00.000Z", latest), true);
    assert.equal(isStaleAttendanceReplay("2026-12-01T18:10:00.000Z", latest), false);
    assert.equal(isStaleAttendanceReplay("2026-12-01T18:11:00.000Z", latest), false);
    assert.equal(isStaleAttendanceReplay(null, latest), false);
    assert.equal(isStaleAttendanceReplay("2026-12-01T18:05:00.000Z", null), false);

    const client = readRepo("app/components/production/CheckInKioskClient.tsx");
    assert.match(client, /collapseOfflineAttendanceQueue/);
    assert.match(client, /dropQueuedAttendanceForPerson/);
    const action = readRepo("app/actions/attendance.ts");
    assert.match(action, /clientTimestamp/);
    const repo = readRepo("app/lib/db/operations-repo.ts");
    assert.match(repo, /isStaleAttendanceReplay/);
    assert.match(repo, /ignoredStale: true/);
  });
});

describe("tenant-scoped session Admin fallbacks", () => {
  it("does not grant a foreign Admin access or simulation in a tenant they do not belong to", () => {
    assert.equal(
      resolveTenantScopedRole({ sessionRole: "Admin", profileRole: null }),
      ""
    );
    assert.equal(
      resolveTenantScopedRole({
        sessionRole: "Executive Director",
        profileRole: null,
        preserveNonAdminSessionRole: true,
        fallback: "Guest",
      }),
      "Guest"
    );
    assert.equal(
      canSimulateInTenant({ sessionRole: "Admin", profileRole: null }),
      false
    );
    assert.equal(
      canSimulateInTenant({ sessionRole: "Admin", profileRole: "Parent/Guardian" }),
      false
    );
    assert.equal(
      resolveTenantScopedRole({
        sessionRole: "Admin",
        profileRole: "Parent/Guardian",
        preserveNonAdminSessionRole: true,
        fallback: "Guest",
      }),
      "Parent/Guardian"
    );
  });

  it("keeps a tenant Admin and a platform SuperAdmin", () => {
    assert.equal(
      resolveTenantScopedRole({ sessionRole: "Parent/Guardian", profileRole: "Admin" }),
      "Admin"
    );
    assert.equal(
      canSimulateInTenant({ sessionRole: "Guest", profileRole: "Executive Director" }),
      true
    );
    assert.equal(
      resolveTenantScopedRole({ sessionRole: "SuperAdmin", profileRole: null }),
      "SuperAdmin"
    );
    assert.equal(
      canSimulateInTenant({ sessionRole: "SuperAdmin", profileRole: null }),
      true
    );
    assert.equal(
      resolveTenantScopedRole({
        sessionRole: "Staff",
        profileRole: null,
        preserveNonAdminSessionRole: true,
        fallback: "Guest",
      }),
      "Staff"
    );
    assert.equal(canSimulateInTenant({ sessionRole: "Staff", profileRole: null }), false);
  });

  it("wires the remaining surfaces through the tenant-scoped role", () => {
    const files = [
      "app/actions/show-week.ts",
      "app/[tenant]/(main)/stage-feed/page.tsx",
      "app/[tenant]/(main)/stage-feed/broadcast/page.tsx",
      "app/[tenant]/(main)/intercom/bridge/page.tsx",
      "app/[tenant]/(main)/(creative)/production/page.tsx",
      "app/[tenant]/(main)/page.tsx",
      "app/lib/script-page-loader.ts",
      "app/[tenant]/(main)/production/[id]/blocking/page.tsx",
      "app/[tenant]/(main)/production/[id]/team/page.tsx",
      "app/[tenant]/(main)/layout.tsx",
      "app/[tenant]/(main)/@modal/(.)production/[id]/team/page.tsx",
      "app/actions/person-profile.ts",
    ];
    for (const file of files) {
      const source = readRepo(file);
      assert.match(source, /resolveTenantScopedRole/, file);
      assert.equal(source.includes("isAdminRole(sessionRole)"), false, file);
      assert.equal(source.includes("isAdminRole(realGlobalRole)"), false, file);
      assert.equal(source.includes("isAdminRole(globalRole)"), false, file);
      assert.equal(/userProfile\?\.role \|\|/.test(source), false, file);
      assert.equal(/profile\?\.role \|\|/.test(source), false, file);
    }

    const simulators = files.filter((file) => file !== "app/actions/show-week.ts");
    for (const file of simulators) {
      if (
        file.includes("stage-feed") ||
        file.endsWith("intercom/bridge/page.tsx") ||
        file.endsWith("(creative)/production/page.tsx")
      ) {
        continue;
      }
      assert.match(readRepo(file), /canSimulateInTenant/, file);
    }
  });
});
