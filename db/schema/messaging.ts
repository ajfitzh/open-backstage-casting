import {
  pgTable,
  serial,
  integer,
  text,
  boolean,
  timestamp,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { organizations, people } from "./core.ts";
import { productions } from "./productions.ts";
import { classes } from "./wardrobe-academy.ts";

export type MessageThreadKind =
  | "direct"
  | "class_announcement"
  | "production_announcement"
  | "org_announcement"
  | "signup_sheet";

export type MessageReplyPolicy =
  | "open_two_way"
  | "private_replies_only"
  | "announcement_no_replies";

export type MessageParticipantRole = "coordinator" | "staff" | "parent" | "observer";

export const messageThreads = pgTable(
  "message_threads",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    kind: text("kind").$type<MessageThreadKind>().notNull().default("direct"),
    replyPolicy: text("reply_policy")
      .$type<MessageReplyPolicy>()
      .notNull()
      .default("open_two_way"),
    subject: text("subject").notNull(),
    classId: integer("class_id").references(() => classes.id, {
      onDelete: "set null",
    }),
    productionId: integer("production_id").references(() => productions.id, {
      onDelete: "set null",
    }),
    studentPersonId: integer("student_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    createdByPersonId: integer("created_by_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    isPinned: boolean("is_pinned").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    lastMessagePreview: text("last_message_preview"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("message_threads_org_last_msg_idx").on(
      table.organizationId,
      table.lastMessageAt
    ),
    index("message_threads_org_class_idx").on(table.organizationId, table.classId),
    index("message_threads_org_prod_idx").on(
      table.organizationId,
      table.productionId
    ),
  ]
);

export const messageThreadParticipants = pgTable(
  "message_thread_participants",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    threadId: integer("thread_id")
      .notNull()
      .references(() => messageThreads.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    participantRole: text("participant_role")
      .$type<MessageParticipantRole>()
      .notNull()
      .default("parent"),
    lastReadAt: timestamp("last_read_at", { withTimezone: true }),
    isArchived: boolean("is_archived").notNull().default(false),
    isMuted: boolean("is_muted").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("message_thread_participants_thread_person_uidx").on(
      table.threadId,
      table.personId
    ),
    index("message_thread_participants_org_person_idx").on(
      table.organizationId,
      table.personId
    ),
  ]
);

export const messages = pgTable(
  "messages",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    threadId: integer("thread_id")
      .notNull()
      .references(() => messageThreads.id, { onDelete: "cascade" }),
    senderPersonId: integer("sender_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    body: text("body").notNull(),
    isPrivateReply: boolean("is_private_reply").notNull().default(false),
    visibleToPersonId: integer("visible_to_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("messages_thread_created_idx").on(table.threadId, table.createdAt),
    index("messages_org_sender_idx").on(table.organizationId, table.senderPersonId),
  ]
);

export const messageAttachments = pgTable(
  "message_attachments",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    threadId: integer("thread_id")
      .notNull()
      .references(() => messageThreads.id, { onDelete: "cascade" }),
    messageId: integer("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    uploadedByPersonId: integer("uploaded_by_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    objectKey: text("object_key").notNull(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index("message_attachments_thread_idx").on(table.threadId),
    index("message_attachments_message_idx").on(table.messageId),
  ]
);

export const messageSignupSheets = pgTable(
  "message_signup_sheets",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    threadId: integer("thread_id")
      .notNull()
      .references(() => messageThreads.id, { onDelete: "cascade" }),
    messageId: integer("message_id").references(() => messages.id, {
      onDelete: "set null",
    }),
    title: text("title").notNull(),
    description: text("description"),
    allowMultipleSlotsPerFamily: boolean("allow_multiple_slots_per_family")
      .notNull()
      .default(true),
    closesAt: timestamp("closes_at", { withTimezone: true }),
    createdByPersonId: integer("created_by_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("message_signup_sheets_thread_idx").on(table.threadId)]
);

export const messageSignupSlots = pgTable(
  "message_signup_slots",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    sheetId: integer("sheet_id")
      .notNull()
      .references(() => messageSignupSheets.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    slotDate: text("slot_date"),
    slotTime: text("slot_time"),
    capacity: integer("capacity").notNull().default(1),
    notes: text("notes"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index("message_signup_slots_sheet_idx").on(table.sheetId)]
);

export const messageSignupClaims = pgTable(
  "message_signup_claims",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    slotId: integer("slot_id")
      .notNull()
      .references(() => messageSignupSlots.id, { onDelete: "cascade" }),
    personId: integer("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    studentPersonId: integer("student_person_id").references(() => people.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("message_signup_claims_slot_person_uidx").on(
      table.slotId,
      table.personId
    ),
    index("message_signup_claims_org_person_idx").on(
      table.organizationId,
      table.personId
    ),
  ]
);

export const messageReactions = pgTable(
  "message_reactions",
  {
    id: serial("id").primaryKey(),
    organizationId: integer("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    messageId: integer("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    actorKey: text("actor_key").notNull(),
    emoji: text("emoji").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("message_reactions_msg_actor_emoji_uidx").on(
      table.messageId,
      table.actorKey,
      table.emoji
    ),
    index("message_reactions_message_idx").on(table.messageId),
  ]
);
