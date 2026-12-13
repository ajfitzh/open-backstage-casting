"use client";

import React, { useRef } from "react";
import { Lock, Paperclip, Send, X } from "lucide-react";
import type {
  MailboxThreadDetailDTO,
  PendingAttachmentInput,
} from "@/app/lib/db/messaging-repo";

interface MailboxReplyComposerProps {
  threadDetail: MailboxThreadDetailDTO;
  isStaff: boolean;
  replyBody: string;
  onReplyBodyChange: (value: string) => void;
  replyTargetParentId: number | null;
  replyTargetParentName: string | null;
  onClearReplyTarget: () => void;
  replyAttachments: PendingAttachmentInput[];
  onRemoveAttachment: (index: number) => void;
  onUploadFile: (file: File) => void;
  uploadingReplyFile: boolean;
  sendingReply: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

export function MailboxReplyComposer({
  threadDetail,
  isStaff,
  replyBody,
  onReplyBodyChange,
  replyTargetParentId,
  replyTargetParentName,
  onClearReplyTarget,
  replyAttachments,
  onRemoveAttachment,
  onUploadFile,
  uploadingReplyFile,
  sendingReply,
  onSubmit,
}: MailboxReplyComposerProps) {
  const replyFileInputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="shrink-0 p-3 lg:p-4 border-t border-white/10 bg-zinc-900/60">
      {!threadDetail.canReply ? (
        <div className="rounded-xl bg-zinc-900 border border-white/10 px-4 py-3 text-xs text-zinc-400 flex items-center gap-2">
          <Lock size={14} className="text-amber-400 shrink-0" />
          <span>{threadDetail.replyDisabledReason}</span>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-2.5">
          {threadDetail.replyWillBePrivate && (
            <div className="text-[11px] text-emerald-300 flex items-center gap-1.5 font-semibold">
              <Lock size={12} />
              Your reply goes privately to the coordinator — other parents and students will not see it.
            </div>
          )}

          {isStaff && replyTargetParentId && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200">
              <span className="flex items-center gap-1.5 font-semibold">
                <Lock size={12} />
                Replying privately to {replyTargetParentName}
              </span>
              <button
                type="button"
                onClick={onClearReplyTarget}
                className="text-amber-300 hover:text-white"
              >
                <X size={14} />
              </button>
            </div>
          )}

          {replyAttachments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {replyAttachments.map((att, idx) => (
                <span
                  key={att.objectKey}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800 border border-white/10 text-xs text-zinc-200"
                >
                  <Lock size={11} className="text-emerald-400" />
                  <span className="truncate max-w-[160px]">{att.fileName}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveAttachment(idx)}
                    className="text-zinc-400 hover:text-red-400"
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={replyFileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) {
                  onUploadFile(file);
                }
              }}
            />
            <button
              type="button"
              disabled={uploadingReplyFile}
              onClick={() => replyFileInputRef.current?.click()}
              title="Attach secure file (PDF, image, doc, audio)"
              className="p-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-zinc-300 hover:text-white transition-colors shrink-0 disabled:opacity-50"
            >
              <Paperclip size={16} />
            </button>

            <textarea
              rows={2}
              value={replyBody}
              onChange={(e) => onReplyBodyChange(e.target.value)}
              placeholder={
                threadDetail.replyWillBePrivate
                  ? "Write a private reply to the coordinator..."
                  : "Write a reply..."
              }
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500/60 resize-none"
            />

            <button
              type="submit"
              disabled={
                sendingReply ||
                uploadingReplyFile ||
                (!replyBody.trim() && replyAttachments.length === 0)
              }
              className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors shrink-0"
            >
              <Send size={14} />
              {sendingReply ? "Sending..." : "Send"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
