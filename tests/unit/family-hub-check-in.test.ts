import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { getTableName } from "drizzle-orm";
import {
  EMPTY_CHECK_IN_COUNTS,
  loadEventCheckInCounts,
  tallyCheckInCounts,
} from "../../app/lib/family-hub-check-in.ts";

type DbCache = {
  url: string;
  pool: { end: () => Promise<void> };
  db: unknown;
};

const globalForDb = globalThis as typeof globalThis & {
  __openBackstageDbCache?: DbCache;
};

const FAKE_DB_URL = "postgresql://local:local@127.0.0.1:5432/family_hub_check_in_test";

function installDb(handlers: Record<string, unknown[] | (() => unknown[])>) {
  process.env.DATABASE_URL = FAKE_DB_URL;
  const resolveRows = (table: unknown) => {
    const name = getTableName(table as never);
    const handler = handlers[name];
    if (typeof handler === "function") return handler();
    return handler ?? [];
  };
  const chain = (table: unknown) => {
    const api: {
      where: () => typeof api;
      limit: () => Promise<unknown[]>;
      then: Promise<unknown[]>["then"];
    } = {
      where: () => api,
      limit: () => Promise.resolve(resolveRows(table)),
      then: (resolve, reject) => Promise.resolve(resolveRows(table)).then(resolve, reject),
    };
    return api;
  };
  globalForDb.__openBackstageDbCache = {
    url: FAKE_DB_URL,
    pool: { end: async () => {} },
    db: {
      select: () => ({
        from: (table: unknown) => chain(table),
      }),
    },
  };
}

describe("IOS-13 family hub check-in counts", () => {
  it("counts currently checked-in called cast and ignores checked-out rows", () => {
    const counts = tallyCheckInCounts(
      [11, 12, 13, 13],
      [
        { personId: 11, checkInTime: "2026-12-17T18:01:00.000Z", checkOutTime: null },
        { personId: 12, checkInTime: "2026-12-17T18:02:00.000Z", checkOutTime: "2026-12-17T20:00:00.000Z" },
        { personId: 99, checkInTime: "2026-12-17T18:03:00.000Z", checkOutTime: null },
        { personId: 13, checkInTime: null, checkOutTime: null },
      ]
    );
    assert.deepEqual(counts, { checkedInCount: 1, totalCastCount: 3 });
  });

  it("defaults to zero when nobody is called", () => {
    assert.deepEqual(tallyCheckInCounts([], []), EMPTY_CHECK_IN_COUNTS);
  });

  it("returns empty counts when Postgres is unavailable or ids are invalid", async () => {
    const originalDatabaseUrl = process.env.DATABASE_URL;
    delete process.env.DATABASE_URL;
    try {
      assert.deepEqual(
        await loadEventCheckInCounts({ organizationId: 1, eventExternalId: 2 }),
        EMPTY_CHECK_IN_COUNTS
      );
      assert.deepEqual(
        await loadEventCheckInCounts({ organizationId: 0, eventExternalId: 2 }),
        EMPTY_CHECK_IN_COUNTS
      );
    } finally {
      if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = originalDatabaseUrl;
    }
  });

  it("exposes checkedInCount and totalCastCount on the family hub route and contract", () => {
    const route = readFileSync("app/api/v1/family/hub/route.ts", "utf8");
    const loader = readFileSync("app/lib/mobile-family.ts", "utf8");
    const contract = JSON.parse(readFileSync("docs/api-contracts/v1-family-hub.json", "utf8")) as {
      response: { checkedInCount: number; totalCastCount: number; rehearsals: Array<{ checkedInCount: number; totalCastCount: number }> };
    };
    assert.match(route, /includeCheckInCounts = principal\.scope === "staff"/);
    assert.match(route, /checkedInCount: hub\.checkedInCount/);
    assert.match(route, /totalCastCount: hub\.totalCastCount/);
    assert.match(loader, /includeCheckInCounts/);
    assert.equal(contract.response.checkedInCount, 1);
    assert.equal(contract.response.totalCastCount, 12);
    assert.equal(contract.response.rehearsals[0]?.checkedInCount, 1);
    assert.equal(contract.response.rehearsals[0]?.totalCastCount, 12);
  });
});

