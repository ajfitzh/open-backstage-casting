import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  getDutyRunnerAlertsPg,
  setDutyRunnerAlertsPg,
} from "../../app/lib/db/duty-alerts-repo.ts";
import { recordDutyAuditLogPg } from "../../app/lib/db/duty-audit-repo.ts";
import { installDbCache } from "./helpers/db-cache-mock.ts";

const TENANT = "broadway-demo";

describe("duty alerts and audit repositories", () => {
  const original = {
    DATABASE_URL: process.env.DATABASE_URL,
    DATA_BACKEND: process.env.DATA_BACKEND,
  };
  let restoreDb: (() => void) | undefined;

  afterEach(() => {
    restoreDb?.();
    restoreDb = undefined;
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("reads, inserts, and updates runner alerts for an org production", async () => {
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: TENANT, name: "Demo" }],
      productions: [{ id: 301, organizationId: 1, baserowId: null, title: "Show" }],
      production_live_state: [],
    });
    assert.deepEqual(await getDutyRunnerAlertsPg(TENANT, 0), []);
    assert.deepEqual(await getDutyRunnerAlertsPg("missing", 301), []);
    assert.deepEqual(await getDutyRunnerAlertsPg(TENANT, 301), []);

    const inserted = await setDutyRunnerAlertsPg(TENANT, 301, [
      {
        id: "a1",
        actorName: "Ada",
        location: "Deck",
        createdAt: "2026-12-19T18:00:00.000Z",
        createdBy: "SM",
      },
    ]);
    assert.equal(inserted[0]?.id, "a1");

    restoreDb();
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: TENANT, name: "Demo" }],
      productions: [{ id: 301, organizationId: 1, baserowId: null, title: "Show" }],
      production_live_state: [
        {
          id: 9,
          organizationId: 1,
          productionId: 301,
          activeRunnerAlerts: [
            {
              id: "a1",
              actorName: "Ada",
              location: "Deck",
              createdAt: "2026-12-19T18:00:00.000Z",
              createdBy: "SM",
            },
            { id: 2 },
          ],
        },
      ],
    });
    const alerts = await getDutyRunnerAlertsPg(TENANT, 301);
    assert.equal(alerts.length, 1);
    await setDutyRunnerAlertsPg(TENANT, 301, []);
  });

  it("records an audit row and returns null for an unknown tenant", async () => {
    restoreDb = installDbCache({
      organizations: [{ id: 1, slug: TENANT, name: "Demo" }],
      audit_logs: [{ id: 12 }],
    });
    const row = await recordDutyAuditLogPg(TENANT, {
      actorEmail: "Admin@Example.com",
      actorName: "Ada",
      action: "shift_grant_created",
      entityType: "shift_grant",
      entityId: 44,
      details: { role: "usher" },
    });
    assert.equal(row?.id, 12);
    restoreDb();
    restoreDb = installDbCache({ organizations: [] });
    assert.equal(
      await recordDutyAuditLogPg("missing", {
        actorEmail: "a@example.com",
        action: "shift_grant_created",
      }),
      null
    );
  });
});
