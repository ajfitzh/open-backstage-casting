export const ALLOWED_REACTION_EMOJIS = ["❤️", "👍", "👎", "😂", "❗"] as const;

export type ReactionEmoji = (typeof ALLOWED_REACTION_EMOJIS)[number];

export function isAllowedReactionEmoji(value: unknown): value is ReactionEmoji {
  return (
    typeof value === "string" &&
    (ALLOWED_REACTION_EMOJIS as readonly string[]).includes(value)
  );
}

export interface MessageReactionRow {
  emoji: string;
  actorKey: string;
}

export interface ReactionSummary {
  emoji: ReactionEmoji;
  count: number;
  reactedByMe: boolean;
}

export function groupReactions(
  rows: MessageReactionRow[],
  currentActorKey: string
): ReactionSummary[] {
  const counts = new Map<ReactionEmoji, { count: number; reactedByMe: boolean }>();
  for (const row of rows) {
    if (!isAllowedReactionEmoji(row.emoji)) continue;
    const existing = counts.get(row.emoji) ?? { count: 0, reactedByMe: false };
    existing.count += 1;
    if (row.actorKey === currentActorKey) {
      existing.reactedByMe = true;
    }
    counts.set(row.emoji, existing);
  }
  const result: ReactionSummary[] = [];
  for (const emoji of ALLOWED_REACTION_EMOJIS) {
    const entry = counts.get(emoji);
    if (entry && entry.count > 0) {
      result.push({ emoji, count: entry.count, reactedByMe: entry.reactedByMe });
    }
  }
  return result;
}

export interface ReactionToggleDeps {
  findMessage: (messageId: number) => Promise<{
    id: number;
    organizationId: number;
    threadId: number;
  } | null>;
  isParticipant: (
    organizationId: number,
    threadId: number,
    actorPersonId: number
  ) => Promise<boolean>;
  hasReaction: (
    messageId: number,
    actorKey: string,
    emoji: ReactionEmoji
  ) => Promise<boolean>;
  addReaction: (
    organizationId: number,
    messageId: number,
    actorKey: string,
    emoji: ReactionEmoji
  ) => Promise<void>;
  removeReaction: (
    messageId: number,
    actorKey: string,
    emoji: ReactionEmoji
  ) => Promise<void>;
  listReactions: (messageId: number) => Promise<MessageReactionRow[]>;
}

export type ToggleReactionResult =
  | { ok: true; active: boolean; reactions: ReactionSummary[] }
  | { ok: false; status: number; error: string };

export async function toggleMessageReaction(
  deps: ReactionToggleDeps,
  input: {
    organizationId: number;
    messageId: number;
    actorPersonId: number | null;
    actorKey: string;
    emoji: unknown;
  }
): Promise<ToggleReactionResult> {
  if (!isAllowedReactionEmoji(input.emoji)) {
    return { ok: false, status: 400, error: "Invalid reaction emoji." };
  }

  const message = await deps.findMessage(input.messageId);
  if (!message || message.organizationId !== input.organizationId) {
    return { ok: false, status: 404, error: "Message not found." };
  }

  if (input.actorPersonId == null) {
    return { ok: false, status: 403, error: "Only thread participants can react." };
  }

  const participant = await deps.isParticipant(
    message.organizationId,
    message.threadId,
    input.actorPersonId
  );
  if (!participant) {
    return { ok: false, status: 403, error: "Only thread participants can react." };
  }

  const exists = await deps.hasReaction(message.id, input.actorKey, input.emoji);
  if (exists) {
    await deps.removeReaction(message.id, input.actorKey, input.emoji);
  } else {
    await deps.addReaction(
      message.organizationId,
      message.id,
      input.actorKey,
      input.emoji
    );
  }

  const rows = await deps.listReactions(message.id);
  return {
    ok: true,
    active: !exists,
    reactions: groupReactions(rows, input.actorKey),
  };
}
