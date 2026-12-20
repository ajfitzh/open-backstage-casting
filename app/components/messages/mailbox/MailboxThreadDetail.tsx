"use client";

import React from "react";
import {
  Archive,
  ArrowLeft,
  Download,
  FileText,
  Lock,
  Mail,
  Megaphone,
  Pin,
  ZoomIn,
} from "lucide-react";
import type {
  MailboxContextDTO,
  MailboxThreadDetailDTO,
  PendingAttachmentInput,
} from "@/app/lib/db/messaging-repo";
import { formatAttachmentSize } from "@/app/lib/messaging-helpers";
import { isPreviewableImageType } from "@/app/lib/parent-qa-helpers";
import { formatFullTimestamp, getKindBadge, type PreviewAttachment } from "./types";
import { SignupSheetCard } from "./SignupSheetCard";
import { MailboxReplyComposer } from "./MailboxReplyComposer";
import { MessageReactions } from "./MessageReactions";

interface MailboxThreadDetailProps {
  tenant: string;
  context: MailboxContextDTO;
  selectedThreadId: number | null;
  threadDetail: MailboxThreadDetailDTO | null;
  loadingDetail: boolean;
  isStaff: boolean;
  isStudent: boolean;
  busySlotId: number | null;
  slotNotes: Record<number, string>;
  slotStudentIds: Record<number, string>;
  replyBody: string;
  replyTargetParentId: number | null;
  replyTargetParentName: string | null;
  replyAttachments: PendingAttachmentInput[];
  uploadingReplyFile: boolean;
  sendingReply: boolean;
  onBackToInbox: () => void;
  onTogglePin: () => void;
  onToggleArchive: () => void;
  onSlotNoteChange: (slotId: number, value: string) => void;
  onSlotStudentChange: (slotId: number, value: string) => void;
  onToggleSlot: (slotId: number, currentlyClaimed: boolean) => void;
  onSelectPrivateReplyTarget: (personId: number, personName: string) => void;
  onClearReplyTarget: () => void;
  onPreviewAttachment: (att: PreviewAttachment) => void;
  onReplyBodyChange: (value: string) => void;
  onRemoveReplyAttachment: (index: number) => void;
  onUploadReplyFile: (file: File) => void;
  onSendReply: (e: React.FormEvent) => void;
}

