import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { generateKeyPairSync } from "node:crypto";
import http2 from "node:http2";
import { getTableName } from "drizzle-orm";
import {
  dispatchApnsNotification,
  notifyCallBoardChange,
  notifyConflictStatus,
  notifyNewMailboxMessage,
} from "../../app/lib/apns-dispatch.ts";

type DbCache = {
  url: string;
  pool: { end: () => Promise<void> };
  db: unknown;
};

const globalForDb = globalThis as typeof globalThis & {
  __openBackstageDbCache?: DbCache;
};

const FAKE_DB_URL = "postgresql://local:local@127.0.0.1:5432/apns_dispatch_test";
const originalConnect = http2.connect;
const originalEnv = {
  APNS_TEAM_ID: process.env.APNS_TEAM_ID,
  APNS_KEY_ID: process.env.APNS_KEY_ID,
  APNS_PRIVATE_KEY: process.env.APNS_PRIVATE_KEY,
  APNS_BUNDLE_ID: process.env.APNS_BUNDLE_ID,
  APNS_USE_SANDBOX: process.env.APNS_USE_SANDBOX,
  DATABASE_URL: process.env.DATABASE_URL,
};
const previousCache = globalForDb.__openBackstageDbCache;

function restoreEnv() {
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  globalForDb.__openBackstageDbCache = previousCache;
  http2.connect = originalConnect;
}

function installCredentials(sandbox = false) {
  const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  process.env.APNS_TEAM_ID = "TEAMTEST1";
  process.env.APNS_KEY_ID = "KEYTEST12";
  process.env.APNS_PRIVATE_KEY = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
  process.env.APNS_BUNDLE_ID = "org.openbackstage.test";
  if (sandbox) process.env.APNS_USE_SANDBOX = "1";
  else delete process.env.APNS_USE_SANDBOX;
}

function installDb(handlers: Record<string, unknown[]>, deleted: number[] = []) {
  process.env.DATABASE_URL = FAKE_DB_URL;
  const chain = (table: unknown) => {
    const name = getTableName(table as never);
    const rows = handlers[name] ?? [];
    const api: {
      where: () => typeof api;
      limit: () => Promise<unknown[]>;
      innerJoin: () => typeof api;
      leftJoin: () => typeof api;
      then: Promise<unknown[]>["then"];
    } = {
      where: () => api,
      limit: () => Promise.resolve(rows),
      innerJoin: () => api,
      leftJoin: () => api,
      then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject),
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
      delete: () => ({
        where: async () => {
          deleted.push(1);
          return [];
        },
      }),
    },
  };
}

function mockHttp2(statusByToken: Record<string, number>, hosts: string[] = []) {
  http2.connect = ((host: string) => {
    hosts.push(String(host));
    const client = new EventEmitter() as EventEmitter & {
      close: () => void;
      request: (headers: Record<string, string>) => EventEmitter & {
        setTimeout: () => void;
        close: () => void;
        end: (payload: string) => void;
      };
    };
    client.close = () => {};
    client.request = (headers) => {
      const req = new EventEmitter() as EventEmitter & {
        setTimeout: () => void;
        close: () => void;
        end: (payload: string) => void;
      };
      req.setTimeout = () => {};
      req.close = () => {};
      req.end = () => {
        const path = String(headers[":path"] || "");
        const token = path.split("/").pop() || "";
        const status = statusByToken[token] ?? 200;
        queueMicrotask(() => {
          req.emit("response", { ":status": status });
          req.emit("end");
        });
      };
      return req;
    };
    queueMicrotask(() => client.emit("connect"));
    return client as unknown as http2.ClientHttp2Session;
  }) as typeof http2.connect;
}