describe("IOS-13 family hub check-in Postgres loader", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const previousCache = globalForDb.__openBackstageDbCache;

  afterEach(() => {
    if (originalDatabaseUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalDatabaseUrl;
    globalForDb.__openBackstageDbCache = previousCache;
  });

  it("tallies checked-in called cast for a required full-cast event", async () => {
    installDb({
      events: [
        {
          id: 20,
          organizationId: 1,
          productionId: 7,
          baserowId: 200,
          isRequired: true,
          eventType: "Rehearsal",
        },
      ],
      assignments: [{ personId: 11 }, { personId: 12 }, { personId: 12 }, { personId: null }],
      schedule_slots: [],
      attendance: [
        { personId: 11, checkInTime: "2027-02-01T18:00:00.000Z", checkOutTime: null },
        { personId: 12, checkInTime: "2027-02-01T18:05:00.000Z", checkOutTime: "2027-02-01T20:00:00.000Z" },
      ],
    });

    assert.deepEqual(
      await loadEventCheckInCounts({ organizationId: 1, eventExternalId: 20 }),
      { checkedInCount: 1, totalCastCount: 2 }
    );
  });

  it("limits called cast to scene assignments when the event is not full-cast", async () => {
    installDb({
      events: [
        {
          id: 21,
          organizationId: 1,
          productionId: 7,
          baserowId: 201,
          isRequired: false,
          eventType: "Rehearsal",
        },
      ],
      assignments: [{ personId: 11 }, { personId: 12 }, { personId: 13 }],
      schedule_slots: [{ sceneId: 5 }, { sceneId: null }],
      scene_assignments: [
        { personId: 11, sceneId: 5 },
        { personId: 12, sceneId: 9 },
        { personId: 13, sceneId: null },
      ],
      attendance: [{ personId: 11, checkInTime: "2027-02-01T18:00:00.000Z", checkOutTime: null }],
    });

    assert.deepEqual(
      await loadEventCheckInCounts({ organizationId: 1, eventExternalId: 21 }),
      { checkedInCount: 1, totalCastCount: 2 }
    );
  });

  it("falls back to productionExternalId and returns empty when the event is missing", async () => {
    let eventLookups = 0;
    installDb({
      events: () => {
        eventLookups += 1;
        return [];
      },
      productions: [{ id: 7, organizationId: 1, baserowId: 70 }],
    });
    assert.deepEqual(
      await loadEventCheckInCounts({
        organizationId: 1,
        eventExternalId: 999,
        productionExternalId: 70,
      }),
      EMPTY_CHECK_IN_COUNTS
    );
    assert.ok(eventLookups >= 1);

    installDb({
      events: [
        {
          id: 22,
          organizationId: 1,
          productionId: null,
          baserowId: 202,
          isRequired: false,
          eventType: "Performance",
        },
      ],
      productions: [{ id: 7, organizationId: 1, baserowId: 70 }],
      assignments: [{ personId: 11 }],
      schedule_slots: [],
      attendance: [],
    });
    assert.deepEqual(
      await loadEventCheckInCounts({
        organizationId: 1,
        eventExternalId: 22,
        productionExternalId: 70,
      }),
      { checkedInCount: 0, totalCastCount: 1 }
    );
  });

  it("returns empty counts when the database lookup throws", async () => {
    process.env.DATABASE_URL = FAKE_DB_URL;
    globalForDb.__openBackstageDbCache = {
      url: FAKE_DB_URL,
      pool: { end: async () => {} },
      db: {
        select() {
          throw new Error("forced family hub lookup failure");
        },
      },
    };
    const originalError = console.error;
    console.error = () => {};
    try {
      assert.deepEqual(
        await loadEventCheckInCounts({ organizationId: 1, eventExternalId: 20 }),
        EMPTY_CHECK_IN_COUNTS
      );
    } finally {
      console.error = originalError;
    }
  });
});