export function MailboxThreadDetail({
  tenant,
  context,
  selectedThreadId,
  threadDetail,
  loadingDetail,
  isStaff,
  isStudent,
  busySlotId,
  slotNotes,
  slotStudentIds,
  replyBody,
  replyTargetParentId,
  replyTargetParentName,
  replyAttachments,
  uploadingReplyFile,
  sendingReply,
  onBackToInbox,
  onTogglePin,
  onToggleArchive,
  onSlotNoteChange,
  onSlotStudentChange,
  onToggleSlot,
  onSelectPrivateReplyTarget,
  onClearReplyTarget,
  onPreviewAttachment,
  onReplyBodyChange,
  onRemoveReplyAttachment,
  onUploadReplyFile,
  onSendReply,
}: MailboxThreadDetailProps) {
  return (
    <section
      className={`flex-1 flex flex-col min-w-0 overflow-x-hidden bg-white dark:bg-zinc-950 ${
        selectedThreadId ? "flex" : "hidden lg:flex"
      }`}
    >
      {!selectedThreadId ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-white/10 flex items-center justify-center text-blue-600 dark:text-blue-400 mb-4">
            <Mail size={26} />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Select a conversation</h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400 max-w-sm mt-1.5">
            View class announcements, claim volunteer signup sheet spots, download
            secure attachments, or message a coordinator directly.
          </p>
        </div>
      ) : loadingDetail || !threadDetail ? (
        <div className="flex-1 flex items-center justify-center text-xs text-slate-500 dark:text-zinc-400">
          Loading conversation...
        </div>
      ) : (
        <>
          {/* Thread Header */}
          <div className="shrink-0 px-4 lg:px-6 py-3.5 border-b border-slate-200 dark:border-white/10 bg-slate-50/80 dark:bg-zinc-900/50 flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <button
                onClick={onBackToInbox}
                className="lg:hidden mt-0.5 p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:text-white"
                aria-label="Back to inbox"
              >
                <ArrowLeft size={16} />
              </button>
              <div className="min-w-0">
                <h2 className="text-base font-black text-slate-900 dark:text-white truncate">
                  {threadDetail.thread.subject}
                </h2>
                <div className="flex flex-wrap items-center gap-1.5 mt-1">
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                      getKindBadge(threadDetail.thread.kind).color
                    }`}
                  >
                    {getKindBadge(threadDetail.thread.kind).label}
                  </span>
                  {threadDetail.thread.className && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                      Class: {threadDetail.thread.className}
                    </span>
                  )}
                  {threadDetail.thread.productionTitle && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
                      Show: {threadDetail.thread.productionTitle}
                    </span>
                  )}
                  {threadDetail.thread.studentName && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-500/15 text-blue-700 dark:text-blue-300">
                      Student: {threadDetail.thread.studentName}
                    </span>
                  )}
                  {threadDetail.thread.replyPolicy === "private_replies_only" && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/20">
                      <Lock size={10} />
                      Private replies to coordinator only
                    </span>
                  )}
                  {threadDetail.thread.replyPolicy === "announcement_no_replies" && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                      <Megaphone size={10} />
                      Read-only announcement
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isStaff && (
                <button
                  onClick={onTogglePin}
                  title={threadDetail.thread.isPinned ? "Unpin" : "Pin to top"}
                  className={`p-2 rounded-lg border text-xs transition-colors ${
                    threadDetail.thread.isPinned
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300"
                      : "bg-white dark:bg-zinc-900 border-slate-200 dark:border-white/10 text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white"
                  }`}
                >
                  <Pin size={14} />
                </button>
              )}
              <button
                onClick={onToggleArchive}
                title={threadDetail.thread.isArchived ? "Unarchive" : "Archive"}
                className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-slate-200 dark:border-white/10 text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
              >
                <Archive size={14} />
              </button>
            </div>
          </div>

          {/* Scrollable Conversation + Signup Sheets */}
          <div className="flex-1 overflow-y-auto overflow-x-hidden px-4 lg:px-6 py-5 space-y-5 custom-scrollbar">
            {/* Embedded Signup Sheets */}
            {threadDetail.signupSheets.map((sheet) => (
              <SignupSheetCard
                key={sheet.id}
                sheet={sheet}
                childrenList={context.children}
                isStudent={isStudent}
                busySlotId={busySlotId}
                slotNotes={slotNotes}
                slotStudentIds={slotStudentIds}
                onSlotNoteChange={onSlotNoteChange}
                onSlotStudentChange={onSlotStudentChange}
                onToggleSlot={onToggleSlot}
              />
            ))}

            {/* Message Bubbles */}
            <div className="space-y-3">
              {threadDetail.messages.map((msg) => {
                const isMine = msg.senderPersonId === context.viewer.id;
                return (
                  <div
                    key={msg.id}
                    className={`rounded-2xl border p-4 ${
                      msg.isPrivateReply
                        ? "bg-amber-50 dark:bg-amber-950/15 border-amber-300 dark:border-amber-500/30"
                        : isMine
                          ? "bg-blue-50 dark:bg-blue-950/25 border-blue-200 dark:border-blue-500/30"
                          : "bg-slate-50 dark:bg-zinc-900/70 border-slate-200 dark:border-white/10"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-slate-900 dark:text-white">
                          {msg.senderName}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            msg.senderPersona === "staff"
                              ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                              : "bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300"
                          }`}
                        >
                          {msg.senderPersona === "staff" ? "Coordinator / Staff" : "Parent"}
                        </span>
                        {msg.isPrivateReply && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                            <Lock size={10} />
                            Private Reply
                            {isStaff && msg.visibleToPersonName
                              ? ` (${msg.visibleToPersonName})`
                              : ""}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {isStaff &&
                          msg.isPrivateReply &&
                          msg.senderPersonId &&
                          msg.senderPersona !== "staff" && (
                            <button
                              onClick={() =>
                                onSelectPrivateReplyTarget(
                                  msg.senderPersonId as number,
                                  msg.senderName
                                )
                              }
                              className="text-[11px] font-bold text-amber-700 hover:text-amber-800 dark:text-amber-300 dark:hover:text-amber-200 underline"
                            >
                              Reply Privately
                            </button>
                          )}
                        <span className="text-[10px] text-slate-500 dark:text-zinc-500">
                          {formatFullTimestamp(msg.createdAt)}
                        </span>
                      </div>
                    </div>

                  <MessageReactions tenant={tenant} messageId={msg.id}>
                    <p className="text-sm text-slate-800 dark:text-zinc-200 whitespace-pre-wrap leading-relaxed break-words">
                      {msg.body}
                    </p>
                  </MessageReactions>

                    {/* Secure Attachments */}
                    {msg.attachments.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-slate-200 dark:border-white/10 flex flex-wrap gap-2">
                        {msg.attachments.map((att) => {
                          const inlineUrl = `/api/messages/attachments/${att.id}?tenant=${encodeURIComponent(
                            tenant
                          )}`;
                          const downloadUrl = `${inlineUrl}&download=1`;
                          const isImage = isPreviewableImageType(
                            att.contentType,
                            att.fileName
                          );

                          if (isImage) {
                            return (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() =>
                                  onPreviewAttachment({
                                    previewUrl: inlineUrl,
                                    downloadUrl,
                                    fileName: att.fileName,
                                  })
                                }
                                className="inline-flex items-center gap-2.5 p-2 pr-3 rounded-xl bg-white dark:bg-zinc-950/90 hover:bg-slate-100 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/10 transition-colors group text-left"
                                title={`Preview ${att.fileName}`}
                              >
                                <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-slate-100 dark:bg-zinc-900 border border-slate-200 dark:border-white/10 shrink-0">
                                  <img
                                    src={inlineUrl}
                                    alt={att.fileName}
                                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                                  />
                                  <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                                    <ZoomIn size={14} />
                                  </span>
                                </div>
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[200px] flex items-center gap-1">
                                    <Lock size={10} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    {att.fileName}
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-zinc-400">
                                    {formatAttachmentSize(att.sizeBytes)} • Click to preview
                                  </div>
                                </div>
                              </button>
                            );
                          }

                          return (
                            <a
                              key={att.id}
                              href={downloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white dark:bg-zinc-950/90 hover:bg-slate-100 dark:hover:bg-zinc-800 border border-slate-200 dark:border-white/10 transition-colors group"
                            >
                              <div className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                                <FileText size={14} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate max-w-[200px] flex items-center gap-1">
                                  <Lock size={10} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  {att.fileName}
                                </div>
                                <div className="text-[10px] text-slate-500 dark:text-zinc-500">
                                  {formatAttachmentSize(att.sizeBytes)} • Private Secure File
                                </div>
                              </div>
                              <Download
                                size={14}
                                className="text-slate-400 group-hover:text-slate-900 dark:text-zinc-500 dark:group-hover:text-white shrink-0"
                              />
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Reply Composer Footer */}
          <MailboxReplyComposer
            threadDetail={threadDetail}
            isStaff={isStaff}
            replyBody={replyBody}
            onReplyBodyChange={onReplyBodyChange}
            replyTargetParentId={replyTargetParentId}
            replyTargetParentName={replyTargetParentName}
            onClearReplyTarget={onClearReplyTarget}
            replyAttachments={replyAttachments}
            onRemoveAttachment={onRemoveReplyAttachment}
            onUploadFile={onUploadReplyFile}
            uploadingReplyFile={uploadingReplyFile}
            sendingReply={sendingReply}
            onSubmit={onSendReply}
          />
        </>
      )}
    </section>
  );
}