describe("APNs dispatch", () => {
  afterEach(() => {
    restoreEnv();
  });

  it("returns configured:false when provider credentials are missing", async () => {
    delete process.env.APNS_TEAM_ID;
    delete process.env.APNS_KEY_ID;
    delete process.env.APNS_PRIVATE_KEY;
    const result = await dispatchApnsNotification({
      organizationId: 1,
      personIds: [11],
      title: "Hello",
      body: "World",
      kind: "mailbox_reply",
      data: { threadId: 3 },
    });
    assert.deepEqual(result, { sent: 0, configured: false });
  });

  it("sends alerts to unique device tokens and drops unregistered tokens", async () => {
    installCredentials(true);
    const deleted: number[] = [];
    const hosts: string[] = [];
    installDb(
      {
        apns_device_tokens: [
          { id: 1, token: "aaa" },
          { id: 2, token: "bbb" },
        ],
      },
      deleted
    );
    mockHttp2({ aaa: 200, bbb: 410 }, hosts);

    const result = await dispatchApnsNotification({
      organizationId: 1,
      personIds: [11, 11, null, -1],
      title: "Call board",
      body: "Updated",
      kind: "call_board",
      data: { productionId: 9 },
    });

    assert.deepEqual(result, { sent: 1, configured: true });
    assert.equal(deleted.length, 1);
    assert.match(hosts[0] || "", /sandbox/);
  });

  it("returns sent:0 when the HTTP/2 session fails", async () => {
    installCredentials(false);
    installDb({ apns_device_tokens: [{ id: 1, token: "aaa" }] });
    http2.connect = (() => {
      const client = new EventEmitter() as EventEmitter & { close: () => void };
      client.close = () => {};
      queueMicrotask(() => client.emit("error", new Error("connect failed")));
      return client as unknown as http2.ClientHttp2Session;
    }) as typeof http2.connect;

    const result = await dispatchApnsNotification({
      organizationId: 1,
      personIds: [11],
      title: "Hello",
      body: "World",
      kind: "mailbox_reply",
      data: { threadId: 3 },
    });
    assert.deepEqual(result, { sent: 0, configured: true });
  });

  it("notifies mailbox recipients who can see the message", async () => {
    installCredentials(false);
    installDb({
      messages: [
        {
          id: 50,
          body: "See you at places",
          isPrivateReply: false,
          visibleToPersonId: null,
          senderPersonId: 11,
        },
      ],
      message_threads: [{ subject: "Company" }],
      message_thread_participants: [
        { id: 11, roles: ["Student"] },
        { id: 12, roles: ["Student"] },
        { id: 13, roles: ["Admin"] },
      ],
      apns_device_tokens: [{ id: 8, token: "ccc" }],
    });
    mockHttp2({ ccc: 200 });

    const result = await notifyNewMailboxMessage({
      organizationId: 1,
      threadId: 4,
      messageId: 50,
    });
    assert.equal(result.configured, true);
    assert.equal(result.sent, 1);
  });

  it("returns a configured empty dispatch when the mailbox row is missing", async () => {
    installCredentials(false);
    installDb({
      messages: [],
      message_threads: [],
      apns_device_tokens: [],
    });
    const result = await notifyNewMailboxMessage({
      organizationId: 1,
      threadId: 4,
      messageId: 50,
    });
    assert.deepEqual(result, { sent: 0, configured: true });
  });

  it("notifies assigned cast and parents when the call board changes", async () => {
    installCredentials(false);
    installDb({
      productions: [{ id: 9, baserowId: 90, title: "Newsies" }],
      assignments: [{ personId: 11, parent1Id: 21, parent2Id: null, parent3Id: null }],
      apns_device_tokens: [{ id: 3, token: "ddd" }],
    });
    mockHttp2({ ddd: 200 });

    const result = await notifyCallBoardChange({ organizationId: 1, productionId: 9 });
    assert.deepEqual(result, { sent: 1, configured: true });
  });

  it("notifies household members and staff for conflict submit, withdraw, and update", async () => {
    installCredentials(false);
    installDb({
      productions: [{ id: 9, baserowId: null, title: "Newsies" }],
      people: [
        { id: 11, roles: ["Student"] },
        { id: 30, roles: ["Admin"] },
      ],
      apns_device_tokens: [{ id: 4, token: "eee" }],
    });
    mockHttp2({ eee: 200 });

    const submitted = await notifyConflictStatus({
      organizationId: 1,
      householdPersonIds: [11],
      conflictId: 77,
      productionInternalId: 9,
      reason: "submit",
      eventDate: "2027-03-01",
      conflictAllowed: true,
      isRequired: false,
    });
    const withdrawn = await notifyConflictStatus({
      organizationId: 1,
      householdPersonIds: [11],
      conflictId: 77,
      productionInternalId: 9,
      reason: "withdraw",
    });
    const updated = await notifyConflictStatus({
      organizationId: 1,
      householdPersonIds: [11],
      conflictId: 77,
      productionInternalId: null,
      reason: "type_change",
    });

    assert.equal(submitted.sent, 1);
    assert.equal(withdrawn.sent, 1);
    assert.equal(updated.sent, 1);
  });
});
