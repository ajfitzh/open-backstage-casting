import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { auth } from "@/auth";
import { MobileAuthError, requireMobileBearer } from "@/app/lib/mobile-bearer";
import { getOrganizationBySlugPg } from "@/app/lib/db/core-repo";
import { toggleMessageReaction } from "@/app/lib/message-reactions";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
};

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: NO_STORE_HEADERS });
}

function parsePositiveInt(raw: string): number | null {
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) return null;
  return value;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ messageId: string }> }
) {
  try {
    const { messageId: rawId } = await context.params;
    const messageId = parsePositiveInt(rawId);
    if (messageId == null) {
      return json({ error: "Valid messageId is required." }, 400);
    }

    let body: { emoji?: unknown; tenant?: unknown } | null = null;
    try {
      body = (await req.json()) as { emoji?: unknown; tenant?: unknown } | null;
    } catch {
      return json({ error: "Invalid JSON body." }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Invalid request payload." }, 400);
    }

    let tenant: string | null = null;
    let email: string | null = null;

    if (req.headers.get("authorization")) {
      const bearer = await requireMobileBearer(req, ["parent", "actor", "staff"]);
      tenant = bearer.tenant;
      email = bearer.email.toLowerCase();
    } else {
      const session = await auth();
      const sessionEmail = session?.user?.email;
      const bodyTenant =
        typeof body.tenant === "string" ? body.tenant.trim() : "";
      if (!sessionEmail) {
        return json({ error: "Authentication required." }, 401);
      }
      if (!bodyTenant) {
        return json({ error: "Tenant is required." }, 400);
      }
      tenant = bodyTenant;
      email = sessionEmail.toLowerCase();
    }

    const org = await getOrganizationBySlugPg(tenant);
    if (!org) {
      return json({ error: "Organization not found." }, 404);
    }

    const db = getDb();
    const [person] = await db
      .select({ id: schema.people.id })
      .from(schema.people)
      .where(
        and(
          eq(schema.people.organizationId, org.id),
          eq(schema.people.email, email)
        )
      )
      .limit(1);

    const actorPersonId = person?.id ?? null;
    const actorKey = actorPersonId != null ? String(actorPersonId) : email;

    const result = await toggleMessageReaction(
      {
        findMessage: async (id) => {
          const [row] = await db
            .select({
              id: schema.messages.id,
              organizationId: schema.messages.organizationId,
              threadId: schema.messages.threadId,
            })
            .from(schema.messages)
            .where(eq(schema.messages.id, id))
            .limit(1);
          return row ?? null;
        },
        isParticipant: async (orgId, threadId, personId) => {
          const [row] = await db
            .select({ id: schema.messageThreadParticipants.id })
            .from(schema.messageThreadParticipants)
            .where(
              and(
                eq(schema.messageThreadParticipants.organizationId, orgId),
                eq(schema.messageThreadParticipants.threadId, threadId),
                eq(schema.messageThreadParticipants.personId, personId)
              )
            )
            .limit(1);
          return Boolean(row);
        },
        hasReaction: async (msgId, key, emoji) => {
          const [row] = await db
            .select({ id: schema.messageReactions.id })
            .from(schema.messageReactions)
            .where(
              and(
                eq(schema.messageReactions.messageId, msgId),
                eq(schema.messageReactions.actorKey, key),
                eq(schema.messageReactions.emoji, emoji)
              )
            )
            .limit(1);
          return Boolean(row);
        },
        addReaction: async (orgId, msgId, key, emoji) => {
          await db
            .insert(schema.messageReactions)
            .values({
              organizationId: orgId,
              messageId: msgId,
              actorKey: key,
              emoji,
            })
            .onConflictDoNothing();
        },
        removeReaction: async (msgId, key, emoji) => {
          await db
            .delete(schema.messageReactions)
            .where(
              and(
                eq(schema.messageReactions.messageId, msgId),
                eq(schema.messageReactions.actorKey, key),
                eq(schema.messageReactions.emoji, emoji)
              )
            );
        },
        listReactions: async (msgId) => {
          return db
            .select({
              emoji: schema.messageReactions.emoji,
              actorKey: schema.messageReactions.actorKey,
            })
            .from(schema.messageReactions)
            .where(eq(schema.messageReactions.messageId, msgId));
        },
      },
      {
        organizationId: org.id,
        messageId,
        actorPersonId,
        actorKey,
        emoji: body.emoji,
      }
    );

    if (!result.ok) {
      return json({ error: result.error }, result.status);
    }

    return json({
      ok: true,
      active: result.active,
      reactions: result.reactions,
    });
  } catch (error) {
    if (error instanceof MobileAuthError) {
      return json({ error: error.message }, error.status);
    }
    console.error(
      "POST /api/v1/mailbox/messages/[messageId]/react failed:",
      error
    );
    return json({ error: "Unable to toggle reaction." }, 500);
  }
}
