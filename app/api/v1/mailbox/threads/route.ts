import { NextRequest, NextResponse } from "next/server";
import {
  createThreadPg,
  getMessagingContextPg,
  type CreateThreadInput,
} from "@/app/lib/db/messaging-repo";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { mobileComposeDenial } from "@/app/lib/mobile-mailbox";
import type { MessageReplyPolicy, MessageThreadKind } from "@/db/schema/messaging";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

const MAX_SUBJECT_LENGTH = 200;
const MAX_BODY_LENGTH = 20_000;
const MAX_RECIPIENTS = 500;

const THREAD_KINDS = [
  "direct",
  "class_announcement",
  "production_announcement",
  "org_announcement",
  "signup_sheet",
] as const satisfies readonly MessageThreadKind[];

const REPLY_POLICIES = [
  "open_two_way",
  "private_replies_only",
  "announcement_no_replies",
] as const satisfies readonly MessageReplyPolicy[];

const AUDIENCE_TYPES = ["direct", "class", "production", "all_families", "staff_only"] as const;

type AudienceType = (typeof AUDIENCE_TYPES)[number];

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function failureStatus(error: string): number {
  if (/not found|access denied|could not resolve/i.test(error)) return 404;
  return 400;
}

function parseOptionalEnum<T extends string>(
  value: unknown,
  allowed: readonly T[]
): T | null | undefined {
  if (value == null) return undefined;
  if (typeof value !== "string" || !allowed.includes(value as T)) return null;
  return value as T;
}

function parseOptionalId(value: unknown): number | null | undefined {
  if (value == null) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) return null;
  return value;
}

function parseRecipientIds(value: unknown): number[] | null | undefined {
  if (value == null) return undefined;
  if (!Array.isArray(value) || value.length > MAX_RECIPIENTS) return null;
  const ids: number[] = [];
  for (const item of value) {
    if (typeof item !== "number" || !Number.isInteger(item) || item <= 0) return null;
    ids.push(item);
  }
  return ids;
}

export async function POST(req: NextRequest) {
  try {
    const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);

    let body: Record<string, unknown> | null = null;
    try {
      const parsed = (await req.json()) as unknown;
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        return json({ error: "Invalid request payload." }, 400);
      }
      body = parsed as Record<string, unknown>;
    } catch {
      return json({ error: "Invalid JSON body." }, 400);
    }

    const context = await getMessagingContextPg(bearer.tenant, bearer.email);
    if (!context) {
      return json({ error: "Profile not found in this workspace." }, 404);
    }

    if (context.viewer.persona === "student") {
      const denial = mobileComposeDenial(context.viewer.persona, "direct");
      if (denial) return json({ error: denial }, 403);
    }

    const kind = parseOptionalEnum(body.kind, THREAD_KINDS);
    if (!kind) {
      return json({ error: "Valid kind is required." }, 400);
    }

    const denial = mobileComposeDenial(context.viewer.persona, kind);
    if (denial) return json({ error: denial }, 403);

    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    if (!subject) return json({ error: "Subject is required." }, 400);
    if (subject.length > MAX_SUBJECT_LENGTH) {
      return json({ error: "Subject is too long." }, 400);
    }

    const messageBody = typeof body.body === "string" ? body.body.trim() : "";
    if (!messageBody) return json({ error: "Message body is required." }, 400);
    if (messageBody.length > MAX_BODY_LENGTH) {
      return json({ error: "Message body is too long." }, 400);
    }

    const replyPolicy = parseOptionalEnum(body.replyPolicy, REPLY_POLICIES);
    if (replyPolicy === null) return json({ error: "Valid replyPolicy is required." }, 400);

    const audienceType = parseOptionalEnum<AudienceType>(body.audienceType, AUDIENCE_TYPES);
    if (audienceType === null) return json({ error: "Valid audienceType is required." }, 400);

    const recipientPersonIds = parseRecipientIds(body.recipientPersonIds);
    if (recipientPersonIds === null) {
      return json({ error: "recipientPersonIds must be positive integers." }, 400);
    }

    const classId = parseOptionalId(body.classId);
    if (classId === null) return json({ error: "classId must be a positive integer." }, 400);

    const productionId = parseOptionalId(body.productionId);
    if (productionId === null) {
      return json({ error: "productionId must be a positive integer." }, 400);
    }

    const studentPersonId = parseOptionalId(body.studentPersonId);
    if (studentPersonId === null) {
      return json({ error: "studentPersonId must be a positive integer." }, 400);
    }

    const input: CreateThreadInput = {
      kind,
      subject,
      body: messageBody,
    };
    if (replyPolicy) input.replyPolicy = replyPolicy;
    if (recipientPersonIds) input.recipientPersonIds = recipientPersonIds;
    if (audienceType) input.audienceType = audienceType;
    if (classId != null) input.classId = classId;
    if (productionId != null) input.productionId = productionId;
    if (studentPersonId != null) input.studentPersonId = studentPersonId;

    const result = await createThreadPg(bearer.tenant, bearer.email, input);
    if (!result.ok) {
      return json({ error: result.error }, failureStatus(result.error));
    }

    return json({ ok: true, threadId: result.threadId });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error("POST /api/v1/mailbox/threads failed:", error);
    return json({ error: "Unable to create mailbox thread." }, 500);
  }
}
