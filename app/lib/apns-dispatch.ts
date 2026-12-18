// app/lib/apns-dispatch.ts
// APNs alerts for mailbox replies, call-board changes, and conflict status.
// This module does not import the messaging repository, so those writers can
// call it without a cycle. A missing provider key returns configured: false.

import { sign } from "node:crypto";
import http2, { type ClientHttp2Session } from "node:http2";
import { and, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db";
import {
  buildMessagePreview,
  classifyMessagingPersona,
  isMessageVisibleToViewer,
} from "@/app/lib/messaging-helpers";
import { evaluateConflictEditability } from "@/app/lib/parent-hub-helpers";

const DEFAULT_BUNDLE_ID = "org.openbackstage.ios";
const PRODUCTION_HOST = "https://api.push.apple.com";
const SANDBOX_HOST = "https://api.sandbox.push.apple.com";
const CALL_BOARD_BODY = "Call board updated";
const CONFLICT_TITLE = "Conflict status";
const CONFLICT_WITHDRAWN_BODY = "Conflict withdrawn";
const CONFLICT_UPDATED_BODY = "Conflict updated";

export type ApnsDispatchResult = {
  sent: number;
  configured: boolean;
};

export type ApnsAlertKind = "mailbox_reply" | "call_board" | "conflict_status";

type ApnsCredentials = {
  teamId: string;
  keyId: string;
  privateKey: string;
  bundleId: string;
  sandbox: boolean;
};

type DeviceTokenRow = {
  id: number;
  token: string;
};

function readApnsCredentials(): ApnsCredentials | null {
  const teamId = process.env.APNS_TEAM_ID?.trim() ?? "";
  const keyId = process.env.APNS_KEY_ID?.trim() ?? "";
  const privateKeyRaw = process.env.APNS_PRIVATE_KEY?.trim() ?? "";
  if (!teamId || !keyId || !privateKeyRaw) return null;

  const bundleId = process.env.APNS_BUNDLE_ID?.trim() || DEFAULT_BUNDLE_ID;
  return {
    teamId,
    keyId,
    privateKey: privateKeyRaw.replace(/\\n/g, "\n"),
    bundleId,
    sandbox: process.env.APNS_USE_SANDBOX === "1",
  };
}

function base64Url(value: string | Buffer): string {
  const buffer = typeof value === "string" ? Buffer.from(value) : value;
  return buffer.toString("base64url");
}

function signProviderJwt(credentials: ApnsCredentials): string {
  const header = base64Url(
    JSON.stringify({ alg: "ES256", kid: credentials.keyId })
  );
  const claims = base64Url(
    JSON.stringify({
      iss: credentials.teamId,
      iat: Math.floor(Date.now() / 1000),
    })
  );
  const signingInput = `${header}.${claims}`;
  const signature = sign("SHA256", Buffer.from(signingInput), {
    key: credentials.privateKey,
    dsaEncoding: "ieee-p1363",
  });
  return `${signingInput}.${base64Url(signature)}`;
}

function uniquePersonIds(ids: Array<number | null | undefined>): number[] {
  const seen = new Set<number>();
  for (const id of ids) {
    if (typeof id === "number" && Number.isInteger(id) && id > 0) {
      seen.add(id);
    }
  }
  return Array.from(seen);
}

function buildAlertJson(input: {
  title: string;
  body: string;
  kind: ApnsAlertKind;
  data: Record<string, string | number>;
}): string {
  return JSON.stringify({
    aps: {
      alert: {
        title: input.title,
        body: input.body,
      },
      sound: "default",
    },
    kind: input.kind,
    ...input.data,
  });
}

function openSession(host: string): Promise<ClientHttp2Session> {
  return new Promise((resolve, reject) => {
    const client = http2.connect(host);
    const timer = setTimeout(() => {
      client.close();
      reject(new Error("APNs connection timed out"));
    }, 10_000);
    const fail = (error: Error) => {
      clearTimeout(timer);
      client.close();
      reject(error);
    };
    client.once("error", fail);
    client.once("connect", () => {
      clearTimeout(timer);
      client.removeListener("error", fail);
      resolve(client);
    });
  });
}

function postAlert(
  client: ClientHttp2Session,
  token: string,
  jwt: string,
  topic: string,
  payload: string
): Promise<number> {
  return new Promise((resolve) => {
    let status = 0;
    let settled = false;
    const finish = (code: number) => {
      if (settled) return;
      settled = true;
      resolve(code);
    };

    const req = client.request({
      ":method": "POST",
      ":path": `/3/device/${token}`,
      authorization: `bearer ${jwt}`,
      "apns-topic": topic,
      "apns-push-type": "alert",
      "apns-priority": "10",
      "content-type": "application/json",
    });

    req.setTimeout(10_000, () => {
      req.close();
      finish(0);
    });
    req.on("response", (headers) => {
      status = Number(headers[":status"] ?? 0);
    });
    req.on("data", () => {
      // Drop the provider response body so it is never logged.
    });
    req.on("error", () => finish(0));
    req.on("end", () => finish(status));
    req.end(payload);
  });
}

async function deleteUnregisteredToken(
  organizationId: number,
  tokenRowId: number
): Promise<void> {
  const db = getDb();
  await db
    .delete(schema.apnsDeviceTokens)
    .where(
      and(
        eq(schema.apnsDeviceTokens.id, tokenRowId),
        eq(schema.apnsDeviceTokens.organizationId, organizationId)
      )
    );
}

async function deliverAlerts(input: {
  credentials: ApnsCredentials;
  organizationId: number;
  tokens: DeviceTokenRow[];
  payload: string;
}): Promise<number> {
  if (input.tokens.length === 0) return 0;

  const host = input.credentials.sandbox ? SANDBOX_HOST : PRODUCTION_HOST;
  const jwt = signProviderJwt(input.credentials);
  const client = await openSession(host);
  client.on("error", () => {
    // Per-device posts resolve a failed status. Do not log the request.
  });

  try {
    const counts = await Promise.all(
      input.tokens.map(async (row) => {
        const status = await postAlert(
          client,
          row.token,
          jwt,
          input.credentials.bundleId,
          input.payload
        );
        if (status === 410) {
          try {
            await deleteUnregisteredToken(input.organizationId, row.id);
          } catch {
            // A token cleanup failure does not stop the rest of the batch.
          }
          return 0;
        }
        return status >= 200 && status < 300 ? 1 : 0;
      })
    );
    return counts.reduce<number>((sum, count) => sum + count, 0);
  } finally {
    client.close();
  }
}

async function loadTokens(
  organizationId: number,
  personIds: number[]
): Promise<DeviceTokenRow[]> {
  if (personIds.length === 0) return [];
  const db = getDb();
  return db
    .select({
      id: schema.apnsDeviceTokens.id,
      token: schema.apnsDeviceTokens.token,
    })
    .from(schema.apnsDeviceTokens)
    .where(
      and(
        eq(schema.apnsDeviceTokens.organizationId, organizationId),
        inArray(schema.apnsDeviceTokens.personId, personIds)
      )
    );
}

export async function dispatchApnsNotification(input: {
  organizationId: number;
  personIds: Array<number | null | undefined>;
  title: string;
  body: string;
  kind: ApnsAlertKind;
  data: Record<string, string | number>;
}): Promise<ApnsDispatchResult> {
  const credentials = readApnsCredentials();
  if (!credentials) return { sent: 0, configured: false };

  try {
    const personIds = uniquePersonIds(input.personIds);
    const tokens = await loadTokens(input.organizationId, personIds);
    const sent = await deliverAlerts({
      credentials,
      organizationId: input.organizationId,
      tokens,
      payload: buildAlertJson({
        title: input.title,
        body: input.body,
        kind: input.kind,
        data: input.data,
      }),
    });
    return { sent, configured: true };
  } catch {
    return { sent: 0, configured: true };
  }
}

async function externalProductionId(
  organizationId: number,
  productionInternalId: number | null
): Promise<{ externalId: number; title: string }> {
  if (!productionInternalId) return { externalId: 0, title: "" };
  const db = getDb();
  const [prod] = await db
    .select({
      id: schema.productions.id,
      baserowId: schema.productions.baserowId,
      title: schema.productions.title,
    })
    .from(schema.productions)
    .where(
      and(
        eq(schema.productions.organizationId, organizationId),
        eq(schema.productions.id, productionInternalId)
      )
    )
    .limit(1);
  if (!prod) return { externalId: productionInternalId, title: "" };
  return {
    externalId: prod.baserowId ?? prod.id,
    title: prod.title,
  };
}

export async function notifyNewMailboxMessage(input: {
  organizationId: number;
  threadId: number;
  messageId: number;
}): Promise<ApnsDispatchResult> {
  const db = getDb();
  const [message] = await db
    .select({
      id: schema.messages.id,
      body: schema.messages.body,
      isPrivateReply: schema.messages.isPrivateReply,
      visibleToPersonId: schema.messages.visibleToPersonId,
      senderPersonId: schema.messages.senderPersonId,
    })
    .from(schema.messages)
    .where(
      and(
        eq(schema.messages.organizationId, input.organizationId),
        eq(schema.messages.threadId, input.threadId),
        eq(schema.messages.id, input.messageId)
      )
    )
    .limit(1);

  const [thread] = await db
    .select({
      subject: schema.messageThreads.subject,
    })
    .from(schema.messageThreads)
    .where(
      and(
        eq(schema.messageThreads.organizationId, input.organizationId),
        eq(schema.messageThreads.id, input.threadId)
      )
    )
    .limit(1);

  if (!message || !thread) {
    return dispatchApnsNotification({
      organizationId: input.organizationId,
      personIds: [],
      title: thread?.subject ?? "",
      body: "",
      kind: "mailbox_reply",
      data: { threadId: input.threadId },
    });
  }

  const participants = await db
    .select({
      id: schema.people.id,
      roles: schema.people.roles,
    })
    .from(schema.messageThreadParticipants)
    .innerJoin(
      schema.people,
      and(
        eq(schema.people.id, schema.messageThreadParticipants.personId),
        eq(schema.people.organizationId, input.organizationId)
      )
    )
    .where(
      and(
        eq(schema.messageThreadParticipants.organizationId, input.organizationId),
        eq(schema.messageThreadParticipants.threadId, input.threadId),
        eq(schema.messageThreadParticipants.isMuted, false)
      )
    );

  const recipientIds = participants
    .filter((person) => {
      if (person.id === message.senderPersonId) return false;
      const viewerIsStaff = classifyMessagingPersona(person.roles) === "staff";
      return isMessageVisibleToViewer({
        isPrivateReply: message.isPrivateReply,
        visibleToPersonId: message.visibleToPersonId,
        senderPersonId: message.senderPersonId,
        viewerPersonId: person.id,
        viewerIsStaff,
      });
    })
    .map((person) => person.id);

  return dispatchApnsNotification({
    organizationId: input.organizationId,
    personIds: recipientIds,
    title: thread.subject,
    body: buildMessagePreview(message.body),
    kind: "mailbox_reply",
    data: { threadId: input.threadId },
  });
}

export async function notifyCallBoardChange(input: {
  organizationId: number;
  productionId: number;
}): Promise<ApnsDispatchResult> {
  const db = getDb();
  const production = await externalProductionId(
    input.organizationId,
    input.productionId
  );
  const assigned = await db
    .select({
      personId: schema.assignments.personId,
      parent1Id: schema.people.parent1Id,
      parent2Id: schema.people.parent2Id,
      parent3Id: schema.people.parent3Id,
    })
    .from(schema.assignments)
    .leftJoin(
      schema.people,
      and(
        eq(schema.people.id, schema.assignments.personId),
        eq(schema.people.organizationId, input.organizationId)
      )
    )
    .where(
      and(
        eq(schema.assignments.organizationId, input.organizationId),
        eq(schema.assignments.productionId, input.productionId)
      )
    );

  const personIds: Array<number | null> = [];
  for (const row of assigned) {
    personIds.push(row.personId, row.parent1Id, row.parent2Id, row.parent3Id);
  }

  return dispatchApnsNotification({
    organizationId: input.organizationId,
    personIds,
    title: production.title.trim() || "Call board",
    body: CALL_BOARD_BODY,
    kind: "call_board",
    data: { productionId: production.externalId },
  });
}

export async function notifyConflictStatus(input: {
  organizationId: number;
  householdPersonIds: number[];
  conflictId: number;
  productionInternalId: number | null;
  reason: "submit" | "withdraw" | "type_change";
  eventDate?: string | null;
  conflictAllowed?: boolean | null;
  isRequired?: boolean | null;
}): Promise<ApnsDispatchResult> {
  const db = getDb();
  const production = await externalProductionId(
    input.organizationId,
    input.productionInternalId
  );

  let body = CONFLICT_UPDATED_BODY;
  if (input.reason === "withdraw") {
    body = CONFLICT_WITHDRAWN_BODY;
  } else if (input.reason === "submit") {
    body = evaluateConflictEditability({
      eventDate: input.eventDate,
      conflictAllowed: input.conflictAllowed,
      isRequired: input.isRequired,
    }).statusLabel;
  }

  const orgPeople = await db
    .select({
      id: schema.people.id,
      roles: schema.people.roles,
    })
    .from(schema.people)
    .where(eq(schema.people.organizationId, input.organizationId));

  const staffIds = orgPeople
    .filter((person) => classifyMessagingPersona(person.roles) === "staff")
    .map((person) => person.id);

  return dispatchApnsNotification({
    organizationId: input.organizationId,
    personIds: [...input.householdPersonIds, ...staffIds],
    title: CONFLICT_TITLE,
    body,
    kind: "conflict_status",
    data: {
      conflictId: input.conflictId,
      productionId: production.externalId,
      statusLabel: body,
    },
  });
}
