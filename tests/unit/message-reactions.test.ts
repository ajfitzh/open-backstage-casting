import test from "node:test";
import assert from "node:assert/strict";
import {
  toggleMessageReaction,
  type ReactionToggleDeps,
} from "../../app/lib/message-reactions.ts";

function makeInMemoryDeps(options?: {
  messageOrgId?: number;
  participants?: number[];
}): ReactionToggleDeps {
  const messageOrgId = options?.messageOrgId ?? 1;
  const participants = new Set(options?.participants ?? [42]);
  const rows: { messageId: number; actorKey: string; emoji: string }[] = [];

  return {
    findMessage: async (messageId) =>
      messageId === 100
        ? { id: 100, organizationId: messageOrgId, threadId: 7 }
        : null,
    isParticipant: async (orgId, _threadId, personId) =>
      orgId === messageOrgId && participants.has(personId),
    hasReaction: async (messageId, actorKey, emoji) =>
      rows.some(
        (r) =>
          r.messageId === messageId &&
          r.actorKey === actorKey &&
          r.emoji === emoji
      ),
    addReaction: async (_orgId, messageId, actorKey, emoji) => {
      rows.push({ messageId, actorKey, emoji });
    },
    removeReaction: async (messageId, actorKey, emoji) => {
      const idx = rows.findIndex(
        (r) =>
          r.messageId === messageId &&
          r.actorKey === actorKey &&
          r.emoji === emoji
      );
      if (idx >= 0) rows.splice(idx, 1);
    },
    listReactions: async (messageId) =>
      rows
        .filter((r) => r.messageId === messageId)
        .map((r) => ({ emoji: r.emoji, actorKey: r.actorKey })),
  };
}

test("toggles allowed reaction on and off idempotently", async () => {
  const deps = makeInMemoryDeps();

  const on = await toggleMessageReaction(deps, {
    organizationId: 1,
    messageId: 100,
    actorPersonId: 42,
    actorKey: "42",
    emoji: "❤️",
  });
  assert.equal(on.ok, true);
  if (on.ok) {
    assert.equal(on.active, true);
    assert.deepEqual(on.reactions, [
      { emoji: "❤️", count: 1, reactedByMe: true },
    ]);
  }

  const off = await toggleMessageReaction(deps, {
    organizationId: 1,
    messageId: 100,
    actorPersonId: 42,
    actorKey: "42",
    emoji: "❤️",
  });
  assert.equal(off.ok, true);
  if (off.ok) {
    assert.equal(off.active, false);
    assert.deepEqual(off.reactions, []);
  }
});

test("rejects invalid emojis", async () => {
  const deps = makeInMemoryDeps();

  const res = await toggleMessageReaction(deps, {
    organizationId: 1,
    messageId: 100,
    actorPersonId: 42,
    actorKey: "42",
    emoji: "🚀",
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.equal(res.status, 400);
  }
});

test("denies nonparticipants and wrong tenant", async () => {
  const deps = makeInMemoryDeps({ messageOrgId: 1, participants: [42] });

  const nonParticipant = await toggleMessageReaction(deps, {
    organizationId: 1,
    messageId: 100,
    actorPersonId: 99,
    actorKey: "99",
    emoji: "👍",
  });
  assert.equal(nonParticipant.ok, false);
  if (!nonParticipant.ok) {
    assert.equal(nonParticipant.status, 403);
  }

  const wrongTenant = await toggleMessageReaction(deps, {
    organizationId: 2,
    messageId: 100,
    actorPersonId: 42,
    actorKey: "42",
    emoji: "👍",
  });
  assert.equal(wrongTenant.ok, false);
  if (!wrongTenant.ok) {
    assert.equal(wrongTenant.status, 404);
  }
});
